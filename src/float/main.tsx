// Yüzen pencere: bir görseli ya da videoyu her zaman üstte gösterir.
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './float.css'

function Float() {
  const [kind, token] = decodeURIComponent(location.hash.slice(1)).split(':')
  const [opacity, setOpacity] = useState(1)
  const src = `mandal://tool/${token}`

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && window.close()
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      setOpacity((o) => Math.min(1, Math.max(0.25, o + (e.deltaY < 0 ? 0.08 : -0.08))))
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('wheel', onWheel)
    }
  }, [])

  return (
    <div className="float" style={{ opacity }}>
      {kind === 'video' ? <video src={src} autoPlay loop controls /> : <img src={src} alt="" draggable={false} />}
      <div className="bar">
        <span className="hint">Ctrl + tekerlek: saydamlık · Esc: kapat</span>
        <button aria-label="Kapat" onClick={() => window.close()}>
          ×
        </button>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Float />
  </StrictMode>,
)
