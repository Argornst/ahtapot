// PDF düzenleyici penceresi.
import '@fontsource-variable/bricolage-grotesque'
import iconUrl from '../../assets/icon.png'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { FONT_FAMILIES, type FieldValue, type FontFamily, type PdfRasterPage, type PdfSaveRequest, type PdfSaveResult, type TextStyle } from '../../shared/pdfedit'
import { Ctx, useEd, type EditorCtx, type Placing, type ShapeStyle, type Snap } from './ctx'
import { Icon } from './icons'
import { DEFAULT_TEXT, INK, isText, MARKERS, pageOps, uid, type EditObj, type Obj, type PageEntry, type ShapeKind, type Tool } from './model'
import { formFields, openPdf, pageInfos, pdfjs, sampleColors, textLines, type FormField, type PageInfo, type TextLine } from './pdf'
import { imageFromFile, imageFromUrl, PageView } from './PageView'
import { SignatureDialog } from './Signature'
import './pdfedit.css'

const api = window.mandal

interface Loaded {
  name: string
  path: string
  pdf: PDFDocumentProxy
  infos: PageInfo[]
  fonts: string[][]
  hasForm: boolean
  warning?: string
}

const TOOLS: { id: Tool; label: string; key: string; icon: string; hint: string }[] = [
  { id: 'select', label: 'Seç', key: 'V', icon: 'select', hint: 'Eklediğin bir şeye tıkla: seç ve sürükle. Köşelerden boyutlandır, Delete ile sil. Yazıya çift tıkla: düzenle.' },
  { id: 'edit', label: 'Düzenle', key: 'E', icon: 'edit', hint: 'Değiştirmek istediğin yazıya tıkla ve yaz. Enter ya da Esc ile bitir. Eski yazı belgeden silinir.' },
  { id: 'text', label: 'Metin', key: 'T', icon: 'text', hint: 'Yazı eklemek istediğin yere tıkla. Bitirmek için Esc ya da boş bir yere tıkla.' },
  { id: 'sign', label: 'İmza', key: 'S', icon: 'sign', hint: 'İmzanı çiz, yaz ya da fotoğrafından al; sonra sayfada koymak istediğin yere tıkla.' },
  { id: 'image', label: 'Görsel', key: 'I', icon: 'image', hint: 'Bir görsel seç ve sayfada yerine tıkla. Görseli sayfaya sürükleyebilir ya da Ctrl+V ile yapıştırabilirsin.' },
  { id: 'pen', label: 'Kalem', key: 'P', icon: 'pen', hint: 'Serbestçe çiz.' },
  { id: 'highlight', label: 'Vurgula', key: 'H', icon: 'highlight', hint: 'Yazının üstünden sürükle; vurgu satırlara oturur.' },
  { id: 'shape', label: 'Şekil', key: 'R', icon: 'shape', hint: 'Sürükleyerek çiz. Shift: kare, daire ya da 45° çizgi.' },
  { id: 'whiteout', label: 'Beyazlat', key: 'W', icon: 'whiteout', hint: 'Bir yerin üstünü kapat. Altındaki yazı kopyalanabilir kalır; tamamen silmek için Karart’ı kullan.' },
  { id: 'redact', label: 'Karart', key: 'K', icon: 'redact', hint: 'Gizlenecek yeri işaretle. Kaydederken bu sayfa görüntüye çevrilir; altındaki yazı kalıcı olarak silinir.' },
]

const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]
const PX = 96 / 72

function sameSnap(a: Snap, b: Snap) {
  return a.pages === b.pages && a.form === b.form && a.objs.length === b.objs.length && a.objs.every((o, i) => o === b.objs[i])
}

function toBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((res, rej) => canvas.toBlob(async (b) => (b ? res(new Uint8Array(await b.arrayBuffer())) : rej(new Error('Görüntü üretilemedi'))), 'image/png'))
}

