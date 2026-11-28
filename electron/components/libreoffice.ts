// LibreOffice yöneticisi. Office belgelerini birebir PDF'e (ve başka Office biçimlerine) çevirmek için kullanılır.
//
// Bilgisayarda kurulu bir LibreOffice varsa o kullanılır. Yoksa istenince The Document Foundation'ın resmî
// Windows MSI paketi indirilir, SHA-256 (resmî sunucudaki özet) ve Authenticode imzası (The Document Foundation)
// doğrulanır, sonra yönetici izni istemeden "yönetici kurulumu" (msiexec /a) ile
// %LOCALAPPDATA%\Ahtapot\tools\libreoffice altına açılır. Sistemde bir şey değiştirilmez.
import { app, net } from 'electron'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ComponentStatus } from '../../shared/components'
import { Cancelled } from '../tools/util'

const BASE = 'https://download.documentfoundation.org/libreoffice/stable/'
/** Sürüm listesi okunamazsa denenecek sürüm */
const KNOWN_VERSION = '26.8.0'

interface Installed {
  version: string
  url: string
  sha256: string
  /** program klasörünü içeren dizin (root'a göre) */
  dir: string
  installedAt: number
}

export function run(cmd: string, args: string[], opts: { signal?: AbortSignal; timeout?: number } = {}): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new Cancelled())
    const p = spawn(cmd, args, { windowsHide: true })
    let out = ''
    let err = ''
    p.stdout?.on('data', (d) => (out += d))
    p.stderr?.on('data', (d) => (err += d))
    const kill = () => p.kill()
    opts.signal?.addEventListener('abort', kill)
    const timer = opts.timeout ? setTimeout(kill, opts.timeout) : null
    p.on('error', reject)
    p.on('close', (code) => {
      opts.signal?.removeEventListener('abort', kill)
      if (timer) clearTimeout(timer)
      if (opts.signal?.aborted) return reject(new Cancelled())
      resolve({ code: code ?? -1, out, err })
    })
  })
}

/** PowerShell betiği; tırnak sorunları olmasın diye UTF-16 base64 olarak verilir. */
export const ps = (script: string, timeout = 120_000) =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { timeout })

