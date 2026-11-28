// Dosya araçlarının ana süreç tarafı: dosya kaydı, iş kuyruğu, ilerleme ve çıktılar.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileKind, TOOLS, type ToolJob, type ToolProgress, type FileKind, type ToolOptions } from '../../shared/tools'
import * as archive from './archive'
import { FfmpegManager } from './ffmpeg'
import { LibreOfficeManager } from '../components/libreoffice'
import * as office from './office'
import * as image from './image'
import * as media from './media'
const mediaRun = media.run
import * as pdf from './pdf'
import * as subtitle from './subtitle'
import { Cancelled, type RunContext } from './util'

export interface ToolFile {
  token: string
  path: string
  name: string
  kind: FileKind
  size: number
  isDir: boolean
}

export class ToolRunner {
  readonly ffmpeg = new FfmpegManager()
  readonly office = new LibreOfficeManager()
  private files = new Map<string, string>()
  private dirs = new Set<string>()
  private jobs = new Map<string, AbortController>()
  onProgress: (p: ToolProgress) => void = () => {}

  constructor(private outDir: () => string | null) {}

  /** Kullanıcının seçtiği dosyaları kaydeder; arayüz yalnızca bunlara erişebilir. */
  register(paths: string[]): ToolFile[] {
    const out: ToolFile[] = []
    for (const p of paths) {
      let st: fs.Stats
      try {
        st = fs.statSync(p)
      } catch {
        continue
      }
      const abs = path.resolve(p)
      let token = [...this.files].find(([, v]) => v === abs)?.[0]
      if (!token) {
        token = crypto.randomUUID()
        this.files.set(token, abs)
      }
      out.push({ token, path: abs, name: path.basename(abs), kind: st.isDirectory() ? 'other' : fileKind(abs), size: st.size, isDir: st.isDirectory() })
    }
    return out
  }

  pathOf(token: string) {
    return this.files.get(token) ?? null
  }

  isRegistered(p: string) {
    return [...this.files.values()].includes(path.resolve(p))
  }

