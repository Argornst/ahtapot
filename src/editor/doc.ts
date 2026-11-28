// Düzenleyicinin belge modeli: şekiller, çizim, isabet testi.
// Tüm koordinatlar görselin piksel koordinatlarındadır.

export type Tool = 'select' | 'rect' | 'ellipse' | 'arrow' | 'line' | 'pen' | 'marker' | 'text' | 'step' | 'pixelate' | 'crop'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface Base {
  id: string
  color: string
  /** Çizgi kalınlığı / yazı boyutu / adım dairesi yarıçapı (görsel pikseli) */
  size: number
}

export type BoxShape = Base & Rect & { type: 'rect' | 'ellipse' | 'marker' | 'pixelate' }
export type LineShape = Base & { type: 'arrow' | 'line'; x1: number; y1: number; x2: number; y2: number }
export type PenShape = Base & { type: 'pen'; pts: number[] }
export type TextShape = Base & { type: 'text'; x: number; y: number; text: string }
export type StepShape = Base & { type: 'step'; x: number; y: number; n: number }
export type Shape = BoxShape | LineShape | PenShape | TextShape | StepShape

export interface Doc {
  shapes: Shape[]
  crop: Rect | null
}

export interface Env {
  /** Bulanıklaştırma için önceden küçültülmüş görsel */
  pixel: HTMLCanvasElement | null
  pixelBlock: number
  /** Ekran → görsel ölçeği (tutamaç boyutları için) */
  zoom: number
}

export const isBox = (s: Shape): s is BoxShape => s.type === 'rect' || s.type === 'ellipse' || s.type === 'marker' || s.type === 'pixelate'
export const isLine = (s: Shape): s is LineShape => s.type === 'arrow' || s.type === 'line'

export const uid = () => Math.random().toString(36).slice(2, 10)

export function normRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }
}

export const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif'
const fontOf = (size: number) => `650 ${size}px ${FONT}`

let measureCtx: CanvasRenderingContext2D | null = null
function measure(): CanvasRenderingContext2D {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d')!
  return measureCtx
}

export function textBox(s: TextShape): Rect {
  const ctx = measure()
  ctx.font = fontOf(s.size)
  const lines = s.text.split('\n')
  const w = Math.max(s.size * 0.6, ...lines.map((l) => ctx.measureText(l).width))
  return { x: s.x, y: s.y, w: w + s.size * 0.2, h: lines.length * s.size * 1.25 }
}

export function bounds(s: Shape): Rect {
  switch (s.type) {
    case 'rect':
    case 'ellipse':
    case 'marker':
    case 'pixelate':
      return { x: s.x, y: s.y, w: s.w, h: s.h }
    case 'arrow':
    case 'line':
      return normRect(s.x1, s.y1, s.x2, s.y2)
    case 'pen': {
      let x1 = Infinity
      let y1 = Infinity
      let x2 = -Infinity
      let y2 = -Infinity
      for (let i = 0; i < s.pts.length; i += 2) {
        x1 = Math.min(x1, s.pts[i])
        y1 = Math.min(y1, s.pts[i + 1])
        x2 = Math.max(x2, s.pts[i])
        y2 = Math.max(y2, s.pts[i + 1])
      }
      return normRect(x1, y1, x2, y2)
    }
    case 'text':
      return textBox(s)
    case 'step':
      return { x: s.x - s.size, y: s.y - s.size, w: s.size * 2, h: s.size * 2 }
  }
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len)) : 0
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/** (x, y) noktası şekle değiyor mu? tol: görsel pikseli cinsinden tolerans */
export function hitTest(s: Shape, x: number, y: number, tol: number): boolean {
  switch (s.type) {
    case 'marker':
    case 'pixelate':
      return x >= s.x - tol && x <= s.x + s.w + tol && y >= s.y - tol && y <= s.y + s.h + tol
    case 'rect': {
      const t = tol + s.size / 2
      const inOuter = x >= s.x - t && x <= s.x + s.w + t && y >= s.y - t && y <= s.y + s.h + t
      const inInner = x > s.x + t && x < s.x + s.w - t && y > s.y + t && y < s.y + s.h - t
      return inOuter && !inInner
    }
    case 'ellipse': {
      const rx = s.w / 2
      const ry = s.h / 2
      if (rx < 1 || ry < 1) return false
      const cx = s.x + rx
      const cy = s.y + ry
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry)
      const t = (tol + s.size / 2) / Math.min(rx, ry)
      return Math.abs(d - 1) <= t
    }
    case 'arrow':
    case 'line':
      return distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= tol + s.size / 2
    case 'pen':
      for (let i = 2; i < s.pts.length; i += 2) {
        if (distToSegment(x, y, s.pts[i - 2], s.pts[i - 1], s.pts[i], s.pts[i + 1]) <= tol + s.size / 2) return true
      }
      return s.pts.length === 2 && Math.hypot(x - s.pts[0], y - s.pts[1]) <= tol + s.size
    case 'text': {
      const b = textBox(s)
      return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol
    }
    case 'step':
      return Math.hypot(x - s.x, y - s.y) <= s.size + tol
  }
}

