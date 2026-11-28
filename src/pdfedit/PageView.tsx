import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { FieldValue } from '../../shared/pdfedit'
import { useEd } from './ctx'
import {
  arrowHead,
  arrowShaft,
  bbox,
  fitObj,
  LINE_HEIGHT,
  moveObj,
  penPath,
  resizable,
  uid,
  type Box,
  type EditObj,
  type FillObj,
  type LineObj,
  type Obj,
  type PageEntry,
  type TextObj,
} from './model'
import { baselineRatio, fontCss, pdfjs, type FormField, type TextLine } from './pdf'

const CREATE = new Set(['pen', 'highlight', 'shape', 'whiteout', 'redact', 'text'])

/** Son tıklama: yerinde düzenleme başlarken imleç tıklanan harfe konur */
const lastPointer = { x: 0, y: 0, t: 0 }
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      lastPointer.x = e.clientX
      lastPointer.y = e.clientY
      lastPointer.t = Date.now()
    },
    true,
  )
}

interface Pt {
  x: number
  y: number
}

export function PageView({ entry, number }: { entry: PageEntry; number: number }) {
  const ed = useEd()
  const s = ed.scale
  const info = entry.src !== null ? ed.infos[entry.src] : null
  const W = entry.w
  const H = entry.h
  const wrapRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const renderK = useRef(0)
  const [visible, setVisible] = useState(false)
  const [draft, setDraft] = useState<Obj[] | null>(null)
  const [hover, setHover] = useState<Pt | null>(null)

  const objs = useMemo(() => ed.snap.objs.filter((o) => o.page === entry.id), [ed.snap.objs, entry.id])
  const lines = info ? ed.lines[info.index] : undefined
  const fields = info ? ed.fields[info.index] : undefined

  // Görünürlük: yalnızca ekrana yakın sayfalar çizilir
  useEffect(() => {
    const el = wrapRef.current!
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { root: el.closest('.viewer'), rootMargin: '1400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Sayfayı çiz (yakınlaştırınca kısa bir gecikmeyle yeniden)
  useEffect(() => {
    const canvas = canvasRef.current!
    if (!info) return
    if (!visible) {
      canvas.width = 0
      canvas.height = 0
      renderK.current = 0
      return
    }
    let cancelled = false
    let task: { cancel(): void; promise: Promise<unknown> } | null = null
    const timer = setTimeout(
      async () => {
        const lib = await pdfjs()
        const page = await ed.pdf.getPage(info.index + 1)
        if (cancelled) return
        let k = s * (window.devicePixelRatio || 1)
        const max = 18_000_000
        if (info.w * k * info.h * k > max) k = Math.sqrt(max / (info.w * info.h))
        const vp = page.getViewport({ scale: k })
        const off = document.createElement('canvas')
        off.width = Math.ceil(vp.width)
        off.height = Math.ceil(vp.height)
        const ctx = off.getContext('2d')!
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, off.width, off.height)
        task = page.render({ canvas: off, canvasContext: ctx, viewport: vp, annotationMode: lib.AnnotationMode.ENABLE_FORMS })
        try {
          await task.promise
        } catch {
          return
        }
        if (cancelled) return
        canvas.width = off.width
        canvas.height = off.height
        canvas.getContext('2d')!.drawImage(off, 0, 0)
        renderK.current = k
        ed.needFields(info.index)
      },
      renderK.current ? 140 : 0,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
      task?.cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, s, info])

  useEffect(() => {
    if (info && visible && (ed.tool === 'edit' || ed.tool === 'highlight')) ed.needLines(info.index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, visible, ed.tool])

  /** Ekran noktası → sayfa (puan); kullanıcı döndürmesini geri alır */
  const toLocal = (e: { clientX: number; clientY: number }): Pt => {
    const r = paperRef.current!.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const a = (-entry.rotate * Math.PI) / 180
    const dx = e.clientX - cx
    const dy = e.clientY - cy
    const rx = dx * Math.cos(a) - dy * Math.sin(a)
    const ry = dx * Math.sin(a) + dy * Math.cos(a)
    return { x: (rx + (W * s) / 2) / s, y: (ry + (H * s) / 2) / s }
  }

  const track = (onMove: (p: Pt, ev: PointerEvent) => void, onUp: (p: Pt, ev: PointerEvent) => void) => {
    const move = (ev: PointerEvent) => onMove(toLocal(ev), ev)
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      onUp(toLocal(ev), ev)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // --- vurgulayıcının satırlara oturması ---
  const snapHighlight = (a: Pt, b: Pt): FillObj[] | null => {
    if (!lines?.length) return null
    const y0 = Math.min(a.y, b.y)
    const y1 = Math.max(a.y, b.y)
    const hit = lines.filter((l) => {
      const mid = l.baseline - l.size * 0.35
      return mid >= y0 - l.size * 0.5 && mid <= y1 + l.size * 0.5 && l.x <= Math.max(a.x, b.x) + 2 && l.x + l.w >= Math.min(a.x, b.x) - 2
    })
    if (!hit.length) return null
    hit.sort((p, q) => p.baseline - q.baseline)
    const [start, end] = a.y <= b.y ? [a, b] : [b, a]
    return hit.map((l, i) => {
      let x0 = l.x
      let x1 = l.x + l.w
      if (hit.length === 1) {
        x0 = Math.max(l.x, Math.min(a.x, b.x))
        x1 = Math.min(l.x + l.w, Math.max(a.x, b.x))
        if (x1 - x0 < l.size * 0.4) [x0, x1] = [l.x, l.x + l.w]
      } else if (i === 0) x0 = Math.max(l.x, Math.min(start.x, l.x + l.w - 2))
      else if (i === hit.length - 1) x1 = Math.min(l.x + l.w, Math.max(end.x, l.x + 2))
      return { id: uid(), page: entry.id, t: 'highlight', color: ed.marker, x: x0 - 0.5, y: l.baseline - l.size * 0.9, w: x1 - x0 + 1, h: l.size * 1.18 }
    })
  }

  const rectFrom = (a: Pt, b: Pt, square: boolean): Box => {
    let w = b.x - a.x
    let h = b.y - a.y
    if (square) {
      const m = Math.max(Math.abs(w), Math.abs(h))
      w = Math.sign(w || 1) * m
      h = Math.sign(h || 1) * m
    }
    return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), w: Math.abs(w), h: Math.abs(h) }
  }

  const startDraw = (p0: Pt) => {
    const tool = ed.tool
    if (tool === 'pen') {
      const o: Obj = { id: uid(), page: entry.id, t: 'pen', pts: [p0.x, p0.y], color: ed.pen.color, width: ed.pen.width }
      setDraft([o])
      let pts = o.pts
      track(
        (p) => {
          const lx = pts[pts.length - 2]
          const ly = pts[pts.length - 1]
          if (Math.hypot(p.x - lx, p.y - ly) < 0.8) return
          pts = [...pts, p.x, p.y]
          setDraft([{ ...o, pts }])
        },
        () => {
          setDraft(null)
          ed.add({ ...o, pts: pts.length >= 4 ? pts : [p0.x, p0.y, p0.x + 0.5, p0.y + 0.5] })
        },
      )
      return
    }
    if (tool === 'shape' && (ed.shape === 'line' || ed.shape === 'arrow')) {
      const base: LineObj = { id: uid(), page: entry.id, t: ed.shape, x1: p0.x, y1: p0.y, x2: p0.x, y2: p0.y, color: ed.shapeStyle.stroke, width: ed.shapeStyle.width }
      setDraft([base])
      const end = (p: Pt, shift: boolean) => {
        if (!shift) return p
        const ang = Math.round(Math.atan2(p.y - p0.y, p.x - p0.x) / (Math.PI / 4)) * (Math.PI / 4)
        const len = Math.hypot(p.x - p0.x, p.y - p0.y)
        return { x: p0.x + len * Math.cos(ang), y: p0.y + len * Math.sin(ang) }
      }
      track(
        (p, ev) => {
          const q = end(p, ev.shiftKey)
          setDraft([{ ...base, x2: q.x, y2: q.y }])
        },
        (p, ev) => {
          setDraft(null)
          const q = end(p, ev.shiftKey)
          if (Math.hypot(q.x - p0.x, q.y - p0.y) < 3) return
          ed.add({ ...base, x2: q.x, y2: q.y }, 'select')
        },
      )
      return
    }
    const make = (b: Box): Obj => {
      if (tool === 'shape') return { id: uid(), page: entry.id, t: ed.shape as 'rect' | 'ellipse', ...b, stroke: ed.shapeStyle.stroke, fill: ed.shapeStyle.fill, width: ed.shapeStyle.width }
      if (tool === 'whiteout') return { id: uid(), page: entry.id, t: 'whiteout', ...b, color: ed.white }
      if (tool === 'redact') return { id: uid(), page: entry.id, t: 'redact', ...b, color: '#000000' }
      return { id: uid(), page: entry.id, t: 'highlight', ...b, color: ed.marker }
    }
    const build = (p: Pt, shift: boolean): Obj[] => {
      if (tool === 'highlight') {
        const snapped = snapHighlight(p0, p)
        if (snapped) return snapped
      }
      return [make(rectFrom(p0, p, shift))]
    }
    setDraft(build(p0, false))
    track(
      (p, ev) => setDraft(build(p, ev.shiftKey)),
      (p, ev) => {
        setDraft(null)
        const out = build(p, ev.shiftKey)
        const small = out.length === 1 && out[0].t !== 'highlight' && (bbox(out[0]).w < 3 || bbox(out[0]).h < 3)
        if (small) {
          if (tool !== 'shape') return
          // Tıklama: varsayılan boyutta şekil
          out[0] = make({ x: p0.x - 50, y: p0.y - 32, w: 100, h: 64 })
        }
        if (out.length === 1 && out[0].t === 'highlight' && (bbox(out[0]).w < 3 || bbox(out[0]).h < 3)) return
        ed.add(out, tool === 'shape' ? 'select' : undefined)
      },
    )
  }

  const startMove = (id: string, p0: Pt) => {
    const o = ed.snap.objs.find((x) => x.id === id)
    if (!o || o.t === 'edit') return
    ed.begin()
    let last = p0
    track(
      (p) => {
        const dx = p.x - last.x
        const dy = p.y - last.y
        last = p
        ed.live((list) => list.map((x) => (x.id === id ? moveObj(x, dx, dy) : x)))
      },
      () => ed.end(),
    )
  }

  const startResize = (id: string, handle: string) => {
    const o = ed.snap.objs.find((x) => x.id === id)
    if (!o) return
    ed.begin()
    if (o.t === 'line' || o.t === 'arrow') {
      track(
        (p) => ed.live((list) => list.map((x) => (x.id === id ? (handle === 'p1' ? { ...o, x1: p.x, y1: p.y } : { ...o, x2: p.x, y2: p.y }) : x))),
        () => ed.end(),
      )
      return
    }
    const b0 = bbox(o)
    const fixed = { x: handle.includes('w') ? b0.x + b0.w : b0.x, y: handle.includes('n') ? b0.y + b0.h : b0.y }
    const ratio = b0.w / Math.max(0.1, b0.h)
    track(
      (p, ev) => {
        let w = Math.max(4, Math.abs(p.x - fixed.x))
        let h = Math.max(4, Math.abs(p.y - fixed.y))
        const keep = (o.t === 'image') !== ev.shiftKey
        if (keep) {
          if (w / h > ratio) h = w / ratio
          else w = h * ratio
        }
        const nb = { x: p.x < fixed.x ? fixed.x - w : fixed.x, y: p.y < fixed.y ? fixed.y - h : fixed.y, w, h }
        ed.live((list) => list.map((x) => (x.id === id ? fitObj(o, b0, nb) : x)))
      },
      () => ed.end(),
    )
  }

  const onPointerDown = (e: RPointerEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('[contenteditable], input, select, textarea, label.field')) return
    const p = toLocal(e)
    const handle = target.closest<HTMLElement>('[data-handle]')
    if (handle && ed.selected) {
      e.preventDefault()
      startResize(ed.selected, handle.dataset.handle!)
      return
    }
    if (ed.placing) {
      e.preventDefault()
      ed.place(entry, p.x, p.y)
      return
    }
    const objEl = target.closest<HTMLElement>('[data-obj]')
    if (ed.tool === 'select' || ed.tool === 'edit') {
      if (objEl) {
        const id = objEl.dataset.obj!
        const o = ed.snap.objs.find((x) => x.id === id)
        if (ed.tool === 'edit' && o?.t === 'edit') {
          ed.select(id)
          ed.setEditing(id)
          return
        }
        if (ed.tool === 'select') {
          e.preventDefault()
          ed.select(id)
          startMove(id, p)
        }
        return
      }
      if (!target.closest('.tline')) ed.select(null)
      return
    }
    if (ed.tool === 'text') {
      e.preventDefault()
      if (ed.editing) {
        // Açık yazı kutusunun dışına tıklamak yalnızca onu bitirir
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        return
      }
      const st = ed.textStyle
      const o: TextObj = { id: uid(), page: entry.id, t: 'text', x: p.x, y: p.y - st.size * LINE_HEIGHT * 0.55, text: '', style: { ...st } }
      ed.add(o, 'edit')
      return
    }
    if (CREATE.has(ed.tool)) {
      e.preventDefault()
      startDraw(p)
    }
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-obj]')
    if (!el) return
    const o = ed.snap.objs.find((x) => x.id === el.dataset.obj)
    if (o && (o.t === 'text' || o.t === 'edit')) {
      ed.select(o.id)
      ed.setEditing(o.id)
    }
  }

  const onDrop = (e: React.DragEvent) => {
    const files = [...e.dataTransfer.files].filter((f) => /^image\/(png|jpe?g|webp|gif|bmp)$/.test(f.type))
    if (!files.length) return
    e.preventDefault()
    e.stopPropagation()
    const p = toLocal(e)
    void (async () => {
      for (const [i, f] of files.entries()) {
        const img = await imageFromFile(f)
        if (!img) continue
        const w = Math.min(W * 0.5, img.w * 0.75)
        const h = (w * img.h) / img.w
        ed.add({ id: uid(), page: entry.id, t: 'image', src: img.url, x: p.x - w / 2 + i * 12, y: p.y - h / 2 + i * 12, w, h }, 'select')
      }
    })()
  }

  const rotated = entry.rotate === 90 || entry.rotate === 270
  const outerW = (rotated ? H : W) * s
  const outerH = (rotated ? W : H) * s
  const all = draft ? [...objs, ...draft] : objs
  const sel = ed.selected ? all.find((o) => o.id === ed.selected) : undefined
  const editedLines = new Set(objs.filter((o): o is EditObj => o.t === 'edit').map((o) => o.line))
  const creating = CREATE.has(ed.tool) || !!ed.placing

  return (
    <div className="page-wrap" ref={wrapRef} data-page={entry.id} style={{ width: outerW, height: outerH }}>
      <div
        ref={paperRef}
        className={`paper t-${ed.tool}${creating ? ' creating' : ''}`}
        style={{ width: W * s, height: H * s, transform: `translate(-50%, -50%) rotate(${entry.rotate}deg)` }}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        onPointerMove={ed.placing ? (e) => setHover(toLocal(e)) : undefined}
        onPointerLeave={ed.placing ? () => setHover(null) : undefined}
        onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
        onDrop={onDrop}
      >
        <canvas ref={canvasRef} className="pdf-canvas" style={{ width: W * s, height: H * s, display: info ? undefined : 'none' }} />

        <svg className="layer mult" viewBox={`0 0 ${W} ${H}`} width={W * s} height={H * s}>
          {all.filter((o) => o.t === 'highlight').map((o) => (
            <rect key={o.id} data-obj={o.id} {...boxAttrs(o as FillObj)} fill={(o as FillObj).color} opacity={0.45} />
          ))}
        </svg>
        <svg className="layer" viewBox={`0 0 ${W} ${H}`} width={W * s} height={H * s}>
          {all.map((o) => (
            <VectorObj key={o.id} o={o} />
          ))}
        </svg>

        {all.map((o) => (o.t === 'edit' ? <EditView key={o.id} o={o} /> : o.t === 'text' ? <TextView key={o.id} o={o} /> : null))}

        {ed.tool === 'edit' &&
          lines
            ?.filter((l) => !editedLines.has(l.id))
            .map((l) => (
              <div
                key={l.id}
                className="tline"
                title="Tıkla, düzenle"
                aria-label={l.text}
                style={{ left: l.x * s - 2, top: l.top * s - 1, width: l.w * s + 4, height: l.h * s + 2 }}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  ed.startLineEdit(entry, l, canvasRef.current, renderK.current)
                }}
              />
            ))}
        {ed.tool === 'edit' && visible && info && !lines && <div className="page-note">Yazılar okunuyor…</div>}
        {ed.tool === 'edit' && lines && lines.length === 0 && number === 1 && <div className="page-note">Bu sayfada düzenlenebilir yazı yok (taranmış belge olabilir). “Metin ekle” ve “Beyazlat” ile değiştirebilirsin.</div>}

        {fields?.map((f) => <FieldInput key={f.id} f={f} />)}

        {creating && <div className="catch" />}
        {ed.placing && hover && (
          <img className="ghost" src={ed.placing.src} alt="" style={{ left: (hover.x - ed.placing.w / 2) * s, top: (hover.y - ed.placing.h / 2) * s, width: ed.placing.w * s, height: ed.placing.h * s }} />
        )}

        {sel && sel.page === entry.id && ed.editing !== sel.id && <Selection o={sel} />}
      </div>
      <div className="page-num">{number}</div>
    </div>
  )
}

