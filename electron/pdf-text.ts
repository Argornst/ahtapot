// PDF içerik akışından metin silme.
//
// "Metni düzenle" ile değiştirilen satırların asıl harfleri yalnızca üstü örtülerek değil, sayfanın
// içerik akışından çıkarılarak kaldırılır: kopyalama, arama ve metin çıkarma eski yazıyı bulamaz.
// Her harfin konumu (metin matrisi, CTM, yazı tipi genişlikleri) izlenir; kutunun içine düşen
// harfler aynı genişlikte boşlukla (TJ sayısı) değiştirilir, böylece satırdaki diğer harfler kaymaz.
import { Encodings, Font as StdFont, type IFontNames } from '@pdf-lib/standard-fonts'
import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, type PDFDocument, type PDFPage } from 'pdf-lib'
import { composeMatrix } from '../shared/pdfedit'

/** Kullanıcı alanında (PDF koordinatı) dikdörtgen */
export interface UserBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

// ---------------------------------------------------------------------------
// Belirteçler

type Operand = number | string /* ad */ | Uint8Array /* dize */ | Operand[] | { dict: true } | boolean | null

interface Op {
  op: string
  args: Operand[]
  start: number
  end: number
}

const WS = new Set([0, 9, 10, 12, 13, 32])
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37])