export function moveShape(s: Shape, dx: number, dy: number): Shape {
  switch (s.type) {
    case 'rect':
    case 'ellipse':
    case 'marker':
    case 'pixelate':
      return { ...s, x: s.x + dx, y: s.y + dy }
    case 'arrow':
    case 'line':
      return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy }
    case 'pen':
      return { ...s, pts: s.pts.map((v, i) => v + (i % 2 ? dy : dx)) }
    case 'text':
    case 'step':
      return { ...s, x: s.x + dx, y: s.y + dy }
  }
}

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'p1' | 'p2'

export function handlesOf(s: Shape): { id: Handle; x: number; y: number }[] {
  if (isBox(s)) {
    return [
      { id: 'nw', x: s.x, y: s.y },
      { id: 'ne', x: s.x + s.w, y: s.y },
      { id: 'sw', x: s.x, y: s.y + s.h },
      { id: 'se', x: s.x + s.w, y: s.y + s.h },
    ]
  }
  if (isLine(s)) {
    return [
      { id: 'p1', x: s.x1, y: s.y1 },
      { id: 'p2', x: s.x2, y: s.y2 },
    ]
  }
  return []
}

/** Tutamaç sürüklenince şeklin yeni hâli. orig: sürükleme başladığındaki şekil. */
export function resizeShape(orig: Shape, handle: Handle, x: number, y: number): Shape {
  if (isBox(orig)) {
    let x1 = orig.x
    let y1 = orig.y
    let x2 = orig.x + orig.w
    let y2 = orig.y + orig.h
    if (handle === 'nw' || handle === 'sw') x1 = x
    if (handle === 'ne' || handle === 'se') x2 = x
    if (handle === 'nw' || handle === 'ne') y1 = y
    if (handle === 'sw' || handle === 'se') y2 = y
    return { ...orig, ...normRect(x1, y1, x2, y2) }
  }
  if (isLine(orig)) {
    return handle === 'p1' ? { ...orig, x1: x, y1: y } : { ...orig, x2: x, y2: y }
  }
  return orig
}

// --- çizim ---

const isLight = (color: string) => {
  const c = color.replace('#', '')
  if (c.length !== 6) return false
  const r = parseInt(c.slice(0, 2), 16)
  const g = parseInt(c.slice(2, 4), 16)
  const b = parseInt(c.slice(4, 6), 16)
  return 0.299 * r + 0.587 * g + 0.114 * b > 170
}

