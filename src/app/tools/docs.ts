// Belge ve tablo dönüştürme (arayüzde çalışır).
// Ortak ara biçim HTML'dir: her okuyucu HTML üretir, her yazıcı HTML'den çıktı alır.
// PDF'ten belgeye: pdf.js ile metnin konumları, yazı boyutları ve kalınlığı okunur; başlıklar,
// paragraflar ve maddeler buradan çıkarılır. Metni olmayan (taranmış) sayfalar görsel olarak konur.
import type { ToolFileInfo } from '../../../shared/types'
import type { ToolOptions } from '../../../shared/tools'

type Emit = (progress: number) => void

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const base = (name: string) => name.replace(/\.[^.]+$/, '')
const enc = new TextEncoder()

// ---------------------------------------------------------------------------
// PDF → yapı

interface PdfBlock {
  type: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'img' | 'table'
  text?: string
  rows?: string[][]
  bold?: boolean
  img?: { jpeg: Uint8Array; width: number; height: number }
}

interface PdfPage {
  width: number
  height: number
  blocks: PdfBlock[]
  /** Satırlar (tablo çıkarmak için): her satır hücrelere bölünmüş */
  rows: string[][]
  text: string
  image?: { jpeg: Uint8Array; width: number; height: number }
}

type PdfJs = typeof import('pdfjs-dist')
async function pdfjs(): Promise<PdfJs> {
  const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs')])
  ;(globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker
  return lib
}

const ASSETS = 'mandal://pdfjs/'

async function renderJpeg(page: import('pdfjs-dist').PDFPageProxy, scale: number, quality = 0.82) {
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport }).promise
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Görsel üretilemedi'))), 'image/jpeg', quality))
  canvas.width = canvas.height = 0
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: viewport.width, height: viewport.height }
}

interface Item {
  str: string
  x: number
  y: number
  w: number
  size: number
  bold: boolean
}

/** PDF'i sayfa sayfa okur. withImages: her sayfanın görselini de üret (PPTX ya da "görünümü koru" için). */
export async function readPdf(bytes: Uint8Array, opts: { withImages: boolean; onPage?: Emit }): Promise<PdfPage[]> {
  const lib = await pdfjs()
  const doc = await lib.getDocument({ data: bytes, cMapUrl: ASSETS + 'cmaps/', cMapPacked: true, standardFontDataUrl: ASSETS + 'standard_fonts/', wasmUrl: ASSETS + 'wasm/' }).promise
  const pages: PdfPage[] = []
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      opts.onPage?.((n - 1) / doc.numPages)
      const page = await doc.getPage(n)
      const vp = page.getViewport({ scale: 1 })
      // Yazı tiplerinin gerçek adları (kalın mı?) işlem listesi yüklendikten sonra bilinir
      await page.getOperatorList()
      const content = await page.getTextContent()
      const fontBold = new Map<string, boolean>()
      const isBold = (fontName: string) => {
        if (!fontBold.has(fontName)) {
          let name = fontName
          try {
            const f = page.commonObjs.get(fontName) as { name?: string; bold?: boolean } | undefined
            name = `${f?.name ?? ''} ${f?.bold ? 'bold' : ''}`
          } catch {
            /* yazı tipi bilgisi yok */
          }
          fontBold.set(fontName, /bold|black|heavy|semibold|demi/i.test(name))
        }
        return fontBold.get(fontName)!
      }
      const items: Item[] = []
      for (const it of content.items) {
        // pdf.js büyük boşlukları ayrı bir " " öğesi olarak verir; boşluğu konumdan hesaplıyoruz
        if (!('str' in it) || !it.str.trim()) continue
        const t = it.transform as number[]
        const size = Math.hypot(t[2], t[3]) || it.height || 10
        items.push({ str: it.str, x: t[4], y: t[5], w: it.width, size, bold: isBold(it.fontName) })
      }
      const page2 = buildPage(items, vp.width, vp.height)
      if (opts.withImages || page2.text.replace(/\s/g, '').length < 20) {
        // Metni olmayan (taranmış) sayfa ya da görünüm istenmiş: sayfanın görseli
        page2.image = await renderJpeg(page, 150 / 72)
        page2.image.width = vp.width
        page2.image.height = vp.height
      }
      pages.push(page2)
      page.cleanup()
      await new Promise((r) => setTimeout(r, 0))
    }
  } finally {
    await doc.loadingTask.destroy()
  }
  return pages
}

