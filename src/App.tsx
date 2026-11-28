import { decodeQr } from './qr'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { LineItem, LineLayout, ShowMode, UiState } from '../shared/types'
import { formatShortcut } from '../shared/shortcuts'
import { Clothespin } from './components/Clothespin'
import { Palette, type Command } from './components/Palette'
import { Preview } from './components/Preview'
import { RopeRow } from './components/RopeRow'
import { SearchPill } from './components/SearchPill'
import { itemHeight, matches, ropeY, ROPE_Y } from './lib'
import { playCopy, playPin } from './sound'

/** Askılar: hepsi tek ipte, türlere göre ayrı ipler ya da üçü alt alta. */
type View = 'all' | 'image' | 'text' | 'link' | 'stack'
const VIEWS: { id: View; label: string; title: string }[] = [
  { id: 'all', label: 'Tümü', title: 'Hepsi tek ipte' },
  { id: 'image', label: 'Görseller', title: 'Görsel askısı' },
  { id: 'text', label: 'Metinler', title: 'Metin askısı' },
  { id: 'link', label: 'Bağlantılar', title: 'Bağlantı askısı' },
  { id: 'stack', label: 'Alt alta', title: 'Üç askı alt alta' },
]
const STACK_ROWS: { kinds: LineItem['kind'][]; label: string }[] = [
  { kinds: ['image', 'video'], label: 'Görseller' },
  { kinds: ['text'], label: 'Metinler' },
  { kinds: ['link'], label: 'Bağlantılar' },
]
const kindsOf = (v: View): LineItem['kind'][] | null =>
  v === 'image' ? ['image', 'video'] : v === 'text' ? ['text'] : v === 'link' ? ['link'] : null

type PaletteMode = null | 'commands' | 'collection'

const icon = (d: React.ReactNode) => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
)
const VIEW_ICONS: Record<View, React.ReactNode> = {
  all: icon(<path d="M1.5 4.5Q8 7 14.5 4.5M3.5 6.5v5h3.5v-5M9 6.5v6.5h3.5V6.5" />),
  image: icon(
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M2.5 11.5l3.5-3.5 2.5 2.5 1.5-1.5 3.5 3" />
    </>,
  ),
  text: icon(<path d="M3 4h10M8 4v9" />),
  link: icon(<path d="M6.8 9.2l2.4-2.4M7.5 4.8l1-1a2.6 2.6 0 013.7 3.7l-1 1M8.5 11.2l-1 1a2.6 2.6 0 01-3.7-3.7l1-1" />),
  stack: icon(<path d="M2 3.5Q8 5.5 14 3.5M2 8Q8 10 14 8M2 12.5Q8 14.5 14 12.5" />),
}

