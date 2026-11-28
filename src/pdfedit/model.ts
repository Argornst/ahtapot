// Düzenleyicideki nesneler ve kayıt komutlarına (DrawOp) çevrilmeleri.
import type { DrawOp, EraseBox, FontFamily, TextStyle } from '../../shared/pdfedit'
import { baselineRatio, measureText } from './pdf'

export type Tool = 'select' | 'edit' | 'text' | 'sign' | 'image' | 'pen' | 'highlight' | 'shape' | 'whiteout' | 'redact'
export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

interface Base {
  id: string
  /** Sayfa kaydının kimliği */
  page: string
}

export type TextObj = Base & { t: 'text'; x: number; y: number; text: string; style: TextStyle }
export type EditObj = Base & {
  t: 'edit'
  /** Düzenlenen satırın kimliği (sayfa içinde) */
  line: string
  x: number
  baseline: number
  /** Eski satırın kapladığı alan */
  box: Box
  text: string
  orig: string
  style: TextStyle
  /** Satırın ilk biçimi: hiçbir şey değişmediyse düzenleme atılır */
  origStyle: TextStyle
  bg: string
  chars: number
}
export type ImageObj = Base & Box & { t: 'image'; src: string; sig?: boolean }
export type PenObj = Base & { t: 'pen'; pts: number[]; color: string; width: number }
export type ShapeObj = Base & Box & { t: 'rect' | 'ellipse'; stroke: string; fill: string | null; width: number }
export type LineObj = Base & { t: 'line' | 'arrow'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
export type FillObj = Base & Box & { t: 'highlight' | 'whiteout' | 'redact'; color: string }

export type Obj = TextObj | EditObj | ImageObj | PenObj | ShapeObj | LineObj | FillObj

export interface PageEntry {
  id: string
  /** Asıl belgedeki sayfa; boş sayfa için null */
  src: number | null
  rotate: 0 | 90 | 180 | 270
  w: number
  h: number
}

export const uid = () => Math.random().toString(36).slice(2, 10)

export const LINE_HEIGHT = 1.2

export const DEFAULT_TEXT: TextStyle = { family: 'arial', size: 12, bold: false, italic: false, color: '#111827' }

export const INK = ['#111827', '#1d3fbf', '#c62828', '#0c8f61', '#e8a015', '#ffffff']
export const MARKERS = ['#ffe14d', '#8ff0a4', '#ff9ecb', '#9cd3ff']

/** Seçim ve taşıma için kutu */
export function bbox(o: Obj): Box {
  switch (o.t) {
    case 'text': {
      const lines = o.text.split('\n')
      const w = Math.max(8, ...lines.map((l) => measureText(l, o.style)))
      return { x: o.x, y: o.y, w, h: lines.length * o.style.size * LINE_HEIGHT }
    }
    case 'edit': {
      const w = Math.max(o.box.w, measureText(o.text, o.style))
      return { x: o.box.x, y: o.box.y, w, h: o.box.h }
    }
    case 'pen': {
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      for (let i = 0; i < o.pts.length; i += 2) {
        x0 = Math.min(x0, o.pts[i])
        x1 = Math.max(x1, o.pts[i])
        y0 = Math.min(y0, o.pts[i + 1])
        y1 = Math.max(y1, o.pts[i + 1])
      }
      const p = o.width / 2
      return { x: x0 - p, y: y0 - p, w: x1 - x0 + 2 * p, h: y1 - y0 + 2 * p }
    }
    case 'line':
    case 'arrow':
      return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) }
    default:
      return { x: o.x, y: o.y, w: o.w, h: o.h }
  }
}

export function moveObj(o: Obj, dx: number, dy: number): Obj {
  switch (o.t) {
    case 'edit':
      return o
    case 'pen':
      return { ...o, pts: o.pts.map((v, i) => v + (i % 2 ? dy : dx)) }
    case 'line':
    case 'arrow':
      return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy }
    default:
      return { ...o, x: o.x + dx, y: o.y + dy }
  }
}

/** Kutuyu yeni kutuya ölçekler (kalem çizgileri noktalarıyla birlikte) */
export function fitObj(o: Obj, from: Box, to: Box): Obj {
  const sx = from.w ? to.w / from.w : 1
  const sy = from.h ? to.h / from.h : 1
  const mapX = (x: number) => to.x + (x - from.x) * sx
  const mapY = (y: number) => to.y + (y - from.y) * sy
  switch (o.t) {
    case 'pen':
      return { ...o, pts: o.pts.map((v, i) => (i % 2 ? mapY(v) : mapX(v))) }
    case 'image':
    case 'rect':
    case 'ellipse':
    case 'highlight':
    case 'whiteout':
    case 'redact':
      return { ...o, x: to.x, y: to.y, w: Math.max(2, to.w), h: Math.max(2, to.h) }
    default:
      return o
  }
}

export const resizable = (o: Obj) => o.t === 'image' || o.t === 'rect' || o.t === 'ellipse' || o.t === 'highlight' || o.t === 'whiteout' || o.t === 'redact' || o.t === 'pen'
export const isText = (o: Obj): o is TextObj | EditObj => o.t === 'text' || o.t === 'edit'

