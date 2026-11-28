/** Tahta (ya da renkli) bir çamaşır mandalı. Ağzı aşağıda, ipe takılı. */
export function Clothespin({ a, b, id }: { a: string; b: string; id: string }) {
  const g = `pin-${id}`
  return (
    <svg width="18" height="44" viewBox="0 0 18 44" className="pointer-events-none" aria-hidden>
      <defs>
        <linearGradient id={g} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <ellipse cx="9" cy="42" rx="7" ry="1.6" fill="rgba(0,0,0,0.18)" />
      {/* sol çene */}
      <path d="M1.5 3.5 Q1.5 1 4 1 L8.2 1 L8.2 41 L4.2 41 Q2.6 41 2.4 39.2 L1.6 24 Q1.2 20 1.5 16 Z" fill={`url(#${g})`} />
      {/* sağ çene */}
      <path d="M9.8 1 L14 1 Q16.5 1 16.5 3.5 L16.4 16 Q16.8 20 16.4 24 L15.6 39.2 Q15.4 41 13.8 41 L9.8 41 Z" fill={`url(#${g})`} />
      {/* ortadaki yarık */}
      <rect x="8.2" y="1" width="1.6" height="40" fill="rgba(0,0,0,0.22)" />
      {/* kertik (ipin oturduğu yer) */}
      <path d="M1.4 13 Q4 15.5 1.4 18 Z M16.6 13 Q14 15.5 16.6 18 Z" fill="rgba(0,0,0,0.25)" />
      {/* metal yay */}
      <rect x="0.6" y="20" width="16.8" height="3.2" rx="1.4" fill="#c7ccd4" stroke="#7d848f" strokeWidth="0.7" />
      {/* parlama */}
      <path d="M3 3 L3 38" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
    </svg>
  )
}