function shadow(ctx: CanvasRenderingContext2D, size: number, on: boolean) {
  if (on) {
    ctx.shadowColor = 'rgba(0,0,0,0.35)'
    ctx.shadowBlur = Math.max(2, size * 1.2)
    ctx.shadowOffsetY = Math.max(1, size * 0.35)
  } else {
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
  }
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape, env: Env) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = s.color
  ctx.fillStyle = s.color
  ctx.lineWidth = s.size
  switch (s.type) {
    case 'rect':
      shadow(ctx, s.size, true)
      ctx.strokeRect(s.x, s.y, s.w, s.h)
      break
    case 'ellipse':
      shadow(ctx, s.size, true)
      ctx.beginPath()
      ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.max(0.5, s.w / 2), Math.max(0.5, s.h / 2), 0, 0, Math.PI * 2)
      ctx.stroke()
      break
    case 'marker':
      ctx.globalCompositeOperation = 'multiply'
      ctx.globalAlpha = 0.5
      ctx.fillRect(s.x, s.y, s.w, s.h)
      break
    case 'pixelate':
      if (env.pixel && s.w >= 1 && s.h >= 1) {
        const b = env.pixelBlock
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(env.pixel, s.x / b, s.y / b, s.w / b, s.h / b, s.x, s.y, s.w, s.h)
      }
      break
    case 'line':
      shadow(ctx, s.size, true)
      ctx.beginPath()
      ctx.moveTo(s.x1, s.y1)
      ctx.lineTo(s.x2, s.y2)
      ctx.stroke()
      break
    case 'arrow': {
      shadow(ctx, s.size, true)
      const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1)
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1)
      const head = Math.min(len * 0.6, Math.max(s.size * 3.6, 12))
      const spread = Math.PI / 7
      const bx = s.x2 - Math.cos(ang) * head * 0.8
      const by = s.y2 - Math.sin(ang) * head * 0.8
      ctx.beginPath()
      ctx.moveTo(s.x1, s.y1)
      ctx.lineTo(bx, by)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(s.x2, s.y2)
      ctx.lineTo(s.x2 - Math.cos(ang - spread) * head, s.y2 - Math.sin(ang - spread) * head)
      ctx.lineTo(s.x2 - Math.cos(ang + spread) * head, s.y2 - Math.sin(ang + spread) * head)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'pen':
      shadow(ctx, s.size, true)
      ctx.beginPath()
      ctx.moveTo(s.pts[0], s.pts[1])
      if (s.pts.length === 2) ctx.lineTo(s.pts[0] + 0.01, s.pts[1])
      for (let i = 2; i < s.pts.length - 2; i += 2) {
        // yumuşak eğri: ara noktaların ortalamasından geç
        const mx = (s.pts[i] + s.pts[i + 2]) / 2
        const my = (s.pts[i + 1] + s.pts[i + 3]) / 2
        ctx.quadraticCurveTo(s.pts[i], s.pts[i + 1], mx, my)
      }
      if (s.pts.length > 2) ctx.lineTo(s.pts[s.pts.length - 2], s.pts[s.pts.length - 1])
      ctx.stroke()
      break
    case 'text': {
      ctx.font = fontOf(s.size)
      ctx.textBaseline = 'top'
      const lines = s.text.split('\n')
      ctx.lineWidth = Math.max(2, s.size * 0.18)
      ctx.strokeStyle = isLight(s.color) ? 'rgba(17,24,39,0.9)' : 'rgba(255,255,255,0.95)'
      shadow(ctx, s.size * 0.12, true)
      lines.forEach((l, i) => ctx.strokeText(l, s.x + s.size * 0.1, s.y + i * s.size * 1.25 + s.size * 0.08))
      shadow(ctx, 0, false)
      lines.forEach((l, i) => ctx.fillText(l, s.x + s.size * 0.1, s.y + i * s.size * 1.25 + s.size * 0.08))
      break
    }
    case 'step': {
      shadow(ctx, s.size * 0.25, true)
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
      ctx.fill()
      shadow(ctx, 0, false)
      ctx.lineWidth = Math.max(1.5, s.size * 0.14)
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.fillStyle = isLight(s.color) ? '#111827' : 'white'
      ctx.font = `700 ${s.size * 1.1}px ${FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(s.n), s.x, s.y + s.size * 0.06)
      break
    }
  }
  ctx.restore()
}

export interface RenderOpts {
  selection?: string | null
  hideId?: string | null
  draft?: Shape | null
  /** Düzenlerken kırpma alanını karartmayla göster */
  cropOverlay?: boolean
  cropDraft?: Rect | null
}

/** Görseli ve şekilleri tuvale çizer (tuval = tam görsel boyutu). */
export function renderDoc(ctx: CanvasRenderingContext2D, img: CanvasImageSource, doc: Doc, env: Env, opts: RenderOpts = {}) {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0)
  // Bulanıklaştırmalar önce (diğer çizimlerin altında kalsın)
  for (const s of doc.shapes) if (s.type === 'pixelate' && s.id !== opts.hideId) drawShape(ctx, s, env)
  for (const s of doc.shapes) if (s.type !== 'pixelate' && s.id !== opts.hideId) drawShape(ctx, s, env)
  if (opts.draft) drawShape(ctx, opts.draft, env)

  const crop = opts.cropDraft ?? (opts.cropOverlay ? doc.crop : null)
  if (crop && crop.w > 0 && crop.h > 0) {
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    ctx.fillRect(0, 0, width, crop.y)
    ctx.fillRect(0, crop.y + crop.h, width, height - crop.y - crop.h)
    ctx.fillRect(0, crop.y, crop.x, crop.h)
    ctx.fillRect(crop.x + crop.w, crop.y, width - crop.x - crop.w, crop.h)
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 1.5 / env.zoom
    ctx.setLineDash([6 / env.zoom, 4 / env.zoom])
    ctx.strokeRect(crop.x, crop.y, crop.w, crop.h)
    ctx.restore()
  }

  const sel = opts.selection ? doc.shapes.find((s) => s.id === opts.selection) : null
  if (sel) {
    const b = bounds(sel)
    const pad = 4 / env.zoom + (isBox(sel) || isLine(sel) ? 0 : sel.size * 0.1)
    ctx.save()
    ctx.strokeStyle = '#2fc48b'
    ctx.lineWidth = 1.5 / env.zoom
    ctx.setLineDash([5 / env.zoom, 4 / env.zoom])
    if (!isLine(sel)) ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2)
    ctx.setLineDash([])
    const hs = 9 / env.zoom
    for (const h of handlesOf(sel)) {
      ctx.fillStyle = 'white'
      ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs)
      ctx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs)
    }
    ctx.restore()
  }
}

/** Bulanıklaştırma için küçültülmüş kopya (en yakın komşu ile büyütülünce pikselli görünür). */
export function makePixelCanvas(img: HTMLImageElement, block: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(img.naturalWidth / block))
  c.height = Math.max(1, Math.ceil(img.naturalHeight / block))
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c
}