function buildPage(items: Item[], width: number, height: number): PdfPage {
  // Satırlar: yukarıdan aşağıya, soldan sağa
  items.sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: Item[][] = []
  for (const it of items) {
    const line = lines[lines.length - 1]
    if (line && Math.abs(line[0].y - it.y) < Math.max(2, line[0].size * 0.45)) line.push(it)
    else lines.push([it])
  }
  const sizes = new Map<number, number>()
  for (const it of items) sizes.set(Math.round(it.size), (sizes.get(Math.round(it.size)) ?? 0) + it.str.length)
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10

  const rows: string[][] = []
  const textLines: { text: string; y: number; size: number; bold: boolean; x: number; cells: string[] }[] = []
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x)
    let text = ''
    const cells: string[] = []
    let cell = ''
    let prevEnd = -Infinity
    for (const it of line) {
      const gap = it.x - prevEnd
      if (prevEnd > -Infinity && gap > it.size * 1.6) {
        cells.push(cell.trim())
        cell = ''
      }
      const space = prevEnd > -Infinity && gap > it.size * 0.18 && !text.endsWith(' ') && !it.str.startsWith(' ')
      text += (space ? ' ' : '') + it.str
      cell += (space && cell ? ' ' : '') + it.str
      prevEnd = it.x + it.w
    }
    cells.push(cell.trim())
    rows.push(cells.filter((c, i) => c || i < cells.length - 1))
    const size = Math.max(...line.map((i) => i.size))
    const boldChars = line.filter((i) => i.bold).reduce((n, i) => n + i.str.length, 0)
    textLines.push({ text: text.replace(/\s+/g, ' ').trim(), y: line[0].y, size, bold: boldChars > text.length * 0.6, x: line[0].x, cells: rows[rows.length - 1] })
  }

  const blocks: PdfBlock[] = []
  const BULLET = /^([•●▪◦■\-–—*]|\d{1,2}[.)]|[a-zçğıöşü][.)])\s+/i
  let para: PdfBlock | null = null
  let prev: (typeof textLines)[number] | null = null
  // Art arda en az iki satır birden çok sütunluysa tablo say
  const isRow = (i: number) => (textLines[i]?.cells.filter(Boolean).length ?? 0) >= 2
  for (let i = 0; i < textLines.length; i++) {
    const l = textLines[i]
    if (!l.text) continue
    if (isRow(i) && (isRow(i + 1) || (para?.type === 'table' && prev && isRow(textLines.indexOf(prev))))) {
      if (para?.type !== 'table') {
        if (para) blocks.push(para)
        para = { type: 'table', rows: [] }
      }
      para.rows!.push(l.cells)
      prev = l
      continue
    }
    const heading = l.size >= body * 1.6 ? 'h1' : l.size >= body * 1.3 ? 'h2' : l.size >= body * 1.12 && l.bold && l.text.length < 120 ? 'h3' : null
    const gap = prev ? prev.y - l.y : 0
    const newBlock = !para || heading || para.type.startsWith('h') || BULLET.test(l.text) || gap > Math.max(prev!.size, l.size) * 1.75 || Math.abs((prev?.size ?? l.size) - l.size) > 1.5
    if (newBlock) {
      if (para) blocks.push(para)
      if (heading) para = { type: heading, text: l.text }
      else if (BULLET.test(l.text)) para = { type: 'li', text: l.text.replace(BULLET, '') }
      else para = { type: 'p', text: l.text, bold: l.bold }
    } else if (para) {
      // Satır sonu tirelemesi: "hazır-\nlık" → "hazırlık"
      para.text = para.text!.endsWith('-') ? para.text!.slice(0, -1) + l.text : `${para.text} ${l.text}`
      para.bold = para.bold && l.bold
    }
    prev = l
  }
  if (para) blocks.push(para)
  return { width, height, blocks, rows, text: textLines.map((l) => l.text).join('\n') }
}

const b64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}

/** PDF sayfalarından HTML */
export function pagesToHtml(pages: PdfPage[]): string {
  const out: string[] = []
  for (const p of pages) {
    if (p.image && p.text.replace(/\s/g, '').length < 20) {
      out.push(`<p><img src="data:image/jpeg;base64,${b64(p.image.jpeg)}" width="${Math.round(p.width)}" height="${Math.round(p.height)}" alt=""></p>`)
      continue
    }
    let list = false
    for (const b of p.blocks) {
      if (b.type === 'table') {
        if (list) {
          out.push('</ul>')
          list = false
        }
        const w = Math.max(...b.rows!.map((r) => r.length))
        out.push(
          `<table>${b.rows!.map((r, i) => `<tr>${Array.from({ length: w }, (_, j) => (i === 0 ? `<th>${esc(r[j] ?? '')}</th>` : `<td>${esc(r[j] ?? '')}</td>`)).join('')}</tr>`).join('')}</table>`,
        )
        continue
      }
      if (b.type === 'li' && !list) {
        out.push('<ul>')
        list = true
      } else if (b.type !== 'li' && list) {
        out.push('</ul>')
        list = false
      }
      const t = esc(b.text ?? '')
      if (b.type === 'li') out.push(`<li>${t}</li>`)
      else if (b.type === 'p') out.push(b.bold ? `<p><strong>${t}</strong></p>` : `<p>${t}</p>`)
      else out.push(`<${b.type}>${t}</${b.type}>`)
    }
    if (list) out.push('</ul>')
  }
  return out.join('\n')
}