function App() {
  const [doc, setDoc] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [snap, setSnapState] = useState<Snap>({ pages: [], objs: [], form: {} })
  const snapRef = useRef(snap)
  const past = useRef<Snap[]>([])
  const future = useRef<Snap[]>([])
  const pending = useRef<Snap | null>(null)
  const saved = useRef<Snap>(snap)
  const [, bump] = useState(0)

  const [tool, setToolState] = useState<Tool>('edit')
  const [shape, setShape] = useState<ShapeKind>('rect')
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditingState] = useState<string | null>(null)
  const [placing, setPlacing] = useState<Placing | null>(null)
  const [zoom, setZoom] = useState(1)
  const [thumbs, setThumbs] = useState(true)
  const [showFields, setShowFields] = useState(true)
  const [flatten, setFlatten] = useState(false)
  const [textStyle, setTextStyle] = useState<TextStyle>(DEFAULT_TEXT)
  const [pen, setPen] = useState({ color: '#1d3fbf', width: 2 })
  const [shapeStyle, setShapeStyle] = useState<ShapeStyle>({ stroke: '#c62828', fill: null, width: 2 })
  const [marker, setMarker] = useState(MARKERS[0])
  const [white, setWhite] = useState('#ffffff')
  const [fields, setFields] = useState<Record<number, FormField[]>>({})
  const [formFound, setFormFound] = useState(false)
  const [lines, setLines] = useState<Record<number, TextLine[]>>({})
  const [signOpen, setSignOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ text: string; path?: string; notes?: string[]; error?: boolean } | null>(null)
  const [savedPath, setSavedPath] = useState<string | undefined>()
  const [current, setCurrent] = useState(0)
  const [menu, setMenu] = useState<'save' | 'zoom' | null>(null)

  const initialForm = useRef<Record<string, FieldValue>>({})
  const fieldsReq = useRef(new Set<number>())
  const linesReq = useRef(new Set<number>())
  const viewerRef = useRef<HTMLDivElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const zoomAnchor = useRef<{ top: number; left: number; cx: number; cy: number; from: number } | null>(null)

  const scale = zoom * PX

  // --- geçmiş ---
  const setSnap = useCallback((n: Snap) => {
    snapRef.current = n
    setSnapState(n)
  }, [])
  const commit = useCallback(
    (n: Snap) => {
      if (!pending.current) {
        past.current.push(snapRef.current)
        if (past.current.length > 200) past.current.shift()
        future.current = []
      }
      setSnap(n)
    },
    [setSnap],
  )
  const begin = useCallback(() => {
    if (!pending.current) pending.current = snapRef.current
  }, [])
  const end = useCallback(() => {
    const base = pending.current
    pending.current = null
    if (!base || sameSnap(base, snapRef.current)) return
    past.current.push(base)
    future.current = []
    bump((v) => v + 1)
  }, [])
  const undo = useCallback(() => {
    end()
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(snapRef.current)
    setSnap(prev)
    setSelected(null)
    setEditingState(null)
  }, [end, setSnap])
  const redo = useCallback(() => {
    end()
    const next = future.current.pop()
    if (!next) return
    past.current.push(snapRef.current)
    setSnap(next)
    setSelected(null)
  }, [end, setSnap])

  const dirty = !sameSnap(snap, saved.current)
  useEffect(() => api.pdfEditDirty(dirty), [dirty])

  // --- yükleme ---
  const load = useCallback(async () => {
    setError(null)
    const data = await api.pdfEditLoad()
    if (!data) {
      setError('Belge bulunamadı.')
      return
    }
    document.title = `${data.name} — Ahtapot`
    try {
      const pdf = await openPdf(data.bytes)
      const infos = await pageInfos(pdf)
      let hasForm = false
      try {
        const fo = await pdf.getFieldObjects()
        hasForm = !!fo && Object.keys(fo).length > 0
      } catch {
        /* form yok */
      }
      const pages: PageEntry[] = infos.map((i) => ({ id: uid(), src: i.index, rotate: 0, w: i.w, h: i.h }))
      const first: Snap = { pages, objs: [], form: {} }
      past.current = []
      future.current = []
      pending.current = null
      saved.current = first
      setSnap(first)
      initialForm.current = {}
      fieldsReq.current.clear()
      linesReq.current.clear()
      setFields({})
      setFormFound(false)
      setLines({})
      setSelected(null)
      setEditingState(null)
      setSavedPath(data.savedPath)
      setDoc({ name: data.name, path: data.path, pdf, infos, fonts: data.fonts, hasForm, warning: data.error })
      // Sayfa genişliğine sığdır (en çok %125)
      requestAnimationFrame(() => {
        const vw = viewerRef.current?.clientWidth ?? 900
        const maxW = Math.max(...infos.map((i) => i.w))
        setZoom(Math.max(0.5, Math.min(1.25, (vw - 72) / (maxW * PX))))
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(/password/i.test(msg) ? 'Bu PDF parolayla korunuyor; açılamıyor.' : `PDF açılamadı: ${msg}`)
    }
  }, [setSnap])

  useEffect(() => {
    void load()
    return api.onPdfEditReload(() => void load())
  }, [load])

  // --- bağlam ---
  const setTool = useCallback((t: Tool) => {
    setToolState(t)
    setPlacing(null)
    setMenu(null)
    if (t !== 'select') setSelected(null)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  }, [])

  const add = useCallback(
    (o: Obj | Obj[], then?: 'select' | 'edit') => {
      const list = Array.isArray(o) ? o : [o]
      if (!list.length) return
      if (then === 'edit') {
        begin()
        setSnap({ ...snapRef.current, objs: [...snapRef.current.objs, ...list] })
        setSelected(list[0].id)
        setEditingState(list[0].id)
        return
      }
      commit({ ...snapRef.current, objs: [...snapRef.current.objs, ...list] })
      if (then === 'select') {
        setToolState('select')
        setSelected(list[list.length - 1].id)
      }
    },
    [begin, commit, setSnap],
  )

  const update = useCallback(
    (id: string, fn: (o: Obj) => Obj | null) => {
      const objs = snapRef.current.objs.flatMap((o) => {
        if (o.id !== id) return [o]
        const n = fn(o)
        return n ? [n] : []
      })
      commit({ ...snapRef.current, objs })
    },
    [commit],
  )

  const needFields = useCallback(
    (src: number) => {
      if (!doc || fieldsReq.current.has(src)) return
      fieldsReq.current.add(src)
      void (async () => {
        const page = await doc.pdf.getPage(src + 1)
        const list = await formFields(page)
        for (const f of list) if (!(f.name in initialForm.current)) initialForm.current[f.name] = f.type === 'radio' ? (f.value as string) : f.value
        setFields((p) => ({ ...p, [src]: list }))
        if (list.length) setFormFound(true)
      })()
    },
    [doc],
  )

  const needLines = useCallback(
    (src: number) => {
      if (!doc || linesReq.current.has(src)) return
      linesReq.current.add(src)
      void (async () => {
        const page = await doc.pdf.getPage(src + 1)
        await page.getOperatorList() // yazı tipleri yüklensin (kalın/eğik bilgisi)
        const list = await textLines(page, doc.fonts[src] ?? [])
        setLines((p) => ({ ...p, [src]: list }))
      })()
    },
    [doc],
  )

  const startLineEdit = useCallback(
    (entry: PageEntry, line: TextLine, canvas: HTMLCanvasElement | null, k: number) => {
      const colors = canvas && k ? sampleColors(canvas, { x: line.x, y: line.top, w: line.w, h: line.h }, k) : { text: '#000000', bg: '#ffffff' }
      const style: TextStyle = { family: line.family, size: line.size, bold: line.bold, italic: line.italic, color: colors.text }
      const o: EditObj = {
        id: uid(),
        page: entry.id,
        t: 'edit',
        line: line.id,
        x: line.x,
        baseline: line.baseline,
        box: { x: line.x - 1, y: line.top - 0.5, w: line.w + 2, h: line.h + 1 },
        text: line.text,
        orig: line.text,
        style,
        origStyle: style,
        bg: colors.bg,
        chars: line.text.replace(/\s/g, '').length,
      }
      add(o, 'edit')
    },
    [add],
  )

  const place = useCallback(
    (entry: PageEntry, x: number, y: number) => {
      if (!placing) return
      const w = Math.min(placing.w, entry.w * 0.9)
      const h = (w * placing.h) / placing.w
      add({ id: uid(), page: entry.id, t: 'image', src: placing.src, sig: placing.sig, x: x - w / 2, y: y - h / 2, w, h }, 'select')
      setPlacing(null)
    },
    [placing, add],
  )

  const ctx: EditorCtx | null = useMemo(
    () =>
      doc && {
        pdf: doc.pdf,
        infos: doc.infos,
        snap,
        tool,
        shape,
        selected,
        editing,
        placing,
        scale,
        showFields,
        textStyle,
        pen,
        shapeStyle,
        marker,
        white,
        fields,
        lines,
        needLines,
        needFields,
        select: setSelected,
        setEditing: (id) => {
          if (id) begin()
          setEditingState(id)
        },
        setTool,
        add,
        begin,
        live: (fn) => setSnap({ ...snapRef.current, objs: fn(snapRef.current.objs) }),
        end,
        update,
        startLineEdit,
        setField: (name, v) => setSnap({ ...snapRef.current, form: { ...snapRef.current.form, [name]: v } }),
        fieldCheckpoint: begin,
        place,
      },
    [doc, snap, tool, shape, selected, editing, placing, scale, showFields, textStyle, pen, shapeStyle, marker, white, fields, lines, needLines, needFields, begin, end, setSnap, setTool, add, update, startLineEdit, place],
  )

  // --- kaydet ---
  const save = useCallback(
    async (mode: PdfSaveRequest['mode']): Promise<boolean> => {
      if (!doc) return false
      setMenu(null)
      ;(document.activeElement as HTMLElement | null)?.blur?.()
      await new Promise((r) => setTimeout(r, 0))
      end()
      const s = snapRef.current
      const form: Record<string, FieldValue> = {}
      for (const [k, v] of Object.entries(s.form)) if (initialForm.current[k] !== v) form[k] = v
      const req: PdfSaveRequest = {
        mode,
        flatten: (doc.hasForm || formFound) && flatten,
        form,
        pages: s.pages.map((p) => {
          const info = p.src !== null ? doc.infos[p.src] : null
          const { ops, erase, redact } = pageOps(s.objs.filter((o) => o.page === p.id))
          return { src: p.src, rotate: p.rotate, w: p.w, h: p.h, matrix: info?.matrix ?? null, ops, erase: info ? erase : [], redact }
        }),
      }
      setSaving(true)
      let res: PdfSaveResult
      try {
        res = await api.pdfEditSave(req)
        if (res.ok && res.raster) {
          const pdf2 = await openPdf(res.raster.bytes)
          const lib = await pdfjs()
          const pages: PdfRasterPage[] = []
          for (const idx of res.raster.pages) {
            const page = await pdf2.getPage(idx + 1)
            const vp1 = page.getViewport({ scale: 1 })
            const vp = page.getViewport({ scale: 200 / 72 })
            const c = document.createElement('canvas')
            c.width = Math.ceil(vp.width)
            c.height = Math.ceil(vp.height)
            const g = c.getContext('2d')!
            g.fillStyle = '#fff'
            g.fillRect(0, 0, c.width, c.height)
            await page.render({ canvas: c, canvasContext: g, viewport: vp, annotationMode: lib.AnnotationMode.ENABLE }).promise
            pages.push({ index: idx, png: await toBytes(c), w: vp1.width, h: vp1.height })
          }
          await pdf2.loadingTask.destroy()
          res = await api.pdfEditRaster(pages)
        }
      } catch (err) {
        res = { ok: false, message: err instanceof Error ? err.message : String(err) }
      }
      setSaving(false)
      if (res.ok && res.path) {
        saved.current = s
        bump((v) => v + 1)
        setSavedPath(res.path)
        setToast({ text: res.message ?? 'Kaydedildi', path: res.path, notes: res.notes })
        return true
      }
      if (res.message) setToast({ text: res.message, error: true })
      return false
    },
    [doc, flatten, formFound, end],
  )

  useEffect(
    () =>
      api.onPdfEditSaveRequest(async () => {
        if (await save('save')) api.pdfEditClose()
      }),
    [save],
  )

  useEffect(() => {
    if (!toast || toast.error) return
    const t = setTimeout(() => setToast(null), toast.notes?.length ? 9000 : 5000)
    return () => clearTimeout(t)
  }, [toast])

  // --- sayfa işlemleri ---
  const setPages = (pages: PageEntry[]) => commit({ ...snapRef.current, pages })
  const rotatePage = (id: string) => setPages(snapRef.current.pages.map((p) => (p.id === id ? { ...p, rotate: (((p.rotate + 90) % 360) as PageEntry['rotate']) } : p)))
  const deletePage = (id: string) => {
    if (snapRef.current.pages.length <= 1) return
    commit({ ...snapRef.current, pages: snapRef.current.pages.filter((p) => p.id !== id), objs: snapRef.current.objs.filter((o) => o.page !== id) })
  }
  const addBlank = () => {
    const pages = snapRef.current.pages
    const ref = pages[Math.min(current, pages.length - 1)]
    const blank: PageEntry = { id: uid(), src: null, rotate: 0, w: ref.rotate % 180 ? ref.h : ref.w, h: ref.rotate % 180 ? ref.w : ref.h }
    const next = [...pages]
    next.splice(current + 1, 0, blank)
    setPages(next)
    requestAnimationFrame(() => goTo(current + 1))
  }
  const movePage = (from: number, to: number) => {
    const next = [...snapRef.current.pages]
    const [p] = next.splice(from, 1)
    next.splice(to, 0, p)
    setPages(next)
  }

  const goTo = (i: number) => {
    const v = viewerRef.current
    const el = v?.querySelectorAll<HTMLElement>('.page-wrap')[i]
    if (v && el) v.scrollTo({ top: el.offsetTop - 20, behavior: 'smooth' })
  }

  // Görünen sayfa
  useEffect(() => {
    const v = viewerRef.current
    if (!v) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const els = v.querySelectorAll<HTMLElement>('.page-wrap')
        const line = v.scrollTop + v.clientHeight * 0.35
        let idx = 0
        els.forEach((el, i) => {
          if (el.offsetTop <= line) idx = i
        })
        setCurrent(idx)
      })
    }
    v.addEventListener('scroll', onScroll, { passive: true })
    return () => v.removeEventListener('scroll', onScroll)
  }, [doc])

  // --- yakınlaştırma ---
  const zoomTo = useCallback(
    (z: number, at?: { x: number; y: number }) => {
      const v = viewerRef.current
      const nz = Math.max(0.25, Math.min(5, z))
      if (v) {
        const r = v.getBoundingClientRect()
        const cx = at ? at.x - r.left : v.clientWidth / 2
        const cy = at ? at.y - r.top : v.clientHeight / 2
        zoomAnchor.current = { top: v.scrollTop, left: v.scrollLeft, cx, cy, from: zoom }
      }
      setZoom(nz)
    },
    [zoom],
  )
  useLayoutEffect(() => {
    const a = zoomAnchor.current
    const v = viewerRef.current
    if (!a || !v) return
    zoomAnchor.current = null
    const k = zoom / a.from
    v.scrollTop = (a.top + a.cy) * k - a.cy
    v.scrollLeft = (a.left + a.cx) * k - a.cx
  }, [zoom])
  const zoomStep = (dir: 1 | -1, at?: { x: number; y: number }) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > zoom + 0.001) : [...ZOOMS].reverse().find((z) => z < zoom - 0.001)
    if (next) zoomTo(next, at)
  }
  const fitWidth = () => {
    const vw = viewerRef.current?.clientWidth ?? 900
    const maxW = Math.max(...snapRef.current.pages.map((p) => (p.rotate % 180 ? p.h : p.w)))
    zoomTo((vw - 72) / (maxW * PX))
  }
  const fitPage = () => {
    const v = viewerRef.current
    if (!v) return
    const p = snapRef.current.pages[current]
    if (!p) return
    const [w, h] = p.rotate % 180 ? [p.h, p.w] : [p.w, p.h]
    zoomTo(Math.min((v.clientWidth - 72) / (w * PX), (v.clientHeight - 56) / (h * PX)))
  }

  // --- görsel ve imza ---
  const startPlacing = async (url: string, sig?: boolean) => {
    const img = await imageFromUrl(url)
    if (!img) return
    const w = sig ? 150 : Math.min(280, img.w * 0.75)
    setToolState(sig ? 'sign' : 'image')
    setPlacing({ src: img.url, w, h: (w * img.h) / img.w, sig })
  }

  // --- klavye ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.closest?.('input, textarea, select, [contenteditable]')
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save(e.shiftKey ? 'as' : 'save')
        return
      }
      if (typing) return
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (ctrl && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        api.pdfEditOpen()
        return
      }
      if (ctrl && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        zoomStep(1)
        return
      }
      if (ctrl && e.key === '-') {
        e.preventDefault()
        zoomStep(-1)
        return
      }
      if (ctrl && e.key === '0') {
        e.preventDefault()
        fitWidth()
        return
      }
      if (ctrl || e.altKey) return
      if (e.key === 'Escape') {
        if (placing) setPlacing(null)
        else if (selected) setSelected(null)
        else setTool('select')
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault()
        update(selected, () => null)
        setSelected(null)
        return
      }
      if (selected && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const d = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0
        const dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0
        update(selected, (o) => (o.t === 'edit' ? o : moveObjBy(o, dx, dy)))
        return
      }
      if (e.key === 'Enter' && selected) {
        const o = snapRef.current.objs.find((x) => x.id === selected)
        if (o && isText(o)) {
          e.preventDefault()
          begin()
          setEditingState(o.id)
        }
        return
      }
      const tl = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase())
      if (tl) {
        e.preventDefault()
        if (tl.id === 'sign') setSignOpen(true)
        else if (tl.id === 'image') imageInput.current?.click()
        setTool(tl.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Yapıştır: görsel → yerleştir, yazı → metin kutusu
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest?.('input, textarea, [contenteditable]') || !doc) return
      const items = [...(e.clipboardData?.items ?? [])]
      const img = items.find((i) => i.type.startsWith('image/'))
      if (img) {
        const f = img.getAsFile()
        if (f) {
          e.preventDefault()
          void imageFromFile(f).then((r) => r && startPlacing(r.url))
        }
        return
      }
      const text = e.clipboardData?.getData('text/plain')
      if (text?.trim()) {
        e.preventDefault()
        const page = snapRef.current.pages[current]
        if (!page) return
        add({ id: uid(), page: page.id, t: 'text', x: 72, y: 72, text: text.replace(/\r/g, '').trimEnd(), style: { ...textStyle } }, 'select')
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  // Pencereye bırakılan PDF'ler yeni pencerede açılır
  useEffect(() => {
    const over = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault()
    const drop = (e: DragEvent) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      for (const f of [...(e.dataTransfer?.files ?? [])]) {
        if (/\.pdf$/i.test(f.name)) api.pdfEditOpen(api.pathForFile(f))
      }
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])

  const sel = selected ? snap.objs.find((o) => o.id === selected) : undefined
  const toolDef = TOOLS.find((t) => t.id === tool)!

  if (error) {
    return (
      <div className="pe-error">
        <img src={iconUrl} alt="" width={56} />
        <p>{error}</p>
        <button className="btn" onClick={() => api.pdfEditOpen()}>
          Başka bir PDF aç
        </button>
      </div>
    )
  }

  return (
    <div className="pe" onPointerDown={() => menu && setMenu(null)}>
      <header className="pe-top">
        <div className="pe-brand">
          <img src={iconUrl} alt="" width={26} height={26} />
          <div className="pe-file">
            <div className="pe-name" title={doc?.path}>
              {doc?.name ?? 'Açılıyor…'}
              {dirty && <span className="pe-dot" title="Kaydedilmemiş değişiklikler" />}
            </div>
            <div className="pe-sub">{savedPath ? <button onClick={() => api.pdfEditReveal()}>Kaydedildi: {baseName(savedPath)}</button> : 'Asıl dosya değişmez; kaydedince yanına kopya oluşur'}</div>
          </div>
        </div>

        <div className="pe-nav">
          <button className="icon-btn" title="Önceki sayfa" disabled={current <= 0} onClick={() => goTo(current - 1)}>
            <Icon name="left" size={18} />
          </button>
          <span className="pe-pageno">
            {snap.pages.length ? current + 1 : 0} <span>/ {snap.pages.length}</span>
          </span>
          <button className="icon-btn" title="Sonraki sayfa" disabled={current >= snap.pages.length - 1} onClick={() => goTo(current + 1)}>
            <Icon name="right" size={18} />
          </button>
          <span className="pe-sep" />
          <button className="icon-btn" title="Uzaklaştır (Ctrl −)" onClick={() => zoomStep(-1)}>
            <Icon name="minus" size={18} />
          </button>
          <div className="pe-menu-anchor">
            <button className="pe-zoom" title="Yakınlaştırma" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(menu === 'zoom' ? null : 'zoom')}>
              %{Math.round(zoom * 100)}
            </button>
            {menu === 'zoom' && (
              <div className="pe-menu" onPointerDown={(e) => e.stopPropagation()}>
                <button onClick={() => (fitWidth(), setMenu(null))}>Genişliğe sığdır</button>
                <button onClick={() => (fitPage(), setMenu(null))}>Sayfayı sığdır</button>
                <button onClick={() => (zoomTo(1), setMenu(null))}>Gerçek boyut (%100)</button>
              </div>
            )}
          </div>
          <button className="icon-btn" title="Yakınlaştır (Ctrl +)" onClick={() => zoomStep(1)}>
            <Icon name="plus" size={18} />
          </button>
        </div>

        <div className="pe-actions">
          <button className="icon-btn" title="Geri al (Ctrl+Z)" disabled={!past.current.length && !pending.current} onClick={undo}>
            <Icon name="undo" size={19} />
          </button>
          <button className="icon-btn" title="Yinele (Ctrl+Y)" disabled={!future.current.length} onClick={redo}>
            <Icon name="redo" size={19} />
          </button>
          <button className="btn" title="Başka bir PDF aç (Ctrl+O)" onClick={() => api.pdfEditOpen()}>
            <Icon name="open" size={17} /> Aç
          </button>
          <div className="pe-split pe-menu-anchor">
            <button className="btn primary" disabled={saving} onClick={() => void save('save')} title="Kaydet (Ctrl+S)">
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
            <button className="btn primary chev" disabled={saving} title="Diğer kaydetme seçenekleri" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(menu === 'save' ? null : 'save')}>
              <Icon name="chevron" size={16} />
            </button>
            {menu === 'save' && (
              <div className="pe-menu right" onPointerDown={(e) => e.stopPropagation()}>
                <button onClick={() => void save('save')}>
                  Kaydet<span>{savedPath ? baseName(savedPath) : '“(düzenlendi)” ekli kopya'}</span>
                </button>
                <button onClick={() => void save('as')}>
                  Farklı kaydet…<span>Ctrl+Shift+S</span>
                </button>
                <button onClick={() => void save('overwrite')}>
                  Asıl dosyanın üzerine kaydet<span>geri alınamaz</span>
                </button>
                {savedPath && (
                  <button onClick={() => (api.pdfEditReveal(), setMenu(null))}>
                    Klasörde göster<span>{baseName(savedPath)}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <nav className="pe-rail" aria-label="Araçlar">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`rail-btn${tool === t.id ? ' on' : ''}`}
            title={`${t.label} (${t.key})`}
            onClick={() => {
              if (t.id === 'sign') setSignOpen(true)
              if (t.id === 'image') imageInput.current?.click()
              setTool(t.id)
            }}
          >
            <Icon name={t.icon} size={21} />
            <span>{t.label}</span>
          </button>
        ))}
        <div className="rail-space" />
        <button className={`rail-btn${thumbs ? ' on-soft' : ''}`} title="Sayfa küçük resimleri" onClick={() => setThumbs((v) => !v)}>
          <Icon name="pages" size={20} />
          <span>Sayfalar</span>
        </button>
      </nav>

      <div className="pe-bar">
        <ToolOptions
          tool={tool}
          sel={sel}
          shape={shape}
          setShape={setShape}
          textStyle={textStyle}
          setTextStyle={setTextStyle}
          pen={pen}
          setPen={setPen}
          shapeStyle={shapeStyle}
          setShapeStyle={setShapeStyle}
          marker={marker}
          setMarker={setMarker}
          white={white}
          setWhite={setWhite}
          update={update}
          openSign={() => setSignOpen(true)}
          pickImage={() => imageInput.current?.click()}
          remove={() => {
            if (selected) update(selected, () => null)
            setSelected(null)
          }}
        />
        <div className="bar-hint">{placing ? 'Sayfada yerleştirmek istediğin yere tıkla. Esc: vazgeç.' : sel && tool === 'select' ? '' : toolDef.hint}</div>
        {(doc?.hasForm || formFound) && (
          <div className="bar-form">
            <Icon name="field" size={17} />
            <label className="check">
              <input type="checkbox" checked={showFields} onChange={(e) => setShowFields(e.target.checked)} />
              Alanları göster
            </label>
            <label className="check" title="Kaydedince alanlar sayfaya işlenir; artık değiştirilemez">
              <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} />
              Kaydederken düzleştir
            </label>
          </div>
        )}
      </div>

      {thumbs && doc && ctx && (
        <Ctx.Provider value={ctx}>
          <Thumbs current={current} goTo={goTo} rotate={rotatePage} remove={deletePage} move={movePage} addBlank={addBlank} />
        </Ctx.Provider>
      )}

      <main
        className={`viewer${thumbs ? '' : ' wide'}`}
        ref={viewerRef}
        onWheel={(e) => {
          if (!e.ctrlKey) return
          e.preventDefault()
          zoomStep(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY })
        }}
      >
        {doc?.warning && <div className="pe-warn">{doc.warning}</div>}
        {ctx ? (
          <Ctx.Provider value={ctx}>
            <div className="pages">
              {snap.pages.map((p, i) => (
                <PageView key={p.id} entry={p} number={i + 1} />
              ))}
            </div>
          </Ctx.Provider>
        ) : (
          <div className="pe-loading">Açılıyor…</div>
        )}
      </main>

      {toast && (
        <div className={`pe-toast${toast.error ? ' error' : ''}`} role="status">
          <div className="toast-main">
            {!toast.error && <Icon name="check" size={18} />}
            <span>{toast.text}</span>
            {toast.path && (
              <button className="link" onClick={() => api.pdfEditReveal()}>
                Klasörde göster
              </button>
            )}
            <button className="icon-btn small" title="Kapat" onClick={() => setToast(null)}>
              <Icon name="close" size={14} />
            </button>
          </div>
          {toast.notes?.map((n) => (
            <div key={n} className="toast-note">
              {n}
            </div>
          ))}
        </div>
      )}

      {signOpen && (
        <SignatureDialog
          onClose={() => setSignOpen(false)}
          onUse={(url) => {
            setSignOpen(false)
            void startPlacing(url, true)
          }}
        />
      )}
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          const img = await imageFromFile(f)
          if (img) void startPlacing(img.url)
        }}
      />
    </div>
  )
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p

