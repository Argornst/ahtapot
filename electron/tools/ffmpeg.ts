// FFmpeg yöneticisi. FFmpeg uygulamayla birlikte DAĞITILMAZ: kullanıcı ilk kez bir video/ses
// aracı açtığında BtbN/FFmpeg-Builds'in Windows sürümü indirilir, SHA-256 ile doğrulanır ve
// %LOCALAPPDATA%\Ahtapot\tools\ffmpeg altına açılır. Ayrı bir program olarak çalıştırılır.
import { app, net } from 'electron'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import extract from 'extract-zip'
import type { FfmpegStatus } from '../../shared/tools'
import { Cancelled } from './util'

const BASE = 'https://github.com/BtbN/FFmpeg-Builds/releases/download'
/** Sabitlenmiş sürüm (önce bu denenir). */
const PINNED = {
  tag: 'autobuild-2026-11-27-12-42',
  file: 'ffmpeg-n9.0.2-982-g836df4e858-win64-gpl-shared-9.0.zip',
  sha256: '94687d75c4d653c99cc071022f11b3990f0eb50aff185d1f5983b02eb2947af9',
}
/** Sabit sürüm kaldırılmışsa aynı 9.0 serisinin güncel yapısı, yayındaki checksums.sha256 ile doğrulanır. */
const FALLBACK = { tag: 'latest', file: 'ffmpeg-n9.0-latest-win64-gpl-shared-9.0.zip' }

export const FFMPEG_SOURCE = {
  project: 'https://ffmpeg.org',
  builds: 'https://github.com/BtbN/FFmpeg-Builds',
  pinned: `${BASE}/${PINNED.tag}/${PINNED.file}`,
}

interface Installed {
  version: string
  url: string
  sha256: string
  installedAt: number
}

export class FfmpegManager {
  private downloading: number | undefined
  private error: string | undefined
  private installing: Promise<void> | null = null
  onChange: (s: FfmpegStatus) => void = () => {}

  /** Araçların kurulduğu kök klasör (gezici profile değil, yerel klasöre). */
  readonly root = path.join(process.env.LOCALAPPDATA ?? app.getPath('userData'), 'Ahtapot', 'tools', 'ffmpeg')

  private get override() {
    return process.env.AHTAPOT_FFMPEG_DIR || null
  }

  private get binDir() {
    return this.override ?? path.join(this.root, 'bin')
  }

  bin(name: 'ffmpeg' | 'ffprobe') {
    return path.join(this.binDir, process.platform === 'win32' ? `${name}.exe` : name)
  }

  installed() {
    return fs.existsSync(this.bin('ffmpeg')) && fs.existsSync(this.bin('ffprobe'))
  }

