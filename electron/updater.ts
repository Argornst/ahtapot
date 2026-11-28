// Otomatik güncelleme: GitHub Releases'taki yeni sürümü indirir, uygulama kapanırken kurar.
// Güncelleme kaynağı electron-builder'ın "publish" ayarıyla kurulumun içine yazılır
// (resources/app-update.yml). O dosya yoksa güncelleme kapalıdır.
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'

export class Updater {
  private status: UpdateStatus = { configured: false, state: 'idle' }
  private timer: NodeJS.Timeout | null = null
  onChange: (s: UpdateStatus) => void = () => {}

  constructor(portable: boolean) {
    const configured = app.isPackaged && !portable && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))
    this.status = { configured, state: 'idle' }
    if (!configured) return
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.logger = null
    autoUpdater.on('checking-for-update', () => this.set({ state: 'checking', error: undefined }))
    autoUpdater.on('update-available', (info) => this.set({ state: 'downloading', version: info.version, progress: 0 }))
    autoUpdater.on('update-not-available', () => this.set({ state: 'none', lastCheck: Date.now() }))
    autoUpdater.on('download-progress', (p) => this.set({ state: 'downloading', progress: p.percent / 100 }))
    autoUpdater.on('update-downloaded', (info) => this.set({ state: 'ready', version: info.version, lastCheck: Date.now() }))
    autoUpdater.on('error', (err) => this.set({ state: 'error', error: friendly(err), lastCheck: Date.now() }))
  }

  get() {
    return this.status
  }

  private set(patch: Partial<UpdateStatus>) {
    this.status = { ...this.status, ...patch }
    this.onChange(this.status)
  }

  /** Açılıştan kısa süre sonra ve 6 saatte bir kontrol eder. */
  start(enabled: () => boolean) {
    if (!this.status.configured) return
    const tick = () => enabled() && this.check()
    setTimeout(tick, 15_000)
    this.timer = setInterval(tick, 6 * 60 * 60 * 1000)
  }

  check() {
    if (!this.status.configured || this.status.state === 'checking' || this.status.state === 'downloading') return
    autoUpdater.checkForUpdates().catch((err) => this.set({ state: 'error', error: friendly(err) }))
  }

  /** İndirilen güncellemeyi hemen kur ve yeniden başlat. */
  install() {
    if (this.status.state === 'ready') autoUpdater.quitAndInstall(true, true)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
  }
}

function friendly(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err)
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::/i.test(msg)) return 'İnternete bağlanılamadı'
  if (/404/.test(msg)) return 'Yayın bulunamadı'
  return msg.split('\n')[0].slice(0, 160)
}