function moveObjBy(o: Obj, dx: number, dy: number): Obj {
  switch (o.t) {
    case 'pen':
      return { ...o, pts: o.pts.map((v, i) => v + (i % 2 ? dy : dx)) }
    case 'line':
    case 'arrow':
      return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy }
    case 'edit':
      return o
    default:
      return { ...o, x: o.x + dx, y: o.y + dy }
  }
}

// ---------------------------------------------------------------------------
// Araç seçenekleri

interface OptionsProps {
  tool: Tool
  sel?: Obj
  shape: ShapeKind
  setShape(s: ShapeKind): void
  textStyle: TextStyle
  setTextStyle(s: TextStyle): void
  pen: { color: string; width: number }
  setPen(p: { color: string; width: number }): void
  shapeStyle: ShapeStyle
  setShapeStyle(s: ShapeStyle): void
  marker: string
  setMarker(c: string): void
  white: string
  setWhite(c: string): void
  update(id: string, fn: (o: Obj) => Obj | null): void
  openSign(): void
  pickImage(): void
  remove(): void
}

function Swatches({ colors, value, onPick, custom = true }: { colors: string[]; value: string; onPick(c: string): void; custom?: boolean }) {
  return (
    <div className="swatches">
      {colors.map((c) => (
        <button key={c} className={`sw${value.toLowerCase() === c ? ' on' : ''}`} style={{ background: c }} title={c} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)} />
      ))}
      {custom && (
        <label className="sw custom" title="Başka renk">
          <input type="color" value={value} onChange={(e) => onPick(e.target.value)} />
        </label>
      )}
    </div>
  )
}

