// PDF araçları: pdf-lib ile (birleştir, böl, sayfa seç, döndür, temizle, görsellerden PDF).
// Sayfaları görsele çevirme ve güçlü sıkıştırma arayüzde pdf.js ile yapılır; sonuç buraya gelir.
import fs from 'node:fs'
import { PDFDocument, PDFName, degrees, EncryptedPDFError } from 'pdf-lib'
import { parseRanges, type MetaField, type ToolOptions } from '../../shared/tools'
import * as image from './image'
import { baseOf, checkCancel, outputFolder, outputFor, outputNamed, type RunContext } from './util'

const PRODUCER = 'Ahtapot'

async function open(file: string): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(fs.readFileSync(file), { updateMetadata: false })
  } catch (e) {
    if (e instanceof EncryptedPDFError) throw new Error(`${baseOf(file)}.pdf parola korumalı. Önce kilidini açman gerekiyor.`)
    throw new Error(`${baseOf(file)}.pdf okunamadı; dosya bozuk olabilir.`)
  }
}

async function fresh() {
  const doc = await PDFDocument.create()
  doc.setProducer(PRODUCER)
  doc.setCreator(PRODUCER)
  return doc
}

async function save(doc: PDFDocument, out: string) {
  fs.writeFileSync(out, await doc.save({ useObjectStreams: true }))
  return out
}

export async function merge(files: string[], _o: ToolOptions, ctx: RunContext) {
  const doc = await fresh()
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    ctx.progress(i / files.length, files[i])
    const src = await open(files[i])
    for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p)
  }
  ctx.progress(0.95)
  const out = outputNamed(ctx, files[0], `${baseOf(files[0])} ve ${files.length - 1} dosya (birleştirildi).pdf`)
  return [await save(doc, out)]
}

async function extract(src: PDFDocument, indices: number[], out: string) {
  const doc = await fresh()
  for (const p of await doc.copyPages(src, indices)) doc.addPage(p)
  return save(doc, out)
}

export async function split(files: string[], o: ToolOptions, ctx: RunContext) {
  const outs: string[] = []
  for (let f = 0; f < files.length; f++) {
    const file = files[f]
    const src = await open(file)
    const n = src.getPageCount()
    const ranges: [number, number][] =
      o.splitMode === 'ranges'
        ? (parseRanges(o.ranges ?? '', n) ??
          (() => {
            throw new Error(`Sayfa aralığı anlaşılamadı. Örnek: 1-3, 5, 8-${n}`)
          })())
        : Array.from({ length: n }, (_, i) => [i + 1, i + 1] as [number, number])
    const dir = outputFolder(ctx, file, `${baseOf(file)} (bölündü)`)
    for (let r = 0; r < ranges.length; r++) {
      checkCancel(ctx)
      ctx.progress((f + r / ranges.length) / files.length, file)
      const [a, b] = ranges[r]
      const name = a === b ? `${baseOf(file)} - sayfa ${a}.pdf` : `${baseOf(file)} - sayfa ${a}-${b}.pdf`
      await extract(
        src,
        Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i),
        outputNamed({ ...ctx, outDir: dir }, file, name),
      )
    }
    outs.push(dir)
  }
  ctx.progress(1)
  return outs
}

export async function pages(files: string[], o: ToolOptions, ctx: RunContext) {
  const outs: string[] = []
  for (let f = 0; f < files.length; f++) {
    checkCancel(ctx)
    ctx.progress(f / files.length, files[f])
    const src = await open(files[f])
    const n = src.getPageCount()
    const ranges = parseRanges(o.pages ?? '', n)
    if (!ranges) throw new Error(`Sayfa listesi anlaşılamadı (${baseOf(files[f])}: ${n} sayfa). Örnek: 1-3, 5`)
    const listed = ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i))
    let indices: number[]
    if (o.pagesMode === 'remove') {
      const drop = new Set(listed)
      indices = src.getPageIndices().filter((i) => !drop.has(i))
      if (!indices.length) throw new Error('Bütün sayfalar silinemez; en az bir sayfa kalmalı.')
    } else indices = listed
    outs.push(await extract(src, indices, outputFor(ctx, files[f], 'pdf', o.pagesMode === 'remove' ? 'sayfalar silindi' : 'seçilen sayfalar')))
  }
  ctx.progress(1)
  return outs
}

export async function rotate(files: string[], o: ToolOptions, ctx: RunContext) {
  const outs: string[] = []
  for (let f = 0; f < files.length; f++) {
    checkCancel(ctx)
    ctx.progress(f / files.length, files[f])
    const doc = await open(files[f])
    const n = doc.getPageCount()
    const only = o.pages?.trim() ? parseRanges(o.pages, n) : null
    if (o.pages?.trim() && !only) throw new Error(`Sayfa listesi anlaşılamadı. Örnek: 1-3, 5`)
    const pick = only ? new Set(only.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i))) : null
    doc.getPages().forEach((p, i) => {
      if (!pick || pick.has(i)) p.setRotation(degrees((p.getRotation().angle + (o.rotate ?? 90)) % 360))
    })
    outs.push(await save(doc, outputFor(ctx, files[f], 'pdf', 'döndürüldü')))
  }
  ctx.progress(1)
  return outs
}

