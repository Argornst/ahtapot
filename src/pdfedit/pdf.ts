// pdf.js yardımcıları: belge açma, sayfa çizme, metin satırları, form alanları, renk örnekleme.
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { FONT_FAMILIES, viewToPdfMatrix, type FontFamily, type TextStyle } from '../../shared/pdfedit'

type PdfJs = typeof import('pdfjs-dist')
let libPromise: Promise<PdfJs> | null = null

export function pdfjs(): Promise<PdfJs> {
  libPromise ??= (async () => {
    const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs')])
    ;(globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker
    return lib
  })()
  return libPromise
}

const ASSETS = 'mandal://pdfjs/'

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const lib = await pdfjs()
  return lib.getDocument({
    data: bytes.slice(),
    // Yazı tipinin gerçek adı ("ABCDEF+Calibri-Bold") düzenlenen satırı aynı yazı tipiyle yazmak için gerekli
    fontExtraProperties: true,
    cMapUrl: ASSETS + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: ASSETS + 'standard_fonts/',
    wasmUrl: ASSETS + 'wasm/',
  }).promise
}

export interface PageInfo {
  /** Asıl belgedeki sıra (0'dan) */
  index: number
  /** Görünüm alanı boyutu (puan) */
  w: number
  h: number
  /** Kayıt matrisi */
  matrix: number[]
  /** PDF → görünüm (ölçek 1) */
  transform: number[]
}

export async function pageInfos(doc: PDFDocumentProxy): Promise<PageInfo[]> {
  const out: PageInfo[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i)
    const vp = p.getViewport({ scale: 1 })
    out.push({ index: i - 1, w: vp.width, h: vp.height, matrix: viewToPdfMatrix(vp.transform, vp.height), transform: vp.transform })
  }
  return out
}

// ---------------------------------------------------------------------------
// Metin satırları

export interface TextLine {
  id: string
  x: number
  /** Taban çizgisi (görünüm alanı, y aşağı) */
  baseline: number
  /** Örtü kutusu */
  top: number
  w: number
  h: number
  size: number
  text: string
  family: FontFamily
  bold: boolean
  italic: boolean
}

interface RawItem {
  str: string
  x: number
  y: number
  w: number
  size: number
  fontName: string
}

const SANS_HINTS: [RegExp, FontFamily][] = [
  [/calibri|carlito/i, 'calibri'],
  [/segoe/i, 'segoe'],
  [/verdana/i, 'verdana'],
  [/tahoma/i, 'tahoma'],
  [/arial|helvetica|liberationsans|arimo/i, 'arial'],
]
const SERIF_HINTS: [RegExp, FontFamily][] = [
  [/georgia/i, 'georgia'],
  [/times|liberationserif|tinos|cambria|garamond|book|minion|serif/i, 'times'],
]

function guessFamily(fallback: string, fontName: string, pageFonts: string[], fontObj: { bold?: boolean; italic?: boolean; black?: boolean } | null): Pick<TextLine, 'family' | 'bold' | 'italic'> {
  const name = fontName.replace(/^[A-Z]{6}\+/, '')
  const bold = !!fontObj?.bold || !!fontObj?.black || /bold|black|heavy|semibold|demi|,b$/i.test(name)
  const italic = !!fontObj?.italic || /italic|oblique|,i$|-it$/i.test(name)
  // Önce bu yazının kendi yazı tipi adı, yoksa sayfadaki yazı tiplerinden ipucu
  for (const hint of name ? [name] : []) {
    if (/courier|consol|mono/i.test(hint)) return { family: 'courier', bold, italic }
    const serif = SERIF_HINTS.find(([re]) => re.test(hint))
    if (serif && !/sans/i.test(hint)) return { family: serif[1], bold, italic }
    const sans = SANS_HINTS.find(([re]) => re.test(hint))
    if (sans) return { family: sans[1], bold, italic }
  }
  const names = pageFonts.join(' ')
  let family: FontFamily
  if (/mono/i.test(fallback)) family = 'courier'
  else if (/serif/i.test(fallback) && !/sans/i.test(fallback)) family = SERIF_HINTS.find(([re]) => re.test(names))?.[1] ?? 'times'
  else family = SANS_HINTS.find(([re]) => re.test(names))?.[1] ?? 'arial'
  return { family, bold, italic }
}

