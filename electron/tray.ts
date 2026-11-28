import { app, Menu, Tray, nativeImage, type MenuItemConstructorOptions } from 'electron'
import path from 'node:path'
import { getSettings, updateSettings } from './settings'

export interface TrayActions {
  capture(): void
  showLine(): void
  openApp(): void
}

export function assetPath(name: string) {
  return path.join(app.getAppPath(), 'assets', name)
}

/** Tepsi simgesi: tıklayınca ana pencere, sağ tıkta kısa bir menü. Ayarların hepsi ana pencerede. */
export class TrayMenu {
  private tray: Tray | null = null

  constructor(private actions: TrayActions) {}

  create() {
    const icon = nativeImage.createFromPath(assetPath(process.platform === 'win32' ? 'tray.ico' : 'tray.png'))
    this.tray = new Tray(icon)
    this.tray.setToolTip('Ahtapot')
    this.tray.on('click', () => this.actions.openApp())
    this.refresh()
  }

  refresh() {
    if (!this.tray) return
    const s = getSettings()
    const a = this.actions
    const template: MenuItemConstructorOptions[] = [
      { label: 'Ekran görüntüsü al', accelerator: s.captureShortcut || undefined, registerAccelerator: false, click: () => a.capture() },
      { label: 'İpi göster', accelerator: s.shortcut || undefined, registerAccelerator: false, click: () => a.showLine() },
      { type: 'separator' },
      { label: 'Ahtapot’u aç', click: () => a.openApp() },
      { label: 'Duraklat', type: 'checkbox', checked: s.paused, click: () => updateSettings({ paused: !getSettings().paused }) },
      { type: 'separator' },
      { label: 'Çık', click: () => app.quit() },
    ]
    this.tray.setContextMenu(Menu.buildFromTemplate(template))
    this.tray.setToolTip(s.paused ? 'Ahtapot (duraklatıldı)' : 'Ahtapot')
  }
}
