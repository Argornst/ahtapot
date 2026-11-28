// Sürükle-bırak çarkı: Gezgin'den sürüklenen dosyalar bir dilime bırakılınca işlemi uygular.
import '@fontsource-variable/bricolage-grotesque'
import { StrictMode, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { WheelShow } from '../../shared/types'
import { officeRoute, TOOLS, type FileKind, type ToolProgress, type ToolResultText } from '../../shared/tools'
import { COMPONENTS, type ComponentId } from '../../shared/components'
import { describeKinds, extFromMime, kindFromMime, MODIFIER_LABELS, WHEEL_TITLES, wheelActions, type WheelAction, type WheelKind } from '../../shared/wheel'
import { WheelGlyph } from './icons'
import './wheel.css'

// Pencere 460×500; çarkın merkezi ana süreçteki WHEEL_WIN ile aynı olmalı
const CX = 230
const CY = 228
const R = 198
const r = 76
const MID = (R + r) / 2 + 4

type Phase =
  | { t: 'idle' }
  | { t: 'running'; action: WheelAction; progress: number; jobId?: string }
  /** Gereken bileşen (FFmpeg ya da LibreOffice) kurulu değil */
  | { t: 'need'; id: ComponentId; action: WheelAction; paths: string[]; progress?: number; busy?: boolean; error?: string }
  | { t: 'done'; action: WheelAction; message: string; outputs: string[]; notes: string[]; text?: string | null }
  | { t: 'error'; action?: WheelAction; message: string }

const polar = (radius: number, a: number) => [CX + radius * Math.cos(a), CY + radius * Math.sin(a)] as const

function wedgePath(a0: number, a1: number, r0: number, r1: number) {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // Tek dilim: tam halka
    return `M${CX + r1},${CY} A${r1},${r1} 0 1 1 ${CX - r1},${CY} A${r1},${r1} 0 1 1 ${CX + r1},${CY} Z M${CX + r0},${CY} A${r0},${r0} 0 1 0 ${CX - r0},${CY} A${r0},${r0} 0 1 0 ${CX + r0},${CY} Z`
  }
  const large = a1 - a0 > Math.PI ? 1 : 0
  const [x0, y0] = polar(r1, a0)
  const [x1, y1] = polar(r1, a1)
  const [x2, y2] = polar(r0, a1)
  const [x3, y3] = polar(r0, a0)
  return `M${x0},${y0} A${r1},${r1} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${large} 0 ${x3},${y3} Z`
}