const boxAttrs = (o: Box) => ({ x: o.x, y: o.y, width: Math.max(0.1, o.w), height: Math.max(0.1, o.h) })

function VectorObj({ o }: { o: Obj }) {
  switch (o.t) {
    case 'whiteout':
      return <rect data-obj={o.id} {...boxAttrs(o)} fill={o.color} />
    case 'redact':
      return (
        <g data-obj={o.id}>
          <rect {...boxAttrs(o)} fill="#000" />
          <rect {...boxAttrs(o)} fill="url(#hatch)" opacity={0} />
        </g>
      )
    case 'rect':
      return <rect data-obj={o.id} {...boxAttrs(o)} fill={o.fill ?? 'none'} stroke={o.stroke} strokeWidth={o.width} pointerEvents="all" />
    case 'ellipse':
      return <ellipse data-obj={o.id} cx={o.x + o.w / 2} cy={o.y + o.h / 2} rx={o.w / 2} ry={o.h / 2} fill={o.fill ?? 'none'} stroke={o.stroke} strokeWidth={o.width} pointerEvents="all" />
    case 'pen': {
      const d = penPath(o.pts)
      return (
        <g data-obj={o.id}>
          <path d={d} fill="none" stroke={o.color} strokeWidth={o.width} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(8, o.width + 6)} pointerEvents="stroke" />
        </g>
      )
    }
    case 'line':
    case 'arrow':
      return (
        <g data-obj={o.id}>
          <path d={o.t === 'arrow' ? arrowShaft(o) : `M ${o.x1} ${o.y1} L ${o.x2} ${o.y2}`} stroke={o.color} strokeWidth={o.width} strokeLinecap="round" fill="none" />
          {o.t === 'arrow' && <path d={arrowHead(o)} fill={o.color} />}
          <path d={`M ${o.x1} ${o.y1} L ${o.x2} ${o.y2}`} stroke="transparent" strokeWidth={Math.max(8, o.width + 6)} pointerEvents="stroke" />
        </g>
      )
    case 'image':
      return <image data-obj={o.id} href={o.src} {...boxAttrs(o)} preserveAspectRatio="none" />
    default:
      return null
  }
}