/** Yumuşatılmış serbest çizgi (SVG yolu) */
export function penPath(pts: number[]): string {
  if (pts.length < 4) {
    const [x, y] = pts
    return `M ${x} ${y} L ${x + 0.01} ${y}`
  }
  let d = `M ${r(pts[0])} ${r(pts[1])}`
  for (let i = 2; i < pts.length - 2; i += 2) {
    const mx = (pts[i] + pts[i + 2]) / 2
    const my = (pts[i + 1] + pts[i + 3]) / 2
    d += ` Q ${r(pts[i])} ${r(pts[i + 1])} ${r(mx)} ${r(my)}`
  }
  d += ` L ${r(pts[pts.length - 2])} ${r(pts[pts.length - 1])}`
  return d
}
const r = (v: number) => Math.round(v * 100) / 100

/** Ok başı (dolu üçgen) */
export function arrowHead(o: LineObj): string {
  const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1)
  const len = Math.max(8, o.width * 4.2)
  const spread = 0.42
  const a = [o.x2 - len * Math.cos(ang - spread), o.y2 - len * Math.sin(ang - spread)]
  const b = [o.x2 - len * Math.cos(ang + spread), o.y2 - len * Math.sin(ang + spread)]
  return `M ${r(o.x2)} ${r(o.y2)} L ${r(a[0])} ${r(a[1])} L ${r(b[0])} ${r(b[1])} Z`
}

/** Ok gövdesi ucun üstüne taşmasın diye biraz kısaltılır */
export function arrowShaft(o: LineObj): string {
  const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1)
  const back = Math.max(8, o.width * 4.2) * 0.7
  return `M ${r(o.x1)} ${r(o.y1)} L ${r(o.x2 - back * Math.cos(ang))} ${r(o.y2 - back * Math.sin(ang))}`
}

export function textBaselines(o: TextObj): { text: string; baseline: number }[] {
  const ratio = baselineRatio(o.style)
  return o.text.split('\n').map((text, i) => ({ text, baseline: o.y + i * o.style.size * LINE_HEIGHT + ratio * o.style.size }))
}

function dataUrlBytes(url: string): { data: Uint8Array; mime: 'png' | 'jpg' } {
  const [head, b64] = url.split(',')
  const bin = atob(b64)
  const data = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
  return { data, mime: /jpe?g/i.test(head) ? 'jpg' : 'png' }
}

/** Z sırası: vurgular en altta, sonra örtüler ve şekiller, en üstte yazılar */
const LAYER: Record<Obj['t'], number> = { highlight: 0, whiteout: 1, redact: 1, rect: 2, ellipse: 2, pen: 2, line: 2, arrow: 2, image: 2, edit: 3, text: 3 }

export function pageOps(objs: Obj[]): { ops: DrawOp[]; erase: EraseBox[]; redact: boolean } {
  const ops: DrawOp[] = []
  const erase: EraseBox[] = []
  let redact = false
  const sorted = objs.map((o, i) => ({ o, i })).sort((a, b) => LAYER[a.o.t] - LAYER[b.o.t] || a.i - b.i)
  for (const { o } of sorted) {
    switch (o.t) {
      case 'text':
        for (const ln of textBaselines(o)) if (ln.text) ops.push({ k: 'text', x: o.x, baseline: ln.baseline, text: ln.text, style: o.style })
        break
      case 'edit':
        erase.push({ ...o.box, chars: o.chars, bg: o.bg })
        if (o.text.trim()) ops.push({ k: 'text', x: o.x, baseline: o.baseline, text: o.text, style: o.style })
        break
      case 'image':
        ops.push({ k: 'image', x: o.x, y: o.y, w: o.w, h: o.h, ...dataUrlBytes(o.src) })
        break
      case 'pen':
        ops.push({ k: 'path', d: penPath(o.pts), stroke: o.color, width: o.width })
        break
      case 'rect':
        ops.push({ k: 'rect', x: o.x, y: o.y, w: o.w, h: o.h, stroke: o.stroke, fill: o.fill ?? undefined, width: o.width })
        break
      case 'ellipse':
        ops.push({ k: 'ellipse', cx: o.x + o.w / 2, cy: o.y + o.h / 2, rx: o.w / 2, ry: o.h / 2, stroke: o.stroke, fill: o.fill ?? undefined, width: o.width })
        break
      case 'line':
        ops.push({ k: 'path', d: `M ${o.x1} ${o.y1} L ${o.x2} ${o.y2}`, stroke: o.color, width: o.width })
        break
      case 'arrow':
        ops.push({ k: 'path', d: arrowShaft(o), stroke: o.color, width: o.width })
        ops.push({ k: 'path', d: arrowHead(o), fill: o.color, width: 0 })
        break
      case 'highlight':
        ops.push({ k: 'rect', x: o.x, y: o.y, w: o.w, h: o.h, fill: o.color, opacity: 0.45, multiply: true })
        break
      case 'whiteout':
        ops.push({ k: 'rect', x: o.x, y: o.y, w: o.w, h: o.h, fill: o.color })
        break
      case 'redact':
        ops.push({ k: 'rect', x: o.x, y: o.y, w: o.w, h: o.h, fill: '#000000' })
        redact = true
        break
    }
  }
  return { ops, erase, redact }
}

export const FAMILY_LABEL: Record<FontFamily, string> = {
  arial: 'Arial',
  calibri: 'Calibri',
  segoe: 'Segoe UI',
  verdana: 'Verdana',
  tahoma: 'Tahoma',
  times: 'Times New Roman',
  georgia: 'Georgia',
  courier: 'Courier New',
}