function arcPath(a0: number, a1: number, radius: number) {
  const [x0, y0] = polar(radius, a0)
  const [x1, y1] = polar(radius, a1)
  return `M${x0},${y0} A${radius},${radius} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1}`
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p

function Wheel() {
  const api = window.mandal
  const [show, setShow] = useState<WheelShow | null>(null)
  // Geliştirmede tarayıcıda denemek için: ?wheel=convert&kinds=image,image
  const preset = import.meta.env.DEV ? (new URLSearchParams(location.search).get('kinds')?.split(',') as FileKind[] | undefined) : undefined
  const [kinds, setKinds] = useState<FileKind[]>(preset ?? [])
  /** Sürüklenen dosyaların hepsi aynı biçimdeyse o biçim (aynı biçime dönüştürme dilimi gizlenir) */
  const [selfExt, setSelfExt] = useState('')
  const [hover, setHover] = useState<number | 'center' | null>(null)
  const [phase, setPhase] = useState<Phase>({ t: 'idle' })
  const [opening, setOpening] = useState(false)
  const hideTimer = useRef<number | null>(null)
  const hovering = useRef(false)

  const actions = useMemo(() => (show ? wheelActions(show.kind, kinds, kinds.length, selfExt) : []), [show, kinds, selfExt])
  const n = Math.max(1, actions.length)
  const span = (Math.PI * 2) / n
  const angleOf = (i: number) => -Math.PI / 2 - span / 2 + i * span

  const clearHide = () => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    hideTimer.current = null
  }
  const hideSoon = (ms: number) => {
    clearHide()
    hideTimer.current = window.setTimeout(() => !hovering.current && api.wheelHide(), ms)
  }

  useEffect(() => {
    const offs = [
      api.onWheel((s) => {
        clearHide()
        setShow((prev) => {
          if (!prev) {
            setOpening(true)
            setTimeout(() => setOpening(false), 260)
          }
          return s
        })
        setPhase((p) => (p.t === 'idle' ? p : { t: 'idle' }))
      }),
      api.onWheelHide(() => {
        clearHide()
        setShow(null)
        setKinds(preset ?? [])
        setSelfExt('')
        setHover(null)
        setPhase({ t: 'idle' })
      }),
    ]
    return () => offs.forEach((o) => o())
  }, [api])

  /** İmleç konumundan dilim */
  const hit = (x: number, y: number): number | 'center' | null => {
    const dx = x - CX
    const dy = y - CY
    const d = Math.hypot(dx, dy)
    if (d <= r) return 'center'
    if (d > R + 14 || !actions.length) return null
    if (actions.length === 1) return 0
    let a = Math.atan2(dy, dx) - angleOf(0)
    a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    return Math.min(actions.length - 1, Math.floor(a / span))
  }

  // Sürükle-bırak olayları
  useEffect(() => {
    const files = (dt: DataTransfer | null) => [...(dt?.items ?? [])].filter((i) => i.kind === 'file')
    const onEnter = (e: DragEvent) => {
      e.preventDefault()
      if (phase.t !== 'idle') return
      const items = files(e.dataTransfer)
      if (!items.length) {
        // Dosya değil (metin, bağlantı…): çarkı bu sürükleme için kapat
        api.wheelDismiss()
        return
      }
      if (!kinds.length) {
        setKinds(items.map((i) => kindFromMime(i.type)))
        const exts = [...new Set(items.map((i) => extFromMime(i.type)))]
        setSelfExt(exts.length === 1 ? exts[0] : '')
      }
    }
    const onOver = (e: DragEvent) => {
      e.preventDefault()
      // Kaynakta "taşı" seçili olsa bile hep kopya olarak al: Gezgin asıl dosyayı silmesin
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      if (phase.t === 'idle') setHover(hit(e.clientX, e.clientY))
    }
    const onLeave = (e: DragEvent) => {
      if (e.clientX <= 1 || e.clientY <= 1 || e.clientX >= innerWidth - 1 || e.clientY >= innerHeight - 1) {
        setHover(null)
        if (phase.t === 'idle') api.wheelDismiss()
      }
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      if (phase.t !== 'idle') return
      const paths = [...(e.dataTransfer?.files ?? [])].map((f) => api.pathForFile(f)).filter(Boolean)
      dropOn(paths, hit(e.clientX, e.clientY))
    }
    const dropOn = (paths: string[], target: number | 'center' | null) => {
      setHover(target)
      if (!paths.length) {
        setPhase({ t: 'error', message: 'Bırakılanlar diskteki dosyalar değil.' })
        hideSoon(2500)
        return
      }
      if (target === 'center') {
        api.openFilesInTools(paths)
        return
      }
      if (target === null) {
        api.wheelHide()
        return
      }
      void run(actions[target], paths)
    }
    // Uçtan uca testler için (yalnızca test modunda açılır)
    if (location.hash === '#test') {
      const w = window as unknown as { __wheelDrop: unknown; __wheelDropNow: typeof dropOn }
      w.__wheelDropNow = dropOn
      w.__wheelDrop = (paths: string[], i: number | 'center', k: FileKind[]) => {
        setKinds(k)
        setTimeout(() => w.__wheelDropNow(paths, i), 80)
      }
    }
    document.addEventListener('dragenter', onEnter)
    document.addEventListener('dragover', onOver)
    document.addEventListener('dragleave', onLeave)
    document.addEventListener('drop', onDrop)
    return () => {
      document.removeEventListener('dragenter', onEnter)
      document.removeEventListener('dragover', onOver)
      document.removeEventListener('dragleave', onLeave)
      document.removeEventListener('drop', onDrop)
    }
  })

  const lastPaths = useRef<string[]>([])

  /** Kullanıcının "Biçimler" varsayılanlarını tek tıkla işlemlere uygular */
  function withDefaults(tool: string, o: import('../../shared/tools').ToolOptions) {
    const d = show?.formatDefaults
    if (!d) return o
    if (tool === 'img-convert' && ['jpg', 'webp', 'avif'].includes(o.format ?? '')) return { ...o, quality: d.imageQuality }
    if (tool === 'media-compress') return { ...o, level: d.videoLevel }
    if (tool === 'pdf-convert' && o.format === 'docx') return { ...o, layoutMode: d.pdfToDocx }
    return o
  }

  async function run(action: WheelAction, paths: string[], ready = false) {
    lastPaths.current = paths
    api.wheelBusy(true)
    clearHide()
    setPhase({ t: 'running', action, progress: 0 })
    try {
      if (action.run.type === 'open') {
        api.wheelBusy(false)
        api.openFilesInTools(paths, action.run.tool)
        return
      }
      if (action.run.type === 'edit') {
        api.wheelBusy(false)
        const reg = await api.toolsRegister(paths)
        const pdfs = reg.filter((f) => f.kind === 'pdf')
        if (pdfs.length) {
          for (const f of pdfs.slice(0, 6)) api.pdfEditOpen(f.path)
          api.wheelHide()
          return
        }
        const img = reg.find((f) => f.kind === 'image')
        if (!img) return finish({ t: 'error', action, message: 'Düzenleyici görseller ve PDF’ler için.' })
        api.editFile(img.path, action.run.tool)
        api.wheelHide()
        return
      }
      if (action.run.type === 'file') {
        const res = await api.wheelFileOp(action.run.op, paths)
        finish(res.ok ? { t: 'done', action, message: res.message ?? 'Tamam', outputs: res.outputs ?? [], notes: [] } : { t: 'error', action, message: res.message ?? 'Olmadı' })
        return
      }
      const runSpec = { ...action.run, options: withDefaults(action.run.tool, action.run.options) }
      let def = TOOLS.find((t) => t.id === runSpec.tool)!
      const files = (await api.toolsRegister(paths)).filter((f) => def.accepts.includes(f.kind) && !f.isDir)
      if (!files.length) return finish({ t: 'error', action, message: `${action.label} bu dosyalara uygulanamaz.` })
      const comps = ready ? null : await api.componentsList()
      if (def.ffmpeg && comps && !comps.find((c) => c.id === 'ffmpeg')?.installed) {
        api.wheelBusy(true)
        setPhase({ t: 'need', id: 'ffmpeg', action, paths })
        return
      }
      // Word/Excel/PowerPoint: LibreOffice kuruluysa onunla birebir, eski biçimler için gerekli
      const loReady = comps ? !!comps.find((c) => c.id === 'libreoffice')?.installed : true
      const route = officeRoute(def.id, runSpec.options.format, files.map((f) => f.path), loReady)
      if (route === 'need') {
        api.wheelBusy(true)
        setPhase({ t: 'need', id: 'libreoffice', action, paths })
        return
      }
      if (route === 'office' && def.id !== 'office-convert') {
        def = TOOLS.find((t) => t.id === 'office-convert')!
        runSpec.options = { format: runSpec.options.format ?? 'pdf' }
      }
      if (def.renderer && !(def.id === 'pdf-compress' && runSpec.options.compressMode !== 'strong')) {
        const render = await import('../app/tools/render')
        const job = { jobId: `w-${Date.now()}`, cancelled: false }
        const result = await new Promise<ToolProgress>((resolve, reject) => {
          const emit = (p: ToolProgress) => {
            if (p.status === 'running') setPhase({ t: 'running', action, progress: p.progress })
            else resolve(p)
          }
          render.runRenderer(job, def.id, files, runSpec.options, emit).catch(reject)
        })
        return finish(fromProgress(action, result))
      }
      const jobId = crypto.randomUUID()
      setPhase({ t: 'running', action, progress: 0, jobId })
      const result = await new Promise<ToolProgress>((resolve) => {
        const off = api.onToolsProgress((p) => {
          if (p.jobId !== jobId) return
          if (p.status === 'running') setPhase({ t: 'running', action, progress: p.progress, jobId })
          else {
            off()
            resolve(p)
          }
        })
        void api.toolsRun({ id: jobId, tool: def.id, files: files.map((f) => f.path), options: runSpec.options })
      })
      finish(fromProgress(action, result))
    } catch (e) {
      finish({ t: 'error', action, message: (e as Error).message })
    }
  }

  function fromProgress(action: WheelAction, p: ToolProgress): Phase {
    if (p.status === 'error') return { t: 'error', action, message: p.error ?? 'Olmadı' }
    if (p.status === 'cancelled') return { t: 'error', action, message: 'Durduruldu' }
    const texts: ToolResultText[] = p.texts ?? []
    if (texts.length) {
      const found = texts.find((t) => t.text)?.text ?? null
      if (found) void api.hangText(found)
      return { t: 'done', action, message: found ? 'QR okundu, kopyalandı' : 'QR kod bulunamadı', outputs: [], notes: [], text: found }
    }
    const outs = p.outputs ?? []
    const message = outs.length ? (outs.length === 1 ? baseName(outs[0]) : `${outs.length} dosya hazır`) : 'Yeni dosya oluşmadı'
    return { t: 'done', action, message, outputs: outs, notes: p.notes ?? [] }
  }

  function finish(p: Phase, paths: string[] = lastPaths.current) {
    if (p.t === 'done' && p.outputs.length && show) {
      api.historyAdd({ tool: p.action.run.type === 'tool' ? p.action.run.tool : p.action.id, label: `${WHEEL_TITLES[show.kind]} · ${p.action.label}`, source: 'wheel', inputs: paths, outputs: p.outputs })
      if (show.revealAfter) api.toolsReveal(p.outputs[0])
    }
    api.wheelBusy(false)
    setPhase(p)
    hideSoon(p.t === 'error' || (p.t === 'done' && (p.notes.length > 0 || p.outputs.length > 0)) ? 6000 : 3200)
  }

  // Bileşen kurulumu: bitince işi sürdür
  useEffect(() => {
    if (phase.t !== 'need') return
    const id = phase.id
    return api.onComponents((list) => {
      const st = list.find((c) => c.id === id)
      if (st?.installed) void run(phase.action, phase.paths, true)
      else setPhase((p) => (p.t === 'need' ? { ...p, progress: st?.progress, busy: st?.busy, error: st?.error } : p))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.t])

  if (!show) return null
  const chosen = phase.t === 'idle' ? null : phase.action ? actions.findIndex((a) => a.id === phase.action!.id) : null
  const active = phase.t === 'idle' ? hover : chosen
  const convert = show.kind === 'convert'
  const legend = (Object.keys(show.modifiers) as WheelKind[]).filter((k) => show.modifiers[k] !== 'off')

  return (
    <div
      className={`stage ${opening ? 'opening' : ''} ${phase.t !== 'idle' ? 'locked' : ''}`}
      onMouseEnter={() => {
        hovering.current = true
        clearHide()
      }}
      onMouseLeave={() => {
        hovering.current = false
        if (phase.t === 'done' || phase.t === 'error') hideSoon(1800)
      }}
    >
      <svg className="ring" width="460" height="460" viewBox="0 0 460 460" aria-hidden>
        <defs>
          <radialGradient id="ringFill" cx="50%" cy="46%" r="55%">
            <stop offset="0%" stopColor="#11463a" />
            <stop offset="100%" stopColor="#072a22" />
          </radialGradient>
          <linearGradient id="hot" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#17a673" />
            <stop offset="100%" stopColor="#0b7a54" />
          </linearGradient>
        </defs>
        <circle cx={CX} cy={CY} r={R + 3} fill="url(#ringFill)" className="ring-base" />
        {!actions.length &&
          !kinds.length &&
          Array.from({ length: 6 }, (_, i) => {
            const s6 = (Math.PI * 2) / 6
            const a0 = -Math.PI / 2 - s6 / 2 + i * s6
            return <path key={i} className="wedge ghost" d={wedgePath(a0, a0 + s6, r + 3, R)} style={{ animationDelay: `${i * 18}ms` }} />
          })}
        {actions.map((a, i) => {
          const a0 = angleOf(i)
          const mid = a0 + span / 2
          const on = active === i
          const pop = on ? 7 : 0
          return (
            <path
              key={a.id}
              className={`wedge ${on ? 'on' : ''} ${chosen !== null && chosen !== i ? 'dim' : ''}`}
              d={wedgePath(a0, a0 + span, r + 3, R)}
              style={{ transform: `translate(${Math.cos(mid) * pop}px, ${Math.sin(mid) * pop}px)`, animationDelay: `${i * 18}ms` }}
            />
          )
        })}
        {typeof active === 'number' && actions[active] && actions.length > 1 && (
          <path className="notch" d={arcPath(angleOf(active) + 0.05, angleOf(active) + span - 0.05, R + 13)} />
        )}
        <circle cx={CX} cy={CY} r={r - 2} className={`hub ${active === 'center' ? 'on' : ''}`} />
        {phase.t === 'running' && (
          <circle
            cx={CX}
            cy={CY}
            r={r - 12}
            className="progress"
            strokeDasharray={`${2 * Math.PI * (r - 12)}`}
            strokeDashoffset={`${2 * Math.PI * (r - 12) * (1 - Math.max(0.03, phase.progress))}`}
            transform={`rotate(-90 ${CX} ${CY})`}
          />
        )}
      </svg>

      {actions.map((a, i) => {
        const mid = angleOf(i) + span / 2
        const on = active === i
        const [x, y] = polar(MID + (on ? 7 : 0), actions.length === 1 ? -Math.PI / 2 : mid)
        return (
          <div
            key={a.id}
            className={`label ${on ? 'on' : ''} ${convert && a.icon === 'arrow' ? 'format' : ''} ${chosen !== null && chosen !== i ? 'dim' : ''}`}
            style={{ left: x, top: y, animationDelay: `${i * 18 + 40}ms` }}
          >
            {!(convert && a.icon === 'arrow') && <WheelGlyph name={a.icon} />}
            {convert && a.icon === 'arrow' && <span className="to">→</span>}
            <span className="name">{a.label}</span>
            {a.sub && <span className="sub">{a.sub}</span>}
          </div>
        )
      })}

      <div className="center" style={{ left: CX, top: CY }}>
        <Center phase={phase} title={WHEEL_TITLES[show.kind]} summary={kinds.length ? describeKinds(kinds) : ''} hoverCenter={hover === 'center'} empty={!actions.length} />
      </div>

      {legend.length > 1 && (
        <div className="legend" style={{ top: CY + R + 22 }}>
          {legend.map((k) => {
            const mod = show.modifiers[k] as keyof typeof MODIFIER_LABELS
            return (
              <span key={k} className={k === show.kind ? 'on' : ''}>
                <kbd>{MODIFIER_LABELS[mod]}</kbd>
                {WHEEL_TITLES[k]}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Center({ phase, title, summary, hoverCenter, empty }: { phase: Phase; title: string; summary: string; hoverCenter: boolean; empty: boolean }) {
  const api = window.mandal
  if (phase.t === 'running')
    return (
      <>
        <span className="pct">%{Math.round(phase.progress * 100)}</span>
        <span className="small">{phase.action.label}</span>
      </>
    )
  if (phase.t === 'need') {
    const info = COMPONENTS.find((c) => c.id === phase.id)!
    return (
      <>
        <span className="small strong">{info.name} gerekiyor</span>
        {phase.busy ? (
          <span className="small">{phase.progress !== undefined ? `İndiriliyor %${Math.round(phase.progress * 100)}` : 'Kuruluyor…'}</span>
        ) : (
          <>
            {phase.error && <span className="small warn">{phase.error}</span>}
            <button className="hub-btn" onClick={() => void api.componentInstall(phase.id)}>
              İndir · {phase.id === 'ffmpeg' ? '90 MB' : '360 MB'}
            </button>
          </>
        )}
      </>
    )
  }
  if (phase.t === 'done')
    return (
      <>
        <svg width="26" height="26" viewBox="0 0 24 24" className="check" aria-hidden>
          <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="small strong" title={phase.message}>
          {phase.message}
        </span>
        {phase.text && <span className="small mono">{phase.text}</span>}
        {phase.notes[0] && <span className="small warn">{phase.notes[0]}</span>}
        {phase.outputs.length > 0 && (
          <span className="hub-actions">
            <button className="hub-btn" onClick={() => (api.toolsOpenPath(phase.outputs[0]), api.wheelHide())}>
              Aç
            </button>
            <button className="hub-btn" onClick={() => (api.toolsReveal(phase.outputs[0]), api.wheelHide())}>
              Göster
            </button>
          </span>
        )}
      </>
    )
  if (phase.t === 'error')
    return (
      <>
        <span className="small strong err">Olmadı</span>
        <span className="small">{phase.message}</span>
      </>
    )
  return (
    <>
      <span className="title">{title}</span>
      <span className="small">{hoverCenter ? 'Araçlarda aç' : empty ? 'Bu dosyalar için yok' : summary}</span>
    </>
  )
}

async function boot() {
  if (!window.mandal && import.meta.env.DEV) {
    const { installMock } = await import('../mock')
    installMock()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Wheel />
    </StrictMode>,
  )
}

void boot()
