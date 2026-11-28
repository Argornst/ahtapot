import { BrowserWindow, screen, type Display } from 'electron'
import type { LineLayout, ShowMode } from '../shared/types'
import { getSettings, itemHeight, triggerDelay } from './settings'
import { native } from './native'
import { loadPage, preloadPath } from './pages'

/** İpin ve mandalların durduğu üst bant (piksel). */
const ROPE_BAND = 60
const BOTTOM_PAD = 52
const HIDE_GRACE_MS = 350
const PEEK_MS = 4500

/**
 * İpin durduğu şeffaf pencereyi yönetir: üst kenarda bekleyince indirir,
 * imleç uzaklaşınca toplar, kısayolla açar/kapatır.
 */
export class LineWindow {
  win!: BrowserWindow
  private visible = false
  private mode: ShowMode | null = null
  private sticky = false
  private overContent = false
  private edgeSince: number | null = null
  private outsideSince: number | null = null
  private peekUntil = 0
  private hideTimer: NodeJS.Timeout | null = null
  private pollTimer: NodeJS.Timeout | null = null
  private displayId: number | null = null
  private layout: LineLayout = 'normal'
  /** İp kısayolla açılmadan önce öndeki pencere (Ctrl+Enter ile oraya yapıştırmak için). */
  private previousForeground: unknown = null

  constructor(private hooks: { beforeShow: () => void }) {}

  create() {
    this.win = new BrowserWindow({
      show: false,
      width: 800,
      height: this.height(),
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      focusable: false,
      alwaysOnTop: true,
      thickFrame: false,
      roundedCorners: false,
      title: 'Ahtapot ipi',
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        spellcheck: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    })
    this.win.setAlwaysOnTop(true, 'screen-saver')
    this.win.setMenu(null)

    void loadPage(this.win, 'index.html')

    // Kısayolla ya da aramayla açıldıysa başka bir yere tıklanınca topla.
    this.win.on('blur', () => {
      if (this.visible && (this.mode === 'shortcut' || this.mode === 'search' || this.sticky)) this.hide()
    })
    // Dış bağlantılar uygulama içinde açılmasın.
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    this.win.webContents.on('will-navigate', (e) => e.preventDefault())
  }

  startPolling() {
    if (this.pollTimer) return
    this.pollTimer = setInterval(() => this.poll(), 50)
  }

  isVisible() {
    return this.visible
  }

  height() {
    const s = getSettings()
    const h = itemHeight(s)
    const normal = Math.round(ROPE_BAND + h * (s.zoomOnHover ? 1.5 : 1.06) + BOTTOM_PAD)
    if (this.layout === 'normal' || this.displayId === null) return normal
    const d = screen.getAllDisplays().find((x) => x.id === this.displayId)
    const full = d ? d.workArea.y + d.workArea.height - d.bounds.y : 900
    // Alt alta üç ip: küçük boyutlu öğelerle üç satır
    if (this.layout === 'stack') return Math.min(full, 3 * (ROPE_BAND + 104 + 52) + 20)
    // Önizleme / komut paleti: ekranın büyük kısmı
    return Math.round(full * 0.88)
  }

  /** Arayüz görünümü değiştirdi (alt alta askılar, önizleme, palet). */
  setLayout(layout: LineLayout) {
    if (layout === this.layout) return
    this.layout = layout
    if (this.layout !== 'normal') this.sticky = this.sticky || layout === 'tall'
    this.relayout()
  }

  /** Seçilenleri kopyaladıktan sonra: ipi kapat, önceki uygulamaya dön ve Ctrl+V gönder. */
  pasteToPrevious() {
    const target = this.previousForeground
    this.hide()
    setTimeout(() => {
      native.focusWindow(target)
      setTimeout(() => native.sendPaste(), 90)
    }, 230)
  }

  /** Ayar değişince (öğe boyutu, büyütme) pencere yüksekliğini güncelle. */
  relayout() {
    if (!this.visible || this.displayId === null) return
    const d = screen.getAllDisplays().find((x) => x.id === this.displayId)
    if (d) this.place(d)
  }

