import { useEffect, useRef, useState } from 'react'
import type { SavedSignature } from '../../shared/pdfedit'
import { Icon } from './icons'
import { imageFromFile } from './PageView'

type Tab = 'draw' | 'type' | 'upload'

const INKS = [
  { id: '#111827', label: 'Siyah' },
  { id: '#1d3fbf', label: 'Mavi' },
  { id: '#0b2a6f', label: 'Lacivert' },
]
const SCRIPT_FONTS = [
  { css: '"Segoe Script", "Brush Script MT", cursive', label: 'Segoe Script' },
  { css: '"Ink Free", "Segoe Print", cursive', label: 'Ink Free' },
  { css: '"Lucida Handwriting", "Segoe Script", cursive', label: 'Lucida' },
  { css: '"Brush Script MT", "Segoe Script", cursive', label: 'Brush Script' },
]

/** Mürekkep olan alanı kırpar, kenara biraz pay bırakır. */
function trimCanvas(src: HTMLCanvasElement, pad = 12): string | null {
  const ctx = src.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = src
  const d = ctx.getImageData(0, 0, w, h).data
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return null
  x0 = Math.max(0, x0 - pad)
  y0 = Math.max(0, y0 - pad)
  x1 = Math.min(w - 1, x1 + pad)
  y1 = Math.min(h - 1, y1 + pad)
  const out = document.createElement('canvas')
  out.width = x1 - x0 + 1
  out.height = y1 - y0 + 1
  out.getContext('2d')!.drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

export function SignatureDialog({ onUse, onClose }: { onUse(url: string): void; onClose(): void }) {
  const api = window.mandal
  const [saved, setSaved] = useState<SavedSignature[] | null>(null)
  const [tab, setTab] = useState<Tab>('draw')
  const [ink, setInk] = useState(INKS[0].id)
  const [typed, setTyped] = useState('')
  const [font, setFont] = useState(SCRIPT_FONTS[0].css)
  const [upload, setUpload] = useState<string | null>(null)
  const [removeBg, setRemoveBg] = useState(true)
  const [remember, setRemember] = useState(true)
  const [empty, setEmpty] = useState(true)
  const padRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    void api.signaturesList().then((l) => {
      setSaved(l)
    })
  }, [api])

  // --- çizim ---
  useEffect(() => {
    if (tab !== 'draw') return
    const c = padRef.current!
    const dpr = window.devicePixelRatio || 1
    c.width = c.clientWidth * dpr * 2
    c.height = c.clientHeight * dpr * 2
    setEmpty(true)
  }, [tab])

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = padRef.current!
    const ctx = c.getContext('2d')!
    const r = c.getBoundingClientRect()
    const k = c.width / r.width
    const pt = (ev: { clientX: number; clientY: number }) => [(ev.clientX - r.left) * k, (ev.clientY - r.top) * k]
    let pts = [pt(e)]
    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const base = 2.4 * k
    ctx.beginPath()
    ctx.arc(pts[0][0], pts[0][1], base / 2, 0, Math.PI * 2)
    ctx.fill()
    let lastW = base
    c.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const p = pt(ev)
      const prev = pts[pts.length - 1]
      const dist = Math.hypot(p[0] - prev[0], p[1] - prev[1])
      if (dist < 1.5) return
      // Hızlı çizgi biraz incelir: kalem hissi
      const w = Math.max(base * 0.55, Math.min(base * 1.25, base * (1.3 - dist / (40 * k))))
      lastW = lastW * 0.7 + w * 0.3
      pts.push(p)
      if (pts.length >= 3) {
        const [a, b, cc] = pts.slice(-3)
        ctx.lineWidth = lastW
        ctx.beginPath()
        ctx.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        ctx.quadraticCurveTo(b[0], b[1], (b[0] + cc[0]) / 2, (b[1] + cc[1]) / 2)
        ctx.stroke()
      }
      setEmpty(false)
    }
    const up = () => {
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      pts = []
      setEmpty(false)
    }
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
  }

  const clear = () => {
    const c = padRef.current!
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    setEmpty(true)
  }

  const renderTyped = (): string | null => {
    if (!typed.trim()) return null
    const c = document.createElement('canvas')
    const size = 120
    const ctx = c.getContext('2d')!
    ctx.font = `${size}px ${font}`
    const w = Math.ceil(ctx.measureText(typed).width) + size
    c.width = w
    c.height = size * 2
    ctx.font = `${size}px ${font}`
    ctx.fillStyle = ink
    ctx.textBaseline = 'middle'
    ctx.fillText(typed, size / 2, size)
    return trimCanvas(c)
  }

  const processUpload = async (url: string): Promise<string | null> => {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    const scale = Math.min(1, 1600 / img.naturalWidth)
    c.width = Math.round(img.naturalWidth * scale)
    c.height = Math.round(img.naturalHeight * scale)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0, c.width, c.height)
    if (removeBg) {
      const data = ctx.getImageData(0, 0, c.width, c.height)
      const d = data.data
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
        // Açık zemin saydam; geçişler yumuşak
        const a = lum > 215 ? 0 : lum > 160 ? Math.round(((215 - lum) / 55) * 255) : 255
        d[i + 3] = Math.min(d[i + 3], a)
      }
      ctx.putImageData(data, 0, 0)
    }
    return trimCanvas(c, 6)
  }

  const use = async () => {
    let url: string | null = null
    if (tab === 'draw') url = empty ? null : trimCanvas(padRef.current!)
    else if (tab === 'type') url = renderTyped()
    else if (upload) url = await processUpload(upload)
    if (!url) return
    if (remember) {
      const bin = atob(url.split(',')[1])
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      void api.signatureSave(bytes)
    }
    onUse(url)
  }

  const ready = tab === 'draw' ? !empty : tab === 'type' ? !!typed.trim() : !!upload

  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal sign" role="dialog" aria-label="İmza" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="modal-head">
          <h2>İmza</h2>
          <button className="icon-btn" title="Kapat (Esc)" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>

        {saved && saved.length > 0 && (
          <div className="saved-sigs">
            <div className="sub-label">Kayıtlı imzaların</div>
            <div className="sig-grid">
              {saved.map((sg) => (
                <div key={sg.id} className="sig-card">
                  <button className="sig-use" title="Bu imzayı yerleştir" onClick={() => onUse(sg.url)}>
                    <img src={sg.url} alt="Kayıtlı imza" />
                  </button>
                  <button
                    className="sig-del"
                    title="Bu imzayı sil"
                    onClick={() => {
                      api.signatureRemove(sg.id)
                      setSaved((l) => l?.filter((x) => x.id !== sg.id) ?? null)
                    }}
                  >
                    <Icon name="close" size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="tabs">
          {(
            [
              ['draw', 'Çiz'],
              ['type', 'Yaz'],
              ['upload', 'Görselden'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
          <div className="inks">
            {tab !== 'upload' &&
              INKS.map((i) => <button key={i.id} className={`ink${ink === i.id ? ' on' : ''}`} style={{ background: i.id }} title={i.label} onClick={() => setInk(i.id)} />)}
          </div>
        </div>

        {tab === 'draw' && (
          <div className="pad-wrap">
            <canvas ref={padRef} className="pad" onPointerDown={draw} />
            <div className="pad-line" />
            {empty && <div className="pad-hint">Fareyle ya da kalemle buraya imzanı at</div>}
            {!empty && (
              <button className="btn quiet pad-clear" onClick={clear}>
                Temizle
              </button>
            )}
          </div>
        )}
        {tab === 'type' && (
          <div className="type-wrap">
            <input className="type-input" autoFocus placeholder="Adın soyadın" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <div className="type-fonts">
              {SCRIPT_FONTS.map((f) => (
                <button key={f.label} className={font === f.css ? 'on' : ''} style={{ fontFamily: f.css, color: ink }} onClick={() => setFont(f.css)}>
                  {typed.trim() || 'Adil Yılmaz'}
                </button>
              ))}
            </div>
          </div>
        )}
        {tab === 'upload' && (
          <div className="upload-wrap">
            <label className="upload-drop">
              {upload ? <img src={upload} alt="" /> : <span>Beyaz kâğıda atılmış imzanın fotoğrafını ya da taramasını seç</span>}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  const img = await imageFromFile(f)
                  if (img) setUpload(img.url)
                }}
              />
            </label>
            <label className="check">
              <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} />
              Beyaz zemini kaldır
            </label>
          </div>
        )}

        <div className="modal-foot">
          <label className="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Sonraki belgeler için sakla (yalnızca bu bilgisayarda)
          </label>
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            Vazgeç
          </button>
          <button className="btn primary" disabled={!ready} onClick={() => void use()}>
            Yerleştir
          </button>
        </div>
      </div>
    </div>
  )
}
