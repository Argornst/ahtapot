// Arayüz tarafında çalışan araçlar: pdf.js ile sayfa çizimi (PDF → görsel, güçlü sıkıştırma)
// ve jsQR ile QR okuma. Dosyalar ana süreçten bayt olarak alınır, sonuçlar ana sürece yazdırılır.
import { decodeQr } from '../../qr'
import type { ToolFileInfo } from '../../../shared/types'
import type { ToolId, ToolOptions, ToolProgress, ToolResultText } from '../../../shared/tools'

type PdfJs = typeof import('pdfjs-dist')
let pdfjsPromise: Promise<PdfJs> | null = null

/** pdf.js'i ilk ihtiyaçta yükler; işçi (worker) ana iş parçacığında çalışır. */
function pdfjs(): Promise<PdfJs> {
  pdfjsPromise ??= (async () => {
    const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs')])
    ;(globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker
    return lib
  })()
  return pdfjsPromise
}

const ASSETS = 'mandal://pdfjs/'

async function openPdf(bytes: Uint8Array) {
  const lib = await pdfjs()
  return lib.getDocument({
    data: bytes,
    cMapUrl: ASSETS + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: ASSETS + 'standard_fonts/',
    wasmUrl: ASSETS + 'wasm/',
  }).promise
}

const tick = () => new Promise((r) => setTimeout(r, 0))

function toBytes(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      async (b) => (b ? resolve(new Uint8Array(await b.arrayBuffer())) : reject(new Error('Görsel üretilemedi'))),
      type,
      quality,
    ),
  )
}

async function renderPage(doc: Awaited<ReturnType<typeof openPdf>>, n: number, scale: number, white: boolean) {
  const page = await doc.getPage(n)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  const ctx = canvas.getContext('2d')!
  if (white) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  await page.render({ canvas, canvasContext: ctx, viewport, background: white ? '#ffffff' : undefined }).promise
  const base = page.getViewport({ scale: 1 })
  page.cleanup()
  return { canvas, width: base.width, height: base.height }
}

export interface RenderJob {
  jobId: string
  cancelled: boolean
}

type Emit = (p: ToolProgress) => void

export async function pdfToImages(job: RenderJob, files: ToolFileInfo[], o: ToolOptions, emit: Emit) {
  const api = window.mandal
  const outputs: string[] = []
  const format = o.format === 'jpg' ? 'jpg' : 'png'
  const scale = (o.dpi ?? 150) / 72
  for (let f = 0; f < files.length; f++) {
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    const doc = await openPdf(bytes)
    const base = files[f].name.replace(/\.pdf$/i, '')
    const dir = await api.toolsOutDir(files[f].token, `${base} (sayfalar)`)
    if (!dir) throw new Error('Çıktı klasörü açılamadı')
    const pad = String(doc.numPages).length
    for (let n = 1; n <= doc.numPages; n++) {
      if (job.cancelled) {
        await doc.loadingTask.destroy()
        return emit({ jobId: job.jobId, progress: 0, status: 'cancelled' })
      }
      emit({ jobId: job.jobId, progress: (f + (n - 1) / doc.numPages) / files.length, status: 'running', file: files[f].path })
      const { canvas } = await renderPage(doc, n, scale, format === 'jpg')
      const data = await toBytes(canvas, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.9)
      await api.toolsWrite(dir, `${base} - ${String(n).padStart(pad, '0')}.${format}`, data)
      canvas.width = canvas.height = 0
      await tick()
    }
    await doc.loadingTask.destroy()
    outputs.push(dir)
  }
  emit({ jobId: job.jobId, progress: 1, status: 'done', outputs })
}

/** PDF'teki metni düz metin olarak kaydeder (taranmış PDF'lerde metin yoktur). */
export async function pdfToText(job: RenderJob, files: ToolFileInfo[], emit: Emit) {
  const api = window.mandal
  const outputs: string[] = []
  const notes: string[] = []
  for (let f = 0; f < files.length; f++) {
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    const doc = await openPdf(bytes)
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      if (job.cancelled) {
        await doc.loadingTask.destroy()
        return emit({ jobId: job.jobId, progress: 0, status: 'cancelled' })
      }
      emit({ jobId: job.jobId, progress: (f + (n - 1) / doc.numPages) / files.length, status: 'running', file: files[f].path })
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str + (item.hasEOL ? '\n' : '')
      }
      pages.push(text.replace(/[ \t]+\n/g, '\n').trim())
      page.cleanup()
    }
    await doc.loadingTask.destroy()
    const all = pages.join('\n\n')
    if (!all.trim()) {
      notes.push(`${files[f].name}: içinde seçilebilir metin yok (taranmış bir belge olabilir).`)
      continue
    }
    const out = await api.toolsWriteBeside(files[f].token, files[f].name.replace(/\.pdf$/i, '') + '.txt', new TextEncoder().encode('\ufeff' + all.replace(/\n/g, '\r\n')))
    if (out) outputs.push(out)
  }
  emit({ jobId: job.jobId, progress: 1, status: 'done', outputs, notes })
}

