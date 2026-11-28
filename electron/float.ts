// Yüzen pencereler: bir görseli ya da videoyu her zaman üstte duran küçük bir pencerede gösterir
// (örneğin bir tasarıma bakarak çalışırken ya da bir videoyu izlerken).
import { BrowserWindow, nativeImage, screen } from 'electron'
import { loadPage, preloadPath } from './pages'

const open = new Set<BrowserWindow>()

export function openFloat(token: string, kind: 'image' | 'video', file: string, index = 0) {
  let w = 480
  let h = 300
  if (kind === 'image') {
    const size = nativeImage.createFromPath(file).getSize()
    if (size.width && size.height) {
      const s = Math.min(1, 520 / Math.max(size.width, size.height))
      w = Math.max(140, Math.round(size.width * s))
      h = Math.max(100, Math.round(size.height * s))
    }
  } else {
    h = 270
  }
  const p = screen.getCursorScreenPoint()
  const area = screen.getDisplayNearestPoint(p).workArea
  const x = Math.min(Math.max(p.x - w / 2 + index * 28, area.x), area.x + area.width - w)
  const y = Math.min(Math.max(p.y - h / 2 + index * 28, area.y), area.y + area.height - h)
  const win = new BrowserWindow({
    x: Math.round(x),
    y: Math.round(y),
    width: w,
    height: h,
    minWidth: 120,
    minHeight: 80,
    frame: false,
    alwaysOnTop: true,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: false,
    backgroundColor: '#11131a',
    title: file.split(/[\\/]/).pop() ?? 'Yüzen pencere',
    webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  })
  if (kind === 'image') win.setAspectRatio(w / h)
  win.setAlwaysOnTop(true, 'floating')
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  void loadPage(win, 'float.html', `${kind}:${token}`)
  open.add(win)
  win.on('closed', () => open.delete(win))
}