function TextView({ o }: { o: TextObj }) {
  const ed = useEd()
  const s = ed.scale
  const editing = ed.editing === o.id
  return (
    <div
      data-obj={o.id}
      className={`tobj${ed.selected === o.id ? ' sel' : ''}${editing ? ' editing' : ''}`}
      style={{ left: o.x * s, top: o.y * s, font: fontCss(o.style, o.style.size * s), lineHeight: LINE_HEIGHT, color: o.style.color, minWidth: editing ? 24 * s : undefined }}
    >
      {editing ? <Editable id={o.id} text={o.text} multiline /> : o.text || ' '}
    </div>
  )
}

function EditView({ o }: { o: EditObj }) {
  const ed = useEd()
  const s = ed.scale
  const editing = ed.editing === o.id
  const ratio = baselineRatio(o.style)
  return (
    <>
      <div className="ecover" style={{ left: o.box.x * s, top: o.box.y * s, width: o.box.w * s, height: o.box.h * s, background: o.bg }} />
      <div
        data-obj={o.id}
        className={`eobj${ed.selected === o.id ? ' sel' : ''}${editing ? ' editing' : ''}`}
        style={{ left: o.x * s, top: (o.baseline - ratio * o.style.size) * s, font: fontCss(o.style, o.style.size * s), lineHeight: LINE_HEIGHT, color: o.style.color }}
      >
        {editing ? <Editable id={o.id} text={o.text} /> : o.text || ' '}
      </div>
    </>
  )
}

