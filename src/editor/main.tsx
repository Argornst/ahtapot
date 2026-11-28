import { StrictMode, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { EditorAction, EditorSource } from '../../shared/types'
import {
  bounds,
  drawShape,
  FONT,
  handlesOf,
  hitTest,
  isBox,
  isLine,
  makePixelCanvas,
  moveShape,
  normRect,
  renderDoc,
  resizeShape,
  textBox,
  uid,
  type Doc,
  type Env,
  type Handle,
  type Rect,
  type Shape,
  type TextShape,
  type Tool,
} from './doc'
import '../styles.css'
import './editor.css'

const COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#111827', '#ffffff']
const SIZE_LABELS = ['İnce', 'Orta', 'Kalın']

const TOOLS: { id: Tool; label: string; key: string; hint: string; icon: ReactNode }[] = [
  {
    id: 'select',
    label: 'Seç ve taşı',
    key: 'V',
    hint: 'Şekle tıkla: seç · Sürükle: taşı · Köşeler: boyutlandır · Delete: sil',
    icon: <path d="M4 2.5l9.5 5.2-4.3 1.1-2 4.2z" fill="currentColor" />,
  },
  {
    id: 'rect',
    label: 'Dikdörtgen',
    key: 'R',
    hint: 'Sürükle: dikdörtgen · Shift: kare',
    icon: <rect x="2.5" y="3.5" width="13" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />,
  },
  {
    id: 'ellipse',
    label: 'Elips',
    key: 'E',
    hint: 'Sürükle: elips · Shift: daire',
    icon: <ellipse cx="9" cy="8.5" rx="6.8" ry="5.2" fill="none" stroke="currentColor" strokeWidth="1.8" />,
  },
  {
    id: 'arrow',
    label: 'Ok',
    key: 'A',
    hint: 'Sürükle: ok · Shift: 45° adımlarla',
    icon: (
      <>
        <path d="M3 14L12.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M14.5 2.5l-1.2 6-4.8-4.8z" fill="currentColor" />
      </>
    ),
  },
  {
    id: 'line',
    label: 'Çizgi',
    key: 'L',
    hint: 'Sürükle: çizgi · Shift: 45° adımlarla',
    icon: <path d="M3 14L15 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
  {
    id: 'pen',
    label: 'Kalem',
    key: 'P',
    hint: 'Serbest çiz',
    icon: <path d="M3 15c3-1 3.5-5 6-6.5 2-1.2 3.6.4 2.4 2.2C10 13 6 12.5 15 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />,
  },
  {
    id: 'marker',
    label: 'Fosforlu kalem',
    key: 'H',
    hint: 'Sürükle: metnin üstünü vurgula',
    icon: (
      <>
        <rect x="2" y="10.5" width="14" height="4.5" rx="1" fill="#facc15" opacity="0.85" />
        <path d="M6 9.5l4.5-6.5 3 2.2L9 11.6z" fill="currentColor" />
      </>
    ),
  },
  {
    id: 'text',
    label: 'Metin',
    key: 'T',
    hint: 'Tıkla ve yaz · Enter: bitir · Shift+Enter: yeni satır',
    icon: <path d="M3.5 4h11M9 4v10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />,
  },
  {
    id: 'step',
    label: 'Adım numarası',
    key: 'N',
    hint: 'Tıkla: numara ekle (1, 2, 3…)',
    icon: (
      <>
        <circle cx="9" cy="9" r="6.8" fill="currentColor" />
        <path d="M8 6.3l1.6-1v7.4" stroke="#1f2026" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>
    ),
  },
  {
    id: 'pixelate',
    label: 'Bulanıklaştır',
    key: 'B',
    hint: 'Sürükle: gizlemek istediğin alanı pikselleştir (parola, TC no, tutar…)',
    icon: (
      <>
        <rect x="2.5" y="2.5" width="4.3" height="4.3" fill="currentColor" />
        <rect x="11.2" y="2.5" width="4.3" height="4.3" fill="currentColor" opacity="0.55" />
        <rect x="6.8" y="6.8" width="4.3" height="4.3" fill="currentColor" opacity="0.8" />
        <rect x="2.5" y="11.2" width="4.3" height="4.3" fill="currentColor" opacity="0.55" />
        <rect x="11.2" y="11.2" width="4.3" height="4.3" fill="currentColor" />
      </>
    ),
  },
  {
    id: 'crop',
    label: 'Kırp',
    key: 'C',
    hint: 'Sürükle: bırakılacak alanı seç · Çift tıkla: kırpmayı kaldır',
    icon: <path d="M5 1.5V13h11.5M1.5 5H13v11.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
]

type Drag =
  | { mode: 'draw'; start: { x: number; y: number } }
  | { mode: 'crop'; start: { x: number; y: number } }
  | { mode: 'move'; start: { x: number; y: number }; orig: Shape }
  | { mode: 'resize'; handle: Handle; orig: Shape }

interface TextEdit {
  id: string | null
  x: number
  y: number
  value: string
  color: string
  size: number
}

interface History {
  past: Doc[]
  present: Doc
  future: Doc[]
}

const EMPTY: Doc = { shapes: [], crop: null }

function EditorApp() {
  const api = window.mandal
  const [src, setSrc] = useState<EditorSource | null>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hist, setHist] = useState<History>({ past: [], present: EMPTY, future: [] })
  const [tool, setTool] = useState<Tool>('rect')
  const [colors, setColors] = useState({ main: '#ef4444', marker: '#facc15' })
  const [sizeIdx, setSizeIdx] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(true)
  const [selection, setSelection] = useState<string | null>(null)
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null)
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const doc = hist.present
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const drag = useRef<Drag | null>(null)
  const draft = useRef<Shape | null>(null)
  const live = useRef<Shape | null>(null)
  const cropDraft = useRef<Rect | null>(null)
  const pixel = useRef<{ canvas: HTMLCanvasElement; block: number } | null>(null)
  const raf = useRef(0)
  const unit = img ? Math.max(1, Math.sqrt(img.naturalWidth * img.naturalHeight) / 1100) : 1

  const color = tool === 'marker' ? colors.marker : colors.main
  const strokeSize = [2.2, 4, 7][sizeIdx] * unit
  const textSize = [18, 28, 42][sizeIdx] * unit
  const stepSize = [12, 17, 24][sizeIdx] * unit

  // --- kaynak görseli yükle ---
  useEffect(() => {
    api
      .editorSource()
      .then((s) => {
        setSrc(s)
        if (s.tool) setTool(s.tool)
        const im = new Image()
        im.crossOrigin = 'anonymous'
        im.onload = () => {
          const block = Math.max(6, Math.round(Math.max(im.naturalWidth, im.naturalHeight) / 140))
          pixel.current = { canvas: makePixelCanvas(im, block), block }
          setImg(im)
        }
        im.onerror = () => setError('Görsel açılamadı.')
        im.src = s.url
      })
      .catch(() => setError('Görsel bulunamadı.'))
  }, [api])

  useEffect(() => {
    if (src) document.title = src.kind === 'capture' ? 'Ahtapot — Ekran görüntüsünü düzenle' : `Ahtapot — ${src.name}`
  }, [src])

  // --- sığdır ---
  const fitZoom = useCallback(() => {
    const wrap = wrapRef.current
    if (!wrap || !img) return 1
    return Math.min(1, (wrap.clientWidth - 48) / img.naturalWidth, (wrap.clientHeight - 48) / img.naturalHeight)
  }, [img])

  useLayoutEffect(() => {
    if (!fit) return
    setZoom(fitZoom())
    const onResize = () => setZoom(fitZoom())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [fit, fitZoom])

  // --- çizim ---
  const env = (): Env => ({ pixel: pixel.current?.canvas ?? null, pixelBlock: pixel.current?.block ?? 8, zoom })

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !img) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const shown = live.current ? { ...doc, shapes: doc.shapes.map((s) => (s.id === live.current!.id ? live.current! : s)) } : doc
    renderDoc(ctx, img, shown, env(), {
      selection,
      hideId: textEdit?.id ?? null,
      draft: draft.current,
      cropOverlay: true,
      cropDraft: cropDraft.current,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, doc, selection, textEdit, zoom])

  useEffect(() => {
    redraw()
  }, [redraw])

  const schedule = () => {
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(redraw)
  }

  // --- geçmiş ---
  const commit = useCallback(
    (next: Doc) => {
      setHist((h) => ({ past: [...h.past, h.present].slice(-100), present: next, future: [] }))
      api.editorSetDirty(true)
    },
    [api],
  )
  const undo = () =>
    setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h))
  const redo = () =>
    setHist((h) => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h))

  const updateShape = (id: string, fn: (s: Shape) => Shape) => commit({ ...doc, shapes: doc.shapes.map((s) => (s.id === id ? fn(s) : s)) })
  const deleteSelected = () => {
    if (!selection) return
    commit({ ...doc, shapes: doc.shapes.filter((s) => s.id !== selection) })
    setSelection(null)
  }

  // --- koordinat ---
  const toImg = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }
  }
  const clampToImg = (p: { x: number; y: number }) => ({
    x: Math.max(0, Math.min(img?.naturalWidth ?? 0, p.x)),
    y: Math.max(0, Math.min(img?.naturalHeight ?? 0, p.y)),
  })

  function makeDraft(t: Tool, a: { x: number; y: number }, b: { x: number; y: number }, shift: boolean): Shape | null {
    if (t === 'rect' || t === 'ellipse' || t === 'marker' || t === 'pixelate') {
      let bx = b.x
      let by = b.y
      if (shift) {
        const d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
        bx = a.x + Math.sign(b.x - a.x || 1) * d
        by = a.y + Math.sign(b.y - a.y || 1) * d
      }
      return { id: uid(), type: t, color, size: strokeSize, ...normRect(a.x, a.y, bx, by) }
    }
    if (t === 'arrow' || t === 'line') {
      let x2 = b.x
      let y2 = b.y
      if (shift) {
        const ang = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4)
        const len = Math.hypot(b.x - a.x, b.y - a.y)
        x2 = a.x + Math.cos(ang) * len
        y2 = a.y + Math.sin(ang) * len
      }
      return { id: uid(), type: t, color, size: strokeSize, x1: a.x, y1: a.y, x2, y2 }
    }
    return null
  }

  function topHit(p: { x: number; y: number }) {
    const tol = 6 / zoom
    for (let i = doc.shapes.length - 1; i >= 0; i--) if (hitTest(doc.shapes[i], p.x, p.y, tol)) return doc.shapes[i]
    return null
  }

  // --- metin ---
  const startText = (t: TextEdit) => {
    setTextEdit(t)
    setTimeout(() => textRef.current?.focus(), 0)
  }
  const commitText = () => {
    const t = textEdit
    if (!t) return
    setTextEdit(null)
    const value = t.value.replace(/\s+$/, '')
    if (t.id) {
      if (!value) commit({ ...doc, shapes: doc.shapes.filter((s) => s.id !== t.id) })
      else updateShape(t.id, (s) => ({ ...(s as TextShape), text: value, color: t.color, size: t.size }))
    } else if (value) {
      const shape: TextShape = { id: uid(), type: 'text', x: t.x, y: t.y, text: value, color: t.color, size: t.size }
      commit({ ...doc, shapes: [...doc.shapes, shape] })
    }
  }

  // --- fare ---
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !img) return
    if (textEdit) {
      commitText()
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toImg(e)
    switch (tool) {
      case 'select': {
        const sel = doc.shapes.find((s) => s.id === selection)
        const hs = 8 / zoom
        const handle = sel && handlesOf(sel).find((h) => Math.abs(h.x - p.x) <= hs && Math.abs(h.y - p.y) <= hs)
        if (sel && handle) {
          drag.current = { mode: 'resize', handle: handle.id, orig: sel }
          return
        }
        const hit = topHit(p)
        setSelection(hit?.id ?? null)
        if (hit) drag.current = { mode: 'move', start: p, orig: hit }
        return
      }
      case 'text': {
        const hit = topHit(p)
        if (hit?.type === 'text') startText({ id: hit.id, x: hit.x, y: hit.y, value: hit.text, color: hit.color, size: hit.size })
        else startText({ id: null, x: p.x, y: p.y - textSize * 0.6, value: '', color, size: textSize })
        return
      }
      case 'step': {
        const n = Math.max(0, ...doc.shapes.filter((s) => s.type === 'step').map((s) => (s.type === 'step' ? s.n : 0))) + 1
        commit({ ...doc, shapes: [...doc.shapes, { id: uid(), type: 'step', x: p.x, y: p.y, n, color, size: stepSize }] })
        return
      }
      case 'pen':
        setSelection(null)
        draft.current = { id: uid(), type: 'pen', color, size: strokeSize, pts: [p.x, p.y] }
        drag.current = { mode: 'draw', start: p }
        schedule()
        return
      case 'crop':
        setSelection(null)
        drag.current = { mode: 'crop', start: clampToImg(p) }
        return
      default:
        setSelection(null)
        drag.current = { mode: 'draw', start: p }
        draft.current = makeDraft(tool, p, p, false)
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas || !img) return
    const p = toImg(e)
    const d = drag.current
    if (!d) {
      if (tool === 'select') {
        const sel = doc.shapes.find((s) => s.id === selection)
        const hs = 8 / zoom
        const overHandle = sel && handlesOf(sel).some((h) => Math.abs(h.x - p.x) <= hs && Math.abs(h.y - p.y) <= hs)
        canvas.style.cursor = overHandle ? 'nwse-resize' : topHit(p) ? 'move' : 'default'
      }
      return
    }
    if (d.mode === 'draw') {
      if (draft.current?.type === 'pen') {
        const pts = draft.current.pts
        const lx = pts[pts.length - 2]
        const ly = pts[pts.length - 1]
        if (Math.hypot(p.x - lx, p.y - ly) * zoom >= 1.5) draft.current = { ...draft.current, pts: [...pts, p.x, p.y] }
      } else {
        draft.current = makeDraft(tool, d.start, p, e.shiftKey)
      }
    } else if (d.mode === 'crop') {
      const q = clampToImg(p)
      cropDraft.current = normRect(d.start.x, d.start.y, q.x, q.y)
    } else if (d.mode === 'move') {
      live.current = moveShape(d.orig, p.x - d.start.x, p.y - d.start.y)
    } else if (d.mode === 'resize') {
      live.current = resizeShape(d.orig, d.handle, p.x, p.y)
    }
    schedule()
  }

  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.mode === 'draw' && draft.current) {
      const s = draft.current
      draft.current = null
      const b = bounds(s)
      const big =
        s.type === 'pen' ? true : isLine(s) ? Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * zoom >= 4 : b.w * zoom >= 3 && b.h * zoom >= 3
      if (big) {
        commit({ ...doc, shapes: [...doc.shapes, s] })
        if (s.type !== 'pen') setSelection(s.id)
      } else redraw()
    } else if (d.mode === 'crop') {
      const c = cropDraft.current
      cropDraft.current = null
      if (c && c.w * zoom >= 4 && c.h * zoom >= 4) commit({ ...doc, crop: { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) } })
      else redraw()
    } else if ((d.mode === 'move' || d.mode === 'resize') && live.current) {
      const s = live.current
      live.current = null
      if (JSON.stringify(s) !== JSON.stringify(d.orig)) updateShape(s.id, () => s)
      else redraw()
    }
  }

  // --- dışa aktar ---
  const exportPng = async (): Promise<Uint8Array> => {
    if (!img) throw new Error('Görsel yok')
    const crop = doc.crop ?? { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(crop.w))
    c.height = Math.max(1, Math.round(crop.h))
    const ctx = c.getContext('2d')!
    ctx.translate(-Math.round(crop.x), -Math.round(crop.y))
    ctx.drawImage(img, 0, 0)
    const e: Env = { pixel: pixel.current?.canvas ?? null, pixelBlock: pixel.current?.block ?? 8, zoom: 1 }
    for (const s of doc.shapes) if (s.type === 'pixelate') drawShape(ctx, s, e)
    for (const s of doc.shapes) if (s.type !== 'pixelate') drawShape(ctx, s, e)
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
    if (!blob) throw new Error('PNG oluşturulamadı')
    return new Uint8Array(await blob.arrayBuffer())
  }

  const act = async (action: EditorAction) => {
    if (busy || !img) return
    if (textEdit) commitText()
    setBusy(true)
    try {
      const bytes = await exportPng()
      const res = await api.editorResult(action, bytes)
      if (res.message) setToast({ text: res.message, ok: res.ok })
      if (res.ok && action === 'save') api.editorSetDirty(false)
    } catch (err) {
      setToast({ text: err instanceof Error ? err.message : String(err), ok: false })
    } finally {
      setBusy(false)
    }
  }
  const actRef = useRef(act)
  actRef.current = act

  useEffect(() => api.onEditorFinishRequest(() => void actRef.current('done')), [api])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  // --- renk / kalınlık seçimi seçili şekle de uygulanır ---
  const pickColor = (c: string) => {
    setColors((cs) => (tool === 'marker' ? { ...cs, marker: c } : { ...cs, main: c }))
    if (selection) updateShape(selection, (s) => ({ ...s, color: c }))
  }
  const pickSize = (i: number) => {
    setSizeIdx(i)
    const sel = doc.shapes.find((s) => s.id === selection)
    if (!sel) return
    const size = sel.type === 'text' ? [18, 28, 42][i] * unit : sel.type === 'step' ? [12, 17, 24][i] * unit : [2.2, 4, 7][i] * unit
    updateShape(sel.id, (s) => ({ ...s, size }))
  }

  const setZoomTo = (z: number) => {
    setFit(false)
    setZoom(Math.max(0.1, Math.min(4, z)))
  }

  // --- klavye ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (textEdit) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return
      const k = e.key.toLowerCase()
      if (e.ctrlKey && k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (e.ctrlKey && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault()
        redo()
      } else if (e.ctrlKey && k === 'c') {
        e.preventDefault()
        void act('copy')
      } else if (e.ctrlKey && k === 's') {
        e.preventDefault()
        void act(e.shiftKey || src?.kind === 'capture' ? 'saveAs' : 'save')
      } else if (e.key === 'Enter') {
        e.preventDefault()
        void act('done')
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected()
      } else if (e.key === 'Escape') {
        setSelection(null)
      } else if (e.ctrlKey && (k === '+' || k === '=')) {
        e.preventDefault()
        setZoomTo(zoom * 1.25)
      } else if (e.ctrlKey && k === '-') {
        e.preventDefault()
        setZoomTo(zoom / 1.25)
      } else if (e.ctrlKey && k === '0') {
        e.preventDefault()
        setFit(true)
      } else if (selection && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        updateShape(selection, (s) => moveShape(s, dx, dy))
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        const t = TOOLS.find((x) => x.key.toLowerCase() === k)
        if (t) setTool(t.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (error) return <div className="ed-error">{error}</div>
  if (!src || !img) return <div className="ed-loading">Yükleniyor…</div>

  const sel = doc.shapes.find((s) => s.id === selection) ?? null
  const isCapture = src.kind === 'capture'
  const activeHint = TOOLS.find((t) => t.id === tool)?.hint ?? ''
  const textBoxSize = textEdit ? textBox({ id: '', type: 'text', x: 0, y: 0, color: '', size: textEdit.size, text: textEdit.value || 'M' }) : null

  return (
    <div className="ed-root">
      <header className="ed-top">
        <div className="ed-group">
          {COLORS.map((c) => (
            <button
              key={c}
              className={`ed-swatch ${(sel ? sel.color : color) === c ? 'on' : ''}`}
              style={{ background: c }}
              title="Renk"
              onClick={() => pickColor(c)}
            />
          ))}
        </div>
        <div className="ed-group">
          {SIZE_LABELS.map((l, i) => (
            <button key={l} className={`ed-size ${sizeIdx === i ? 'on' : ''}`} title={`${l} çizgi / yazı`} onClick={() => pickSize(i)}>
              <span style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
            </button>
          ))}
        </div>
        <div className="ed-group">
          <IconBtn title="Geri al (Ctrl+Z)" disabled={!hist.past.length} onClick={undo}>
            <path d="M6 4L2.5 7.5 6 11M3 7.5h7a4.5 4.5 0 010 9H8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </IconBtn>
          <IconBtn title="Yinele (Ctrl+Y)" disabled={!hist.future.length} onClick={redo}>
            <path d="M12 4l3.5 3.5L12 11M15 7.5H8a4.5 4.5 0 000 9h2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </IconBtn>
          <IconBtn title="Seçili şekli sil (Delete)" disabled={!sel} onClick={deleteSelected}>
            <path d="M3.5 5h11M7 5V3.2h4V5M5 5l.8 10h6.4L13 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </IconBtn>
          {doc.crop && (
            <button className="ed-btn ghost" onClick={() => commit({ ...doc, crop: null })} title="Kırpmayı kaldır">
              Kırpmayı kaldır
            </button>
          )}
        </div>
        <div className="ed-group">
          <IconBtn title="Uzaklaştır (Ctrl −)" onClick={() => setZoomTo(zoom / 1.25)}>
            <path d="M4 9h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </IconBtn>
          <button className="ed-zoom" title="Gerçek boyut" onClick={() => setZoomTo(1)}>
            %{Math.round(zoom * 100)}
          </button>
          <IconBtn title="Yakınlaştır (Ctrl +)" onClick={() => setZoomTo(zoom * 1.25)}>
            <path d="M4 9h10M9 4v10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </IconBtn>
          <button className={`ed-btn ghost ${fit ? 'on' : ''}`} onClick={() => setFit(true)} title="Pencereye sığdır (Ctrl 0)">
            Sığdır
          </button>
        </div>
        <div className="ed-group ed-actions">
          <button className="ed-btn" disabled={busy} onClick={() => void act('copy')} title="Panoya kopyala (Ctrl+C)">
            Kopyala
          </button>
          {!isCapture && (
            <button className="ed-btn" disabled={busy} onClick={() => void act('save')} title="Dosyanın üstüne kaydet (Ctrl+S)">
              Kaydet
            </button>
          )}
          <button className="ed-btn" disabled={busy} onClick={() => void act('saveAs')} title="Farklı kaydet (Ctrl+Shift+S)">
            Farklı kaydet…
          </button>
          {isCapture && (
            <button className="ed-btn" onClick={() => api.editorCancel()} title="Ekran görüntüsünü at">
              Vazgeç
            </button>
          )}
          <button
            className="ed-btn primary"
            disabled={busy}
            onClick={() => void act('done')}
            title={isCapture ? 'Yakalama sonrası görevleri yap ve kapat (Enter)' : 'Kaydet, panoya kopyala ve kapat (Enter)'}
          >
            Bitti
          </button>
        </div>
      </header>

      <div className="ed-body">
        <nav className="ed-tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`ed-tool ${tool === t.id ? 'on' : ''}`}
              title={`${t.label} (${t.key})`}
              onClick={() => {
                if (textEdit) commitText()
                setTool(t.id)
                if (t.id !== 'select') setSelection(null)
              }}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                {t.icon}
              </svg>
            </button>
          ))}
        </nav>

        <div
          ref={wrapRef}
          className="ed-canvas-wrap"
          onWheel={(e) => {
            if (!e.ctrlKey) return
            setZoomTo(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))
          }}
        >
          <div className="ed-stage" style={{ width: img.naturalWidth * zoom, height: img.naturalHeight * zoom }}>
            <canvas
              ref={canvasRef}
              width={img.naturalWidth}
              height={img.naturalHeight}
              style={{ width: img.naturalWidth * zoom, height: img.naturalHeight * zoom, cursor: tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={(e) => {
                const p = toImg(e)
                if (tool === 'crop' && doc.crop) commit({ ...doc, crop: null })
                else if (tool === 'select') {
                  const hit = topHit(p)
                  if (hit?.type === 'text') startText({ id: hit.id, x: hit.x, y: hit.y, value: hit.text, color: hit.color, size: hit.size })
                }
              }}
            />
            {textEdit && textBoxSize && (
              <textarea
                ref={textRef}
                className="ed-text"
                value={textEdit.value}
                spellCheck={false}
                wrap="off"
                rows={textEdit.value.split('\n').length}
                onChange={(e) => setTextEdit({ ...textEdit, value: e.target.value })}
                onBlur={commitText}
                onKeyDown={(e) => {
                  // Yazarken kısayollar (Enter = Bitti, harfler = araç) çalışmasın.
                  e.stopPropagation()
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setTextEdit(null)
                  } else if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    commitText()
                  }
                }}
                style={{
                  left: textEdit.x * zoom,
                  top: textEdit.y * zoom,
                  width: textBoxSize.w * zoom + 24,
                  height: textBoxSize.h * zoom + 8,
                  fontSize: textEdit.size * zoom,
                  lineHeight: 1.25,
                  fontFamily: FONT,
                  color: textEdit.color,
                }}
              />
            )}
          </div>
        </div>
      </div>

      <footer className="ed-status">
        <span>
          {img.naturalWidth} × {img.naturalHeight}
          {doc.crop ? ` · kırpılmış: ${doc.crop.w} × ${doc.crop.h}` : ''}
          {sel ? ` · seçili: ${shapeName(sel)}` : ''}
        </span>
        <span className="ed-hint">{activeHint}</span>
      </footer>

      {toast && <div className={`ed-toast ${toast.ok ? '' : 'bad'}`}>{toast.text}</div>}
    </div>
  )
}

function shapeName(s: Shape) {
  if (isBox(s)) return { rect: 'dikdörtgen', ellipse: 'elips', marker: 'vurgu', pixelate: 'bulanık alan' }[s.type]
  return { arrow: 'ok', line: 'çizgi', pen: 'çizim', text: 'metin', step: `adım ${s.type === 'step' ? s.n : ''}` }[s.type]
}

function IconBtn({ title, disabled, onClick, children }: { title: string; disabled?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button className="ed-icon" title={title} disabled={disabled} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
        {children}
      </svg>
    </button>
  )
}

async function boot() {
  if (!window.mandal && import.meta.env.DEV) {
    const { installMock } = await import('../mock')
    installMock()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <EditorApp />
    </StrictMode>,
  )
}

void boot()