/** Sayfadaki yatay metni satırlara toplar (sütunlar arası büyük boşluklar ayrı satır sayılır). */
export async function textLines(page: PDFPageProxy, pageFonts: string[]): Promise<TextLine[]> {
  const lib = await pdfjs()
  const vp = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const raw: RawItem[] = []
  for (const it of content.items) {
    if (!('str' in it) || !it.str) continue
    const t = lib.Util.transform(vp.transform, it.transform)
    // Yalnızca yatay yazı
    if (Math.abs(t[1]) > 0.01 * Math.abs(t[0]) || Math.abs(t[2]) > 0.01 * Math.abs(t[3])) continue
    const size = Math.hypot(t[2], t[3])
    if (size < 2) continue
    raw.push({ str: it.str, x: t[4], y: t[5], w: it.width * (Math.abs(t[0]) / Math.hypot(it.transform[0], it.transform[1]) || 1), size, fontName: it.fontName })
  }
  raw.sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.size, b.size) * 0.3 ? a.x - b.x : a.y - b.y))

  const lines: TextLine[] = []
  let cur: { items: RawItem[]; text: string; end: number } | null = null
  const fontOf = (name: string) => {
    try {
      return page.commonObjs.has(name) ? (page.commonObjs.get(name) as { bold?: boolean; italic?: boolean; black?: boolean; name?: string }) : null
    } catch {
      return null
    }
  }
  const close = () => {
    if (!cur) return
    const text = cur.text.replace(/\s+$/, '')
    const first = cur.items.find((i) => i.str.trim()) ?? cur.items[0]
    if (text.trim()) {
      const size = Math.max(...cur.items.map((i) => i.size))
      const x = cur.items[0].x
      const style = content.styles[first.fontName]
      const fo = fontOf(first.fontName)
      const fam = guessFamily(style?.fontFamily ?? 'sans-serif', fo?.name ?? '', pageFonts, fo)
      const baseline = first.y
      const top = baseline - size * 0.92
      lines.push({ id: `${Math.round(x * 10)}:${Math.round(baseline * 10)}`, x, baseline, top, w: Math.max(4, cur.end - x), h: size * 1.2, size: Math.round(size * 10) / 10, text, ...fam })
    }
    cur = null
  }
  for (const it of raw) {
    if (cur) {
      const last = cur.items[cur.items.length - 1]
      const sameLine = Math.abs(it.y - last.y) < last.size * 0.3 && Math.abs(it.size - last.size) < last.size * 0.35
      const gap = it.x - cur.end
      if (sameLine && gap > -last.size * 0.6 && gap < last.size * 1.6) {
        if (gap > last.size * 0.12 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += ' '
        cur.text += it.str
        cur.items.push(it)
        cur.end = Math.max(cur.end, it.x + it.w)
        continue
      }
      close()
    }
    cur = { items: [it], text: it.str, end: it.x + it.w }
  }
  close()
  return lines
}

// ---------------------------------------------------------------------------
// Form alanları

export interface FormField {
  /** Tam alan adı */
  name: string
  id: string
  type: 'text' | 'check' | 'radio' | 'choice'
  /** Görünüm alanında */
  x: number
  y: number
  w: number
  h: number
  value: string | boolean
  /** Onay kutusu ve seçenek düğmesi için "açık" değeri */
  on?: string
  options?: { value: string; label: string }[]
  multiline?: boolean
  readOnly?: boolean
  maxLen?: number
  fontSize?: number
  align?: number
}

