// Çark dilimlerinin simgeleri (24×24, çizgi)
import type { WheelIcon } from '../../shared/wheel'

const P: Record<WheelIcon, string> = {
  arrow: 'M6 18L18 6M9 6h9v9',
  compress: 'M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5',
  resize: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7',
  clean: 'M5 19l7-14 7 14M8.5 13h7M3 21h18',
  frame: 'M3 6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5zM7 8h10v8H7z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2h-2z',
  collage: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  rotate: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  merge: 'M6 4v5a5 5 0 0 0 5 5h1M18 4v5a5 5 0 0 1-5 5M12 14v6M9 17l3 3 3-3',
  split: 'M12 4v6M12 10l-6 6v4M12 10l6 6v4M9 7l3-3 3 3',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  audio: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  mute: 'M11 5L6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6',
  gif: 'M3 6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5zM10 9H8a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2v-3M13 9v6M16 15V9h2.5M16 12h2',
  camera: 'M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  level: 'M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4',
  zip: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 3v2M12 7v2M12 11v2M10.5 15h3v3h-3z',
  unzip: 'M4 8h16v12H4zM2 4h20v4H2zM10 12h4',
  line: 'M2 6q10 5 20 0M6 7v3M18 7v3M4 10h5v8H4zM15 10h5v10h-5z',
  float: 'M3 5h12v9H3zM9 14v4h12V9h-6',
  path: 'M4 7h4l2-3h10v14H4zM8 13h8',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  copyTo: 'M4 6h5l2 2h9v11H4zM12 11v6M9 14h6',
  move: 'M4 6h5l2 2h9v11H4zM9 14h7M13 11l3 3-3 3',
  terminal: 'M3 5h18v14H3zM7 10l3 2.5L7 15M12 15h5',
  pdf: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 16h6M9 10h2',
  doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 11h7M9 14h7M9 17h4',
  sheet: 'M4 4h16v16H4zM4 9h16M4 14h16M10 4v16',
  slides: 'M3 5h18v11H3zM12 16v4M8 20h8M7 9h6M7 12h4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  adjust: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  redact: 'M4 4h16v16H4zM4 9h5v5H4zM9 14h5v6H9zM14 4h6v5h-6z',
  pages: 'M8 3h11v14H8zM5 6v15h11',
  trim: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.1 7.9L20 18M8.1 16.1L20 6',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6h14v-6',
}

export function WheelGlyph({ name, size = 22 }: { name: WheelIcon; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={P[name]} />
    </svg>
  )
}
