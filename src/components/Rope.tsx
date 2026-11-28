import { ROPE_SAG, ROPE_Y } from '../lib'

/** Ekranın bir ucundan öbür ucuna gerili, hafif sarkık pamuk ip. */
export function Rope({ width }: { width: number }) {
  const sag = Math.min(ROPE_SAG, width / 90)
  const y = ROPE_Y
  const d = `M 0 ${y} Q ${width / 2} ${y + 2 * sag} ${width} ${y}`
  return (
    <svg className="pointer-events-none absolute left-0 top-0" width={width} height={y + sag + 16} aria-hidden>
      <defs>
        <linearGradient id="rope" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fbf6ea" />
          <stop offset="1" stopColor="#d8ccb3" />
        </linearGradient>
      </defs>
      {/* gölge */}
      <path d={d} transform="translate(0 3)" stroke="rgba(0,0,0,0.35)" strokeWidth="4" fill="none" style={{ filter: 'blur(1.5px)' }} />
      {/* ip */}
      <path d={d} stroke="url(#rope)" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      {/* bükülme dokusu */}
      <path d={d} stroke="#a8977a" strokeWidth="3.4" fill="none" strokeDasharray="1.6 3.4" opacity="0.55" />
      {/* uçlardaki kancalar */}
      <circle cx="5" cy={y} r="4.5" fill="#cfd3da" stroke="#8b919b" strokeWidth="1.2" />
      <circle cx={width - 5} cy={y} r="4.5" fill="#cfd3da" stroke="#8b919b" strokeWidth="1.2" />
    </svg>
  )
}