// ---------------------------------------------------------------------------
// Okuyucular → HTML

async function readDocx(bytes: Uint8Array): Promise<string> {
  const mammoth = await import('mammoth')
  const r = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer })
  return r.value
}

async function readMarkdown(text: string): Promise<string> {
  const { marked } = await import('marked')
  return marked.parse(text, { async: false, gfm: true }) as string
}

const readText = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n')

/** Güvenli HTML: betikler, olay öznitelikleri ve dış kaynaklar atılır */
function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script,iframe,object,embed,link,meta,style,form,input,button').forEach((e) => e.remove())
  doc.querySelectorAll('*').forEach((el) => {
    for (const a of [...el.attributes]) {
      if (a.name.startsWith('on')) el.removeAttribute(a.name)
      if ((a.name === 'src' || a.name === 'href') && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name)
    }
    if (el.tagName === 'IMG' && !/^data:/i.test(el.getAttribute('src') ?? '')) el.remove()
  })
  return doc.body.innerHTML
}

/** Çok basit RTF okuyucu: düz metni çıkarır */
function rtfToText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(Number(n) < 0 ? Number(n) + 65536 : Number(n)))
    .replace(/\{\\\*[^{}]*\}/g, '')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .trim()
}

async function readEpub(bytes: Uint8Array): Promise<string> {
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(bytes)
  const container = strFromU8(files['META-INF/container.xml'] ?? new Uint8Array())
  const opfPath = container.match(/full-path="([^"]+)"/)?.[1]
  if (!opfPath || !files[opfPath]) throw new Error('EPUB içeriği okunamadı')
  const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''
  const opf = new DOMParser().parseFromString(strFromU8(files[opfPath]), 'application/xml')
  const manifest = new Map<string, { href: string; type: string }>()
  opf.querySelectorAll('manifest > item').forEach((i) => manifest.set(i.getAttribute('id')!, { href: i.getAttribute('href')!, type: i.getAttribute('media-type') ?? '' }))
  const parts: string[] = []
  for (const ref of opf.querySelectorAll('spine > itemref')) {
    const item = manifest.get(ref.getAttribute('idref') ?? '')
    if (!item) continue
    const path = dir + decodeURIComponent(item.href)
    const data = files[path]
    if (!data) continue
    const x = new DOMParser().parseFromString(strFromU8(data), 'application/xhtml+xml')
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
    x.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') ?? ''
      const full = normalize(folder + decodeURIComponent(src))
      const bin = files[full]
      if (bin) img.setAttribute('src', `data:${src.endsWith('.png') ? 'image/png' : src.endsWith('.gif') ? 'image/gif' : 'image/jpeg'};base64,${b64(bin)}`)
    })
    parts.push(x.body?.innerHTML ?? '')
  }
  return parts.join('\n')
}

function normalize(p: string) {
  const out: string[] = []
  for (const s of p.split('/')) {
    if (s === '..') out.pop()
    else if (s && s !== '.') out.push(s)
  }
  return out.join('/')
}

async function toHtml(file: ToolFileInfo, bytes: Uint8Array): Promise<{ html: string; title: string }> {
  const ext = file.name.split('.').pop()!.toLowerCase()
  const title = base(file.name)
  const text = () => new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '')
  if (ext === 'doc' || ext === 'odt') throw new Error(`${ext.toUpperCase()} dosyaları LibreOffice ile açılır. Önce “Office ile dönüştür” ile DOCX ya da PDF yap.`)
  if (ext === 'docx') return { html: sanitize(await readDocx(bytes)), title }
  if (ext === 'md' || ext === 'markdown') return { html: sanitize(await readMarkdown(text())), title }
  if (ext === 'html' || ext === 'htm') return { html: sanitize(text()), title }
  if (ext === 'epub') return { html: sanitize(await readEpub(bytes)), title }
  if (ext === 'rtf') return { html: readText(rtfToText(text())), title }
  return { html: readText(text()), title }
}

// ---------------------------------------------------------------------------
// HTML → çıktılar

const PRINT_CSS = `
@page { size: A4; margin: 18mm }
body { font-family: "Segoe UI", Calibri, Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #111; margin: 0 }
h1 { font-size: 20pt; margin: 0 0 10pt } h2 { font-size: 15pt; margin: 16pt 0 6pt } h3 { font-size: 12.5pt; margin: 12pt 0 4pt }
p { margin: 0 0 8pt } img { max-width: 100%; height: auto } table { border-collapse: collapse; width: 100%; font-size: 9.5pt }
td, th { border: 1px solid #bbb; padding: 3pt 5pt; vertical-align: top } th { background: #eee }
pre, code { font-family: Consolas, monospace; font-size: 9.5pt } pre { background: #f4f4f4; padding: 6pt; white-space: pre-wrap }
blockquote { border-left: 3px solid #ccc; margin: 0 0 8pt; padding-left: 10pt; color: #444 }`

