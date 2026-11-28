import type { ReactNode } from 'react'
import { formatShortcut } from '../../shared/shortcuts'

export function PageHead({ title, desc, children }: { title: string; desc?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {desc && <p className="page-desc">{desc}</p>}
      </div>
      {children && <div className="row-actions">{children}</div>}
    </header>
  )
}

export function Group({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <section className="group">
      <h2 className="group-title">{title}</h2>
      {desc && <p className="group-desc">{desc}</p>}
      <div className="g-rows">{children}</div>
    </section>
  )
}

export function Row({
  title,
  desc,
  path,
  children,
}: {
  title: ReactNode
  desc?: ReactNode
  path?: string
  children?: ReactNode
}) {
  return (
    <div className="row">
      <div className="row-text">
        <div className="row-title">{title}</div>
        {desc && <div className="row-desc">{desc}</div>}
        {path && (
          <div className="row-path" title={path}>
            {path}
          </div>
        )}
      </div>
      {children && <div className="row-actions">{children}</div>}
    </div>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)} />
}

/** Açma/kapama satırı: başlık + açıklama + anahtar. Satırın tamamına tıklanabilir. */
export function ToggleRow({
  title,
  desc,
  path,
  checked,
  onChange,
  disabled,
}: {
  title: string
  desc?: ReactNode
  path?: string
  checked: boolean
  onChange(v: boolean): void
  disabled?: boolean
}) {
  return (
    <Row title={title} desc={desc} path={path}>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </Row>
  )
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange(v: T): void
  label: string
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Electron hızlandırıcısını ("Control+Alt+S") tuş başlıkları olarak gösterir */
export function Kbd({ accel }: { accel: string }) {
  if (!accel) return <span className="keys off">kısayol yok</span>
  return <Keys combo={formatShortcut(accel)} />
}

/** "Ctrl + Alt + S" gibi bir yazıyı tuş başlıklarına böler; "/" ile alternatifler gösterilir */
export function Keys({ combo }: { combo: string }) {
  const alts = combo.split(' / ')
  return (
    <span className="keys">
      {alts.map((alt, a) => (
        <span key={a} className="keys">
          {a > 0 && <span className="plus">ya da</span>}
          {alt.split(/\s*\+\s*(?=.)/).map((k, i) => (
            <span key={i} className="keys">
              {i > 0 && <span className="plus">+</span>}
              <kbd className="key">{k}</kbd>
            </span>
          ))}
        </span>
      ))}
    </span>
  )
}

// --- simgeler (18px, çizgi) ---

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const Icon = {
  home: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M3 8l6-5 6 5v7H11v-4H7v4H3z" {...stroke} />
    </svg>
  ),
  camera: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M2.5 6c0-.8.6-1.4 1.4-1.4h1.8l1-1.6c.2-.4.6-.6 1-.6h2.6c.4 0 .8.2 1 .6l1 1.6h1.8c.8 0 1.4.6 1.4 1.4v7c0 .8-.6 1.4-1.4 1.4H3.9c-.8 0-1.4-.6-1.4-1.4z" {...stroke} />
      <circle cx="9" cy="9.3" r="2.7" {...stroke} />
    </svg>
  ),
  line: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M1.5 4.5Q9 7.5 16.5 4.5" {...stroke} />
      <rect x="3.5" y="6.5" width="4.5" height="6" rx="0.8" {...stroke} />
      <rect x="10" y="6.5" width="4.5" height="8" rx="0.8" {...stroke} />
    </svg>
  ),
  keyboard: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <rect x="1.8" y="4.5" width="14.4" height="9" rx="1.6" {...stroke} />
      <path d="M5 7.5h.01M7.7 7.5h.01M10.3 7.5h.01M13 7.5h.01M5.5 10.5h7" {...stroke} />
    </svg>
  ),
  gear: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="9" r="2.4" {...stroke} />
      <path d="M9 1.8v2M9 14.2v2M1.8 9h2M14.2 9h2M3.9 3.9l1.4 1.4M12.7 12.7l1.4 1.4M3.9 14.1l1.4-1.4M12.7 5.3l1.4-1.4" {...stroke} />
    </svg>
  ),
  folder: (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden>
      <path d="M2 5c0-.8.6-1.5 1.5-1.5h3.3l1.6 1.8h6.1c.8 0 1.5.7 1.5 1.5v6.7c0 .8-.7 1.5-1.5 1.5h-11C2.6 15 2 14.3 2 13.5z" {...stroke} />
    </svg>
  ),
  search: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <circle cx="7" cy="7" r="4.8" {...stroke} />
      <path d="M10.6 10.6L14 14" {...stroke} />
    </svg>
  ),
  tools: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M11.2 2.6a3.6 3.6 0 0 0-4.4 4.6L2.6 11.4a1.6 1.6 0 0 0 2.3 2.3l4.2-4.2a3.6 3.6 0 0 0 4.6-4.4l-2.2 2.2-1.9-.4-.4-1.9z" {...stroke} />
    </svg>
  ),
  file: (
    <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden>
      <path d="M4.5 2h6l3.5 3.5V15a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M10.5 2v3.5H14" {...stroke} />
    </svg>
  ),
  image: (
    <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden>
      <rect x="2" y="3" width="14" height="12" rx="1.6" {...stroke} />
      <circle cx="6.3" cy="7" r="1.3" {...stroke} />
      <path d="M2.5 13l4-3.6 3 2.6 2.2-1.8 3.8 3.2" {...stroke} />
    </svg>
  ),
  play: (
    <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden>
      <rect x="2" y="3.5" width="14" height="11" rx="1.6" {...stroke} />
      <path d="M7.5 6.8v4.4L11.3 9z" {...stroke} />
    </svg>
  ),
  music: (
    <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden>
      <path d="M7 13.5V4l8-1.6v9.5" {...stroke} />
      <circle cx="5.2" cy="13.5" r="1.8" {...stroke} />
      <circle cx="13.2" cy="11.9" r="1.8" {...stroke} />
    </svg>
  ),
  zip: (
    <svg width="22" height="22" viewBox="0 0 18 18" aria-hidden>
      <path d="M4.5 2h9a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M9 2v1.5M9 5v1.5M9 8v1.5" {...stroke} />
      <rect x="7.6" y="10.5" width="2.8" height="3" rx=".6" {...stroke} />
    </svg>
  ),
  history: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M2.8 9a6.2 6.2 0 1 0 1.9-4.5M2.5 2.8v2.6h2.6M9 5.6V9l2.3 1.6" {...stroke} />
    </svg>
  ),
  bolt: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M10 1.8 3.8 10h4.6l-1 6.2L14.2 8H9.6z" {...stroke} />
    </svg>
  ),
  wheel: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="9" r="7" {...stroke} />
      <circle cx="9" cy="9" r="2.6" {...stroke} />
      <path d="M9 2v4.4M9 11.6V16M2 9h4.4M11.6 9H16" {...stroke} />
    </svg>
  ),
  copy: (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden>
      <path d="M6.5 6.5h8v9h-8zM3.5 12V2.5h8" {...stroke} />
    </svg>
  ),
  external: (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden>
      <path d="M10.5 3H15v4.5M15 3l-6.5 6.5M13 10.5V15H3V5h4.5" {...stroke} />
    </svg>
  ),
}
