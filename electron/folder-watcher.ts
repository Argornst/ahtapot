import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'])
const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.mkv', '.avi'])

export function mediaKind(file: string): 'image' | 'video' | null {
  const ext = path.extname(file).toLowerCase()
  if (IMAGE_EXT.has(ext)) return 'image'
  if (VIDEO_EXT.has(ext)) return 'video'
  return null
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Klasörlerde yeni oluşan görsel/video dosyalarını izler.
 * Dosya yazımı bitene kadar (boyutu sabitlenene kadar) bekler, sonra 'file' olayı yayar.
 */
export class FolderWatcher extends EventEmitter {
  private watchers = new Map<string, fs.FSWatcher>()
  private wanted = new Set<string>()
  private pending = new Map<string, NodeJS.Timeout>()
  private busy = new Set<string>()
  private retryTimer: NodeJS.Timeout | null = null

  setFolders(folders: string[]) {
    const next = new Set(folders.map((f) => path.resolve(f)))
    for (const [dir, w] of this.watchers) {
      if (!next.has(dir)) {
        w.close()
        this.watchers.delete(dir)
      }
    }
    this.wanted = next
    this.ensure()
    // Klasör henüz yoksa (ör. hiç ekran kaydı alınmamışsa) arada bir tekrar dene.
    if (!this.retryTimer) this.retryTimer = setInterval(() => this.ensure(), 15000)
  }

  stop() {
    for (const w of this.watchers.values()) w.close()
    this.watchers.clear()
    if (this.retryTimer) clearInterval(this.retryTimer)
    this.retryTimer = null
  }

  private ensure() {
    for (const dir of this.wanted) {
      if (this.watchers.has(dir)) continue
      if (!fs.existsSync(dir)) continue
      try {
        const w = fs.watch(dir, { persistent: false }, (_event, filename) => {
          if (!filename) return
          const full = path.join(dir, filename.toString())
          if (mediaKind(full)) this.schedule(full)
        })
        w.on('error', () => {
          w.close()
          this.watchers.delete(dir)
        })
        this.watchers.set(dir, w)
      } catch (err) {
        console.warn('Klasör izlenemedi', dir, err)
      }
    }
  }

  private schedule(file: string) {
    const prev = this.pending.get(file)
    if (prev) clearTimeout(prev)
    this.pending.set(
      file,
      setTimeout(() => {
        this.pending.delete(file)
        void this.waitUntilStable(file)
      }, 400),
    )
  }

  private async waitUntilStable(file: string) {
    if (this.busy.has(file)) return
    this.busy.add(file)
    try {
      const kind = mediaKind(file)
      if (!kind) return
      const maxTries = kind === 'video' ? 180 : 40
      let last = -1
      for (let i = 0; i < maxTries; i++) {
        let st: fs.Stats
        try {
          st = fs.statSync(file)
        } catch {
          return // dosya silindi ya da taşındı
        }
        if (!st.isFile()) return
        // Eski bir dosyanın adı değiştirildiyse ipe asma; yalnızca yeni oluşanlar.
        const born = st.birthtimeMs > 0 ? st.birthtimeMs : st.ctimeMs
        if (i === 0 && Date.now() - born > 2 * 60 * 1000) return
        if (st.size > 0 && st.size === last) {
          this.emit('file', file, kind)
          return
        }
        last = st.size
        await sleep(400)
      }
    } finally {
      this.busy.delete(file)
    }
  }
}
