import type { ReactNode } from 'react'

const P: Record<string, ReactNode> = {
  select: <path d="M5 3.5l13 6.2-5.6 1.6-2.4 5.6z" fill="currentColor" stroke="none" />,
  edit: (
    <>
      <path d="M4 6h9M4 10.5h6M4 15h5" />
      <path d="M17.5 5v14M15.5 5h4M15.5 19h4" />
    </>
  ),
  text: (
    <>
      <path d="M5 6V4.5h14V6" />
      <path d="M12 4.5v15M9 19.5h6" />
    </>
  ),
  sign: (
    <>
      <path d="M3.5 16.5c2.2-4.6 4.2-9.7 5.6-9.7 1.6 0-1.6 9.8.4 9.8 1.4 0 2.3-3.3 3.3-3.3.9 0 .7 2.2 1.8 2.2.8 0 1.5-1 2.2-1.8" />
      <path d="M3.5 20h17" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4" />
    </>
  ),
  pen: <path d="M4 20c3-1 4-6.5 7.5-8.5 2.6-1.5 4.8.6 3.2 2.8C12.8 17 8 16.5 20 18.5" />,
  highlight: (
    <>
      <path d="M8.5 14.5l7.8-9.3 3 2.6-7.8 9.2-3.9.6z" />
      <path d="M4 20.5h16" strokeWidth="3" opacity="0.55" />
    </>
  ),
  shape: (
    <>
      <rect x="3.5" y="3.5" width="9.5" height="9.5" rx="1.5" />
      <circle cx="15.5" cy="15.5" r="5" />
    </>
  ),
  whiteout: (
    <>
      <rect x="3.5" y="7" width="17" height="10" rx="2" />
      <path d="M7 12h10" strokeDasharray="2 2.4" />
    </>
  ),
  redact: (
    <>
      <path d="M4 7.5h16M4 16.5h7" />
      <rect x="4" y="10" width="16" height="4" rx="1" fill="currentColor" />
    </>
  ),
  rect: <rect x="4" y="5.5" width="16" height="13" rx="1.6" />,
  ellipse: <ellipse cx="12" cy="12" rx="8.5" ry="6.5" />,
  line: <path d="M5 19L19 5" />,
  arrow: (
    <>
      <path d="M5 19L17 7" />
      <path d="M19 5l-1.5 7-5.5-5.5z" fill="currentColor" />
    </>
  ),
  undo: <path d="M9 7.5L5 11.5l4 4M5.5 11.5H15a4.5 4.5 0 010 9h-2" />,
  redo: <path d="M15 7.5l4 4-4 4M18.5 11.5H9a4.5 4.5 0 000 9h2" />,
  pages: (
    <>
      <rect x="4" y="3.5" width="7" height="9" rx="1.3" />
      <rect x="13" y="3.5" width="7" height="9" rx="1.3" />
      <rect x="4" y="14.5" width="7" height="6" rx="1.3" />
      <rect x="13" y="14.5" width="7" height="6" rx="1.3" />
    </>
  ),
  rotate: (
    <>
      <path d="M19 12a7 7 0 11-2.1-5" />
      <path d="M19 4.5V8h-3.5" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
      <path d="M10.5 11v5.5M13.5 11v5.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  chevron: <path d="M7 10l5 5 5-5" />,
  left: <path d="M14.5 6l-6 6 6 6" />,
  right: <path d="M9.5 6l6 6-6 6" />,
  open: (
    <>
      <path d="M3.5 7.5V18a1.5 1.5 0 001.5 1.5h14a1.5 1.5 0 001.5-1.5v-8A1.5 1.5 0 0019 8.5h-7l-2-2.5H5A1.5 1.5 0 003.5 7.5z" />
    </>
  ),
  folder: <path d="M3.5 7.5V18a1.5 1.5 0 001.5 1.5h14a1.5 1.5 0 001.5-1.5v-8A1.5 1.5 0 0019 8.5h-7l-2-2.5H5A1.5 1.5 0 003.5 7.5z" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  field: (
    <>
      <rect x="3.5" y="7" width="17" height="10" rx="2" />
      <path d="M7 10v4" />
    </>
  ),
  bold: <path d="M7 4.5h6a3.6 3.6 0 010 7.2H7zM7 11.7h7a3.9 3.9 0 010 7.8H7z" strokeWidth="2.2" />,
  italic: <path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15" />,
  fill: <path d="M5 13l7-7 7 7-7 7zM5 13h14" />,
  upload: <path d="M12 16V4.5M7.5 9L12 4.5 16.5 9M4.5 15v3.5a1.5 1.5 0 001.5 1.5h12a1.5 1.5 0 001.5-1.5V15" />,
}

export function Icon({ name, size = 20 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  )
}