function Widths({ value, onPick, options }: { value: number; onPick(w: number): void; options: number[] }) {
  return (
    <div className="seg">
      {options.map((w) => (
        <button key={w} className={value === w ? 'on' : ''} title={`${w} pt`} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(w)}>
          <span className="wdot" style={{ height: Math.max(1.5, w * 1.3) }} />
        </button>
      ))}
    </div>
  )
}

function FontControls({ style, onChange }: { style: TextStyle; onChange(s: TextStyle): void }) {
  return (
    <div className="opt-row">
      <select className="sel-font" value={style.family} onChange={(e) => onChange({ ...style, family: e.target.value as FontFamily })} title="Yazı tipi">
        {FONT_FAMILIES.map((f) => (
          <option key={f.id} value={f.id} style={{ fontFamily: f.css }}>
            {f.label}
          </option>
        ))}
      </select>
      <div className="size-box" title="Yazı boyutu (pt)">
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ ...style, size: Math.max(4, Math.round((style.size - 1) * 2) / 2) })}>
          <Icon name="minus" size={14} />
        </button>
        <input
          type="number"
          min={4}
          max={144}
          step={0.5}
          value={style.size}
          onChange={(e) => {
            const v = parseFloat(e.target.value)
            if (v >= 4 && v <= 144) onChange({ ...style, size: v })
          }}
        />
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ ...style, size: Math.min(144, Math.round((style.size + 1) * 2) / 2) })}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      <div className="seg">
        <button className={style.bold ? 'on' : ''} title="Kalın" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ ...style, bold: !style.bold })}>
          <Icon name="bold" size={16} />
        </button>
        <button className={style.italic ? 'on' : ''} title="Eğik" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ ...style, italic: !style.italic })}>
          <Icon name="italic" size={16} />
        </button>
      </div>
      <Swatches colors={INK.slice(0, 5)} value={style.color} onPick={(c) => onChange({ ...style, color: c })} />
    </div>
  )
}

