import { app, BrowserWindow, nativeImage, nativeTheme } from 'electron'
import type { AppPage } from '../shared/types'
import { loadPage, preloadPath } from './pages'

const TITLE_BAR_HEIGHT = 44

/** Arka plan ve başlık çubuğu renkleri arayüzdeki temayla aynı olmalı (src/app/app.css). */
function themeColors() {
  return nativeTheme.shouldUseDarkColors
    ? { background: '#08130f', symbol: '#e6f2ed' }
    : { background: '#f2f5f3', symbol: '#13201b' }
}

/**
 * Uygulamanın ana penceresi (ayarlar, asılanlar, kısayollar).
 * Kapatınca gizlenir; uygulama tepside çalışmaya devam eder.
 */
export class MainWindow {
  private win: BrowserWindow | null = null
  private quitting = false

  constructor(private iconPath: string) {
    app.on('before-quit', () => (this.quitting = true))
    nativeTheme.on('updated', () => this.applyTheme())
  }

  open(page?: AppPage) {
    if (this.win && !this.win.isDestroyed()) {
      if (this.win.isMinimized()) this.win.restore()
      this.win.show()
      this.win.focus()
      if (page) this.win.webContents.send('app:navigate', page)
      return
    }
    this.create(page)
  }

  /** Pencere yüklendiyse olay gönderir. */
  send(channel: string, ...args: unknown[]) {
    if (this.win && !this.win.isDestroyed() && !this.win.webContents.isLoading()) this.win.webContents.send(channel, ...args)
  }

  isReady() {
    return !!this.win && !this.win.isDestroyed() && !this.win.webContents.isLoading()
  }

  isOpen() {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible()
  }

  private create(page?: AppPage) {
    const colors = themeColors()
    const win = new BrowserWindow({
      width: 1100,
      height: 740,
      minWidth: 860,
      minHeight: 560,
      show: false,
      title: 'Ahtapot',
      icon: nativeImage.createFromPath(this.iconPath),
      backgroundColor: colors.background,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: colors.background, symbolColor: colors.symbol, height: TITLE_BAR_HEIGHT },
      autoHideMenuBar: true,
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    })
    this.win = win
    win.setMenu(null)
    win.once('ready-to-show', () => {
      win.show()
      win.focus()
    })
    // Kapat düğmesi uygulamayı kapatmaz, pencereyi gizler.
    win.on('close', (e) => {
      if (this.quitting) return
      e.preventDefault()
      win.hide()
    })
    win.on('closed', () => {
      if (this.win === win) this.win = null
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    void loadPage(win, 'app.html', page)
  }

  private applyTheme() {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const colors = themeColors()
    win.setBackgroundColor(colors.background)
    try {
      win.setTitleBarOverlay({ color: colors.background, symbolColor: colors.symbol, height: TITLE_BAR_HEIGHT })
    } catch {
      /* başlık çubuğu katmanı yoksa yoksay */
    }
  }
}
