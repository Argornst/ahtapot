import { useEffect, useRef, useState } from 'react'
import type { LineItem } from '../../shared/types'
import { kindLabel, linkParts, timeAgo } from '../lib'

/**
 * Seçili öğenin büyük önizlemesi. ← → ile gezilir.
 * Metinlerde E ile düzenleme açılır; Esc kaydedip düzenlemeden çıkar.
 */
export function Preview({
  item,
  index,
  total,
  editing,
  onEditingChange,
  onSaveText,
}: {
  item: LineItem
  index: number
  total: number
  editing: boolean
  onEditingChange(v: boolean): void
  onSaveText(text: string): void
}) {
  const api = window.mandal
  const [draft, setDraft] = useState(item.text ?? '')
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => setDraft(item.text ?? ''), [item.id, item.text])
  useEffect(() => {
    if (!editing) return
    setTimeout(() => {
      const el = area.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
      el.scrollTop = el.scrollHeight
    }, 0)
  }, [editing])

  const isText = item.kind === 'text' || item.kind === 'link'
  const fileUrl = `mandal://file/${item.id}`

  const finishEdit = () => {
    if (draft.trim() && draft !== item.text) onSaveText(draft)
    onEditingChange(false)
  }

  return (
    <div data-hit className={`preview ${isText ? 'compact' : ''}`} role="dialog" aria-label="Önizleme">
      <header className="preview-head">
        <span className="preview-kind">{kindLabel(item)}</span>
        <span className="preview-meta">
          {timeAgo(item.createdAt)}
          {item.collection ? ` · ${item.collection}` : ''}
          {item.pinned ? ' · sabit' : ''}
          {item.width && item.height ? ` · ${item.width} × ${item.height}` : ''}
        </span>
        <span className="preview-count">
          {index + 1} / {total}
        </span>
      </header>

      <div className="preview-body">
        {item.kind === 'image' && <img src={fileUrl} alt="" draggable={false} />}
        {item.kind === 'video' && <video src={fileUrl} controls autoPlay muted />}
        {item.kind === 'link' && !editing && (
          <div className="preview-link">
            <div className="preview-link-host">{linkParts(item.text ?? '').host}</div>
            <div className="preview-link-url">{item.text}</div>
            <button className="preview-btn" onClick={() => api.open(item.id)}>
              Tarayıcıda aç
            </button>
          </div>
        )}
        {item.kind === 'text' && !editing && <pre className="preview-text">{item.text}</pre>}
        {isText && editing && (
          <textarea
            ref={area}
            className="preview-edit"
            value={draft}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={finishEdit}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') {
                e.preventDefault()
                finishEdit()
              }
            }}
          />
        )}
      </div>

      <footer className="preview-foot">
        {editing ? (
          <span>Yazmayı bitirince Esc: kaydedilir</span>
        ) : (
          <span>
            ← → gez · Enter kopyala ·{' '}
            {isText ? (item.truncated ? 'Uzun metin: düzenlemek için O (Not Defteri)' : 'E düzenle') : item.kind === 'image' ? 'C kırp · M işaretle' : 'O aç'} · P
            sabitle · Esc kapat
          </span>
        )}
      </footer>
    </div>
  )
}
