// Pano ipi kütüphanesi: ipteki bütün öğeler, arama, tür ve koleksiyon filtreleri, toplu işlemler.
import { useEffect, useMemo, useState } from 'react'
import type { ItemKind, UiState } from '../../../shared/types'
import { matches } from '../../lib'
import { LineRows } from '../LineRows'
import type { Go } from '../main'
import { Icon, PageHead } from '../ui'

const KIND_FILTERS: { value: 'all' | ItemKind; label: string; color?: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'image', label: 'Görseller', color: 'var(--pin-image)' },
  { value: 'text', label: 'Metinler', color: 'var(--pin-text)' },
  { value: 'link', label: 'Bağlantılar', color: 'var(--pin-link)' },
  { value: 'video', label: 'Kayıtlar', color: 'var(--pin-video)' },
]

export function LibraryPage({
  state,
  go,
  copy,
  fresh,
  copiedId,
}: {
  state: UiState
  go: Go
  copy(id: string): void
  fresh: string[]
  copiedId: string | null
}) {
  const api = window.mandal
  const { info, items } = state
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<'all' | ItemKind>('all')
  /** '' = hepsi, '★' = sabitlenenler, diğerleri koleksiyon adı */
  const [group, setGroup] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [anchor, setAnchor] = useState<string | null>(null)
  const [newCollection, setNewCollection] = useState<string | null>(null)

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length, image: 0, text: 0, link: 0, video: 0 }
    for (const it of items) c[it.kind]++
    return c
  }, [items])
  const pinnedCount = items.filter((it) => it.pinned).length
  const shown = useMemo(
    () =>
      items.filter(
        (it) =>
          (kind === 'all' || it.kind === kind) &&
          (group === '' || (group === '★' ? it.pinned : it.collection === group)) &&
          matches(it, query),
      ),
    [items, kind, group, query],
  )
  const selected = shown.filter((it) => selection.has(it.id)).map((it) => it.id)

  useEffect(() => {
    if (group && group !== '★' && !state.collections.includes(group)) setGroup('')
  }, [group, state.collections])

  const onSelect = (id: string, mode: 'toggle' | 'range') => {
    if (mode === 'toggle') {
      setSelection((sel) => {
        const n = new Set(sel)
        if (n.has(id)) n.delete(id)
        else n.add(id)
        return n
      })
      setAnchor(id)
    } else {
      const a = shown.findIndex((it) => it.id === anchor)
      const b = shown.findIndex((it) => it.id === id)
      const [from, to] = a < 0 ? [b, b] : [Math.min(a, b), Math.max(a, b)]
      setSelection(new Set(shown.slice(from, to + 1).map((it) => it.id)))
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSelection(new Set(shown.map((it) => it.id)))
      } else if (e.key === 'Escape') setSelection(new Set())
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length) {
        api.removeItems(selected)
        setSelection(new Set())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (!confirmClear) return
    const t = setTimeout(() => setConfirmClear(false), 4000)
    return () => clearTimeout(t)
  }, [confirmClear])

  return (
    <div className="page wide">
      <PageHead title="Pano ipi" desc="Kopyaladıkların, ekran görüntülerin ve kayıtların burada asılı. Bir öğeye tıklayınca panoya kopyalanır.">
        <button className="btn quiet" onClick={() => go('settings', { section: 'line' })}>
          {Icon.gear}
          İp ayarları
        </button>
        <button className="btn primary" onClick={() => api.appAction({ type: 'showLine' })}>
          {Icon.line}
          İpi göster
        </button>
      </PageHead>

      <>
          <div className="line-toolbar">
            <label className="search">
              {Icon.search}
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="İpte ara"
                title="Ekran görüntülerinin içindeki yazılar da aranır"
                spellCheck={false}
              />
            </label>
            <div className="seg" role="radiogroup" aria-label="Tür">
              {KIND_FILTERS.map((f) => (
                <button key={f.value} role="radio" aria-checked={kind === f.value} onClick={() => setKind(f.value)} disabled={f.value !== 'all' && !counts[f.value]}>
                  {f.color && <span className="chip-dot" style={{ background: f.color }} />}
                  {f.label} {counts[f.value] ? counts[f.value] : ''}
                </button>
              ))}
            </div>
            <select className="select" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Koleksiyon">
              <option value="">Bütün öğeler</option>
              <option value="★" disabled={!pinnedCount}>
                Sabitlenenler ({pinnedCount})
              </option>
              {state.collections.map((c) => (
                <option key={c} value={c}>
                  {c} ({items.filter((it) => it.collection === c).length})
                </option>
              ))}
            </select>
            <div style={{ marginLeft: 'auto' }} className="row-actions">
              <button className="btn quiet" disabled={!info.canRestore} onClick={() => api.appAction({ type: 'restore' })} title="İpten son alınanları geri as">
                Geri as
              </button>
              {confirmClear ? (
                <button
                  className="btn danger"
                  onClick={() => {
                    setConfirmClear(false)
                    api.appAction({ type: 'clearAll' })
                  }}
                >
                  Evet, {items.length} öğeyi topla
                </button>
              ) : (
                <button className="btn" disabled={!items.length} onClick={() => setConfirmClear(true)}>
                  Hepsini topla
                </button>
              )}
            </div>
          </div>

          {selected.length > 0 ? (
            <div className="bulk-bar">
              <b>{selected.length} seçili</b>
              <button className="btn" onClick={() => void api.copyMany(selected)}>
                Kopyala
              </button>
              <button className="btn" onClick={() => api.pinItems(selected, null)}>
                {items.filter((it) => selected.includes(it.id)).some((it) => !it.pinned) ? 'Sabitle' : 'Sabitlemeyi kaldır'}
              </button>
              {newCollection === null ? (
                <select
                  className="select"
                  value=""
                  onChange={(e) => {
                    const v = e.target.value
                    if (v === '__new') setNewCollection('')
                    else if (v === '__none') api.setCollection(selected, null)
                    else if (v) api.setCollection(selected, v)
                  }}
                  aria-label="Koleksiyona ekle"
                >
                  <option value="">Koleksiyona ekle…</option>
                  {state.collections.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__new">Yeni koleksiyon…</option>
                  <option value="__none">Koleksiyondan çıkar</option>
                </select>
              ) : (
                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (newCollection.trim()) api.setCollection(selected, newCollection.trim())
                    setNewCollection(null)
                  }}
                >
                  <input autoFocus value={newCollection} onChange={(e) => setNewCollection(e.target.value)} placeholder="Koleksiyon adı" onKeyDown={(e) => e.key === 'Escape' && setNewCollection(null)} />
                  <button className="btn primary" type="submit">
                    Ekle
                  </button>
                </form>
              )}
              <button className="btn" onClick={() => api.exportItems(selected)}>
                Diske kaydet…
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  api.removeItems(selected)
                  setSelection(new Set())
                }}
              >
                Sil
              </button>
              <button className="btn quiet" onClick={() => setSelection(new Set())}>
                Seçimi kaldır
              </button>
            </div>
          ) : (
            <p className="hint-line">
              Ctrl ile tıklayarak birden çok öğe seç, Shift ile aralık seç. Ctrl+A hepsini seçer.
              {group && group !== '★' && (
                <button className="btn quiet" onClick={() => api.renameCollection(group, null)}>
                  “{group}” koleksiyonunu kaldır (öğeler ipte kalır)
                </button>
              )}
            </p>
          )}

          {items.length === 0 ? (
            <div className="empty">
              <div className="empty-title">İp şimdilik boş</div>
              Bir şey kopyala ya da ekran görüntüsü al; burada asılır.
              <div style={{ marginTop: 16 }}>
                <button className="btn primary" onClick={() => api.appAction({ type: 'capture' })}>
                  {Icon.camera}
                  Ekran görüntüsü al
                </button>
              </div>
            </div>
          ) : shown.length === 0 ? (
            <div className="empty">
              <div className="empty-title">Eşleşen öğe yok</div>
              Başka bir kelime dene ya da tür filtresini kaldır.
            </div>
          ) : (
            <LineRows items={shown} height={128} fresh={fresh} copiedId={copiedId} onCopy={copy} selection={selection} onSelect={onSelect} />
          )}
      </>
    </div>
  )
}