export function htmlDocument(body: string, title: string, extraCss = '') {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(title)}</title><style>${PRINT_CSS}${extraCss}</style></head><body>${body}</body></html>`
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out: string[] = []
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out.push((n.textContent ?? '').replace(/\s+/g, ' '))
      return
    }
    const el = n as HTMLElement
    const tag = el.tagName
    if (tag === 'BR') return void out.push('\n')
    const block = /^(P|DIV|H[1-6]|LI|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE|UL|OL)$/.test(tag)
    if (tag === 'LI') out.push('• ')
    el.childNodes.forEach(walk)
    if (tag === 'TD' || tag === 'TH') out.push('\t')
    if (block) out.push('\n')
    if (/^(P|H[1-6])$/.test(tag)) out.push('\n')
  }
  doc.body.childNodes.forEach(walk)
  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function htmlToMarkdown(html: string): Promise<string> {
  const { default: TurndownService } = await import('turndown')
  const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' })
  td.remove(['img'])
  // Tablolar: GitHub biçiminde
  td.addRule('table', {
    filter: 'table',
    replacement: (_c, node) => {
      const rows = [...(node as HTMLTableElement).rows].map((r) => [...r.cells].map((c) => (c.textContent ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()))
      if (!rows.length) return ''
      const w = Math.max(...rows.map((r) => r.length))
      const line = (r: string[]) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`
      return `\n\n${line(rows[0])}\n| ${Array.from({ length: w }, () => '---').join(' | ')} |\n${rows.slice(1).map(line).join('\n')}\n\n`
    },
  })
  return td.turndown(html)
}

const dataUrlBytes = (src: string) => {
  const m = src.match(/^data:([^;,]+)?(;base64)?,(.*)$/s)
  if (!m) return null
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3])
  const u = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i)
  return { type: m[1] ?? 'application/octet-stream', bytes: u }
}

async function imageSize(src: string): Promise<{ w: number; h: number }> {
  const img = new Image()
  img.src = src
  try {
    await img.decode()
    return { w: img.naturalWidth, h: img.naturalHeight }
  } catch {
    return { w: 400, h: 300 }
  }
}