  show(mode: ShowMode, display?: Display) {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
    const d = display ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const wantsFocus = mode === 'shortcut' || mode === 'search'

    if (!this.visible || this.displayId !== d.id) {
      this.hooks.beforeShow()
      this.place(d)
    }
    this.mode = mode
    this.sticky = false
    this.outsideSince = null
    this.overContent = false
    if (mode === 'peek') this.peekUntil = Date.now() + PEEK_MS

    this.win.setAlwaysOnTop(true, 'screen-saver')
    if (wantsFocus) {
      if (!this.win.isFocused()) this.previousForeground = native.foregroundWindow()
      this.win.setFocusable(true)
      this.win.show()
      this.win.focus()
    } else if (!this.win.isVisible()) {
      this.win.showInactive()
    }
    this.win.moveTop()
    this.win.setIgnoreMouseEvents(true, { forward: true })
    this.visible = true
    this.win.webContents.send('line:show', mode)
  }

  hide() {
    if (!this.visible) return
    this.visible = false
    this.layout = 'normal'
    this.mode = null
    this.sticky = false
    this.overContent = false
    this.win.webContents.send('line:hide')
    if (this.hideTimer) clearTimeout(this.hideTimer)
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null
      if (this.visible) return
      this.win.hide()
      this.win.setFocusable(false)
    }, 300)
  }

  toggle(mode: ShowMode = 'shortcut') {
    if (this.visible) this.hide()
    else this.show(mode)
  }

  /** Arayüz: imleç bir öğenin/ipin üzerinde mi? Değilse tıklamalar alttaki pencereye geçer. */
  setIgnoreMouse(ignore: boolean) {
    this.overContent = !ignore
    if (this.visible) this.win.setIgnoreMouseEvents(ignore, { forward: true })
  }

  /** Arama kutusuna tıklandı: klavye odağı al, imleç çıkınca kapanma. */
  requestFocus() {
    if (!this.visible) return
    if (!this.win.isFocused()) this.previousForeground = native.foregroundWindow()
    this.sticky = true
    this.win.setFocusable(true)
    this.win.focus()
  }

  setSticky(sticky: boolean) {
    this.sticky = sticky
  }

  private place(d: Display) {
    this.displayId = d.id
    const bounds = { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: this.height() }
    this.win.setBounds(bounds)
    // Farklı ölçekli ekranlar arasında geçerken Windows boyutu bir kerede tutturamayabiliyor.
    this.win.setBounds(bounds)
  }

  private poll() {
    const s = getSettings()
    const now = Date.now()
    let p: Electron.Point
    try {
      p = screen.getCursorScreenPoint()
    } catch {
      return
    }

    if (!this.visible) {
      const delay = triggerDelay(s)
      if (delay === null) {
        this.edgeSince = null
        return
      }
      const d = screen.getDisplayNearestPoint(p)
      const atEdge = p.y <= d.bounds.y + 1 && p.x >= d.bounds.x && p.x < d.bounds.x + d.bounds.width
      // Pencere sürüklerken (ör. üst kenara sürükleyip büyütürken) ip inmesin.
      if (!atEdge || native.isMouseDown()) {
        this.edgeSince = null
        return
      }
      if (this.edgeSince === null) {
        this.edgeSince = now
        return
      }
      if (now - this.edgeSince >= delay) {
        this.edgeSince = null
        // Tam ekran video/oyun/sunum sırasında ip inmesin.
        if (native.isBusyFullscreen()) return
        this.show('hover', d)
      }
      return
    }

    // İp açıkken: imleç uzaklaşınca topla (yalnızca üst kenarla açıldıysa).
    if (this.mode !== 'hover' && this.mode !== 'peek') return
    if (this.sticky) return
    const b = this.win.getBounds()
    const zoneBottom = this.layout === 'normal' ? b.y + ROPE_BAND + itemHeight(s) + 40 : b.y + b.height
    const inX = p.x >= b.x && p.x < b.x + b.width
    const inWindow = inX && p.y >= b.y && p.y < b.y + b.height
    const inside = (inWindow && this.overContent) || (inX && p.y >= b.y && p.y < zoneBottom)
    if (inside) {
      this.outsideSince = null
      if (this.mode === 'peek') this.mode = 'hover'
      return
    }
    if (this.mode === 'peek' && now < this.peekUntil) return
    if (this.outsideSince === null) this.outsideSince = now
    else if (now - this.outsideSince > HIDE_GRACE_MS) this.hide()
  }
}
