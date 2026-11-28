import { useEffect, useMemo, useRef, useState } from 'react'

export interface Command {
  id: string
  label: string
  /** Kısayol ipucu (ör. "P", "Ctrl+Enter") */
  keys?: string
  /** Aramada eşleşecek ek kelimeler */
  hint?: string
  disabled?: boolean
  run(): void
}

const norm = (s: string) => s.toLocaleLowerCase('tr-TR')

/** Ctrl+K komut paleti: yaz, okla seç, Enter ile çalıştır. */
export function Palette({
  commands,
  placeholder = 'Ne yapmak istiyorsun?',
  title,
  onClose,
  freeText,
}: {
  commands: Command[]
  placeholder?: string
  title?: string
  onClose(): void
  /** Yazılan metinle çalışan ek satır (ör. yeni koleksiyon adı) */
  freeText?: (text: string) => Command | null
}) {
  const [q, setQ] = useState('')
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    input.current?.focus()
  }, [])

  const shown = useMemo(() => {
    const parts = norm(q).split(/\s+/).filter(Boolean)
    const base = commands.filter((c) => {
      const hay = norm(`${c.label} ${c.hint ?? ''} ${c.keys ?? ''}`)
      return parts.every((p) => hay.includes(p))
    })
    const extra = freeText?.(q.trim())
    return extra ? [extra, ...base] : base
  }, [commands, q, freeText])

  useEffect(() => setIndex(0), [q])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const run = (c: Command | undefined) => {
    if (!c || c.disabled) return
    onClose()
    c.run()
  }

  return (
    <div data-hit className="palette" role="dialog" aria-label="Komutlar">
      {title && <div className="palette-title">{title}</div>}
      <input
        ref={input}
        className="palette-input"
        value={q}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            setIndex((i) => Math.min(shown.length - 1, i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setIndex((i) => Math.max(0, i - 1))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            run(shown[index])
          }
        }}
      />
      <div ref={list} className="palette-list" role="listbox">
        {shown.length === 0 && <div className="palette-empty">Eşleşen komut yok</div>}
        {shown.map((c, i) => (
          <button
            key={c.id}
            data-index={i}
            role="option"
            aria-selected={i === index}
            className={`palette-item ${i === index ? 'on' : ''}`}
            disabled={c.disabled}
            onMouseEnter={() => setIndex(i)}
            onClick={() => run(c)}
          >
            <span>{c.label}</span>
            {c.keys && <kbd>{c.keys}</kbd>}
          </button>
        ))}
      </div>
    </div>
  )
}