async function htmlToDocx(html: string, title: string, pagesAsImages?: PdfPage[]): Promise<Uint8Array> {
  const d = await import('docx')
  const children: InstanceType<typeof d.Paragraph | typeof d.Table>[] = []
  const MAX_W = 600 // piksel (A4 metin alanı ~ 6,3 inç)

  if (pagesAsImages) {
    pagesAsImages.forEach((p, i) => {
      if (!p.image) return
      const s = MAX_W / p.width
      children.push(
        new d.Paragraph({
          pageBreakBefore: i > 0,
          children: [new d.ImageRun({ type: 'jpg', data: p.image.jpeg, transformation: { width: Math.round(p.width * s), height: Math.round(p.height * s) } })],
        }),
      )
    })
  } else {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    type Style = { bold?: boolean; italics?: boolean; underline?: boolean; code?: boolean }
    const runs = async (node: Node, st: Style = {}): Promise<InstanceType<typeof d.TextRun | typeof d.ImageRun>[]> => {
      const out: InstanceType<typeof d.TextRun | typeof d.ImageRun>[] = []
      for (const c of node.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) {
          const t = (c.textContent ?? '').replace(/\s+/g, ' ')
          if (t) out.push(new d.TextRun({ text: t, bold: st.bold, italics: st.italics, underline: st.underline ? {} : undefined, font: st.code ? 'Consolas' : undefined }))
          continue
        }
        const el = c as HTMLElement
        const tag = el.tagName
        if (tag === 'BR') out.push(new d.TextRun({ text: '', break: 1 }))
        else if (tag === 'IMG') {
          const src = el.getAttribute('src') ?? ''
          const data = dataUrlBytes(src)
          if (!data || !/png|jpe?g|gif|bmp/.test(data.type)) continue
          const { w, h } = await imageSize(src)
          const s = Math.min(1, MAX_W / w)
          const type = data.type.includes('png') ? 'png' : data.type.includes('gif') ? 'gif' : data.type.includes('bmp') ? 'bmp' : 'jpg'
          out.push(new d.ImageRun({ type, data: data.bytes, transformation: { width: Math.round(w * s), height: Math.round(h * s) } }))
        } else
          out.push(
            ...(await runs(el, {
              bold: st.bold || tag === 'STRONG' || tag === 'B' || tag === 'TH',
              italics: st.italics || tag === 'EM' || tag === 'I',
              underline: st.underline || tag === 'U',
              code: st.code || tag === 'CODE' || tag === 'PRE',
            })),
          )
      }
      return out
    }
    const HEAD: Record<string, (typeof d.HeadingLevel)[keyof typeof d.HeadingLevel]> = {
      H1: d.HeadingLevel.HEADING_1,
      H2: d.HeadingLevel.HEADING_2,
      H3: d.HeadingLevel.HEADING_3,
      H4: d.HeadingLevel.HEADING_4,
      H5: d.HeadingLevel.HEADING_5,
      H6: d.HeadingLevel.HEADING_6,
    }
    const block = async (el: Element, level = 0, ordered = false): Promise<void> => {
      const tag = el.tagName
      if (HEAD[tag]) children.push(new d.Paragraph({ heading: HEAD[tag], children: await runs(el) }))
      else if (tag === 'UL' || tag === 'OL') {
        for (const li of el.children) if (li.tagName === 'LI') await block(li, level, tag === 'OL')
      } else if (tag === 'LI') {
        const inline = document.createElement('div')
        const nested: Element[] = []
        for (const c of [...el.childNodes]) {
          if (c instanceof Element && (c.tagName === 'UL' || c.tagName === 'OL')) nested.push(c)
          else inline.appendChild(c.cloneNode(true))
        }
        children.push(
          new d.Paragraph({
            children: await runs(inline),
            ...(ordered ? { numbering: { reference: 'num', level } } : { bullet: { level } }),
          }),
        )
        for (const n of nested) for (const li of n.children) await block(li, level + 1, n.tagName === 'OL')
      } else if (tag === 'TABLE') {
        const rows = [...(el as HTMLTableElement).rows]
        if (!rows.length) return
        const tRows = await Promise.all(
          rows.map(
            async (r) =>
              new d.TableRow({
                children: await Promise.all([...r.cells].map(async (c) => new d.TableCell({ children: [new d.Paragraph({ children: await runs(c, { bold: c.tagName === 'TH' }) })] }))),
              }),
          ),
        )
        children.push(new d.Table({ rows: tRows, width: { size: 100, type: d.WidthType.PERCENTAGE } }))
      } else if (tag === 'PRE') {
        for (const line of (el.textContent ?? '').split('\n')) children.push(new d.Paragraph({ children: [new d.TextRun({ text: line, font: 'Consolas' })] }))
      } else if (tag === 'BLOCKQUOTE') {
        children.push(new d.Paragraph({ indent: { left: 400 }, children: await runs(el, { italics: true }) }))
      } else if (tag === 'HR') {
        children.push(new d.Paragraph({ border: { bottom: { style: d.BorderStyle.SINGLE, size: 6, color: 'BBBBBB', space: 1 } } }))
      } else if (/^(DIV|SECTION|ARTICLE|BODY|MAIN|HEADER|FOOTER)$/.test(tag) && [...el.children].some((c) => /^(P|H\d|UL|OL|TABLE|DIV|PRE)$/.test(c.tagName))) {
        for (const c of el.children) await block(c)
      } else {
        const r = await runs(el)
        if (r.length) children.push(new d.Paragraph({ children: r }))
      }
    }
    for (const el of doc.body.children) await block(el)
    if (!children.length) children.push(new d.Paragraph({ children: [new d.TextRun(htmlToText(html))] }))
  }

  const docx = new d.Document({
    creator: 'Ahtapot',
    title,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    numbering: {
      config: [
        {
          reference: 'num',
          levels: [0, 1, 2, 3].map((level) => ({ level, format: d.LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: d.AlignmentType.START, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } })),
        },
      ],
    },
    sections: [{ children }],
  })
  return new Uint8Array(await (await d.Packer.toBlob(docx)).arrayBuffer())
}

async function htmlToEpub(html: string, title: string): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate')
  const doc = new DOMParser().parseFromString(html, 'text/html')
  // Görseller ayrı dosya olarak
  const images: { name: string; type: string; bytes: Uint8Array }[] = []
  doc.querySelectorAll('img').forEach((img) => {
    const data = dataUrlBytes(img.getAttribute('src') ?? '')
    if (!data) return img.remove()
    const ext = data.type.includes('png') ? 'png' : data.type.includes('gif') ? 'gif' : 'jpg'
    const name = `images/img${images.length + 1}.${ext}`
    images.push({ name, type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, bytes: data.bytes })
    img.setAttribute('src', name)
  })
  // Bölümler: her h1 (yoksa h2) yeni bölüm başlatır
  const splitTag = doc.querySelector('h1') ? 'H1' : doc.querySelector('h2') ? 'H2' : null
  const chapters: { title: string; html: string }[] = []
  let cur = { title, html: '' }
  const ser = new XMLSerializer()
  for (const el of [...doc.body.childNodes]) {
    if (el instanceof Element && el.tagName === splitTag && cur.html) {
      chapters.push(cur)
      cur = { title: el.textContent?.trim() || title, html: '' }
    } else if (el instanceof Element && el.tagName === splitTag) cur.title = el.textContent?.trim() || title
    cur.html += el instanceof Element ? ser.serializeToString(el).replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, '') : esc(el.textContent ?? '')
  }
  chapters.push(cur)
  const id = `urn:uuid:${crypto.randomUUID()}`
  const xhtml = (t: string, body: string) =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="tr" lang="tr"><head><title>${esc(t)}</title><link rel="stylesheet" href="style.css" type="text/css"/></head><body>${body}</body></html>`
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(
      `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    ),
    'OEBPS/style.css': strToU8('body{font-family:serif;line-height:1.5}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:2px 4px}'),
    'OEBPS/nav.xhtml': strToU8(
      xhtml(title, `<nav epub:type="toc" xmlns:epub="http://www.idpf.org/2007/ops"><h1>İçindekiler</h1><ol>${chapters.map((c, i) => `<li><a href="ch${i + 1}.xhtml">${esc(c.title)}</a></li>`).join('')}</ol></nav>`),
    ),
  }
  chapters.forEach((c, i) => (files[`OEBPS/ch${i + 1}.xhtml`] = strToU8(xhtml(c.title, c.html))))
  images.forEach((im) => (files[`OEBPS/${im.name}`] = im.bytes))
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  files['OEBPS/content.opf'] = strToU8(
    `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="tr"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${id}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>tr</dc:language><meta property="dcterms:modified">${now}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>${chapters
      .map((_, i) => `<item id="ch${i + 1}" href="ch${i + 1}.xhtml" media-type="application/xhtml+xml"/>`)
      .join('')}${images.map((im, i) => `<item id="img${i + 1}" href="${im.name}" media-type="${im.type}"/>`).join('')}</manifest><spine>${chapters.map((_, i) => `<itemref idref="ch${i + 1}"/>`).join('')}</spine></package>`,
  )
  return zipSync(files)
}