export async function formFields(page: PDFPageProxy): Promise<FormField[]> {
  const vp = page.getViewport({ scale: 1 })
  const annots = (await page.getAnnotations({ intent: 'display' })) as Record<string, unknown>[]
  const out: FormField[] = []
  for (const a of annots) {
    if (a.subtype !== 'Widget' || !a.fieldName || a.hidden) continue
    const r0 = a.rect as number[]
    const [x1, y1] = vp.convertToViewportPoint(r0[0], r0[1]) as number[]
    const [x2, y2] = vp.convertToViewportPoint(r0[2], r0[3]) as number[]
    const rect = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
    const base = {
      name: String(a.fieldName),
      id: String(a.id),
      x: rect[0],
      y: rect[1],
      w: rect[2] - rect[0],
      h: rect[3] - rect[1],
      readOnly: !!a.readOnly,
    }
    if (a.fieldType === 'Tx') {
      const da = String(a.defaultAppearanceData && (a.defaultAppearanceData as { fontSize?: number }).fontSize || '')
      out.push({
        ...base,
        type: 'text',
        value: typeof a.fieldValue === 'string' ? a.fieldValue : '',
        multiline: !!a.multiLine,
        maxLen: typeof a.maxLen === 'number' && a.maxLen > 0 ? a.maxLen : undefined,
        fontSize: Number(da) || undefined,
        align: typeof a.textAlignment === 'number' ? a.textAlignment : 0,
      })
    } else if (a.fieldType === 'Btn' && a.checkBox) {
      const on = String(a.exportValue ?? 'Yes')
      out.push({ ...base, type: 'check', on, value: !!a.fieldValue && a.fieldValue !== 'Off' })
    } else if (a.fieldType === 'Btn' && a.radioButton) {
      const on = String(a.buttonValue ?? '')
      out.push({ ...base, type: 'radio', on, value: typeof a.fieldValue === 'string' ? a.fieldValue : '' })
    } else if (a.fieldType === 'Ch') {
      const opts = ((a.options as { exportValue?: string; displayValue?: string }[]) ?? []).map((o) => ({ value: String(o.exportValue ?? o.displayValue ?? ''), label: String(o.displayValue ?? o.exportValue ?? '') }))
      const v = Array.isArray(a.fieldValue) ? String(a.fieldValue[0] ?? '') : typeof a.fieldValue === 'string' ? a.fieldValue : ''
      out.push({ ...base, type: 'choice', options: opts, value: v })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Renk ve yazı tipi ölçüleri

const toHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

/** Satırın zemin ve yazı rengini çizilmiş sayfadan örnekler. */
export function sampleColors(canvas: HTMLCanvasElement, box: { x: number; y: number; w: number; h: number }, k: number): { text: string; bg: string } {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const x = Math.max(0, Math.floor(box.x * k))
  const y = Math.max(0, Math.floor(box.y * k))
  const w = Math.min(canvas.width - x, Math.ceil(box.w * k))
  const h = Math.min(canvas.height - y, Math.ceil(box.h * k))
  if (!ctx || w < 2 || h < 2) return { text: '#000000', bg: '#ffffff' }
  const d = ctx.getImageData(x, y, w, h).data
  // Zemin: kenar piksellerinin en sık rengi
  const counts = new Map<number, number>()
  const edge = (px: number, py: number) => {
    const o = (py * w + px) * 4
    const key = ((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (let px = 0; px < w; px++) {
    edge(px, 0)
    edge(px, h - 1)
  }
  for (let py = 0; py < h; py++) {
    edge(0, py)
    edge(w - 1, py)
  }
  let bgKey = 0
  let best = -1
  for (const [kk, c] of counts) if (c > best) [bgKey, best] = [kk, c]
  const bg = [((bgKey >> 10) & 31) * 8 + 4, ((bgKey >> 5) & 31) * 8 + 4, (bgKey & 31) * 8 + 4]
  // Yazı: zeminden en uzak piksellerin ortalaması
  let max = 0
  const dist = (o: number) => Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2])
  for (let o = 0; o < d.length; o += 4) max = Math.max(max, dist(o))
  if (max < 60) return { text: '#000000', bg: toHex(bg[0], bg[1], bg[2]) }
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let o = 0; o < d.length; o += 4) {
    if (dist(o) >= max * 0.8) {
      r += d[o]
      g += d[o + 1]
      b += d[o + 2]
      n++
    }
  }
  return { text: toHex(r / n, g / n, b / n), bg: toHex(bg[0], bg[1], bg[2]) }
}

export const familyCss = (f: FontFamily) => FONT_FAMILIES.find((x) => x.id === f)?.css ?? 'Arial, sans-serif'

export function fontCss(s: Pick<TextStyle, 'family' | 'bold' | 'italic'>, sizePx: number) {
  return `${s.italic ? 'italic ' : ''}${s.bold ? '700' : '400'} ${sizePx}px ${familyCss(s.family)}`
}

const baselineCache = new Map<string, number>()
/** Satır yüksekliği 1.2 olan bir kutuda taban çizgisinin kutunun üstünden uzaklığı (yazı boyutunun katı). */
export function baselineRatio(s: Pick<TextStyle, 'family' | 'bold' | 'italic'>): number {
  const key = `${s.family}|${s.bold}|${s.italic}`
  const hit = baselineCache.get(key)
  if (hit !== undefined) return hit
  const box = document.createElement('div')
  box.style.cssText = `position:absolute;left:-9999px;top:0;font:${fontCss(s, 100)};line-height:120px;white-space:pre`
  const mark = document.createElement('span')
  mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
  box.append('Hg', mark)
  document.body.append(box)
  const r = (mark.getBoundingClientRect().top - box.getBoundingClientRect().top) / 100
  box.remove()
  const v = r > 0.5 && r < 1.2 ? r : 0.95
  baselineCache.set(key, v)
  return v
}

let measureCtx: CanvasRenderingContext2D | null = null
export function measureText(text: string, s: Pick<TextStyle, 'family' | 'bold' | 'italic' | 'size'>): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return text.length * s.size * 0.5
  measureCtx.font = fontCss(s, s.size)
  return measureCtx.measureText(text).width
}