function parseContent(b: Uint8Array): Op[] {
  const ops: Op[] = []
  let i = 0
  let args: Operand[] = []
  let argStart = -1
  const n = b.length

  const skipWs = () => {
    while (i < n) {
      if (WS.has(b[i])) i++
      else if (b[i] === 37) {
        while (i < n && b[i] !== 10 && b[i] !== 13) i++
      } else break
    }
  }

  const readLiteral = (): Uint8Array => {
    // i, '(' karakterinin hemen sonrası
    const out: number[] = []
    let depth = 1
    while (i < n) {
      const c = b[i++]
      if (c === 92) {
        const e = b[i++]
        if (e === 110) out.push(10)
        else if (e === 114) out.push(13)
        else if (e === 116) out.push(9)
        else if (e === 98) out.push(8)
        else if (e === 102) out.push(12)
        else if (e === 13) {
          if (b[i] === 10) i++
        } else if (e === 10) {
          /* satır devamı */
        } else if (e >= 48 && e <= 55) {
          let v = e - 48
          for (let k = 0; k < 2 && b[i] >= 48 && b[i] <= 55; k++) v = v * 8 + (b[i++] - 48)
          out.push(v & 255)
        } else out.push(e)
      } else if (c === 40) {
        depth++
        out.push(c)
      } else if (c === 41) {
        if (--depth === 0) break
        out.push(c)
      } else out.push(c)
    }
    return new Uint8Array(out)
  }

  const readHex = (): Uint8Array => {
    const digits: number[] = []
    while (i < n && b[i] !== 62) {
      const c = b[i++]
      const v = c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1
      if (v >= 0) digits.push(v)
    }
    i++ // '>'
    if (digits.length % 2) digits.push(0)
    const out = new Uint8Array(digits.length / 2)
    for (let k = 0; k < out.length; k++) out[k] = digits[2 * k] * 16 + digits[2 * k + 1]
    return out
  }

  const readToken = (): string => {
    const s = i
    while (i < n && !WS.has(b[i]) && !DELIM.has(b[i])) i++
    return String.fromCharCode(...b.subarray(s, i))
  }

  const readValue = (): Operand | { op: string } => {
    const c = b[i]
    if (c === 40) {
      i++
      return readLiteral()
    }
    if (c === 60) {
      if (b[i + 1] === 60) {
        i += 2
        // sözlük: >> görünene kadar değerleri atla
        let depth = 1
        while (i < n && depth > 0) {
          skipWs()
          if (b[i] === 62 && b[i + 1] === 62) {
            i += 2
            depth--
          } else if (b[i] === 60 && b[i + 1] === 60) {
            i += 2
            depth++
          } else if (b[i] === 40) {
            i++
            readLiteral()
          } else if (b[i] === 60) {
            i++
            readHex()
          } else if (b[i] === 47) {
            i++
            readToken()
          } else if (b[i] === 91 || b[i] === 93) i++
          else readToken() || i++
        }
        return { dict: true }
      }
      i++
      return readHex()
    }
    if (c === 91) {
      i++
      const arr: Operand[] = []
      for (;;) {
        skipWs()
        if (i >= n) break
        if (b[i] === 93) {
          i++
          break
        }
        const v = readValue()
        if (v && typeof v === 'object' && 'op' in v) arr.push(v.op) // dizide işleç olmaz; ad gibi sakla
        else arr.push(v as Operand)
      }
      return arr
    }
    if (c === 47) {
      i++
      return readToken()
    }
    const t = readToken()
    if (!t) {
      i++
      return null
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return parseFloat(t)
    if (t === 'true') return true
    if (t === 'false') return false
    if (t === 'null') return null
    return { op: t }
  }

  while (i < n) {
    skipWs()
    if (i >= n) break
    const at = i
    if (argStart < 0) argStart = at
    const v = readValue()
    if (v && typeof v === 'object' && 'op' in v) {
      const end = i
      ops.push({ op: v.op, args, start: argStart, end })
      args = []
      argStart = -1
      if (v.op === 'ID') {
        // Satır içi görüntü verisi: boşluk + EI + boşluk görünene kadar
        i++
        while (i < n - 2 && !(WS.has(b[i]) && b[i + 1] === 69 && b[i + 2] === 73 && (i + 3 >= n || WS.has(b[i + 3]) || DELIM.has(b[i + 3])))) i++
        i += 3
        ops[ops.length - 1].end = i
        ops[ops.length - 1].op = 'ID…EI'
      }
    } else {
      args.push(v as Operand)
    }
  }
  return ops
}

// ---------------------------------------------------------------------------
// Yazı tipi ölçüleri

interface Metrics {
  /** Bir karakter kodu kaç bayt */
  bytes: 1 | 2
  /** Kodun genişliği, metin alanı biriminde (yazı boyutu 1 için) */
  width(code: number): number
  vertical: boolean
}

let winAnsiNames: Map<number, string> | null = null
function winAnsi(): Map<number, string> {
  if (winAnsiNames) return winAnsiNames
  const m = new Map<number, string>()
  for (const cp of Encodings.WinAnsi.supportedCodePoints) {
    const { code, name } = Encodings.WinAnsi.encodeUnicodeCodePoint(cp)
    if (!m.has(code)) m.set(code, name)
  }
  return (winAnsiNames = m)
}

const STD14: Record<string, IFontNames> = {
  Helvetica: 'Helvetica',
  'Helvetica-Bold': 'Helvetica-Bold',
  'Helvetica-Oblique': 'Helvetica-Oblique',
  'Helvetica-BoldOblique': 'Helvetica-BoldOblique',
  Arial: 'Helvetica',
  'Arial,Bold': 'Helvetica-Bold',
  'Arial,Italic': 'Helvetica-Oblique',
  'Arial,BoldItalic': 'Helvetica-BoldOblique',
  'Times-Roman': 'Times-Roman',
  'Times-Bold': 'Times-Bold',
  'Times-Italic': 'Times-Italic',
  'Times-BoldItalic': 'Times-BoldItalic',
  TimesNewRoman: 'Times-Roman',
  Courier: 'Courier',
  'Courier-Bold': 'Courier-Bold',
  'Courier-Oblique': 'Courier-Oblique',
  'Courier-BoldOblique': 'Courier-BoldOblique',
  Symbol: 'Symbol',
  ZapfDingbats: 'ZapfDingbats',
}

const num = (o: unknown, d = 0) => (o instanceof PDFNumber ? o.asNumber() : d)

function metricsOf(doc: PDFDocument, fontRef: unknown): Metrics {
  const fallback: Metrics = { bytes: 1, width: () => 0.5, vertical: false }
  const font = doc.context.lookupMaybe(fontRef as PDFRef, PDFDict)
  if (!font) return fallback
  const subtype = font.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText()
  if (subtype === 'Type0') {
    const enc = font.lookup(PDFName.of('Encoding'))
    const encName = enc instanceof PDFName ? enc.decodeText() : ''
    const vertical = /-V$/.test(encName)
    const desc = font.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray)
    const cid = desc ? doc.context.lookupMaybe(desc.get(0), PDFDict) : undefined
    const dw = cid ? num(cid.lookup(PDFName.of('DW')), 1000) : 1000
    const widths = new Map<number, number>()
    const w = cid?.lookupMaybe(PDFName.of('W'), PDFArray)
    if (w) {
      for (let k = 0; k < w.size(); ) {
        const first = num(w.lookup(k))
        const next = w.lookup(k + 1)
        if (next instanceof PDFArray) {
          for (let j = 0; j < next.size(); j++) widths.set(first + j, num(next.lookup(j)))
          k += 2
        } else {
          const last = num(next)
          const val = num(w.lookup(k + 2))
          if (last - first < 65536) for (let c = first; c <= last; c++) widths.set(c, val)
          k += 3
        }
      }
    }
    return { bytes: 2, width: (c) => (widths.get(c) ?? dw) / 1000, vertical }
  }

  const first = num(font.lookup(PDFName.of('FirstChar')), 0)
  const widthsArr = font.lookupMaybe(PDFName.of('Widths'), PDFArray)
  const fd = font.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict)
  const missing = fd ? num(fd.lookup(PDFName.of('MissingWidth')), 0) : 0
  if (subtype === 'Type3') {
    const fm = font.lookupMaybe(PDFName.of('FontMatrix'), PDFArray)
    const scale = fm ? num(fm.lookup(0), 0.001) : 0.001
    return { bytes: 1, width: (c) => (widthsArr ? num(widthsArr.lookup(c - first), missing) : missing) * scale, vertical: false }
  }
  if (widthsArr) {
    return {
      bytes: 1,
      width: (c) => {
        const k = c - first
        return (k >= 0 && k < widthsArr.size() ? num(widthsArr.lookup(k), missing) : missing) / 1000
      },
      vertical: false,
    }
  }
  // Gömülü genişliği olmayan standart yazı tipleri
  const base = font.lookupMaybe(PDFName.of('BaseFont'), PDFName)?.decodeText().replace(/^[A-Z]{6}\+/, '') ?? ''
  const std = STD14[base]
  if (std) {
    try {
      const f = StdFont.load(std)
      const names = winAnsi()
      const diffs = new Map<number, string>()
      const enc = font.lookup(PDFName.of('Encoding'))
      const encDict = enc instanceof PDFDict ? enc : enc instanceof PDFRef ? doc.context.lookupMaybe(enc, PDFDict) : undefined
      const d = encDict?.lookupMaybe(PDFName.of('Differences'), PDFArray)
      if (d) {
        let code = 0
        for (let k = 0; k < d.size(); k++) {
          const v = d.lookup(k)
          if (v instanceof PDFNumber) code = v.asNumber()
          else if (v instanceof PDFName) diffs.set(code++, v.decodeText())
        }
      }
      return {
        bytes: 1,
        width: (c) => {
          const name = diffs.get(c) ?? names.get(c)
          const wv = name ? f.getWidthOfGlyph(name) : undefined
          return (typeof wv === 'number' ? wv : 500) / 1000
        },
        vertical: false,
      }
    } catch {
      /* alttakine düş */
    }
  }
  return fallback
}