// ---------------------------------------------------------------------------
// PDF → PPTX ve XLSX

async function pagesToPptx(pages: PdfPage[], title: string): Promise<Uint8Array> {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pptx = new PptxGenJS()
  const w = pages[0].width / 72
  const h = pages[0].height / 72
  pptx.defineLayout({ name: 'PDF', width: w, height: h })
  pptx.layout = 'PDF'
  pptx.title = title
  for (const p of pages) {
    const slide = pptx.addSlide()
    if (p.image) {
      const s = Math.min(w / (p.width / 72), h / (p.height / 72))
      const iw = (p.width / 72) * s
      const ih = (p.height / 72) * s
      slide.addImage({ data: `data:image/jpeg;base64,${b64(p.image.jpeg)}`, x: (w - iw) / 2, y: (h - ih) / 2, w: iw, h: ih })
    }
    // Sayfanın metni konuşmacı notlarına: aranabilir ve kopyalanabilir kalsın
    if (p.text.trim()) slide.addNotes(p.text)
  }
  const data = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array
  return data
}

/** "1.234,56" (Türkçe) ya da "1,234.56" / "1234.56" → sayı */
function parseNumber(v: string): number | null {
  const s = v.replace(/\s/g, '').replace(/^₺|₺$|TL$|USD$|\$|€/gi, '')
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''))
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  return null
}

type Sheet = { name: string; rows: (string | number | null)[][] }

async function sheetsToXlsx(sheets: Sheet[], title: string): Promise<Uint8Array> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Ahtapot'
  wb.title = title
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') || 'Sayfa')
    for (const r of s.rows) ws.addRow(r)
    ws.columns.forEach((c) => {
      let max = 6
      c.eachCell?.({ includeEmpty: false }, (cell) => (max = Math.max(max, String(cell.value ?? '').length)))
      c.width = Math.min(60, max + 2)
    })
  }
  return new Uint8Array(await wb.xlsx.writeBuffer())
}

const pagesToSheets = (pages: PdfPage[]): Sheet[] =>
  pages.map((p, i) => ({ name: `Sayfa ${i + 1}`, rows: p.rows.filter((r) => r.some(Boolean)).map((r) => r.map((c) => parseNumber(c) ?? c)) }))

// ---------------------------------------------------------------------------
// Tablolar: XLSX / ODS / CSV / TSV

function parseDelimited(text: string, delim?: string): (string | number | null)[][] {
  const src = text.replace(/^﻿/, '')
  const first = src.split(/\r?\n/, 1)[0] ?? ''
  const d = delim ?? ([';', '\t', ','].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0] || ',')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (q) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === d) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => (c === '' ? null : (parseNumber(c) ?? c))))
}

function toDelimited(rows: (string | number | null)[][], d: string): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = c === null || c === undefined ? '' : String(c)
          return /["\n\r]/.test(s) || s.includes(d) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(d),
    )
    .join('\r\n')
}

