import type { BrowserWindow } from 'electron'
import path from 'node:path'

export type PageFile = 'index.html' | 'capture.html' | 'editor.html' | 'app.html' | 'wheel.html' | 'float.html' | 'pdfedit.html'

/**
 * Arayüz sayfasını yükler: geliştirmede Vite sunucusundan, paketlenmiş uygulamada dist'ten.
 * hash verilirse (#capture gibi) sayfaya iletilir.
 */
export function loadPage(win: BrowserWindow, page: PageFile, hash?: string) {
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    const url = new URL(page, devUrl)
    if (hash) url.hash = hash
    return win.loadURL(url.toString())
  }
  return win.loadFile(path.join(__dirname, '../dist', page), hash ? { hash } : undefined)
}

export const preloadPath = () => path.join(__dirname, 'preload.js')