export async function strip(files: string[], _o: ToolOptions, ctx: RunContext) {
  const outs: string[] = []
  for (let f = 0; f < files.length; f++) {
    checkCancel(ctx)
    ctx.progress(f / files.length, files[f])
    const doc = await open(files[f])
    const info = (doc as unknown as { getInfoDict(): { delete(k: PDFName): void } }).getInfoDict()
    for (const k of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate']) info.delete(PDFName.of(k))
    doc.catalog.delete(PDFName.of('Metadata'))
    outs.push(await save(doc, outputFor(ctx, files[f], 'pdf', 'temiz')))
  }
  ctx.progress(1)
  return outs
}

/** Kayıpsız sıkıştırma: nesne akışlarıyla yeniden yazar. */
export async function compressLight(files: string[], _o: ToolOptions, ctx: RunContext, notes: string[]) {
  const outs: string[] = []
  for (let f = 0; f < files.length; f++) {
    checkCancel(ctx)
    ctx.progress(f / files.length, files[f])
    const doc = await open(files[f])
    const out = await save(doc, outputFor(ctx, files[f], 'pdf', 'sıkıştırıldı'))
    if (fs.statSync(out).size >= fs.statSync(files[f]).size) {
      fs.rmSync(out, { force: true })
      notes.push(`${baseOf(files[f])}: kayıpsız yöntemle küçültülemedi. “Güçlü” seçeneğini dene.`)
    } else outs.push(out)
  }
  ctx.progress(1)
  return outs
}

const A4: [number, number] = [595.28, 841.89]

export async function fromImages(files: string[], o: ToolOptions, ctx: RunContext) {
  const doc = await fresh()
  const margin = o.pageSize === 'a4' ? (o.margin ?? 24) : 0
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    ctx.progress(i / files.length, files[i])
    const img = await image.forPdf(files[i])
    const emb = img.type === 'jpg' ? await doc.embedJpg(img.bytes) : await doc.embedPng(img.bytes)
    // 96 dpi ekran pikseli → PDF noktası (1/72 inç)
    const w = img.width * 0.75
    const h = img.height * 0.75
    if (o.pageSize === 'a4') {
      const [pw, ph] = w > h ? [A4[1], A4[0]] : A4
      const s = Math.min((pw - margin * 2) / w, (ph - margin * 2) / h, 1)
      const page = doc.addPage([pw, ph])
      page.drawImage(emb, { x: (pw - w * s) / 2, y: (ph - h * s) / 2, width: w * s, height: h * s })
    } else {
      const page = doc.addPage([w, h])
      page.drawImage(emb, { x: 0, y: 0, width: w, height: h })
    }
  }
  ctx.progress(0.95)
  const name = files.length === 1 ? `${baseOf(files[0])}.pdf` : `${baseOf(files[0])} ve ${files.length - 1} görsel.pdf`
  return [await save(doc, outputNamed(ctx, files[0], name))]
}

/** Arayüzün pdf.js ile JPEG'e çizdiği sayfalardan yeni PDF kurar (güçlü sıkıştırma). */
export async function fromRendered(input: string, pagesIn: { jpeg: Uint8Array; width: number; height: number }[], ctx: RunContext, notes: string[]) {
  const doc = await fresh()
  for (const p of pagesIn) {
    const emb = await doc.embedJpg(p.jpeg)
    const page = doc.addPage([p.width, p.height])
    page.drawImage(emb, { x: 0, y: 0, width: p.width, height: p.height })
  }
  const out = await save(doc, outputFor(ctx, input, 'pdf', 'sıkıştırıldı'))
  if (fs.statSync(out).size >= fs.statSync(input).size) {
    fs.rmSync(out, { force: true })
    notes.push(`${baseOf(input)}: zaten küçük; sıkıştırınca büyüyordu, değiştirilmedi.`)
    return null
  }
  return out
}

export async function pageCount(file: string) {
  return (await open(file)).getPageCount()
}

/** Sayfaları düzenle: verilen sırayla sayfaları (döndürerek) yeni bir PDF'e koyar. */
export async function organize(files: string[], o: ToolOptions, ctx: RunContext) {
  const ops = o.pageOps ?? []
  if (!ops.length) throw new Error('En az bir sayfa kalmalı.')
  const src = await open(files[0])
  const n = src.getPageCount()
  if (ops.some((p) => p.page < 0 || p.page >= n)) throw new Error('Sayfa listesi bu PDF ile uyuşmuyor.')
  const doc = await fresh()
  const copied = await doc.copyPages(
    src,
    ops.map((p) => p.page),
  )
  copied.forEach((page, i) => {
    const r = ops[i].rotate % 360
    if (r) page.setRotation(degrees((page.getRotation().angle + r) % 360))
    doc.addPage(page)
  })
  ctx.progress(0.9)
  return [await save(doc, outputFor(ctx, files[0], 'pdf', 'düzenlendi'))]
}

export async function readMeta(file: string): Promise<Partial<Record<MetaField, string>>> {
  const doc = await open(file)
  return {
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
  }
}

export async function writeMeta(files: string[], o: ToolOptions, ctx: RunContext) {
  const outs: string[] = []
  for (let f = 0; f < files.length; f++) {
    checkCancel(ctx)
    ctx.progress(f / files.length, files[f])
    const doc = await open(files[f])
    const m = o.meta ?? {}
    if (m.title !== undefined) doc.setTitle(m.title)
    if (m.author !== undefined) doc.setAuthor(m.author)
    if (m.subject !== undefined) doc.setSubject(m.subject)
    if (m.keywords !== undefined) doc.setKeywords(m.keywords.split(/[,;]\s*/).filter(Boolean))
    outs.push(await save(doc, outputFor(ctx, files[f], 'pdf', 'bilgiler')))
  }
  ctx.progress(1)
  return outs
}