async function readSheets(file: ToolFileInfo, bytes: Uint8Array): Promise<Sheet[]> {
  const ext = file.name.split('.').pop()!.toLowerCase()
  if (ext === 'csv' || ext === 'tsv') return [{ name: base(file.name), rows: parseDelimited(new TextDecoder().decode(bytes), ext === 'tsv' ? '\t' : undefined) }]
  if (ext === 'ods') return readOds(bytes)
  if (ext === 'xls') throw new Error('XLS dosyaları LibreOffice ile açılır. Önce “Office ile dönüştür” ile XLSX ya da PDF yap.')
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  return wb.worksheets.map((ws) => {
    const rows: (string | number | null)[][] = []
    ws.eachRow({ includeEmpty: true }, (r, n) => {
      const vals = (r.values as unknown[]).slice(1).map((v) => cellValue(v))
      rows[n - 1] = vals
    })
    return { name: ws.name, rows: Array.from(rows, (r) => r ?? []) }
  })
}

function cellValue(v: unknown): string | number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' || typeof v === 'string') return v
  if (typeof v === 'boolean') return v ? 'DOĞRU' : 'YANLIŞ'
  if (v instanceof Date) return v.toLocaleDateString('tr-TR')
  const o = v as { result?: unknown; text?: string; richText?: { text: string }[]; hyperlink?: string }
  if (o.result !== undefined) return cellValue(o.result)
  if (o.richText) return o.richText.map((t) => t.text).join('')
  if (o.text) return o.text
  return String(v)
}