// ---------------------------------------------------------------------------
// Silme

interface TextState {
  ctm: number[]
  tc: number
  tw: number
  th: number
  tl: number
  ts: number
  font: string | null
  size: number
}

const fmt = (v: number) => {
  const r = Math.round(v * 1000) / 1000
  return Object.is(r, -0) ? '0' : String(r)
}
const hexOf = (bytes: Uint8Array) => '<' + Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('') + '>'

function contentBytes(doc: PDFDocument, page: PDFPage): Uint8Array | null {
  const contents = page.node.get(PDFName.of('Contents'))
  const streams: PDFStream[] = []
  const resolved = contents instanceof PDFRef ? doc.context.lookup(contents) : contents
  if (resolved instanceof PDFStream) streams.push(resolved)
  else if (resolved instanceof PDFArray) {
    for (let k = 0; k < resolved.size(); k++) {
      const s = resolved.lookup(k)
      if (s instanceof PDFStream) streams.push(s)
    }
  }
  if (!streams.length) return null
  const parts: Uint8Array[] = []
  for (const s of streams) {
    if (s instanceof PDFRawStream) parts.push(decodePDFRawStream(s).decode())
    else parts.push(s.getContents())
    parts.push(new Uint8Array([10]))
  }
  const total = parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(total)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/**
 * Kutuların içine düşen harfleri sayfanın içerik akışından siler.
 * Her kutu için silinen harf sayısını döndürür. Form nesnelerinin (XObject) içindeki yazılara dokunmaz.
 */
export function eraseTextInBoxes(doc: PDFDocument, page: PDFPage, boxes: UserBox[]): number[] {
  const counts = boxes.map(() => 0)
  if (!boxes.length) return counts
  const bytes = contentBytes(doc, page)
  if (!bytes) return counts
  let ops: Op[]
  try {
    ops = parseContent(bytes)
  } catch {
    return counts
  }
  const fontDict = page.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict)
  const metricsCache = new Map<string, Metrics>()
  const metrics = (name: string | null): Metrics => {
    if (!name) return { bytes: 1, width: () => 0.5, vertical: false }
    let m = metricsCache.get(name)
    if (!m) {
      m = metricsOf(doc, fontDict?.get(PDFName.of(name)))
      metricsCache.set(name, m)
    }
    return m
  }

  const stack: TextState[] = []
  let st: TextState = { ctm: [1, 0, 0, 1, 0, 0], tc: 0, tw: 0, th: 1, tl: 0, ts: 0, font: null, size: 0 }
  let tm = [1, 0, 0, 1, 0, 0]
  let tlm = [1, 0, 0, 1, 0, 0]
  const edits: { start: number; end: number; text: string }[] = []

  const inside = (x: number, y: number) => {
    for (let k = 0; k < boxes.length; k++) {
      const b = boxes[k]
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return k
    }
    return -1
  }

  /** Dizeyi harf harf yürür; kutudaki harfleri boşluğa çevirir. Yeni TJ öğelerini ve değişiklik olup olmadığını döndürür. */
  const walk = (items: Operand[]): { out: (Uint8Array | number)[]; changed: boolean } => {
    const m = metrics(st.font)
    const out: (Uint8Array | number)[] = []
    let changed = false
    const size = st.size || 1
    for (const it of items) {
      if (typeof it === 'number') {
        out.push(it)
        tm = composeMatrix(tm, [1, 0, 0, 1, (-it / 1000) * size * st.th, 0])
        continue
      }
      if (!(it instanceof Uint8Array)) continue
      let keep: number[] = []
      const flush = () => {
        if (keep.length) out.push(new Uint8Array(keep))
        keep = []
      }
      for (let p = 0; p + m.bytes <= it.length; p += m.bytes) {
        const code = m.bytes === 2 ? (it[p] << 8) | it[p + 1] : it[p]
        const w0 = m.width(code)
        const space = m.bytes === 1 && code === 32 ? st.tw : 0
        const adv = (w0 * size + st.tc + space) * st.th
        // Harfin ortası (metin alanında) → kullanıcı alanı
        const full = composeMatrix(st.ctm, tm)
        const cx = (w0 * size * st.th) / 2
        const cy = st.ts + size * 0.35
        const ux = full[0] * cx + full[2] * cy + full[4]
        const uy = full[1] * cx + full[3] * cy + full[5]
        const k = m.vertical ? -1 : inside(ux, uy)
        if (k >= 0) {
          flush()
          // Aynı ilerlemeyi sayıyla koru: tx = -(n/1000)·Tfs·Th → n = -adv/(Tfs·Th)·1000
          out.push(-(adv / (size * st.th)) * 1000)
          if (!(m.bytes === 1 && code === 32)) counts[k]++
          changed = true
        } else {
          for (let q = 0; q < m.bytes; q++) keep.push(it[p + q])
        }
        tm = composeMatrix(tm, [1, 0, 0, 1, adv, 0])
      }
      flush()
    }
    return { out, changed }
  }

  const tjText = (out: (Uint8Array | number)[]) => '[' + out.map((v) => (typeof v === 'number' ? fmt(v) : hexOf(v))).join(' ') + '] TJ'

  for (const o of ops) {
    const a = o.args
    const n0 = typeof a[0] === 'number' ? a[0] : 0
    const n1 = typeof a[1] === 'number' ? a[1] : 0
    switch (o.op) {
      case 'q':
        stack.push({ ...st, ctm: [...st.ctm] })
        break
      case 'Q':
        if (stack.length) st = stack.pop()!
        break
      case 'cm':
        if (a.length === 6 && a.every((v) => typeof v === 'number')) st.ctm = composeMatrix(st.ctm, a as number[])
        break
      case 'BT':
        tm = [1, 0, 0, 1, 0, 0]
        tlm = [1, 0, 0, 1, 0, 0]
        break
      case 'Tc':
        st.tc = n0
        break
      case 'Tw':
        st.tw = n0
        break
      case 'Tz':
        st.th = n0 / 100
        break
      case 'TL':
        st.tl = n0
        break
      case 'Ts':
        st.ts = n0
        break
      case 'Tf':
        st.font = typeof a[0] === 'string' ? a[0] : null
        st.size = n1
        break
      case 'Td':
        tlm = composeMatrix(tlm, [1, 0, 0, 1, n0, n1])
        tm = [...tlm]
        break
      case 'TD':
        st.tl = -n1
        tlm = composeMatrix(tlm, [1, 0, 0, 1, n0, n1])
        tm = [...tlm]
        break
      case 'Tm':
        if (a.length === 6 && a.every((v) => typeof v === 'number')) {
          tlm = [...(a as number[])]
          tm = [...tlm]
        }
        break
      case 'T*':
        tlm = composeMatrix(tlm, [1, 0, 0, 1, 0, -st.tl])
        tm = [...tlm]
        break
      case 'Tj':
      case 'TJ':
      case "'":
      case '"': {
        let prefix = ''
        let items: Operand[]
        if (o.op === "'" || o.op === '"') {
          if (o.op === '"') {
            st.tw = n0
            st.tc = n1
            prefix = `${fmt(n0)} Tw ${fmt(n1)} Tc `
          }
          tlm = composeMatrix(tlm, [1, 0, 0, 1, 0, -st.tl])
          tm = [...tlm]
          prefix += 'T* '
          items = [a[a.length - 1]]
        } else if (o.op === 'TJ') {
          items = Array.isArray(a[0]) ? (a[0] as Operand[]) : []
        } else items = [a[0]]
        const { out, changed } = walk(items)
        if (changed) edits.push({ start: o.start, end: o.end, text: prefix + tjText(out) })
        break
      }
    }
  }

  if (!edits.length) return counts
  // Yeni içerik akışı
  const parts: Uint8Array[] = []
  let last = 0
  const enc = new TextEncoder()
  for (const e of edits) {
    parts.push(bytes.subarray(last, e.start), enc.encode(e.text))
    last = e.end
  }
  parts.push(bytes.subarray(last))
  const total = parts.reduce((s, p) => s + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) {
    out.set(p, off)
    off += p.length
  }
  const ref = doc.context.register(doc.context.flateStream(out))
  page.node.set(PDFName.of('Contents'), ref)
  return counts
}
