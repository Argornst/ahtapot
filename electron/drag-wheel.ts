// Sürükle-bırak çarkları: Gezgin'den dosya sürüklerken Shift / Ctrl / Alt basılı tutulursa
// imlecin altında dairesel bir menü açılır. Dosyalar bir dilime bırakılınca o işlem uygulanır.
//
// Algılama: sol tuş basılıyken kabuğun sürükleme görüntüsü (SysDragImage) görünür hâldeyse
// bir dosya sürükleniyordur. Değiştirici tuş da basılıysa çark açılır.
import { BrowserWindow, screen } from 'electron'
import type { Settings, WheelShow } from '../shared/types'
import type { WheelKind, WheelModifier } from '../shared/wheel'
import { native } from './native'
import { loadPage, preloadPath } from './pages'

/** Pencere boyutu ve çarkın penceredeki merkezi (CSS pikseli) */
export const WHEEL_WIN = { width: 460, height: 500, cx: 230, cy: 228 }

export class DragWheel {
  private win: BrowserWindow | null = null
  private timer: NodeJS.Timeout | null = null
  private shownKind: WheelKind | null = null
  private busy = false
  /** Bu sürüklemede çark kapatıldıysa (dışarı çıkıldı) fare bırakılana kadar yeniden açılmaz */
  private suppressed = false
  private lostDragAt = 0

  constructor(private settings: () => Settings) {}

  create() {
    const win = new BrowserWindow({
      show: false,
      width: WHEEL_WIN.width,
      height: WHEEL_WIN.height,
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
      title: 'Ahtapot çarkı',
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        spellcheck: false,
      },
    })
    win.setAlwaysOnTop(true, 'pop-up-menu')
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    // Bırakılan dosya sayfayı açmaya çalışmasın
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    void loadPage(win, 'wheel.html', process.env.AHTAPOT_TEST ? 'test' : undefined)
    this.win = win
  }

  send(channel: string, ...args: unknown[]) {
    if (this.win && !this.win.isDestroyed() && !this.win.webContents.isLoading()) this.win.webContents.send(channel, ...args)
  }

  get window() {
    return this.win
  }

  start() {
    if (this.timer || process.platform !== 'win32' || !native.available()) return
    this.timer = setInterval(() => this.tick(), 45)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private enabled() {
    const w = this.settings().dragWheels
    return w.convert !== 'off' || w.tools !== 'off' || w.files !== 'off'
  }

  /** Basılı değiştiriciye karşılık gelen çark (tek bir değiştirici basılı olmalı) */
  private kindFor(mods: { shift: boolean; ctrl: boolean; alt: boolean }): WheelKind | null {
    const pressed = (['shift', 'ctrl', 'alt'] as const).filter((m) => mods[m])
    if (pressed.length !== 1) return null
    const m: WheelModifier = pressed[0]
    const w = this.settings().dragWheels
    return (Object.keys(w) as WheelKind[]).find((k) => w[k] === m) ?? null
  }

  private tick() {
    if (!this.enabled() || !this.win) return
    const down = native.isMouseDown()
    if (!down) {
      this.suppressed = false
      if (this.shownKind && !this.busy) this.hide()
      return
    }
    if (this.suppressed || this.busy) return
    const dragging = native.isShellDragging()
    if (this.shownKind) {
      // Esc ile iptal edilen sürüklemede görüntü kaybolur ama tuş hâlâ basılı olabilir
      if (!dragging) {
        if (!this.lostDragAt) this.lostDragAt = Date.now()
        else if (Date.now() - this.lostDragAt > 450) this.hide()
        return
      }
      this.lostDragAt = 0
      const kind = this.kindFor(native.modifiers())
      if (kind && kind !== this.shownKind) this.show(kind, false)
      return
    }
    if (!dragging) return
    const kind = this.kindFor(native.modifiers())
    if (kind) this.show(kind, true)
  }

  /** Ayarlardaki uygulamalardan biri öndeyse çark açılmaz */
  private excluded() {
    const list = this.settings()
      .wheelExclude.split(/[,;\n]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .map((s) => (s.endsWith('.exe') ? s : `${s}.exe`))
    if (!list.length) return false
    const exe = native.foregroundExe()
    return !!exe && list.includes(exe)
  }

  private show(kind: WheelKind, place: boolean) {
    const win = this.win
    if (!win) return
    if (place && this.excluded()) {
      this.suppressed = true
      return
    }
    const st = this.settings()
    const scale = Math.min(1.3, Math.max(0.8, st.wheelScale || 1))
    if (place) {
      const w = Math.round(WHEEL_WIN.width * scale)
      const h = Math.round(WHEEL_WIN.height * scale)
      const p = screen.getCursorScreenPoint()
      const area = screen.getDisplayNearestPoint(p).workArea
      const x = Math.round(Math.min(Math.max(p.x - WHEEL_WIN.cx * scale, area.x), area.x + area.width - w))
      const y = Math.round(Math.min(Math.max(p.y - WHEEL_WIN.cy * scale, area.y), area.y + area.height - h))
      win.setBounds({ x, y, width: w, height: h })
      win.webContents.setZoomFactor(scale)
    }
    this.shownKind = kind
    this.lostDragAt = 0
    const state: WheelShow = { kind, modifiers: st.dragWheels, formatDefaults: st.formatDefaults, revealAfter: st.toolsRevealAfter }
    this.send('wheel:show', state)
    if (!win.isVisible()) win.showInactive()
    win.setAlwaysOnTop(true, 'pop-up-menu')
  }

  hide() {
    this.shownKind = null
    this.busy = false
    if (this.win?.isVisible()) this.win.hide()
    this.send('wheel:hide')
  }

  /** Dosyalar çarkın dışına çıktı ya da sürüklenen şey dosya değil: bu sürüklemede bir daha açma. */
  dismiss() {
    this.suppressed = true
    this.hide()
  }

  setBusy(busy: boolean) {
    this.busy = busy
  }

  /** Testler için: çarkı verilen türle imlecin altında aç */
  debugShow(kind: WheelKind) {
    this.show(kind, true)
  }
}