/** Yerinde yazı düzenleme. Bitince boş metin kutusu silinir; değişmeyen satır düzenlemesi geri alınır. */
function Editable({ id, text, multiline }: { id: string; text: string; multiline?: boolean }) {
  const ed = useEd()
  const ref = useRef<HTMLDivElement>(null)
  const edRef = useRef(ed)
  edRef.current = ed
  useLayoutEffect(() => {
    const el = ref.current!
    el.innerText = text
    el.focus()
    const sel = window.getSelection()
    // İmleç tıklanan yere; olmazsa sona
    let range: Range | null = null
    if (Date.now() - lastPointer.t < 800) {
      const hit = document.caretRangeFromPoint(lastPointer.x, lastPointer.y)
      if (hit && el.contains(hit.startContainer)) range = hit
    }
    if (!range) {
      range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
    }
    sel?.removeAllRanges()
    sel?.addRange(range)
    return () => {
      const cur = edRef.current
      cur.live((list) =>
        list.flatMap((o) => {
          if (o.id !== id) return [o]
          if (o.t === 'text') return o.text.trim() ? [o] : []
          if (o.t === 'edit') {
            const same = o.text === o.orig && JSON.stringify(o.style) === JSON.stringify(o.origStyle)
            return same ? [] : [o]
          }
          return [o]
        }),
      )
      cur.end()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div
      ref={ref}
      className="editable"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (!multiline || e.ctrlKey))) {
          e.preventDefault()
          ref.current?.blur()
        }
      }}
      onInput={() => {
        const v = ref.current?.innerText ?? ''
        ed.live((list) => list.map((o) => (o.id === id && (o.t === 'text' || o.t === 'edit') ? { ...o, text: o.t === 'edit' ? v.replace(/\n/g, ' ') : v.replace(/\n$/, '') } : o)))
      }}
      onBlur={() => {
        // Pencere arka plana geçince (Alt+Tab) etkin öğe değişmez: düzenleme sürer, geri dönünce imleç yerinde olur
        setTimeout(() => {
          if (document.activeElement === ref.current) return
          if (edRef.current.editing === id) edRef.current.setEditing(null)
        }, 0)
      }}
    />
  )
}