async function readOds(bytes: Uint8Array): Promise<Sheet[]> {
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(bytes, { filter: (f) => f.name === 'content.xml' })
  const xml = new DOMParser().parseFromString(strFromU8(files['content.xml']), 'application/xml')
  const T = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0'
  const O = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0'
  return [...xml.getElementsByTagNameNS(T, 'table')].map((t) => {
    const rows: (string | number | null)[][] = []
    for (const r of t.getElementsByTagNameNS(T, 'table-row')) {
      const rep = Math.min(Number(r.getAttributeNS(T, 'number-rows-repeated') ?? 1), 1000)
      const row: (string | number | null)[] = []
      for (const c of r.children) {
        if (c.localName !== 'table-cell' && c.localName !== 'covered-table-cell') continue
        const n = Math.min(Number(c.getAttributeNS(T, 'number-columns-repeated') ?? 1), 1000)
        const type = c.getAttributeNS(O, 'value-type')
        const val = type === 'float' || type === 'currency' || type === 'percentage' ? Number(c.getAttributeNS(O, 'value')) : [...c.children].map((p) => p.textContent).join('\n') || null
        for (let i = 0; i < n; i++) row.push(val)
      }
      while (row.length && row[row.length - 1] === null) row.pop()
      for (let i = 0; i < rep; i++) rows.push([...row])
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop()
    return { name: t.getAttributeNS(T, 'name') ?? 'Sayfa', rows }
  })
}

async function sheetsToOds(sheets: Sheet[]): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate')
  const cell = (v: string | number | null) =>
    v === null || v === undefined
      ? '<table:table-cell/>'
      : typeof v === 'number'
        ? `<table:table-cell office:value-type="float" office:value="${v}"><text:p>${v}</text:p></table:table-cell>`
        : `<table:table-cell office:value-type="string"><text:p>${esc(String(v))}</text:p></table:table-cell>`
  const body = sheets
    .map((s) => `<table:table table:name="${esc(s.name)}">${s.rows.map((r) => `<table:table-row>${r.map(cell).join('') || '<table:table-cell/>'}</table:table-row>`).join('')}</table:table>`)
    .join('')
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3"><office:body><office:spreadsheet>${body}</office:spreadsheet></office:body></office:document-content>`
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`
  return zipSync({
    mimetype: [strToU8('application/vnd.oasis.opendocument.spreadsheet'), { level: 0 }],
    'content.xml': strToU8(content),
    'META-INF/manifest.xml': strToU8(manifest),
  })
}

const sheetsToHtml = (sheets: Sheet[]) =>
  sheets
    .map(
      (s) =>
        `${sheets.length > 1 ? `<h2>${esc(s.name)}</h2>` : ''}<table>${s.rows
          .map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${esc(String(c ?? ''))}</th>` : `<td${typeof c === 'number' ? ' style="text-align:right"' : ''}>${esc(c === null ? '' : typeof c === 'number' ? c.toLocaleString('tr-TR') : c)}</td>`)).join('')}</tr>`)
          .join('')}</table>`,
    )
    .join('')

// ---------------------------------------------------------------------------
// Dışa açık çalıştırıcılar

export interface DocResult {
  outputs: string[]
  notes: string[]
}

/** PDF → DOCX / PPTX / XLSX / EPUB / MD / TXT / HTML */
export async function convertPdf(files: ToolFileInfo[], o: ToolOptions, emit: Emit, cancelled: () => boolean): Promise<DocResult> {
  const api = window.mandal
  const format = o.format ?? 'docx'
  const res: DocResult = { outputs: [], notes: [] }
  for (let f = 0; f < files.length; f++) {
    if (cancelled()) break
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    const title = base(files[f].name)
    const pages = await readPdf(bytes, { withImages: format === 'pptx' || o.layoutMode === 'pages', onPage: (p) => emit((f + p * 0.85) / files.length) })
    if (!pages.length) continue
    const scanned = pages.filter((p) => p.text.replace(/\s/g, '').length < 20).length
    if (scanned && format !== 'pptx') res.notes.push(`${files[f].name}: ${scanned} sayfada metin yok (taranmış); bu sayfalar görsel olarak eklendi.`)
    let out: Uint8Array
    if (format === 'pptx') out = await pagesToPptx(pages, title)
    else if (format === 'xlsx') {
      const sheets = pagesToSheets(pages)
      if (!sheets.some((s) => s.rows.length)) throw new Error(`${files[f].name}: tablo olarak alınacak metin bulunamadı`)
      out = await sheetsToXlsx(sheets, title)
    } else {
      const html = pagesToHtml(pages)
      out = await fromHtml(format, html, title, o.layoutMode === 'pages' && format === 'docx' ? pages : undefined)
    }
    const path = await api.toolsWriteBeside(files[f].token, `${title}.${format}`, out)
    if (path) res.outputs.push(path)
  }
  emit(1)
  return res
}

async function fromHtml(format: string, html: string, title: string, pagesAsImages?: PdfPage[]): Promise<Uint8Array> {
  switch (format) {
    case 'docx':
      return htmlToDocx(html, title, pagesAsImages)
    case 'epub':
      return htmlToEpub(html, title)
    case 'md':
      return enc.encode(await htmlToMarkdown(html))
    case 'txt':
      return enc.encode('﻿' + htmlToText(html).replace(/\n/g, '\r\n'))
    case 'html':
      return enc.encode(htmlDocument(html, title))
    default:
      throw new Error(`Desteklenmeyen biçim: ${format}`)
  }
}

/** Belge (DOCX, MD, TXT, HTML, EPUB, RTF) → PDF / DOCX / MD / TXT / HTML / EPUB */
export async function convertDocument(files: ToolFileInfo[], o: ToolOptions, emit: Emit, cancelled: () => boolean): Promise<DocResult> {
  const api = window.mandal
  const format = o.format ?? 'pdf'
  const res: DocResult = { outputs: [], notes: [] }
  for (let f = 0; f < files.length; f++) {
    if (cancelled()) break
    emit(f / files.length)
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    const { html, title } = await toHtml(files[f], bytes)
    const name = `${title}.${format}`
    const path =
      format === 'pdf' ? await api.toolsHtmlToPdf(files[f].token, htmlDocument(html, title), name) : await api.toolsWriteBeside(files[f].token, name, await fromHtml(format, html, title))
    if (path) res.outputs.push(path)
  }
  emit(1)
  return res
}

/** Tablo (XLSX, ODS, CSV, TSV) → XLSX / ODS / CSV / TSV / PDF / HTML */
export async function convertSheet(files: ToolFileInfo[], o: ToolOptions, emit: Emit, cancelled: () => boolean): Promise<DocResult> {
  const api = window.mandal
  const format = o.format ?? 'xlsx'
  const res: DocResult = { outputs: [], notes: [] }
  for (let f = 0; f < files.length; f++) {
    if (cancelled()) break
    emit(f / files.length)
    const bytes = await api.toolsRead(files[f].token)
    if (!bytes) throw new Error(`${files[f].name} okunamadı`)
    const sheets = (await readSheets(files[f], bytes)).filter((s) => s.rows.length)
    if (!sheets.length) throw new Error(`${files[f].name}: tablo boş`)
    const title = base(files[f].name)
    const write = async (name: string, data: Uint8Array) => {
      const p = await api.toolsWriteBeside(files[f].token, name, data)
      if (p) res.outputs.push(p)
    }
    if (format === 'csv' || format === 'tsv') {
      // CSV/TSV tek sayfa tutar: her sayfa ayrı dosya
      for (const s of sheets) await write(sheets.length > 1 ? `${title} - ${s.name}.${format}` : `${title}.${format}`, enc.encode('﻿' + toDelimited(s.rows, format === 'tsv' ? '\t' : ',')))
      if (sheets.length > 1) res.notes.push(`${files[f].name}: ${sheets.length} sayfa ayrı dosyalara yazıldı.`)
    } else if (format === 'xlsx') await write(`${title}.xlsx`, await sheetsToXlsx(sheets, title))
    else if (format === 'ods') await write(`${title}.ods`, await sheetsToOds(sheets))
    else if (format === 'html') await write(`${title}.html`, enc.encode(htmlDocument(sheetsToHtml(sheets), title, 'body{margin:16px}')))
    else {
      const wide = Math.max(...sheets.map((s) => Math.max(0, ...s.rows.map((r) => r.length)))) > 6
      const p = await api.toolsHtmlToPdf(files[f].token, htmlDocument(sheetsToHtml(sheets), title, `@page{size:A4 ${wide ? 'landscape' : 'portrait'};margin:12mm}`), `${title}.pdf`)
      if (p) res.outputs.push(p)
    }
  }
  emit(1)
  return res
}