function ToolOptions(p: OptionsProps) {
  const { tool, sel } = p
  const out: ReactNode[] = []
  // Seçili öğe: kendi seçenekleri
  const target = sel && (tool === 'select' || tool === 'edit' || tool === 'text') ? sel : undefined
  if (target && isText(target)) {
    out.push(<FontControls key="font" style={target.style} onChange={(s) => p.update(target.id, (o) => (isText(o) ? { ...o, style: s } : o))} />)
  } else if (tool === 'text' || tool === 'edit') {
    if (tool === 'text') out.push(<FontControls key="font" style={p.textStyle} onChange={p.setTextStyle} />)
  } else if (target && target.t === 'pen') {
    out.push(<Swatches key="c" colors={INK} value={target.color} onPick={(c) => p.update(target.id, (o) => ({ ...o, color: c }) as Obj)} />)
    out.push(<Widths key="w" value={target.width} options={[1, 2, 4, 7]} onPick={(w) => p.update(target.id, (o) => ({ ...o, width: w }) as Obj)} />)
  } else if (target && (target.t === 'rect' || target.t === 'ellipse')) {
    out.push(<Swatches key="c" colors={INK} value={target.stroke} onPick={(c) => p.update(target.id, (o) => ({ ...o, stroke: c }) as Obj)} />)
    out.push(<Widths key="w" value={target.width} options={[1, 2, 4]} onPick={(w) => p.update(target.id, (o) => ({ ...o, width: w }) as Obj)} />)
    out.push(
      <button key="f" className={`btn small${target.fill ? ' on' : ''}`} onClick={() => p.update(target.id, (o) => ({ ...o, fill: (o as { fill: string | null }).fill ? null : (o as { stroke: string }).stroke }) as Obj)}>
        <Icon name="fill" size={15} /> Dolgu
      </button>,
    )
  } else if (target && (target.t === 'line' || target.t === 'arrow')) {
    out.push(<Swatches key="c" colors={INK} value={target.color} onPick={(c) => p.update(target.id, (o) => ({ ...o, color: c }) as Obj)} />)
    out.push(<Widths key="w" value={target.width} options={[1, 2, 4]} onPick={(w) => p.update(target.id, (o) => ({ ...o, width: w }) as Obj)} />)
  } else if (target && target.t === 'highlight') {
    out.push(<Swatches key="c" colors={MARKERS} value={target.color} custom={false} onPick={(c) => p.update(target.id, (o) => ({ ...o, color: c }) as Obj)} />)
  } else if (target && target.t === 'whiteout') {
    out.push(<Swatches key="c" colors={['#ffffff', '#f4f1e8', '#e5e7eb']} value={target.color} onPick={(c) => p.update(target.id, (o) => ({ ...o, color: c }) as Obj)} />)
  } else if (tool === 'pen') {
    out.push(<Swatches key="c" colors={INK} value={p.pen.color} onPick={(c) => p.setPen({ ...p.pen, color: c })} />)
    out.push(<Widths key="w" value={p.pen.width} options={[1, 2, 4, 7]} onPick={(w) => p.setPen({ ...p.pen, width: w })} />)
  } else if (tool === 'highlight') {
    out.push(<Swatches key="c" colors={MARKERS} value={p.marker} custom={false} onPick={p.setMarker} />)
  } else if (tool === 'shape') {
    out.push(
      <div key="k" className="seg">
        {(['rect', 'ellipse', 'line', 'arrow'] as ShapeKind[]).map((k) => (
          <button key={k} className={p.shape === k ? 'on' : ''} title={{ rect: 'Dikdörtgen', ellipse: 'Elips', line: 'Çizgi', arrow: 'Ok' }[k]} onClick={() => p.setShape(k)}>
            <Icon name={k} size={17} />
          </button>
        ))}
      </div>,
    )
    out.push(<Swatches key="c" colors={INK} value={p.shapeStyle.stroke} onPick={(c) => p.setShapeStyle({ ...p.shapeStyle, stroke: c, fill: p.shapeStyle.fill ? c : null })} />)
    out.push(<Widths key="w" value={p.shapeStyle.width} options={[1, 2, 4]} onPick={(w) => p.setShapeStyle({ ...p.shapeStyle, width: w })} />)
    if (p.shape === 'rect' || p.shape === 'ellipse')
      out.push(
        <button key="f" className={`btn small${p.shapeStyle.fill ? ' on' : ''}`} onClick={() => p.setShapeStyle({ ...p.shapeStyle, fill: p.shapeStyle.fill ? null : p.shapeStyle.stroke })}>
          <Icon name="fill" size={15} /> Dolgu
        </button>,
      )
  } else if (tool === 'whiteout') {
    out.push(<Swatches key="c" colors={['#ffffff', '#f4f1e8', '#e5e7eb']} value={p.white} onPick={p.setWhite} />)
  } else if (tool === 'sign') {
    out.push(
      <button key="s" className="btn small" onClick={p.openSign}>
        <Icon name="sign" size={16} /> İmza seç ya da oluştur
      </button>,
    )
  } else if (tool === 'image') {
    out.push(
      <button key="i" className="btn small" onClick={p.pickImage}>
        <Icon name="upload" size={16} /> Görsel seç…
      </button>,
    )
  }
  if (sel && tool === 'select') {
    out.push(
      <button key="del" className="btn small danger" title="Sil (Delete)" onClick={p.remove}>
        <Icon name="trash" size={15} /> {sel.t === 'edit' ? 'Düzenlemeyi geri al' : 'Sil'}
      </button>,
    )
  }
  return <div className="bar-opts">{out}</div>
}

