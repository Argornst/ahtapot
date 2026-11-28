// Geçmiş: dosya araçlarıyla ve çarklarla üretilen dosyalar.
import { useEffect, useMemo, useState } from 'react'
import type { HistoryEntry } from '../../../shared/types'
import { fileKind, TOOLS, type ToolId } from '../../../shared/tools'
import type { Go } from '../main'
import { Icon, PageHead } from '../ui'

export const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p

export function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'az önce'
  if (s < 3600) return `${Math.round(s / 60)} dk önce`
  if (s < 86400) return `${Math.round(s / 3600)} saat önce`
  const d = new Date(t)
  const days = Math.round(s / 86400)
  if (days < 7) return `${days} gün önce`
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
}

const EXT_COLOR: Record<string, string> = {
  image: 'var(--pin-image)',
  pdf: '#d2564b',
  document: '#3f6fd8',
  sheet: '#2f9a63',
  video: 'var(--pin-video)',
  audio: '#d08b3c',
  subtitle: '#7b84a8',
  archive: '#8a7350',
  other: 'var(--faint)',
}

/** Dosya türünü renkli bir etiketle gösterir: uzantı yazılı küçük bir kâğıt */
export function FileGlyph({ path }: { path: string }) {
  const ext = (path.split('.').pop() ?? '').slice(0, 4).toUpperCase()
  const isDir = !/\.[a-z0-9]{1,5}$/i.test(path)
  return (
    <span className="glyph" style={{ ['--g' as string]: isDir ? 'var(--gold)' : EXT_COLOR[fileKind(path)] }}>
      {isDir ? Icon.folder : ext}
    </span>
  )
}

function groupOf(t: number) {
  const d = new Date(t)
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (t >= start) return 'Bugün'
  if (t >= start - 86400_000) return 'Dün'
  if (t >= start - 6 * 86400_000) return 'Bu hafta'
  return d.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })
}

export function HistoryPage({ go }: { go: Go }) {
  const api = window.mandal
  const [list, setList] = useState<HistoryEntry[] | null>(null)
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    const load = () => void api.historyList().then(setList)
    load()
    return api.onHistory(load)
  }, [api])

  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(false), 4000)
    return () => clearTimeout(t)
  }, [confirm])

  const shown = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr')
    return (list ?? []).filter((h) => !needle || [h.label, ...h.inputs, ...h.outputs].some((x) => x.toLocaleLowerCase('tr').includes(needle)))
  }, [list, q])

  const groups = useMemo(() => {
    const m = new Map<string, HistoryEntry[]>()
    for (const h of shown) m.set(groupOf(h.time), [...(m.get(groupOf(h.time)) ?? []), h])
    return [...m]
  }, [shown])

  if (!list) return null
  return (
    <div className="page">
      <PageHead title="Geçmiş" desc="Dosya araçlarıyla ve sürükle-bırak çarklarıyla ürettiğin dosyalar. Asıl dosyalar hiçbir zaman değişmez.">
        {list.length > 0 &&
          (confirm ? (
            <button
              className="btn danger"
              onClick={() => {
                api.historyClear()
                setConfirm(false)
              }}
            >
              Evet, listeyi temizle
            </button>
          ) : (
            <button className="btn quiet" onClick={() => setConfirm(true)} title="Dosyalar silinmez, yalnızca liste temizlenir">
              Listeyi temizle
            </button>
          ))}
      </PageHead>

      {list.length === 0 ? (
        <div className="empty">
          <div className="empty-title">Henüz bir iş yok</div>
          Bir dosyayı dönüştür ya da sıkıştır; çıkan dosya burada listelenir.
          <div style={{ marginTop: 16 }}>
            <button className="btn primary" onClick={() => go('tools')}>
              {Icon.tools}
              Dosya araçlarına git
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="line-toolbar">
            <label className="search">
              {Icon.search}
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Dosya adı ya da işlem ara" spellCheck={false} />
            </label>
            <span className="hint-line">{shown.length} iş</span>
          </div>
          {groups.map(([title, entries]) => (
            <section key={title} className="group">
              <h2 className="group-title">{title}</h2>
              <div className="g-rows">
                {entries.map((h) => {
                  const toolDef = TOOLS.find((t) => t.id === h.tool)
                  const out = h.outputs[0] ?? ''
                  return (
                    <div className={`row hist ${h.missing ? 'missing' : ''}`} key={h.id}>
                      <FileGlyph path={out} />
                      <div className="row-text">
                        <div className="row-title" title={h.outputs.join('\n')}>
                          {h.outputs.length > 1 ? `${baseName(out)} ve ${h.outputs.length - 1} dosya daha` : baseName(out)}
                        </div>
                        <div className="row-desc">
                          <span className="hist-tag">{h.label}</span>
                          <span title={h.inputs.join('\n')}>
                            {h.inputs.length ? `${baseName(h.inputs[0])}${h.inputs.length > 1 ? ` +${h.inputs.length - 1}` : ''} dosyasından` : ''}
                          </span>
                          <span className="hist-time">{ago(h.time)}</span>
                          {h.source === 'wheel' && <span className="hist-src">çark</span>}
                          {h.missing && <span className="hist-missing">Dosya artık yerinde değil</span>}
                        </div>
                      </div>
                      <div className="row-actions hist-actions">
                        {!h.missing && (
                          <>
                            <button className="btn quiet" onClick={() => api.toolsOpenPath(out)}>
                              Aç
                            </button>
                            <button className="btn quiet" onClick={() => api.toolsReveal(out)}>
                              Klasörde göster
                            </button>
                          </>
                        )}
                        {toolDef && h.inputs.length > 0 && (
                          <button className="btn quiet" title="Aynı dosyaları bu araçla yeniden aç" onClick={() => api.openFilesInTools(h.inputs, h.tool as ToolId)}>
                            Yeniden
                          </button>
                        )}
                        <button className="btn quiet icon-only" aria-label="Listeden çıkar" title="Listeden çıkar" onClick={() => api.historyRemove([h.id])}>
                          ×
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}
