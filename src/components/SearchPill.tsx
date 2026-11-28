import { forwardRef } from 'react'

interface Props {
  query: string
  onQuery(q: string): void
  count: number
  total: number
  paused: boolean
  onFocusRequest(): void
  onEnter(ctrl: boolean): void
  onEscape(): void
  onArrowDown?(): void
}

/** İpin sağ ucundaki arama kutusu. */
export const SearchPill = forwardRef<HTMLInputElement, Props>(function SearchPill(
  { query, onQuery, count, total, paused, onFocusRequest, onEnter, onEscape, onArrowDown },
  ref,
) {
  const active = query.length > 0
  return (
    <div data-hit className="search-pill" onMouseDown={onFocusRequest}>
      {paused && <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-semibold text-amber-950">Duraklatıldı</span>}
      <svg width="14" height="14" viewBox="0 0 16 16" className="shrink-0 opacity-80" aria-hidden>
        <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.7" fill="none" />
        <path d="M11 11 L14.5 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <input
        ref={ref}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            onEnter(e.ctrlKey || e.metaKey)
          } else if (e.key === 'ArrowDown' && onArrowDown) {
            e.preventDefault()
            onArrowDown()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onEscape()
          }
        }}
        placeholder="İpte ara"
        title="İpte ara (Ctrl+F)"
        spellCheck={false}
        className="search-input"
      />
      {active && (
        <span className="shrink-0 text-[11px] tabular-nums text-white/70">
          {count ? `${count}/${total} · ↵ kopyala` : 'sonuç yok'}
        </span>
      )}
    </div>
  )
})