// ---------------------------------------------------------------------------
// Sayfa küçük resimleri

function Thumbs({ current, goTo, rotate, remove, move, addBlank }: { current: number; goTo(i: number): void; rotate(id: string): void; remove(id: string): void; move(from: number, to: number): void; addBlank(): void }) {
  const ed = useEd()
  const drag = useRef<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  return (
    <aside className="thumbs" aria-label="Sayfalar">
      <div className="thumbs-list">
        {ed.snap.pages.map((p, i) => (
          <div
            key={p.id}
            className={`thumb${i === current ? ' on' : ''}${over === i ? ' over' : ''}`}
            draggable
            onDragStart={(e) => {
              drag.current = i
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(e) => {
              if (drag.current === null) return
              e.preventDefault()
              setOver(i)
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault()
              e.stopPropagation()
              if (drag.current !== null && drag.current !== i) move(drag.current, i)
              drag.current = null
              setOver(null)
            }}
            onDragEnd={() => {
              drag.current = null
              setOver(null)
            }}
            onClick={() => goTo(i)}
          >
            <ThumbCanvas entry={p} />
            <div className="thumb-foot">
              <span>{i + 1}</span>
              <div className="thumb-acts">
                <button title="Sağa döndür" onClick={(e) => (e.stopPropagation(), rotate(p.id))}>
                  <Icon name="rotate" size={14} />
                </button>
                <button title="Sayfayı sil" disabled={ed.snap.pages.length <= 1} onClick={(e) => (e.stopPropagation(), remove(p.id))}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <button className="btn small thumbs-add" onClick={addBlank} title="Görünen sayfanın arkasına boş sayfa ekle">
        <Icon name="plus" size={15} /> Boş sayfa
      </button>
    </aside>
  )
}


function ThumbCanvas({ entry }: { entry: PageEntry }) {
  const ed = useEd()
  const ref = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const W = 116
  const k = W / entry.w
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { root: boxRef.current?.closest('.thumbs-list'), rootMargin: '400px 0px' })
    io.observe(boxRef.current!)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || entry.src === null) return
    let cancelled = false
    void (async () => {
      const page = await ed.pdf.getPage(entry.src! + 1)
      const dpr = window.devicePixelRatio || 1
      const vp = page.getViewport({ scale: k * dpr })
      const c = ref.current
      if (!c || cancelled) return
      c.width = Math.ceil(vp.width)
      c.height = Math.ceil(vp.height)
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      await page.render({ canvas: c, canvasContext: g, viewport: vp }).promise.catch(() => {})
    })()
    return () => {
      cancelled = true
    }
  }, [visible, entry.src, k, ed.pdf])
  const rot = entry.rotate % 180 !== 0
  const outerW = rot ? entry.h * k : W
  const outerH = rot ? W : entry.h * k
  const scaleFit = rot ? Math.min(1, W / (entry.h * k)) : 1
  return (
    <div className="thumb-box" ref={boxRef} style={{ width: outerW * scaleFit, height: outerH * scaleFit }}>
      <div className="thumb-paper" style={{ width: W, height: entry.h * k, transform: `translate(-50%, -50%) rotate(${entry.rotate}deg) scale(${scaleFit})` }}>
        {entry.src !== null ? <canvas ref={ref} style={{ width: W, height: entry.h * k }} /> : <div className="thumb-blank">Boş</div>}
      </div>
    </div>
  )
}

// StrictMode yok: yerinde düzenleme bileşeni kapanırken değişikliği geçmişe yazıyor; geliştirme kipindeki
// çift çalıştırma bunu bozar.
createRoot(document.getElementById('root')!).render(<App />)