/** Güçlü sıkıştırma: sayfaları JPEG olarak yeniden çizip yeni PDF kurar (metin seçilemez olur). */
export async function pdfCompressStrong(job: RenderJob, files: ToolFileInfo[], o: ToolOptions, emit: Emit) {
  const api = window.mandal
  const outputs: string[] = []
  const notes: string[] = []
  const { dpi, q } = o.level === 'strong' ? { dpi: 84, q: 0.55 } : o.level === 'light' ? { dpi: 150, q: 0.8 } : { dpi: 110, q: 0.68 }
  let bytesIn = 0
  for (let f = 0; f < files.length; f++) {
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    bytesIn += bytes.length
    const doc = await openPdf(bytes)
    const pages: { jpeg: Uint8Array; width: number; height: number }[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      if (job.cancelled) {
        await doc.loadingTask.destroy()
        return emit({ jobId: job.jobId, progress: 0, status: 'cancelled' })
      }
      emit({ jobId: job.jobId, progress: (f + (n - 1) / doc.numPages) / files.length, status: 'running', file: files[f].path })
      const { canvas, width, height } = await renderPage(doc, n, dpi / 72, true)
      pages.push({ jpeg: await toBytes(canvas, 'image/jpeg', q), width, height })
      canvas.width = canvas.height = 0
      await tick()
    }
    await doc.loadingTask.destroy()
    const r = await api.toolsPdfRendered(files[f].token, pages)
    notes.push(...r.notes)
    if (r.output) outputs.push(r.output)
  }
  emit({ jobId: job.jobId, progress: 1, status: 'done', outputs, notes, bytesIn })
}

/** Görseldeki QR kodu okur; büyük görsellerde küçültülmüş hâlini de dener. */
export async function readQr(job: RenderJob, files: ToolFileInfo[], emit: Emit) {
  const texts: ToolResultText[] = []
  for (let f = 0; f < files.length; f++) {
    if (job.cancelled) return emit({ jobId: job.jobId, progress: 0, status: 'cancelled' })
    emit({ jobId: job.jobId, progress: f / files.length, status: 'running', file: files[f].path })
    texts.push({ file: files[f].path, text: await decodeQr(`mandal://tool/${files[f].token}`) })
  }
  emit({ jobId: job.jobId, progress: 1, status: 'done', texts })
}

/** QR kodlarını PDF sayfalarında arar */
export async function pdfQr(job: RenderJob, files: ToolFileInfo[], emit: Emit) {
  const api = window.mandal
  const jsQR = (await import('jsqr')).default
  const texts: ToolResultText[] = []
  for (let f = 0; f < files.length; f++) {
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    const doc = await openPdf(bytes)
    const found = new Set<string>()
    for (let n = 1; n <= doc.numPages; n++) {
      if (job.cancelled) {
        await doc.loadingTask.destroy()
        return emit({ jobId: job.jobId, progress: 0, status: 'cancelled' })
      }
      emit({ jobId: job.jobId, progress: (f + (n - 1) / doc.numPages) / files.length, status: 'running', file: files[f].path })
      const { canvas } = await renderPage(doc, n, 2, true)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const r = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' })
      if (r?.data) found.add(r.data)
      canvas.width = canvas.height = 0
    }
    await doc.loadingTask.destroy()
    if (!found.size) texts.push({ file: files[f].path, text: null })
    for (const t of found) texts.push({ file: files[f].path, text: t })
  }
  emit({ jobId: job.jobId, progress: 1, status: 'done', texts })
}

/** Arayüzde çalışan bütün araçlar için tek giriş noktası (Araçlar sayfası ve çark kullanır) */
export async function runRenderer(job: RenderJob, tool: ToolId, files: ToolFileInfo[], o: ToolOptions, emit: Emit) {
  switch (tool) {
    case 'pdf-to-images':
      return pdfToImages(job, files, o, emit)
    case 'pdf-text':
      return pdfToText(job, files, emit)
    case 'img-qr':
      return readQr(job, files, emit)
    case 'pdf-qr':
      return pdfQr(job, files, emit)
    case 'pdf-compress':
      return pdfCompressStrong(job, files, o, emit)
    case 'pdf-convert':
    case 'doc-convert':
    case 'sheet-convert': {
      const docs = await import('./docs')
      const fn = tool === 'pdf-convert' ? docs.convertPdf : tool === 'doc-convert' ? docs.convertDocument : docs.convertSheet
      const r = await fn(
        files,
        o,
        (p) => emit({ jobId: job.jobId, progress: p, status: 'running', file: files[0]?.path }),
        () => job.cancelled,
      )
      if (job.cancelled) return emit({ jobId: job.jobId, progress: 0, status: 'cancelled' })
      return emit({ jobId: job.jobId, progress: 1, status: 'done', outputs: r.outputs, notes: r.notes })
    }
    default:
      throw new Error(`Bu araç arayüzde çalışmaz: ${tool}`)
  }
}

/** Araçlar sayfasındaki sayfa düzenleyici için küçük resimler (sırayla) */
export async function* pdfThumbnails(token: string): AsyncGenerator<{ url: string; count: number }> {
  const bytes = await window.mandal.toolsRead(token)
  if (!bytes) throw new Error('PDF okunamadı')
  const doc = await openPdf(bytes)
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const scale = 150 / page.getViewport({ scale: 1 }).width
      const { canvas } = await renderPage(doc, n, scale, true)
      yield { url: canvas.toDataURL('image/jpeg', 0.8), count: doc.numPages }
    }
  } finally {
    await doc.loadingTask.destroy()
  }
}