export function App() {
  const api = window.mandal
  const [state, setState] = useState<UiState | null>(null)
  const [shown, setShown] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('all')
  const [fresh, setFresh] = useState<string[]>([])
  const [copied, setCopied] = useState<string | null>(null)
  const [swing, setSwing] = useState<0 | 1 | null>(null)
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [cursor, setCursor] = useState<string | null>(null)
  const [anchor, setAnchor] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [editing, setEditing] = useState(false)
  const [palette, setPalette] = useState<PaletteMode>(null)
  const [toast, setToast] = useState<{ text: string; undo?: boolean } | null>(null)

  const input = useRef<HTMLInputElement>(null)
  const modeRef = useRef<ShowMode | null>(null)
  const settingsRef = useRef(state?.settings)
  const lastHit = useRef<boolean | null>(null)
  settingsRef.current = state?.settings

  const settings = state?.settings
  const items = useMemo(() => state?.items ?? [], [state])
  const searched = useMemo(() => items.filter((it) => matches(it, query)), [items, query])

  // Görünen ipler (satırlar)
  const rows = useMemo(() => {
    if (view === 'stack') return STACK_ROWS.map((r) => ({ label: r.label, items: searched.filter((it) => r.kinds.includes(it.kind)) }))
    const kinds = kindsOf(view)
    return [{ label: undefined, items: kinds ? searched.filter((it) => kinds.includes(it.kind)) : searched }]
  }, [view, searched])
  const visible = useMemo(() => rows.flatMap((r) => r.items), [rows])
  const itemH = view === 'stack' ? 104 : itemHeight(settings?.itemSize ?? 'medium')

  const cursorItem = cursor ? items.find((it) => it.id === cursor) ?? null : null
  /** Komutların uygulanacağı öğeler: seçim varsa seçilenler, yoksa imleçteki öğe. */
  const targets = useCallback(() => {
    if (selection.size) return visible.filter((it) => selection.has(it.id)).map((it) => it.id)
    return cursor ? [cursor] : []
  }, [selection, cursor, visible])

  // --- pencere boyutu: alt alta askılar / önizleme / palet ---
  const layout: LineLayout = preview || palette ? 'tall' : view === 'stack' ? 'stack' : 'normal'
  useEffect(() => {
    if (shown) api.setLineLayout(layout)
  }, [api, layout, shown])

  // --- ana süreç olayları ---
  useEffect(() => {
    void api.getState().then(setState)
    const offs = [
      api.onState(setState),
      api.onShow((m) => {
        modeRef.current = m
        setShown(true)
        setFocusMode(m === 'shortcut' || m === 'search')
        setSwing((s) => (s === 1 ? 0 : 1))
        if (m === 'search') setTimeout(() => input.current?.focus(), 40)
      }),
      api.onHide(() => {
        modeRef.current = null
        setShown(false)
        setFocusMode(false)
        setQuery('')
        setSelection(new Set())
        setCursor(null)
        setPreview(false)
        setEditing(false)
        setPalette(null)
        input.current?.blur()
        lastHit.current = null
      }),
      api.onItemAdded((id) => {
        setFresh((f) => [...f, id])
        setTimeout(() => setFresh((f) => f.filter((x) => x !== id)), 1500)
        if (settingsRef.current?.sounds) playPin()
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [api])

  // Silinen öğeler imleçte/seçimde kalmasın
  useEffect(() => {
    const ids = new Set(visible.map((it) => it.id))
    if (cursor && !ids.has(cursor)) setCursor(visible[0]?.id ?? null)
    if ([...selection].some((id) => !ids.has(id))) setSelection(new Set([...selection].filter((id) => ids.has(id))))
    if (preview && !visible.length) setPreview(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  // --- şeffaf alanlarda tıklamalar alttaki pencereye geçsin ---
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const hit = !!(e.target as Element | null)?.closest?.('[data-hit]')
      if (hit !== lastHit.current) {
        lastHit.current = hit
        api.setIgnoreMouse(!hit)
      }
    }
    const onLeave = () => {
      if (lastHit.current !== false) {
        lastHit.current = false
        api.setIgnoreMouse(true)
      }
    }
    window.addEventListener('mousemove', onMove)
    document.documentElement.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('mousemove', onMove)
      document.documentElement.removeEventListener('mouseleave', onLeave)
    }
  }, [api])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.undo ? 5000 : 1800)
    return () => clearTimeout(t)
  }, [toast])

  // --- işlemler ---
  const closeIfShortcut = () => {
    if (modeRef.current === 'shortcut' || modeRef.current === 'search') setTimeout(() => api.hide(), 420)
  }

  const copyOne = useCallback(
    async (id: string, close = true) => {
      const ok = await api.copy(id)
      if (!ok) return
      setCursor(id)
      setAnchor(id)
      setSelection(new Set())
      setCopied(id)
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 1200)
      if (settingsRef.current?.sounds) playCopy()
      if (close) closeIfShortcut()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api],
  )

  const copyTargets = async (close: boolean) => {
    const ids = targets()
    if (!ids.length) return
    if (ids.length === 1) return copyOne(ids[0], close)
    if (await api.copyMany(ids)) {
      setToast({ text: `${ids.length} öğe kopyalandı` })
      if (settingsRef.current?.sounds) playCopy()
      if (close) closeIfShortcut()
    }
  }

  const pasteTargets = () => {
    const ids = targets()
    if (ids.length) api.pasteItems(ids)
  }

  const removeTargets = () => {
    const ids = targets()
    if (!ids.length) return
    api.removeItems(ids)
    setSelection(new Set())
    setToast({ text: ids.length === 1 ? 'İpten alındı' : `${ids.length} öğe ipten alındı`, undo: true })
  }

  const pinTargets = () => {
    const ids = targets()
    if (!ids.length) return
    const willPin = items.filter((it) => ids.includes(it.id)).some((it) => !it.pinned)
    api.pinItems(ids, willPin)
    setToast({ text: willPin ? (ids.length > 1 ? `${ids.length} öğe sabitlendi` : 'Sabitlendi: hiç silinmez') : 'Sabitleme kaldırıldı' })
  }

  const selectAll = () => setSelection(new Set(visible.map((it) => it.id)))

  const onSelect = useCallback(
    (id: string, mode: 'toggle' | 'range') => {
      api.requestFocus()
      setFocusMode(true)
      if (mode === 'toggle') {
        setSelection((s) => {
          const n = new Set(s)
          if (n.has(id)) n.delete(id)
          else n.add(id)
          return n
        })
        setAnchor(id)
      } else {
        const row = rows.find((r) => r.items.some((it) => it.id === id))?.items ?? visible
        const a = row.findIndex((it) => it.id === (anchor ?? cursor))
        const b = row.findIndex((it) => it.id === id)
        const [from, to] = a < 0 ? [b, b] : [Math.min(a, b), Math.max(a, b)]
        setSelection(new Set(row.slice(from, to + 1).map((it) => it.id)))
      }
      setCursor(id)
    },
    [api, rows, visible, anchor, cursor],
  )

  // --- imleç hareketi ---
  const rowIndexOf = (id: string | null) => rows.findIndex((r) => r.items.some((it) => it.id === id))
  const moveCursor = (dx: number, dy: number, extend: boolean) => {
    if (!visible.length) return
    let r = rowIndexOf(cursor)
    if (r < 0) {
      r = rows.findIndex((x) => x.items.length)
      setCursor(rows[r]?.items[0]?.id ?? null)
      return
    }
    let i = rows[r].items.findIndex((it) => it.id === cursor)
    if (dy) {
      let nr = r
      do nr += dy
      while (nr >= 0 && nr < rows.length && !rows[nr].items.length)
      if (nr < 0 || nr >= rows.length) return
      r = nr
      i = Math.min(i, rows[r].items.length - 1)
    } else {
      i = Math.max(0, Math.min(rows[r].items.length - 1, i + dx))
    }
    const id = rows[r].items[i].id
    setCursor(id)
    if (extend) {
      const row = rows[r].items
      const a = row.findIndex((it) => it.id === (anchor ?? cursor))
      const [from, to] = [Math.min(a < 0 ? i : a, i), Math.max(a < 0 ? i : a, i)]
      setSelection(new Set(row.slice(from, to + 1).map((it) => it.id)))
    } else {
      setAnchor(id)
    }
  }

  const cycleView = (dir: 1 | -1) => {
    const i = VIEWS.findIndex((v) => v.id === view)
    setView(VIEWS[(i + dir + VIEWS.length) % VIEWS.length].id)
    setCursor(null)
    setSelection(new Set())
  }

  const editCursor = (tool?: 'crop' | 'pen') => {
    const it = cursorItem
    if (!it) return
    if (it.kind === 'image') api.edit(it.id, tool)
    else if ((it.kind === 'text' || it.kind === 'link') && !tool) {
      if (it.truncated) return api.open(it.id)
      setPreview(true)
      setEditing(true)
    }
  }

  // --- komut paleti ---
  const n = targets().length
  const commands: Command[] = [
    { id: 'copy', label: n > 1 ? `${n} öğeyi kopyala` : 'Kopyala', keys: 'Enter', disabled: !n, run: () => void copyTargets(true) },
    { id: 'paste', label: 'Kopyala ve önceki uygulamaya yapıştır', keys: 'Ctrl+Enter', disabled: !n, run: pasteTargets },
    { id: 'preview', label: preview ? 'Önizlemeyi kapat' : 'Önizle', keys: 'Boşluk', disabled: !cursorItem, run: () => setPreview((p) => !p) },
    { id: 'pin', label: 'Sabitle / sabitlemeyi kaldır', keys: 'P', hint: 'pin', disabled: !n, run: pinTargets },
    { id: 'remove', label: n > 1 ? `${n} öğeyi ipten al` : 'İpten al', keys: 'S', hint: 'sil at', disabled: !n, run: removeTargets },
    { id: 'restore', label: 'Son alınanları geri getir', keys: 'Backspace', hint: 'geri al', disabled: !state?.info.canRestore, run: () => api.restoreItems() },
    { id: 'crop', label: 'Kırp', keys: 'C', disabled: cursorItem?.kind !== 'image', run: () => editCursor('crop') },
    { id: 'mark', label: 'İşaretle / çiz', keys: 'M', disabled: cursorItem?.kind !== 'image', run: () => editCursor('pen') },
    { id: 'edit', label: cursorItem?.kind === 'image' ? 'Düzenleyicide aç' : 'Metni düzenle', keys: 'E', disabled: !cursorItem || cursorItem.kind === 'video', run: () => editCursor() },
    { id: 'open', label: 'Aç', keys: 'O', disabled: !cursorItem, run: () => cursorItem && api.open(cursorItem.id) },
    { id: 'tools', label: 'Dosya araçlarında aç', keys: 'T', hint: 'dönüştür sıkıştır çerçevele pdf gif', disabled: !fileTargets().length, run: openTools },
    { id: 'qr', label: 'QR kodu oku', keys: 'Q', hint: 'karekod', disabled: cursorItem?.kind !== 'image', run: () => void readQrCode() },
    { id: 'selectAll', label: 'Hepsini seç', keys: 'Ctrl+A', disabled: !visible.length, run: selectAll },
    { id: 'collection', label: 'Koleksiyona ekle…', hint: 'klasör', disabled: !n, run: () => setTimeout(() => setPalette('collection'), 0) },
    { id: 'export', label: 'Diske kaydet…', keys: 'Ctrl+S', hint: 'klasöre kaydet', disabled: !n, run: () => api.exportItems(targets()) },
    ...VIEWS.map((v) => ({ id: `view-${v.id}`, label: `Askı: ${v.label}`, keys: 'Tab', hint: v.title, run: () => setView(v.id) })),
    { id: 'search', label: 'İpte ara', keys: 'Ctrl+F', run: () => setTimeout(() => input.current?.focus(), 0) },
    { id: 'capture', label: 'Ekran görüntüsü al', keys: settings?.captureShortcut ? formatShortcut(settings.captureShortcut) : undefined, run: () => api.capture() },
    { id: 'library', label: 'Kütüphaneyi aç', keys: 'L', hint: 'kütüphane ana pencere', run: () => api.openApp('line') },
    { id: 'settings', label: 'Ayarlar', hint: 'ana pencere', run: () => api.openApp('general') },
    {
      id: 'clear',
      label: 'Hepsini topla (sabitlenenler kalır)',
      hint: 'temizle sil',
      disabled: !items.some((it) => !it.pinned && !it.collection),
      run: () => {
        const ids = items.filter((it) => !it.pinned && !it.collection).map((it) => it.id)
        api.removeItems(ids)
        setToast({ text: `${ids.length} öğe toplandı`, undo: true })
      },
    },
  ]

  const collectionCommands: Command[] = [
    ...(state?.collections ?? []).map((c) => ({ id: `col-${c}`, label: c, run: () => api.setCollection(targets(), c) })),
    { id: 'col-none', label: 'Koleksiyondan çıkar', disabled: !items.some((it) => targets().includes(it.id) && it.collection), run: () => api.setCollection(targets(), null) },
  ]

  // --- klavye ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!shown || palette) return
      const target = e.target as HTMLElement | null
      const inInput = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      if (inInput) return
      setFocusMode(true)
      const k = e.key
      const lower = k.toLocaleLowerCase('tr-TR')
      const ctrl = e.ctrlKey || e.metaKey
      const handled = () => e.preventDefault()

      if (k === 'Escape') {
        handled()
        if (preview) setPreview(false)
        else if (selection.size) setSelection(new Set())
        else if (query) setQuery('')
        else api.hide()
      } else if (k === 'Tab') {
        handled()
        cycleView(e.shiftKey ? -1 : 1)
      } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        handled()
        moveCursor(k === 'ArrowLeft' ? -1 : 1, 0, e.shiftKey)
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        handled()
        moveCursor(0, k === 'ArrowUp' ? -1 : 1, false)
      } else if (k === 'Home' || k === 'End') {
        handled()
        const row = rows[Math.max(0, rowIndexOf(cursor))]?.items ?? []
        if (row.length) setCursor(row[k === 'Home' ? 0 : row.length - 1].id)
      } else if (/^[1-9]$/.test(k) && !ctrl) {
        handled()
        const row = rows[Math.max(0, rowIndexOf(cursor))]?.items ?? visible
        const it = row[Number(k) - 1]
        if (it) {
          setCursor(it.id)
          setAnchor(it.id)
          setSelection(new Set())
        }
      } else if (k === ' ') {
        handled()
        if (!cursor && visible[0]) setCursor(visible[0].id)
        setPreview((p) => !p)
      } else if (k === 'Enter') {
        handled()
        if (!cursor && !selection.size && visible[0]) {
          if (ctrl) api.pasteItems([visible[0].id])
          else void copyOne(visible[0].id)
        } else if (ctrl) pasteTargets()
        else void copyTargets(true)
      } else if (ctrl && lower === 'k') {
        handled()
        setPalette('commands')
      } else if (ctrl && lower === 'c') {
        handled()
        void copyTargets(false)
      } else if (ctrl && lower === 'a') {
        handled()
        selectAll()
      } else if (ctrl && lower === 's') {
        handled()
        if (targets().length) api.exportItems(targets())
      } else if ((ctrl && lower === 'f') || k === '/') {
        handled()
        input.current?.focus()
      } else if (ctrl || e.altKey) {
        return
      } else if (lower === 'p') {
        handled()
        pinTargets()
      } else if (lower === 's' || k === 'Delete') {
        handled()
        removeTargets()
      } else if (k === 'Backspace') {
        handled()
        api.restoreItems()
      } else if (lower === 'c') {
        handled()
        editCursor('crop')
      } else if (lower === 'm') {
        handled()
        editCursor('pen')
      } else if (lower === 'e') {
        handled()
        editCursor()
      } else if (lower === 'o') {
        handled()
        if (cursorItem) api.open(cursorItem.id)
      } else if (lower === 'l') {
        handled()
        api.openApp('line')
      } else if (lower === 't') {
        handled()
        openTools()
      } else if (lower === 'q') {
        handled()
        void readQrCode()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /** Seçili (ya da imleçteki) görsel ve videolar */
  function fileTargets() {
    const ids = targets()
    return items.filter((it) => ids.includes(it.id) && (it.kind === 'image' || it.kind === 'video')).map((it) => it.id)
  }

  function openTools() {
    const ids = fileTargets()
    if (ids.length) api.openInTools(ids)
    else setToast({ text: 'Araçlar görsel ve videolar için' })
  }

  async function readQrCode() {
    if (cursorItem?.kind !== 'image') return
    setToast({ text: 'QR kod aranıyor…' })
    try {
      const text = await decodeQr(`mandal://file/${cursorItem.id}`)
      if (!text) return setToast({ text: 'Bu görselde QR kod bulunamadı' })
      await api.hangText(text)
      setToast({ text: `QR okundu ve kopyalandı: ${text.length > 48 ? text.slice(0, 46) + '…' : text}` })
    } catch {
      setToast({ text: 'Görsel okunamadı' })
    }
  }

  const focusSearch = () => {
    api.requestFocus()
    setTimeout(() => input.current?.focus(), 60)
  }

  const empty = items.length === 0
  const emptyDy = ropeY(48 + itemH * 0.55, window.innerWidth) - ROPE_Y
  const counts = useMemo(() => {
    const c = { all: items.length, image: 0, text: 0, link: 0, stack: items.length }
    for (const it of items) {
      if (it.kind === 'image' || it.kind === 'video') c.image++
      else c[it.kind]++
    }
    return c
  }, [items])
  const selectedCount = selection.size

  return (
    <div className={`root ${settings?.zoomOnHover && view !== 'stack' ? 'zoom' : ''}`} data-shown={shown}>
      <div className="shade" style={{ height: layout === 'normal' ? ROPE_Y + 40 + itemH * 0.9 : '100%' }} />
      <div className="line">
        <div data-hit className="rope-band" />

        <div className={`rope-rows ${view === 'stack' ? 'stack' : ''}`}>
          {empty ? (
            <RopeRow
              items={[]}
              itemH={itemH}
              swing={swing}
              fresh={fresh}
              copied={copied}
              selection={selection}
              cursor={cursor}
              showBadges={false}
              onCopy={copyOne}
              onSelect={onSelect}
              empty={<EmptyNote height={itemH} dy={emptyDy} swing={swing} />}
            />
          ) : (
            rows.map((r, i) => (
              <RopeRow
                key={`${view}-${i}`}
                label={r.label ? `${r.label} ${r.items.length}` : undefined}
                items={r.items}
                itemH={itemH}
                swing={swing}
                fresh={fresh}
                copied={copied}
                selection={selection}
                cursor={cursor}
                showBadges={focusMode && rowIndexOf(cursor) === i}
                onCopy={copyOne}
                onSelect={onSelect}
                empty={view === 'stack' ? <div className="row-empty">Boş</div> : query ? <div className="row-empty">Eşleşen yok</div> : <div className="row-empty">Bu askı boş</div>}
              />
            ))
          )}
        </div>

        {/* Sağ üst: seçim çubuğu, askılar, komutlar, ekran görüntüsü, arama */}
        <div className="top-tools">
          {selectedCount > 0 && (
            <div data-hit className="sel-bar">
              <span className="sel-count">{selectedCount} seçili</span>
              <button onClick={() => void copyTargets(false)} title="Kopyala (Enter)">
                Kopyala
              </button>
              <button onClick={pinTargets} title="Sabitle (P)">
                Sabitle
              </button>
              <button className="danger" onClick={removeTargets} title="İpten al (S)">
                Sil
              </button>
              <button className="x" onClick={() => setSelection(new Set())} title="Seçimi kaldır (Esc)" aria-label="Seçimi kaldır">
                ×
              </button>
            </div>
          )}
          {!empty && (
            <div data-hit className="views" role="tablist" aria-label="Askılar">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  role="tab"
                  aria-selected={view === v.id}
                  aria-label={v.label}
                  title={`${v.title} (Tab)`}
                  className={view === v.id ? 'on' : ''}
                  onClick={() => {
                    setView(v.id)
                    setCursor(null)
                    setSelection(new Set())
                  }}
                >
                  {VIEW_ICONS[v.id]}
                  {view === v.id && (
                    <span className="view-label">
                      {v.label}
                      {v.id !== 'stack' && <span className="count">{counts[v.id]}</span>}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          <button
            data-hit
            className="tool-btn"
            title="Komutlar (Ctrl+K)"
            onClick={() => {
              api.requestFocus()
              setPalette('commands')
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M3 4.5h10M3 8h10M3 11.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <button
            data-hit
            className="tool-btn"
            title={`Ekran görüntüsü al${settings?.captureShortcut ? ` (${formatShortcut(settings.captureShortcut)})` : ''}`}
            onClick={() => api.capture()}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path
                d="M2.5 5.2c0-.7.6-1.2 1.2-1.2h1.6l.9-1.4c.2-.3.5-.5.9-.5h1.8c.4 0 .7.2.9.5l.9 1.4h1.6c.7 0 1.2.6 1.2 1.2v6.1c0 .7-.6 1.2-1.2 1.2H3.7c-.7 0-1.2-.6-1.2-1.2z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <circle cx="8" cy="8.2" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
          <SearchPill
            ref={input}
            query={query}
            onQuery={(q) => {
              setQuery(q)
              setCursor(null)
              api.setSticky(q.length > 0 || document.activeElement === input.current)
            }}
            count={visible.length}
            total={items.length}
            paused={!!settings?.paused}
            onFocusRequest={focusSearch}
            onEnter={(ctrl) => {
              const first = visible[0]
              if (!first) return
              if (ctrl) api.pasteItems([first.id])
              else void copyOne(first.id).then(() => api.hide())
            }}
            onEscape={() => {
              if (query) setQuery('')
              else input.current?.blur()
            }}
            onArrowDown={() => {
              input.current?.blur()
              if (visible[0]) setCursor(visible[0].id)
            }}
          />
        </div>

        {toast && (
          <div data-hit className="line-toast">
            {toast.text}
            {toast.undo && (
              <button
                onClick={() => {
                  api.restoreItems()
                  setToast(null)
                }}
              >
                Geri getir
              </button>
            )}
          </div>
        )}

        {preview && cursorItem && (
          <div className="preview-wrap" style={{ top: view === 'stack' ? 12 : ROPE_Y + 30 + itemH + 40 }}>
            <Preview
              item={cursorItem}
              index={visible.findIndex((it) => it.id === cursorItem.id)}
              total={visible.length}
              editing={editing}
              onEditingChange={setEditing}
              onSaveText={(text) => {
                void api.updateText(cursorItem.id, text).then((ok) => ok && setToast({ text: 'Metin kaydedildi' }))
              }}
            />
          </div>
        )}

        {palette && (
          <div className="palette-wrap">
            {palette === 'commands' ? (
              <Palette commands={commands} onClose={() => setPalette(null)} />
            ) : (
              <Palette
                title={`${targets().length} öğe hangi koleksiyona eklensin?`}
                placeholder="Koleksiyon seç ya da yeni ad yaz"
                commands={collectionCommands}
                freeText={(text) =>
                  text && !(state?.collections ?? []).includes(text)
                    ? { id: 'col-new', label: `Yeni koleksiyon: “${text}”`, run: () => api.setCollection(targets(), text) }
                    : null
                }
                onClose={() => setPalette(null)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyNote({ height, dy, swing }: { height: number; dy: number; swing: 0 | 1 | null }) {
  const style = { '--dy': `${dy}px`, '--tilt': '-1.5deg', '--delay': '0ms', width: Math.round(height * 1.3) } as CSSProperties
  return (
    <div className="slot">
      <div data-hit className={`hanger ${swing === null ? '' : swing ? 'swing-a' : 'swing-b'}`} style={style}>
        <div className="pin" style={{ left: '50%' }}>
          <Clothespin a="#e2be8c" b="#c49762" id="empty" />
        </div>
        <div className="card-wrap" style={{ marginTop: 30, height }}>
          <div className="card note">
            <div className="note-tape" />
            <div className="note-title text-[12.5px]">İp şimdilik boş</div>
            <div className="note-body text-[10.5px]" style={{ WebkitLineClamp: 8 }}>
              Bir şey kopyala ya da Win + Shift + S ile ekran görüntüsü al; buraya asılır.
              {'\n\n'}Tıkla: kopyala · Çift tıkla: aç · Sürükle: bırak
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