  /** Arayüz tarafında üretilen çıktılar için klasör açar (pdf.js ile sayfa görselleri). */
  makeOutDir(token: string, name: string): string | null {
    const input = this.pathOf(token)
    if (!input) return null
    const base = this.outDir() ?? path.dirname(input)
    let dir = path.join(base, name.replace(/[\\/:*?"<>|]/g, '_'))
    for (let i = 2; fs.existsSync(dir); i++) dir = path.join(base, `${name} ${i}`)
    fs.mkdirSync(dir, { recursive: true })
    this.dirs.add(dir)
    return dir
  }

  /** Arayüzde üretilen tek bir çıktıyı girdinin yanına (ya da çıktı klasörüne) yazar. */
  writeBeside(token: string, name: string, bytes: Uint8Array): string | null {
    const input = this.pathOf(token)
    if (!input) return null
    const dir = this.outDir() ?? path.dirname(input)
    fs.mkdirSync(dir, { recursive: true })
    const clean = path.basename(name).replace(/[\\/:*?"<>|]/g, '_')
    const ext = path.extname(clean)
    let file = path.join(dir, clean)
    for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${path.basename(clean, ext)} ${i}${ext}`)
    fs.writeFileSync(file, bytes)
    return file
  }

  writeInto(dir: string, name: string, bytes: Uint8Array): string | null {
    if (!this.dirs.has(dir)) return null
    const file = path.join(dir, path.basename(name).replace(/[\\/:*?"<>|]/g, '_'))
    fs.writeFileSync(file, bytes)
    return file
  }

  private ctx(jobId: string, ctl: AbortController, total: number, offset = 0): RunContext {
    let lastSent = 0
    return {
      outDir: this.outDir(),
      signal: ctl.signal,
      progress: (p, file) => {
        const now = Date.now()
        if (p < 1 && now - lastSent < 120) return
        lastSent = now
        this.onProgress({ jobId, progress: (offset + p) / total, file, status: 'running' })
      },
    }
  }

  cancel(jobId: string) {
    this.jobs.get(jobId)?.abort()
  }

  /** Arayüzün çizdiği sayfalardan PDF kurar (güçlü sıkıştırma). */
  async pdfFromRendered(token: string, pages: { jpeg: Uint8Array; width: number; height: number }[]) {
    const input = this.pathOf(token)
    if (!input) throw new Error('Dosya bulunamadı')
    const notes: string[] = []
    const ctl = new AbortController()
    const out = await pdf.fromRendered(input, pages, this.ctx('render', ctl, 1), notes)
    return { output: out, notes }
  }

  async run(jobId: string, job: ToolJob): Promise<void> {
    const def = TOOLS.find((t) => t.id === job.tool)
    const files = job.files.filter((f) => this.isRegistered(f))
    if (!def || !files.length) {
      this.onProgress({ jobId, progress: 0, status: 'error', error: 'Dosya seçilmedi' })
      return
    }
    const ctl = new AbortController()
    this.jobs.set(jobId, ctl)
    const notes: string[] = []
    const ctx = this.ctx(jobId, ctl, 1)
    this.onProgress({ jobId, progress: 0, status: 'running', file: files[0] })
    const bytesIn = files.reduce((n, f) => n + (fs.statSync(f).isFile() ? fs.statSync(f).size : 0), 0)
    try {
      const outputs = await this.dispatch(job.tool, files, job.options, ctx, notes)
      const bytesOut = outputs.reduce((n, f) => n + (fs.existsSync(f) && fs.statSync(f).isFile() ? fs.statSync(f).size : 0), 0)
      this.onProgress({ jobId, progress: 1, status: 'done', outputs, notes, bytesIn, bytesOut })
    } catch (e) {
      if (e instanceof Cancelled || ctl.signal.aborted) this.onProgress({ jobId, progress: 0, status: 'cancelled' })
      else this.onProgress({ jobId, progress: 0, status: 'error', error: (e as Error).message, notes })
    } finally {
      this.jobs.delete(jobId)
    }
  }

  /** Bilgileri düzenle: dosya türüne göre doğru motor */
  private async writeMeta(files: string[], o: ToolOptions, ctx: RunContext, notes: string[]) {
    const outs: string[] = []
    const of = (k: FileKind) => files.filter((f) => fileKind(f) === k)
    if (of('image').length) outs.push(...(await image.writeMeta(of('image'), o, ctx)))
    if (of('pdf').length) outs.push(...(await pdf.writeMeta(of('pdf'), o, ctx)))
    const media = [...of('video'), ...of('audio')]
    if (media.length) outs.push(...(await mediaRun(this.ffmpeg, 'meta-edit', media, o, ctx, notes)))
    return outs
  }

  /** Bir dosyanın mevcut bilgileri */
  async readMeta(file: string) {
    if (!this.isRegistered(file)) return {}
    const k = fileKind(file)
    try {
      if (k === 'image') return await image.readMeta(file)
      if (k === 'pdf') return await pdf.readMeta(file)
      if (k === 'video' || k === 'audio') return await media.readMeta(this.ffmpeg, file)
    } catch {
      /* okunamadı: boş göster */
    }
    return {}
  }

  private dispatch(tool: ToolJob['tool'], files: string[], o: ToolOptions, ctx: RunContext, notes: string[]): Promise<string[]> {
    switch (tool) {
      case 'img-convert':
        return image.convert(files, o, ctx)
      case 'img-resize':
        return image.resize(files, o, ctx)
      case 'img-compress':
        return image.compress(files, o, ctx, notes)
      case 'img-rotate':
        return image.rotate(files, o, ctx)
      case 'img-strip':
        return image.strip(files, o, ctx)
      case 'img-frame':
        return image.frame(files, o, ctx)
      case 'img-adjust':
        return image.adjust(files, o, ctx)
      case 'meta-edit':
        return this.writeMeta(files, o, ctx, notes)
      case 'sub-convert':
        return subtitle.convert(files, o, ctx)
      case 'pdf-organize':
        return pdf.organize(files, o, ctx)
      case 'img-collage':
        return image.collage(files, o, ctx)
      case 'img-to-pdf':
        return pdf.fromImages(files, o, ctx)
      case 'pdf-merge':
        return pdf.merge(files, o, ctx)
      case 'pdf-split':
        return pdf.split(files, o, ctx)
      case 'pdf-pages':
        return pdf.pages(files, o, ctx)
      case 'pdf-rotate':
        return pdf.rotate(files, o, ctx)
      case 'pdf-strip':
        return pdf.strip(files, o, ctx)
      case 'pdf-compress':
        return pdf.compressLight(files, o, ctx, notes)
      case 'office-convert':
        return office.convert(this.office, files, o, ctx, notes)
      case 'zip-create':
        return archive.create(files, ctx, o.format)
      case 'zip-extract':
        return archive.unzip(files, ctx)
      default:
        if (tool.startsWith('media-')) return media.run(this.ffmpeg, tool, files, o, ctx, notes)
        throw new Error('Bu araç arayüzde çalışır')
    }
  }
}
