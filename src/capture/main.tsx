import { StrictMode, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { CaptureRect, CaptureWindow } from '../../shared/types'
import '../styles.css'
import './capture.css'

interface Pt {
  x: number
  y: number
}

const inside = (r: CaptureRect, p: Pt) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height

function CaptureApp() {
  const api = window.mandal
  const [start, setStart] = useState<Pt | null>(null)
  const [cur, setCur] = useState<Pt | null>(null)
  const [windows, setWindows] = useState<CaptureWindow[]>([])
  const done = useRef(false)
  const src = useRef(`mandal://capture/shot?t=${Date.now()}`)

  useEffect(() => {
    void api.getCaptureWindows().then(setWindows).catch(() => setWindows([]))
  }, [api])

  const rect: CaptureRect | null =
    start && cur
      ? {
          x: Math.min(start.x, cur.x),
          y: Math.min(start.y, cur.y),
          width: Math.abs(cur.x - start.x),
          height: Math.abs(cur.y - start.y),
        }
      : null
  const dragging = !!rect && (rect.width >= 5 || rect.height >= 5)

  // İmlecin altındaki en üstteki pencere (sürüklemiyorken)
  const hovered = useMemo(() => {
    if (!cur || dragging) return null
    return windows.find((w) => inside(w, cur)) ?? null
  }, [cur, dragging, windows])

  const finish = (r: CaptureRect | null) => {
    if (done.current) return
    done.current = true
    api.captureDone(r)
  }
  const cancel = () => {
    if (done.current) return
    done.current = true
    api.captureCancel()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel()
      else if (e.key === 'Enter') finish(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const dpr = window.devicePixelRatio || 1
  const target = dragging ? rect : hovered
  const fullHover = !dragging && !hovered && !!cur

  return (
    <div
      className="cap-root"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        ;(e.target as Element).setPointerCapture?.(e.pointerId)
        setStart({ x: e.clientX, y: e.clientY })
        setCur({ x: e.clientX, y: e.clientY })
      }}
      onPointerMove={(e) => setCur({ x: e.clientX, y: e.clientY })}
      onPointerUp={(e) => {
        if (e.button !== 0 || !start) return
        // Sürüklendiyse seçilen alan; tıklandıysa altındaki pencere; pencere yoksa tüm ekran.
        if (dragging && rect) finish(rect)
        else finish(hovered ? { x: hovered.x, y: hovered.y, width: hovered.width, height: hovered.height } : null)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        cancel()
      }}
    >
      <img
        src={src.current}
        className="cap-shot"
        alt=""
        draggable={false}
        onLoad={() => api.captureReady()}
        onError={() => api.captureReady()}
      />

      {target ? (
        <div className={`cap-sel ${dragging ? '' : 'window'}`} style={{ left: target.x, top: target.y, width: target.width, height: target.height }}>
          <div className={`cap-size ${target.y < 34 ? 'inside' : ''}`}>
            {!dragging && hovered?.title ? <span className="cap-title">{hovered.title}</span> : null}
            {Math.round(target.width * dpr)} × {Math.round(target.height * dpr)}
          </div>
        </div>
      ) : (
        <div className={`cap-dim ${fullHover ? 'full' : ''}`} />
      )}

      {!dragging && cur && (
        <>
          <div className="cap-guide-x" style={{ top: cur.y }} />
          <div className="cap-guide-y" style={{ left: cur.x }} />
        </>
      )}

      {!start && (
        <div className="cap-hint">
          <b>Sürükle</b> alan seç · <b>Tıkla</b> {windows.length ? 'pencereyi al' : 'tüm ekran'} · <b>Enter</b> tüm ekran · <b>Esc</b> vazgeç
        </div>
      )}
    </div>
  )
}

async function boot() {
  if (!window.mandal && import.meta.env.DEV) {
    const { installMock } = await import('../mock')
    installMock()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <CaptureApp />
    </StrictMode>,
  )
}

void boot()