export const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`

/** Office biçimleri için LibreOffice dışa aktarma süzgeçleri */
const FILTER: Record<string, string> = {
  pdf: 'pdf',
  docx: 'docx:MS Word 2007 XML',
  odt: 'odt',
  rtf: 'rtf',
  txt: 'txt:Text (encoded):UTF8',
  html: 'html',
  xlsx: 'xlsx:Calc MS Excel 2007 XML',
  ods: 'ods',
  csv: 'csv:Text - txt - csv (StarCalc):44,34,76,1',
  pptx: 'pptx:Impress MS PowerPoint 2007 XML',
  odp: 'odp',
}

export class LibreOfficeManager {
  private busy = false
  private progress: number | undefined
  private phase: string | undefined
  private error: string | undefined
  private installing: Promise<void> | null = null
  /** Aynı anda tek dönüştürme (LibreOffice aynı profili paylaşamaz) */
  private queue: Promise<unknown> = Promise.resolve()
  onChange: () => void = () => {}

  readonly root = path.join(process.env.LOCALAPPDATA ?? app.getPath('userData'), 'Ahtapot', 'tools', 'libreoffice')

  private meta(): Installed | null {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.root, 'version.json'), 'utf8'))
    } catch {
      return null
    }
  }

  /** Ahtapot'un indirdiği kopya */
  private ownBin(): string | null {
    const m = this.meta()
    if (!m) return null
    for (const name of ['soffice.com', 'soffice.exe']) {
      const p = path.join(this.root, m.dir, 'program', name)
      if (fs.existsSync(p)) return p
    }
    return null
  }

  /** Bilgisayarda kurulu LibreOffice */
  private systemBin(): string | null {
    const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432].filter(Boolean) as string[]
    for (const r of roots) {
      for (const name of ['soffice.com', 'soffice.exe']) {
        const p = path.join(r, 'LibreOffice', 'program', name)
        if (fs.existsSync(p)) return p
      }
    }
    if (process.platform !== 'win32') {
      for (const p of ['/usr/bin/soffice', '/usr/lib/libreoffice/program/soffice', '/opt/libreoffice/program/soffice']) if (fs.existsSync(p)) return p
    }
    return null
  }

  bin(): string | null {
    const o = process.env.AHTAPOT_SOFFICE
    if (o) return fs.existsSync(o) ? o : null
    return this.ownBin() ?? this.systemBin()
  }

  installed() {
    return !!this.bin()
  }

  status(): ComponentStatus {
    const own = this.ownBin()
    const sys = !own && !process.env.AHTAPOT_SOFFICE ? this.systemBin() : null
    return {
      id: 'libreoffice',
      installed: !!(process.env.AHTAPOT_SOFFICE ? this.bin() : own || sys),
      system: !!sys,
      version: own ? this.meta()?.version : sys ? 'bilgisayarda kurulu' : undefined,
      busy: this.busy,
      progress: this.progress,
      phase: this.phase,
      error: this.error,
      supported: process.platform === 'win32' || !!this.bin(),
      removable: !!own,
    }
  }

  private set(p: { progress?: number; phase?: string }) {
    this.progress = p.progress
    this.phase = p.phase
    this.onChange()
  }

  remove() {
    if (this.installing) return
    fs.rmSync(this.root, { recursive: true, force: true })
    this.onChange()
  }

  install(): Promise<void> {
    if (this.installed()) return Promise.resolve()
    if (process.platform !== 'win32') return Promise.reject(new Error('LibreOffice indirme yalnızca Windows için'))
    this.installing ??= this.doInstall().finally(() => {
      this.installing = null
      this.busy = false
      this.progress = undefined
      this.phase = undefined
      this.onChange()
    })
    return this.installing
  }

  /** Güncel kararlı sürüm (resmî indirme sunucusundaki klasör adlarından) */
  private async latestVersion(): Promise<string> {
    try {
      const res = await net.fetch(BASE)
      if (res.ok) {
        const html = await res.text()
        const versions = [...html.matchAll(/href="(\d+)\.(\d+)\.(\d+)\/"/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
        versions.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])
        if (versions[0]) return versions[0].join('.')
      }
    } catch {
      /* bilinen sürüme düş */
    }
    return KNOWN_VERSION
  }

  private async doInstall() {
    this.busy = true
    this.error = undefined
    this.set({ progress: 0, phase: 'Sürüm denetleniyor' })
    const tmp = path.join(this.root, '..', `libreoffice-indirme-${Date.now()}`)
    fs.mkdirSync(tmp, { recursive: true })
    try {
      const version = await this.latestVersion()
      const file = `LibreOffice_${version}_Win_x86-64.msi`
      const url = `${BASE}${version}/win/x86_64/${file}`

      // Resmî sunucudaki SHA-256 özeti (MirrorBrain ".sha256" eki)
      let expected: string | null = null
      try {
        const r = await net.fetch(`${url}.sha256`)
        if (r.ok) expected = (await r.text()).match(/\b[a-f0-9]{64}\b/i)?.[0].toLowerCase() ?? null
      } catch {
        /* imza denetimi yine yapılır */
      }

      const res = await net.fetch(url)
      if (!res.ok || !res.body) throw new Error(`İndirme başarısız (HTTP ${res.status})`)
      const total = Number(res.headers.get('content-length')) || 360_000_000
      const msi = path.join(tmp, file)
      const out = fs.createWriteStream(msi)
      const hash = crypto.createHash('sha256')
      let got = 0
      let last = 0
      const reader = res.body.getReader()
      this.set({ progress: 0, phase: 'İndiriliyor' })
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        got += value.length
        if (!out.write(value)) await new Promise((r) => out.once('drain', r))
        if (got - last > 2_000_000) {
          last = got
          this.set({ progress: Math.min(0.95, (got / total) * 0.95), phase: 'İndiriliyor' })
        }
      }
      await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))
      const digest = hash.digest('hex')

      this.set({ progress: 0.95, phase: 'Doğrulanıyor' })
      if (expected && digest !== expected) throw new Error('İndirilen dosya doğrulanamadı (SHA-256 uyuşmuyor). Tekrar dene.')
      const sig = await ps(`$s = Get-AuthenticodeSignature -LiteralPath ${psQuote(msi)}; "$($s.Status)|$($s.SignerCertificate.Subject)"`)
      const [state, subject = ''] = sig.out.trim().split('|')
      if (state !== 'Valid' || !/The Document Foundation/i.test(subject)) throw new Error('İndirilen paketin imzası doğrulanamadı; kurulum durduruldu.')

      this.set({ progress: 0.97, phase: 'Açılıyor (birkaç dakika sürebilir)' })
      const target = path.join(tmp, 'x')
      fs.mkdirSync(target, { recursive: true })
      const r = await ps(
        `$p = Start-Process -FilePath msiexec.exe -ArgumentList @('/a', ${psQuote(`"${msi}"`)}, '/qn', ${psQuote(`TARGETDIR="${target}"`)}) -Wait -PassThru -WindowStyle Hidden; $p.ExitCode`,
        30 * 60_000,
      )
      const exit = Number(r.out.trim().split(/\s+/).pop())
      if (exit !== 0 && exit !== 3010) throw new Error(`Paket açılamadı (msiexec ${Number.isFinite(exit) ? exit : r.err.trim() || 'hata'})`)
      const programParent = findProgramDir(target)
      if (!programParent) throw new Error('Pakette soffice.exe bulunamadı')

      fs.rmSync(this.root, { recursive: true, force: true })
      fs.mkdirSync(this.root, { recursive: true })
      const dirName = 'LibreOffice'
      fs.renameSync(programParent, path.join(this.root, dirName))
      const meta: Installed = { version, url, sha256: digest, dir: dirName, installedAt: Date.now() }
      fs.writeFileSync(path.join(this.root, 'version.json'), JSON.stringify(meta, null, 2))
      fs.writeFileSync(
        path.join(this.root, 'KAYNAK.txt'),
        `Bu klasördeki LibreOffice ${version}, Ahtapot tarafından şu adresten indirildi:\n${url}\nSHA-256: ${digest}\n\n` +
          `LibreOffice, The Document Foundation'ın ücretsiz ve açık kaynaklı ofis paketidir; Mozilla Public License 2.0 ile dağıtılır.\n` +
          `Lisans: ${dirName}\\LICENSE.html · Kaynak kod: https://www.libreoffice.org/download/source-code/\n`,
      )
    } catch (e) {
      this.error = (e as Error).message
      throw e
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }

  /**
   * Belgeyi LibreOffice ile dönüştürür; çıktının geçici yolunu döndürür (çağıran taşır).
   * Kullanıcının kendi LibreOffice'iyle çakışmasın diye ayrı bir profil kullanılır.
   */
  convert(input: string, format: string, signal: AbortSignal): Promise<string> {
    const job = this.queue.then(() => this.convertNow(input, format, signal))
    this.queue = job.catch(() => {})
    return job
  }

  private async convertNow(input: string, format: string, signal: AbortSignal): Promise<string> {
    const bin = this.bin()
    if (!bin) throw new Error('Bu işlem için LibreOffice gerekli: Ayarlar → Bileşenler’den tek tıkla yükleyebilirsin.')
    const filter = FILTER[format]
    if (!filter) throw new Error(`LibreOffice ${format.toUpperCase()} biçimine çeviremiyor`)
    const profile = path.join(app.getPath('userData'), 'libreoffice-profil')
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ahtapot-lo-'))
    const args = [
      '--headless',
      '--norestore',
      '--nologo',
      '--nodefault',
      '--nolockcheck',
      '--nofirststartwizard',
      `-env:UserInstallation=${pathToFileURL(profile).href}`,
      '--convert-to',
      filter,
      '--outdir',
      outDir,
      input,
    ]
    const r = await run(bin, args, { signal, timeout: 10 * 60_000 })
    const want = `${path.basename(input, path.extname(input))}.${format}`
    const files = fs.existsSync(outDir) ? fs.readdirSync(outDir) : []
    const hit = files.find((f) => f.toLowerCase() === want.toLowerCase()) ?? files.find((f) => f.toLowerCase().endsWith(`.${format}`))
    if (!hit) {
      fs.rmSync(outDir, { recursive: true, force: true })
      const msg = (r.err || r.out).trim().split('\n').filter(Boolean).pop()
      throw new Error(`LibreOffice dosyayı dönüştüremedi${msg ? `: ${msg}` : ''}`)
    }
    return path.join(outDir, hit)
  }
}

/** Yönetici kurulumu klasöründe "program\soffice.exe"yi içeren klasörü bulur. */
function findProgramDir(root: string, depth = 0): string | null {
  if (depth > 4 || !fs.existsSync(root)) return null
  if (fs.existsSync(path.join(root, 'program', 'soffice.exe'))) return root
  for (const d of fs.readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    const hit = findProgramDir(path.join(root, d.name), depth + 1)
    if (hit) return hit
  }
  return null
}
