import { BrowserWindow, desktopCapturer, screen, type Display, type NativeImage } from 'electron'
import type { CaptureRect, CaptureWindow } from '../shared/types'
import { native } from './native'
import { loadPage, preloadPath } from './pages'

/**
 * Uygulamanın kendi ekran görüntüsü aracı:
 * imlecin olduğu ekranı dondurur, üstüne tam ekran bir pencere açar;
 * kullanıcı alan seçer (ya da tıklayıp tüm ekranı alır), sonuç ipe asılır.
 */
export class CaptureTool {
  private win: BrowserWindow | null = null
  private shot: { image: NativeImage; display: Display; preview: Buffer; windows: CaptureWindow[] } | null = null
  private busy = false

  constructor(
    private hooks: {
      /** Ekran dondurulmadan önce (ör. ipi gizle). */
      beforeCapture(): Promise<void>
      onCaptured(img: NativeImage): void
      onError(message: string): void
    },
  ) {}

  isBusy() {
    return this.busy
  }

  /** Dondurulan ekrandaki pencereler (seçici penceresinin koordinatlarında). */
  windows(): CaptureWindow[] {
    return this.shot?.windows ?? []
  }

  /** Dondurulmuş ekranın önizlemesi (mandal://capture/shot). */
  preview(): Buffer | null {
    return this.shot?.preview ?? null
  }

  async start() {
    if (this.busy) return
    this.busy = true
    try {
      await this.hooks.beforeCapture()
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      // Pencereleri, ekran dondurulmadan hemen önce listele.
      const windows = windowsOn(display)
      const size = {
        width: Math.round(display.size.width * display.scaleFactor),
        height: Math.round(display.size.height * display.scaleFactor),
      }
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size })
      const source = sources.find((s) => s.display_id === String(display.id)) ?? (sources.length === 1 ? sources[0] : undefined)
      if (!source || source.thumbnail.isEmpty()) throw new Error('Ekran görüntüsü alınamadı')
      this.shot = { image: source.thumbnail, display, preview: source.thumbnail.toJPEG(92), windows }
      this.open(display)
    } catch (err) {
      this.reset()
      this.hooks.onError(err instanceof Error ? err.message : String(err))
    }
  }

  /** Seçim bitti. rect null ise tüm ekran. rect, pencere içindeki CSS pikselleriyle gelir. */
  finish(rect: CaptureRect | null) {
    const shot = this.shot
    this.close()
    if (!shot) return
    let img = shot.image
    if (rect) {
      const full = img.getSize()
      const sx = full.width / shot.display.bounds.width
      const sy = full.height / shot.display.bounds.height
      const x = clamp(Math.round(rect.x * sx), 0, full.width - 1)
      const y = clamp(Math.round(rect.y * sy), 0, full.height - 1)
      const width = clamp(Math.round(rect.width * sx), 1, full.width - x)
      const height = clamp(Math.round(rect.height * sy), 1, full.height - y)
      img = img.crop({ x, y, width, height })
    }
    this.hooks.onCaptured(img)
  }

  cancel() {
    this.close()
  }

  /** Arayüz dondurulmuş görüntüyü çizdi: pencereyi şimdi göster (siyah ekran parlamasın). */
  ready() {
    const win = this.win
    if (!win || win.isDestroyed() || win.isVisible()) return
    win.show()
    win.focus()
  }

  private open(display: Display) {
    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      enableLargerThanScreen: true,
      roundedCorners: false,
      backgroundColor: '#000000',
      title: 'Ahtapot ekran görüntüsü',
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    })
    this.win = win
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setMenu(null)
    win.setBounds(display.bounds)
    win.once('ready-to-show', () => {
      win.setBounds(display.bounds)
      // Görüntü bir şekilde geç yüklenirse yine de aç.
      setTimeout(() => this.ready(), 1200)
    })
    win.on('blur', () => {
      // Başka bir pencereye geçilirse vazgeç.
      if (this.win === win) this.cancel()
    })
    win.on('closed', () => {
      if (this.win === win) this.reset()
    })
    void loadPage(win, 'capture.html')
  }

  private close() {
    const win = this.win
    this.win = null
    if (win && !win.isDestroyed()) win.destroy()
    this.reset()
  }

  private reset() {
    this.win = null
    this.shot = null
    this.busy = false
  }
}

/** Windows'taki pencereleri bu ekranın DIP koordinatlarına çevirir ve ekrana kırpar. */
function windowsOn(display: Display): CaptureWindow[] {
  const list = native.listWindows()
  if (!list.length) return []
  const phys = process.platform === 'win32' ? screen.dipToScreenRect(null, display.bounds) : display.bounds
  const sx = display.bounds.width / phys.width
  const sy = display.bounds.height / phys.height
  const out: CaptureWindow[] = []
  for (const w of list) {
    const x1 = Math.max(w.x, phys.x)
    const y1 = Math.max(w.y, phys.y)
    const x2 = Math.min(w.x + w.width, phys.x + phys.width)
    const y2 = Math.min(w.y + w.height, phys.y + phys.height)
    if (x2 - x1 < 20 || y2 - y1 < 20) continue
    out.push({
      x: Math.round((x1 - phys.x) * sx),
      y: Math.round((y1 - phys.y) * sy),
      width: Math.round((x2 - x1) * sx),
      height: Math.round((y2 - y1) * sy),
      title: w.title,
    })
  }
  return out
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v))
}