function Selection({ o }: { o: Obj }) {
  const ed = useEd()
  const s = ed.scale
  if (o.t === 'line' || o.t === 'arrow') {
    return (
      <>
        <div className="handle" data-handle="p1" style={{ left: o.x1 * s, top: o.y1 * s }} />
        <div className="handle" data-handle="p2" style={{ left: o.x2 * s, top: o.y2 * s }} />
      </>
    )
  }
  const b = bbox(o)
  const pad = 3
  return (
    <div className="sel-box" style={{ left: b.x * s - pad, top: b.y * s - pad, width: b.w * s + 2 * pad, height: b.h * s + 2 * pad }}>
      {resizable(o) &&
        ['nw', 'ne', 'sw', 'se'].map((h) => <div key={h} className={`handle ${h}`} data-handle={h} />)}
    </div>
  )
}

function FieldInput({ f }: { f: FormField }) {
  const ed = useEd()
  const s = ed.scale
  const v: FieldValue = ed.snap.form[f.name] ?? f.value
  const style = { left: f.x * s, top: f.y * s, width: f.w * s, height: f.h * s }
  const fs = Math.max(7, Math.min(f.fontSize || Math.min(f.h * 0.68, 12), f.h * 0.9)) * s
  const cls = `field${ed.showFields ? ' show' : ''}`
  if (f.type === 'check' || f.type === 'radio') {
    const checked = f.type === 'check' ? !!v : v === f.on
    return (
      <label className={`${cls} field-box`} style={style} title={f.name}>
        <input
          type={f.type === 'check' ? 'checkbox' : 'radio'}
          name={f.type === 'radio' ? f.name : undefined}
          checked={checked}
          disabled={f.readOnly}
          onChange={(e) => {
            ed.fieldCheckpoint()
            ed.setField(f.name, f.type === 'check' ? e.target.checked : f.on ?? '')
          }}
        />
        <span style={{ fontSize: Math.min(f.w, f.h) * s * 0.8 }}>{checked ? (f.type === 'check' ? '✓' : '●') : ''}</span>
      </label>
    )
  }
  if (f.type === 'choice') {
    return (
      <select className={cls} style={{ ...style, fontSize: fs }} value={String(v)} disabled={f.readOnly} title={f.name} onFocus={() => ed.fieldCheckpoint()} onChange={(e) => ed.setField(f.name, e.target.value)}>
        <option value="" />
        {f.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  }
  const common = {
    className: cls,
    style: { ...style, fontSize: fs, textAlign: (['left', 'center', 'right'] as const)[f.align ?? 0] },
    value: String(v),
    maxLength: f.maxLen,
    disabled: f.readOnly,
    title: f.name,
    spellCheck: false,
    onFocus: () => ed.fieldCheckpoint(),
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => ed.setField(f.name, e.target.value),
  }
  return f.multiline ? <textarea {...common} /> : <input type="text" {...common} />
}

export async function imageFromFile(f: Blob): Promise<{ url: string; w: number; h: number } | null> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(r.error)
    r.readAsDataURL(f)
  })
  return imageFromUrl(url)
}

/** PNG/JPG dışındaki biçimler (WebP, GIF, BMP) PNG'ye çevrilir. */
export async function imageFromUrl(url: string): Promise<{ url: string; w: number; h: number } | null> {
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch {
    return null
  }
  let out = url
  if (!/^data:image\/(png|jpe?g)/i.test(url)) {
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    c.getContext('2d')!.drawImage(img, 0, 0)
    out = c.toDataURL('image/png')
  }
  return { url: out, w: img.naturalWidth, h: img.naturalHeight }
}

export type { TextLine }