  private meta(): Installed | null {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.root, 'version.json'), 'utf8'))
    } catch {
      return null
    }
  }

  status(): FfmpegStatus {
    return {
      installed: this.installed(),
      version: this.override ? 'test' : this.meta()?.version,
      downloading: this.downloading,
      error: this.error,
    }
  }

  private emit() {
    this.onChange(this.status())
  }

  remove() {
    if (this.override || this.installing) return
    fs.rmSync(this.root, { recursive: true, force: true })
    this.emit()
  }

  install(): Promise<void> {
    if (this.installed()) return Promise.resolve()
    if (process.platform !== 'win32' && !this.override) return Promise.reject(new Error('FFmpeg indirme yalnızca Windows için'))
    this.installing ??= this.doInstall().finally(() => {
      this.installing = null
      this.downloading = undefined
      this.emit()
    })
    return this.installing
  }

  private async doInstall() {
    this.error = undefined
    this.downloading = 0
    this.emit()
    const tmp = path.join(this.root, '..', `ffmpeg-indirme-${Date.now()}`)
    fs.mkdirSync(tmp, { recursive: true })
    try {
      let url = `${BASE}/${PINNED.tag}/${PINNED.file}`
      let expected = PINNED.sha256
      let version = PINNED.file.replace(/^ffmpeg-|-win64.*$/g, '')
      let res = await net.fetch(url)
      if (res.status === 404) {
        const sums = await net.fetch(`${BASE}/${FALLBACK.tag}/checksums.sha256`)
        if (!sums.ok) throw new Error(`Doğrulama listesi indirilemedi (HTTP ${sums.status})`)
        const line = (await sums.text()).split('\n').find((l) => l.trim().endsWith(FALLBACK.file))
        if (!line) throw new Error('Doğrulama listesinde FFmpeg dosyası bulunamadı')
        expected = line.trim().split(/\s+/)[0].toLowerCase()
        url = `${BASE}/${FALLBACK.tag}/${FALLBACK.file}`
        version = 'n9.0 (güncel)'
        res = await net.fetch(url)
      }
      if (!res.ok || !res.body) throw new Error(`İndirme başarısız (HTTP ${res.status})`)
      const total = Number(res.headers.get('content-length')) || 90_000_000
      const zip = path.join(tmp, 'ffmpeg.zip')
      const out = fs.createWriteStream(zip)
      const hash = crypto.createHash('sha256')
      let got = 0
      let last = 0
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        got += value.length
        if (!out.write(value)) await new Promise((r) => out.once('drain', r))
        if (got - last > 1_000_000) {
          last = got
          this.downloading = Math.min(0.97, got / total)
          this.emit()
        }
      }
      await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
      const digest = hash.digest('hex')
      if (digest !== expected) throw new Error('İndirilen dosya doğrulanamadı (SHA-256 uyuşmuyor). Tekrar dene.')
      this.downloading = 0.98
      this.emit()
      const dir = path.join(tmp, 'x')
      await extract(zip, { dir })
      const top = fs.readdirSync(dir).map((d) => path.join(dir, d)).find((d) => fs.existsSync(path.join(d, 'bin', 'ffmpeg.exe')))
      if (!top) throw new Error('Arşivde ffmpeg.exe bulunamadı')
      fs.rmSync(this.root, { recursive: true, force: true })
      fs.mkdirSync(this.root, { recursive: true })
      fs.renameSync(path.join(top, 'bin'), path.join(this.root, 'bin'))
      if (fs.existsSync(path.join(top, 'LICENSE.txt'))) fs.copyFileSync(path.join(top, 'LICENSE.txt'), path.join(this.root, 'LICENSE.txt'))
      const meta: Installed = { version, url, sha256: digest, installedAt: Date.now() }
      fs.writeFileSync(path.join(this.root, 'version.json'), JSON.stringify(meta, null, 2))
      fs.writeFileSync(
        path.join(this.root, 'KAYNAK.txt'),
        `Bu klasördeki FFmpeg, Ahtapot tarafından şu adresten indirildi:\n${url}\nSHA-256: ${digest}\n\n` +
          `FFmpeg GPL sürüm 3 (ve sonrası) lisansıyla dağıtılır; ayrıntı LICENSE.txt dosyasında.\n` +
          `Kaynak kod: https://github.com/FFmpeg/FFmpeg ve yapı betikleri: https://github.com/BtbN/FFmpeg-Builds\n`,
      )
    } catch (e) {
      this.error = (e as Error).message
      throw e
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }

  private env() {
    if (process.platform === 'win32') return process.env
    const lib = path.join(this.binDir, '..', 'lib')
    return fs.existsSync(lib) ? { ...process.env, LD_LIBRARY_PATH: lib } : process.env
  }

  /** Süre (saniye) ve akış bilgisi */
  async probe(file: string): Promise<{ duration: number; video: boolean; audio: boolean; width?: number; height?: number }> {
    const out = await this.capture(this.bin('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file])
    const j = JSON.parse(out) as { format?: { duration?: string }; streams?: { codec_type: string; width?: number; height?: number }[] }
    const v = j.streams?.find((s) => s.codec_type === 'video')
    return {
      duration: Number(j.format?.duration) || 0,
      video: !!v,
      audio: !!j.streams?.some((s) => s.codec_type === 'audio'),
      width: v?.width,
      height: v?.height,
    }
  }

  /** Dosya etiketleri (format düzeyi) */
  async tags(file: string): Promise<Record<string, string>> {
    const out = await this.capture(this.bin('ffprobe'), ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', file])
    return (JSON.parse(out) as { format?: { tags?: Record<string, string> } }).format?.tags ?? {}
  }

  private capture(bin: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const p = spawn(bin, args, { windowsHide: true, env: this.env() })
      let out = ''
      let err = ''
      p.stdout.on('data', (d) => (out += d))
      p.stderr.on('data', (d) => (err += d))
      p.on('error', reject)
      p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(err.trim().split('\n').pop() || `ffprobe ${code}`))))
    })
  }

  /** ffmpeg çalıştırır; duration verilirse 0–1 ilerleme bildirir. */
  run(args: string[], opts: { signal: AbortSignal; duration?: number; onProgress?(p: number): void }): Promise<void> {
    return new Promise((resolve, reject) => {
      if (opts.signal.aborted) return reject(new Cancelled())
      const p = spawn(this.bin('ffmpeg'), ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...args], {
        windowsHide: true,
        env: this.env(),
      })
      let err = ''
      let buf = ''
      const abort = () => p.kill()
      opts.signal.addEventListener('abort', abort)
      p.stdout.on('data', (d: Buffer) => {
        buf += d.toString()
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const l of lines) {
          const m = l.match(/^out_time_us=(\d+)/)
          if (m && opts.duration && opts.onProgress) opts.onProgress(Math.min(1, Number(m[1]) / 1e6 / opts.duration))
        }
      })
      p.stderr.on('data', (d) => {
        err += d
        if (err.length > 20000) err = err.slice(-10000)
      })
      p.on('error', (e) => reject(e))
      p.on('close', (code) => {
        opts.signal.removeEventListener('abort', abort)
        if (opts.signal.aborted) return reject(new Cancelled())
        if (code === 0) return resolve()
        const msg = err
          .trim()
          .split('\n')
          .filter((l) => !/^\s*(Stream|Input|Output|Metadata|Duration|encoder|major_brand|compatible|minor_version|handler_name|vendor_id|creation_time)/i.test(l))
          .slice(-2)
          .join(' ')
        reject(new Error(msg || `FFmpeg hata kodu ${code}`))
      })
    })
  }
}
