// "Araçlar" sayfası: dosyaları bırak, aracı seç, ayarla, çalıştır.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Settings, ToolFileInfo, UiState } from '../../../shared/types'
import {
  inGroup,
  KIND_GROUP,
  DOC_FORMATS,
  META_FIELDS,
  META_LABELS,
  SHEET_FORMATS,
  SUB_FORMATS,
  FRAME_BACKGROUNDS,
  GROUP_LABELS,
  TOOLS,
  OFFICE_FORMATS,
  officeRoute,
  type FileKind,
  type ToolDef,
  type ToolGroup,
  type ToolId,
  type ToolOptions,
  type ToolProgress,
} from '../../../shared/tools'
import { Icon, PageHead, Segmented } from '../ui'
import { ComponentNeed, useComponents } from '../Components'
import type { ComponentId } from '../../../shared/components'
import { runRenderer, type RenderJob } from './render'

const DEFAULTS: Partial<Record<ToolId, ToolOptions>> = {
  'img-convert': { format: 'webp', quality: 85 },
  'img-resize': { resizeMode: 'percent', percent: 50, width: 1280, height: 720 },
  'img-compress': { level: 'medium', maxHeight: 0 },
  'img-rotate': { rotate: 90, flip: 'none' },
  'img-frame': { background: 'deniz', padding: 8, radius: 14, shadow: true },
  'img-collage': { layout: 'grid', gap: 2, background: 'kagit' },
  'img-to-pdf': { pageSize: 'a4', margin: 24 },
  'pdf-split': { splitMode: 'each', ranges: '' },
  'pdf-pages': { pagesMode: 'keep', pages: '' },
  'pdf-rotate': { rotate: 90, pages: '' },
  'pdf-to-images': { format: 'png', dpi: 150 },
  'pdf-compress': { compressMode: 'light', level: 'medium' },
  'media-convert': { format: 'mp4' },
  'media-compress': { level: 'medium', maxHeight: 0 },
  'media-trim': { start: 0, end: 0 },
  'media-audio': { format: 'mp3' },
  'media-gif': { start: 0, end: 5, fps: 12, width: 480 },
  'media-resize': { maxHeight: 720 },
  'media-snapshot': { at: 0 },
  'pdf-convert': { format: 'docx', layoutMode: 'text' },
  'doc-convert': { format: 'pdf' },
  'sheet-convert': { format: 'xlsx' },
  'sub-convert': { format: 'srt' },
  'zip-create': { format: 'zip' },
  'img-adjust': { brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpen: 0, preset: 'none' },
}

const PDF_HINT: Record<string, string> = {
  docx: 'Word’de açılır ve düzenlenir.',
  pptx: 'Her sayfa bir slayt olur; sayfanın metni konuşmacı notlarına yazılır.',
  xlsx: 'Her sayfanın satırları ve sütunları bir Excel sayfasına aktarılır. Sayılar sayı olarak gelir.',
  epub: 'E-kitap okuyucularda açılır; başlıklar bölüm olur.',
  md: 'Başlıklar, maddeler ve tablolar Markdown olarak yazılır.',
  txt: 'Yalnızca metin.',
  html: 'Tarayıcıda açılan tek bir sayfa.',
}

const KIND_ICON: Record<FileKind, ReactNode> = {
  image: Icon.image,
  pdf: Icon.file,
  video: Icon.play,
  audio: Icon.music,
  document: Icon.file,
  sheet: Icon.file,
  slides: Icon.file,
  subtitle: Icon.file,
  archive: Icon.zip,
  other: Icon.file,
}

const fmtBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} KB` : `${(n / 1024 ** 2).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r.toFixed(1).padStart(4, '0')}`
}

const parseTime = (v: string): number | null => {
  const m = v.trim().match(/^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/)
  if (!m) return null
  return Number(m[1] ?? 0) * 60 + Number(m[2].replace(',', '.'))
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p

type RunState = ToolProgress & { tool: ToolId }

const RENDERER: ToolId[] = ['pdf-to-images', 'img-qr', 'pdf-text', 'pdf-qr', 'pdf-convert', 'doc-convert', 'sheet-convert']
function isRenderer(tool: ToolId, o: ToolOptions) {
  return RENDERER.includes(tool) || (tool === 'pdf-compress' && o.compressMode === 'strong')
}

export function ToolsPage({ state, set, requestTool }: { state: UiState; set(p: Partial<Settings>): void; requestTool?: ToolId }) {
  const api = window.mandal
  const s = state.settings
  const [files, setFiles] = useState<ToolFileInfo[]>([])
  const [toolId, setToolId] = useState<ToolId | null>(null)
  const [groupSel, setGroupSel] = useState<ToolGroup | null>(null)
  const [opts, setOpts] = useState<Partial<Record<ToolId, ToolOptions>>>(DEFAULTS)
  const [run, setRun] = useState<RunState | null>(null)
  const { list: comps, get: comp } = useComponents()
  const loReady = !!comp('libreoffice')?.installed
  const [dragOver, setDragOver] = useState(false)
  const [hung, setHung] = useState<string | null>(null)
  const renderJob = useRef<RenderJob | null>(null)

  // Komut çubuğundan ya da başka sayfadan belirli bir araçla gelindi
  useEffect(() => {
    if (!requestTool) return
    const def = TOOLS.find((t) => t.id === requestTool)
    setToolId(requestTool)
    if (def) setGroupSel(def.group)
  }, [requestTool])

  const add = (list: ToolFileInfo[]) => {
    if (!list.length) return
    setFiles((cur) => [...cur, ...list.filter((f) => !cur.some((c) => c.token === f.token))])
    setRun((r) => (r?.status === 'running' ? r : null))
  }

  useEffect(() => {
    void api.toolsTakePending().then((p) => {
      add(p.files)
      if (p.tool) {
        setToolId(p.tool as ToolId)
        if (p.files[0]) setGroupSel(KIND_GROUP[p.files[0].kind])
      }
    })
    const offs = [
      api.onToolsAdd((files, tool) => {
        add(files)
        void api.toolsTakePending()
        if (tool) {
          setToolId(tool as ToolId)
          if (files[0]) setGroupSel(KIND_GROUP[files[0].kind])
        }
      }),
      api.onToolsProgress((p) => setRun((r) => (r && r.jobId === p.jobId ? { ...r, ...p } : r))),
    ]
    return () => offs.forEach((o) => o())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const kinds = useMemo(() => [...new Set(files.map((f) => f.kind))], [files])
  const applicable = (t: ToolDef) => files.filter((f) => t.accepts.includes(f.kind) && !f.isDir)
  const available = TOOLS.filter((t) => applicable(t).length >= (t.id === 'pdf-merge' || t.id === 'img-collage' ? 2 : 1))
  const tool = TOOLS.find((t) => t.id === toolId && available.includes(t)) ?? null
  const o = (tool && opts[tool.id]) ?? {}
  const setO = (patch: Partial<ToolOptions>) => tool && setOpts((all) => ({ ...all, [tool.id]: { ...all[tool.id], ...patch } }))
  const targets = tool ? applicable(tool) : []
  const busy = run?.status === 'running'
  /** Seçili araç için eksik bileşen */
  const need: ComponentId | null =
    !tool || !comps
      ? null
      : tool.ffmpeg && !comp('ffmpeg')?.installed
        ? 'ffmpeg'
        : officeRoute(tool.id, o.format, targets.map((f) => f.path), loReady) === 'need'
          ? 'libreoffice'
          : null

  // Seçili araç artık uygun değilse ilk uygun aracı seç
  useEffect(() => {
    if (!files.length) {
      if (!requestTool) {
        setToolId(null)
        setGroupSel(null)
      }
    } else if (!tool && available.length) {
      const g = KIND_GROUP[files[0].kind]
      setGroupSel(g)
      setToolId((available.find((t) => t.group === g) ?? available[0]).id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files])

  // Video/ses dönüştürmede varsayılan biçim dosya türüne uysun
  useEffect(() => {
    if (tool?.id === 'media-convert' && kinds.includes('audio') && !kinds.includes('video') && ['mp4', 'webm', 'mov', 'mkv'].includes(o.format ?? '')) setO({ format: 'mp3' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool?.id, kinds.join()])

  const start = async () => {
    if (!tool || busy || !targets.length) return
    const job = { tool: tool.id, files: targets.map((f) => f.path), options: o }
    // Word/Excel/PowerPoint dosyaları LibreOffice kuruluysa onunla birebir dönüştürülür
    const route = officeRoute(tool.id, o.format, job.files, loReady)
    if (route === 'need') return
    if (route === 'office' && tool.id !== 'office-convert') {
      const id = crypto.randomUUID()
      setRun({ jobId: id, tool: tool.id, progress: 0, status: 'running' })
      await api.toolsRun({ tool: 'office-convert', files: job.files, options: { format: o.format ?? (tool.id === 'doc-convert' ? 'pdf' : 'xlsx') }, id })
      return
    }
    if (isRenderer(tool.id, o)) {
      const rj: RenderJob = { jobId: `r-${Date.now()}`, cancelled: false }
      renderJob.current = rj
      const emit = (p: ToolProgress) => setRun((r) => (r && r.jobId === p.jobId ? { ...r, ...p } : r))
      setRun({ jobId: rj.jobId, tool: tool.id, progress: 0, status: 'running' })
      try {
        await runRenderer(rj, tool.id, targets, o, emit)
      } catch (e) {
        emit({ jobId: rj.jobId, progress: 0, status: 'error', error: (e as Error).message })
      }
      return
    }
    // Numara önce verilir: çok hızlı biten işlerin "bitti" olayı kaçmasın
    const id = crypto.randomUUID()
    setRun({ jobId: id, tool: tool.id, progress: 0, status: 'running' })
    await api.toolsRun({ ...job, id })
  }

  // Biten işi geçmişe yaz; istenirse çıktıyı Gezgin'de göster
  const recorded = useRef(new Set<string>())
  useEffect(() => {
    if (!run || run.status !== 'done' || recorded.current.has(run.jobId)) return
    recorded.current.add(run.jobId)
    const outs = run.outputs ?? []
    if (!outs.length) return
    const def = TOOLS.find((t) => t.id === run.tool)
    const fmt = opts[run.tool]?.format
    api.historyAdd({ tool: run.tool, label: `${def?.label ?? run.tool}${fmt ? ` · ${fmt.toUpperCase()}` : ''}`, source: 'tools', inputs: targets.map((f) => f.path), outputs: outs })
    if (s.toolsRevealAfter) api.toolsReveal(outs[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.status, run?.jobId])

  const cancel = () => {
    if (!run) return
    if (renderJob.current?.jobId === run.jobId) renderJob.current.cancelled = true
    else api.toolsCancel(run.jobId)
  }

  // Sürükle-bırak ve yapıştır
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean)
    add(await api.toolsRegister(paths))
  }
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      const paths = [...(e.clipboardData?.files ?? [])].map((f) => api.pathForFile(f)).filter(Boolean)
      if (paths.length) {
        e.preventDefault()
        add(await api.toolsRegister(paths))
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void api.toolsPick().then(add)
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        void start()
      }
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKey)
    }
  })

  const move = (i: number, d: -1 | 1) =>
    setFiles((cur) => {
      const n = [...cur]
      const j = i + d
      if (j < 0 || j >= n.length) return cur
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })

  // Birden çok sekmede görünen araçlar yalnızca o sekmenin türünden dosya varsa görünür
  const visibleIn = (t: ToolDef, g: ToolGroup) => (t.groups ? inGroup(t, g) && files.some((f) => KIND_GROUP[f.kind] === g && t.accepts.includes(f.kind)) : t.group === g)
  const groups = (Object.keys(GROUP_LABELS) as ToolGroup[]).filter((g) => available.some((t) => visibleIn(t, g)))
  const group = groupSel && groups.includes(groupSel) ? groupSel : (tool && groups.find((g) => inGroup(tool, g))) ?? groups[0]
  const pickGroup = (g: ToolGroup) => {
    if (g === group) return
    setGroupSel(g)
    const first = available.find((t) => !t.groups && t.group === g) ?? available.find((t) => visibleIn(t, g))
    if (first) setToolId(first.id)
  }
  const ordered = tool?.mode === 'all' && targets.length > 1

  return (
    <div className="page wide tools-page" onDragOver={(e) => (e.preventDefault(), setDragOver(true))} onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)} onDrop={onDrop}>
      <PageHead
        title="Dosya araçları"
        desc="Görselleri, PDF’leri, videoları ve sesleri dönüştür, sıkıştır, kırp. Her şey bu bilgisayarda yapılır; dosyaların hiçbir yere gönderilmez."
      >
        <button className="btn primary" onClick={() => void api.toolsPick().then(add)} title="Ctrl+O">
          Dosya ekle
        </button>
      </PageHead>

      <div className="tools-out">
        <span>Yeni dosyalar</span>
        <Segmented
          label="Çıktı yeri"
          value={s.toolsOutput}
          onChange={(v) => (v === 'folder' && !s.toolsOutputFolder ? set({ toolsOutput: 'folder' }) : set({ toolsOutput: v }))}
          options={[
            { value: 'beside', label: 'Asıl dosyanın yanına' },
            { value: 'folder', label: 'Tek bir klasöre' },
          ]}
        />
        {s.toolsOutput === 'folder' && (
          <>
            <code className="tools-path" title={state.info.toolsFolder}>
              {state.info.toolsFolder}
            </code>
            <button className="btn quiet" onClick={() => api.toolsChooseFolder()}>
              Değiştir
            </button>
          </>
        )}
        <span className="tools-out-note">kaydedilir. Asıl dosyalar hiç değiştirilmez.</span>
      </div>

      {!files.length ? (
        <button className={`drop ${dragOver ? 'over' : ''}`} onClick={() => void api.toolsPick().then(add)}>
          {toolId && <span className="drop-tool">{TOOLS.find((t) => t.id === toolId)?.label}</span>}
          <span className="drop-title">Dosyaları buraya bırak</span>
          <span className="drop-desc">ya da tıklayıp seç (Ctrl+O). Gezginde kopyaladığın dosyaları Ctrl+V ile de yapıştırabilirsin.</span>
          <span className="drop-kinds">PNG · JPG · WebP · AVIF · TIFF · GIF · PDF · MP4 · MOV · MKV · WebM · MP3 · M4A · WAV · FLAC · ZIP</span>
        </button>
      ) : (
        <div className={`bench ${dragOver ? 'over' : ''}`}>
          <section className="bench-files" aria-label="Seçilen dosyalar">
            <div className="bench-head">
              <b>{files.length} dosya</b>
              <button className="btn quiet" onClick={() => void api.toolsPick().then(add)}>
                Ekle
              </button>
              <button className="btn quiet" onClick={() => (setFiles([]), setRun(null))} disabled={busy}>
                Temizle
              </button>
            </div>
            {ordered && <p className="bench-hint">Sıra önemli: çıktı bu sırayla oluşur.</p>}
            <ul className="file-list">
              {files.map((f, i) => {
                const used = !tool || targets.includes(f)
                return (
                  <li key={f.token} className={used ? '' : 'unused'} title={used ? f.path : `${f.path}\nBu araç bu dosyaya uygulanmaz`}>
                    <span className="file-thumb">
                      <Thumb file={f} />
                    </span>
                    <span className="file-meta">
                      <span className="file-name">{f.name}</span>
                      <span className="file-size">{f.isDir ? 'klasör' : fmtBytes(f.size)}</span>
                    </span>
                    {ordered && used && (
                      <span className="file-order">
                        <button aria-label="Yukarı taşı" onClick={() => move(i, -1)} disabled={i === 0}>
                          ↑
                        </button>
                        <button aria-label="Aşağı taşı" onClick={() => move(i, 1)} disabled={i === files.length - 1}>
                          ↓
                        </button>
                      </span>
                    )}
                    <button className="file-x" aria-label={`${f.name} dosyasını listeden çıkar`} onClick={() => setFiles((c) => c.filter((x) => x !== f))} disabled={busy}>
                      ×
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="bench-tool" aria-label="Araç">
            {groups.length > 1 && (
              <div className="tool-groups" role="tablist" aria-label="Araç türü">
                {groups.map((g) => (
                  <button key={g} role="tab" aria-selected={g === group} onClick={() => pickGroup(g)} disabled={busy}>
                    {GROUP_LABELS[g]}
                    <span>{files.filter((f) => KIND_GROUP[f.kind] === g).length || files.length}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="tool-chips" role="radiogroup" aria-label={GROUP_LABELS[group]}>
              {available
                .filter((t) => visibleIn(t, group))
                .map((t) => (
                  <button key={t.id} role="radio" aria-checked={tool?.id === t.id} className="tool-chip" onClick={() => setToolId(t.id)} title={t.desc} disabled={busy}>
                    {t.label}
                  </button>
                ))}
            </div>

            {tool && (
              <div className="tool-panel">
                <div className="tool-panel-head">
                  <div>
                    <div className="tool-name">{tool.label}</div>
                    <div className="tool-desc">{tool.desc}</div>
                  </div>
                  <span className="tool-count">{targets.length === files.length ? `${targets.length} dosya` : `${targets.length} / ${files.length} dosya`}</span>
                </div>

                <Options tool={tool} o={o} setO={setO} targets={targets} kinds={kinds} />

                {tool.id === 'img-edit' || tool.id === 'pdf-edit' ? null : need ? (
                  <ComponentNeed id={need} list={comps} />
                ) : (
                  <div className="tool-run">
                    {busy ? (
                      <>
                        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(run.progress * 100)}>
                          <span style={{ width: `${Math.max(3, run.progress * 100)}%` }} />
                        </div>
                        <span className="progress-text">
                          %{Math.round(run.progress * 100)} {run.file ? `· ${baseName(run.file)}` : ''}
                        </span>
                        <button className="btn" onClick={cancel}>
                          Durdur
                        </button>
                      </>
                    ) : (
                      <button className="btn primary big" onClick={() => void start()} disabled={!targets.length} title="Ctrl+Enter">
                        {runLabel(tool, targets.length)}
                      </button>
                    )}
                  </div>
                )}

                {run && run.status !== 'running' && run.tool === tool.id && (
                  <Results
                    run={run}
                    hung={hung}
                    onHang={async (paths) => {
                      const n = await api.toolsHang(paths)
                      setHung(n ? `${n} dosya ipe asıldı` : 'İpe asılabilecek görsel ya da video yok')
                      setTimeout(() => setHung(null), 2500)
                    }}
                    onContinue={async (paths) => {
                      const reg = await api.toolsRegister(paths)
                      setFiles(reg)
                      setRun(null)
                    }}
                  />
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function Thumb({ file }: { file: ToolFileInfo }) {
  const [failed, setFailed] = useState(false)
  if (file.kind !== 'image' || failed) return <>{KIND_ICON[file.kind] ?? Icon.file}</>
  return <img src={`mandal://tool/${file.token}`} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} />
}

function runLabel(tool: ToolDef, n: number) {
  if (tool.id === 'pdf-organize') return 'Yeni PDF olarak kaydet'
  if (tool.id === 'meta-edit') return n > 1 ? `${n} dosyaya yaz` : 'Bilgileri kaydet'
  if (tool.id === 'img-qr') return n > 1 ? `${n} görselde QR ara` : 'QR kodu oku'
  if (tool.mode === 'all') return tool.id === 'pdf-merge' ? `${n} PDF’i birleştir` : tool.id === 'zip-create' ? `${n} dosyayı ZIP yap` : `${tool.label} (${n} dosya)`
  return n > 1 ? `${n} dosyaya uygula` : 'Uygula'
}

// ---------------------------------------------------------------------------

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="field-body">
        {children}
        {hint && <div className="field-hint">{hint}</div>}
      </div>
    </div>
  )
}

function Slider({ value, min, max, step = 1, onChange, unit = '', label }: { value: number; min: number; max: number; step?: number; onChange(v: number): void; unit?: string; label: string }) {
  return (
    <span className="slider">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      <output>
        {value}
        {unit}
      </output>
    </span>
  )
}

function Swatches({ value, onChange, allowClear }: { value?: string; onChange(v: string): void; allowClear?: boolean }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Zemin">
      {FRAME_BACKGROUNDS.filter((b) => allowClear || b.stops.length).map((b) => (
        <button key={b.id} role="radio" aria-checked={value === b.id} title={b.label} aria-label={b.label} style={{ background: b.css }} onClick={() => onChange(b.id)} />
      ))}
    </div>
  )
}

function Options({ tool, o, setO, targets, kinds }: { tool: ToolDef; o: ToolOptions; setO(p: Partial<ToolOptions>): void; targets: ToolFileInfo[]; kinds: FileKind[] }) {
  switch (tool.id) {
    case 'img-convert':
      return (
        <div className="fields">
          <Field label="Biçim">
            <Segmented label="Biçim" value={o.format ?? 'webp'} onChange={(v) => setO({ format: v })} options={['png', 'jpg', 'webp', 'avif', 'tiff', 'bmp', 'gif', 'ico'].map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
          {['jpg', 'webp', 'avif'].includes(o.format ?? '') && (
            <Field label="Kalite" hint="85 çoğu iş için gözle fark edilmez; düşük değer daha küçük dosya demek.">
              <Slider label="Kalite" value={o.quality ?? 85} min={40} max={100} onChange={(v) => setO({ quality: v })} />
            </Field>
          )}
        </div>
      )
    case 'img-resize':
      return (
        <div className="fields">
          <Field label="Nasıl">
            <Segmented
              label="Boyutlandırma"
              value={o.resizeMode ?? 'percent'}
              onChange={(v) => setO({ resizeMode: v })}
              options={[
                { value: 'percent', label: 'Yüzde' },
                { value: 'width', label: 'Genişlik' },
                { value: 'height', label: 'Yükseklik' },
              ]}
            />
          </Field>
          {(o.resizeMode ?? 'percent') === 'percent' ? (
            <Field label="Yüzde">
              <Slider label="Yüzde" value={o.percent ?? 50} min={5} max={200} step={5} unit="%" onChange={(v) => setO({ percent: v })} />
            </Field>
          ) : (
            <Field label={o.resizeMode === 'width' ? 'Genişlik' : 'Yükseklik'} hint="Oran korunur.">
              <span className="num">
                <input
                  type="number"
                  min={1}
                  max={20000}
                  value={(o.resizeMode === 'width' ? o.width : o.height) ?? ''}
                  onChange={(e) => setO(o.resizeMode === 'width' ? { width: Number(e.target.value) } : { height: Number(e.target.value) })}
                />
                piksel
              </span>
            </Field>
          )}
        </div>
      )
    case 'img-compress':
    case 'media-compress':
      return (
        <div className="fields">
          <Field label="Seviye" hint={tool.id === 'img-compress' ? 'Dosya zaten küçükse dokunulmaz.' : 'Uzun videolarda birkaç dakika sürebilir.'}>
            <Segmented
              label="Seviye"
              value={o.level ?? 'medium'}
              onChange={(v) => setO({ level: v })}
              options={[
                { value: 'light', label: 'Hafif' },
                { value: 'medium', label: 'Dengeli' },
                { value: 'strong', label: 'Güçlü' },
              ]}
            />
          </Field>
          <Field label={tool.id === 'img-compress' ? 'En uzun kenar' : 'Çözünürlük'}>
            <Segmented
              label="Boyut sınırı"
              value={o.maxHeight ?? 0}
              onChange={(v) => setO({ maxHeight: v })}
              options={
                tool.id === 'img-compress'
                  ? [
                      { value: 0, label: 'Aynen kalsın' },
                      { value: 2560, label: '2560' },
                      { value: 1920, label: '1920' },
                      { value: 1280, label: '1280' },
                    ]
                  : [
                      { value: 0, label: 'Aynen kalsın' },
                      { value: 1080, label: '1080p' },
                      { value: 720, label: '720p' },
                      { value: 480, label: '480p' },
                    ]
              }
            />
          </Field>
        </div>
      )
    case 'img-rotate':
      return (
        <div className="fields">
          <Field label="Döndür">
            <Segmented
              label="Döndür"
              value={o.rotate ?? 90}
              onChange={(v) => setO({ rotate: v })}
              options={[
                { value: 0, label: 'Döndürme' },
                { value: 90, label: '90° sağa' },
                { value: 180, label: '180°' },
                { value: 270, label: '90° sola' },
              ]}
            />
          </Field>
          <Field label="Çevir">
            <Segmented
              label="Çevir"
              value={o.flip ?? 'none'}
              onChange={(v) => setO({ flip: v })}
              options={[
                { value: 'none', label: 'Çevirme' },
                { value: 'h', label: 'Yatay (ayna)' },
                { value: 'v', label: 'Dikey' },
              ]}
            />
          </Field>
        </div>
      )
    case 'img-frame': {
      const first = targets[0]
      const bg = FRAME_BACKGROUNDS.find((b) => b.id === o.background) ?? FRAME_BACKGROUNDS[0]
      return (
        <div className="fields frame-fields">
          <div className="frame-preview" style={{ background: bg.css, padding: `${(o.padding ?? 8) * 0.9}%` }}>
            {first && (
              <img
                src={`mandal://tool/${first.token}`}
                alt="Önizleme"
                style={{ borderRadius: (o.radius ?? 14) * 0.6, boxShadow: o.shadow === false ? 'none' : '0 10px 28px rgba(0,0,0,.38)' }}
              />
            )}
          </div>
          <Field label="Zemin">
            <Swatches value={o.background} onChange={(v) => setO({ background: v })} allowClear />
          </Field>
          <Field label="Boşluk">
            <Slider label="Boşluk" value={o.padding ?? 8} min={0} max={20} unit="%" onChange={(v) => setO({ padding: v })} />
          </Field>
          <Field label="Köşe">
            <Slider label="Köşe yuvarlaklığı" value={o.radius ?? 14} min={0} max={40} onChange={(v) => setO({ radius: v })} />
          </Field>
          <Field label="Gölge">
            <Segmented
              label="Gölge"
              value={o.shadow === false ? 'off' : 'on'}
              onChange={(v) => setO({ shadow: v === 'on' })}
              options={[
                { value: 'on', label: 'Var' },
                { value: 'off', label: 'Yok' },
              ]}
            />
          </Field>
        </div>
      )
    }
    case 'img-collage':
      return (
        <div className="fields">
          <Field label="Düzen">
            <Segmented
              label="Düzen"
              value={o.layout ?? 'grid'}
              onChange={(v) => setO({ layout: v })}
              options={[
                { value: 'grid', label: 'Izgara' },
                { value: 'row', label: 'Yan yana' },
                { value: 'column', label: 'Alt alta' },
              ]}
            />
          </Field>
          <Field label="Aralık">
            <Slider label="Aralık" value={o.gap ?? 2} min={0} max={8} onChange={(v) => setO({ gap: v })} />
          </Field>
          <Field label="Zemin">
            <Swatches value={o.background ?? 'kagit'} onChange={(v) => setO({ background: v })} allowClear />
          </Field>
        </div>
      )
    case 'img-to-pdf':
      return (
        <div className="fields">
          <Field label="Sayfa" hint={o.pageSize === 'a4' ? 'Her görsel A4 sayfaya ortalanır; yatay görseller yatay sayfaya konur.' : 'Her sayfa görselin kendi boyutunda olur.'}>
            <Segmented
              label="Sayfa boyutu"
              value={o.pageSize ?? 'a4'}
              onChange={(v) => setO({ pageSize: v })}
              options={[
                { value: 'a4', label: 'A4' },
                { value: 'fit', label: 'Görsel boyutunda' },
              ]}
            />
          </Field>
        </div>
      )
    case 'pdf-merge':
      return <p className="tool-note">PDF’ler soldaki sırayla tek dosya olur. Sırayı ↑ ↓ ile değiştirebilirsin.</p>
    case 'pdf-split':
      return (
        <div className="fields">
          <Field label="Nasıl">
            <Segmented
              label="Bölme"
              value={o.splitMode ?? 'each'}
              onChange={(v) => setO({ splitMode: v })}
              options={[
                { value: 'each', label: 'Her sayfa ayrı dosya' },
                { value: 'ranges', label: 'Aralıklara göre' },
              ]}
            />
          </Field>
          {o.splitMode === 'ranges' && (
            <Field label="Aralıklar" hint="Her aralık ayrı bir dosya olur. Örnek: 1-3, 4-6, 7-">
              <input className="text" value={o.ranges ?? ''} onChange={(e) => setO({ ranges: e.target.value })} placeholder="1-3, 4-6, 7-" spellCheck={false} />
            </Field>
          )}
        </div>
      )
    case 'pdf-pages':
      return (
        <div className="fields">
          <Field label="İşlem">
            <Segmented
              label="Sayfa işlemi"
              value={o.pagesMode ?? 'keep'}
              onChange={(v) => setO({ pagesMode: v })}
              options={[
                { value: 'keep', label: 'Yalnızca bunları al' },
                { value: 'remove', label: 'Bunları sil' },
              ]}
            />
          </Field>
          <Field label="Sayfalar" hint={o.pagesMode === 'remove' ? 'Örnek: 2, 5-7' : 'Yazdığın sırayla alınır, böylece sırayı da değiştirebilirsin. Örnek: 3, 1-2'}>
            <input className="text" value={o.pages ?? ''} onChange={(e) => setO({ pages: e.target.value })} placeholder={o.pagesMode === 'remove' ? '2, 5-7' : '3, 1-2'} spellCheck={false} />
          </Field>
        </div>
      )
    case 'pdf-rotate':
      return (
        <div className="fields">
          <Field label="Döndür">
            <Segmented
              label="Döndür"
              value={o.rotate ?? 90}
              onChange={(v) => setO({ rotate: v })}
              options={[
                { value: 90, label: '90° sağa' },
                { value: 180, label: '180°' },
                { value: 270, label: '90° sola' },
              ]}
            />
          </Field>
          <Field label="Sayfalar" hint="Boş bırakırsan bütün sayfalar döner.">
            <input className="text" value={o.pages ?? ''} onChange={(e) => setO({ pages: e.target.value })} placeholder="Bütün sayfalar" spellCheck={false} />
          </Field>
        </div>
      )
    case 'pdf-to-images':
      return (
        <div className="fields">
          <Field label="Biçim">
            <Segmented
              label="Biçim"
              value={o.format ?? 'png'}
              onChange={(v) => setO({ format: v })}
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpg', label: 'JPG' },
              ]}
            />
          </Field>
          <Field label="Netlik" hint="150 ekranda okumak, 300 yazdırmak için uygundur.">
            <Segmented
              label="Çözünürlük"
              value={o.dpi ?? 150}
              onChange={(v) => setO({ dpi: v })}
              options={[
                { value: 72, label: '72 dpi' },
                { value: 150, label: '150 dpi' },
                { value: 300, label: '300 dpi' },
              ]}
            />
          </Field>
        </div>
      )
    case 'pdf-compress':
      return (
        <div className="fields">
          <Field
            label="Yöntem"
            hint={
              o.compressMode === 'strong'
                ? 'Sayfalar görsele çevrilip yeniden kurulur: çok daha küçük olur ama metin seçilemez ve aranamaz.'
                : 'Hiçbir şey kaybolmaz; kazanç genelde küçüktür.'
            }
          >
            <Segmented
              label="Yöntem"
              value={o.compressMode ?? 'light'}
              onChange={(v) => setO({ compressMode: v })}
              options={[
                { value: 'light', label: 'Kayıpsız' },
                { value: 'strong', label: 'Güçlü' },
              ]}
            />
          </Field>
          {o.compressMode === 'strong' && (
            <Field label="Seviye">
              <Segmented
                label="Seviye"
                value={o.level ?? 'medium'}
                onChange={(v) => setO({ level: v })}
                options={[
                  { value: 'light', label: 'Hafif' },
                  { value: 'medium', label: 'Dengeli' },
                  { value: 'strong', label: 'En küçük' },
                ]}
              />
            </Field>
          )}
        </div>
      )
    case 'media-convert': {
      const audioOnly = !kinds.includes('video')
      const list = audioOnly ? ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'aiff', 'wma'] : ['mp4', 'mov', 'mkv', 'webm', 'avi', 'wmv', 'mp3', 'm4a', 'wav']
      return (
        <div className="fields">
          <Field label="Biçim" hint={!audioOnly && ['mp3', 'm4a', 'wav'].includes(o.format ?? '') ? 'Videodan yalnızca ses alınır.' : undefined}>
            <Segmented label="Biçim" value={list.includes(o.format ?? '') ? o.format! : list[0]} onChange={(v) => setO({ format: v })} options={list.map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
        </div>
      )
    }
    case 'pdf-convert':
      return (
        <div className="fields">
          <Field label="Biçim" hint={PDF_HINT[o.format ?? 'docx']}>
            <Segmented label="Biçim" value={o.format ?? 'docx'} onChange={(v) => setO({ format: v })} options={DOC_FORMATS.pdf.map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
          {(o.format ?? 'docx') === 'docx' && (
            <Field label="Nasıl" hint={o.layoutMode === 'pages' ? 'Her sayfa birebir görünür ama metin düzenlenemez.' : 'Başlıklar, paragraflar ve maddeler düzenlenebilir metin olur; sayfa düzeni sadeleşir.'}>
              <Segmented
                label="Düzen"
                value={o.layoutMode ?? 'text'}
                onChange={(v) => setO({ layoutMode: v })}
                options={[
                  { value: 'text', label: 'Düzenlenebilir metin' },
                  { value: 'pages', label: 'Sayfa görünümü' },
                ]}
              />
            </Field>
          )}
        </div>
      )
    case 'doc-convert':
      return (
        <div className="fields">
          <Field label="Biçim">
            <Segmented label="Biçim" value={o.format ?? 'pdf'} onChange={(v) => setO({ format: v })} options={DOC_FORMATS.document.map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
        </div>
      )
    case 'office-convert': {
      const kind = (['slides', 'sheet', 'document'] as FileKind[]).find((k) => kinds.includes(k)) ?? 'document'
      const formats = OFFICE_FORMATS[kind] ?? ['pdf']
      return (
        <div className="fields">
          <Field label="Biçim" hint={kinds.filter((k) => OFFICE_FORMATS[k]).length > 1 ? 'Farklı türde dosyalar var; bu biçim olmayanlar PDF yapılır.' : 'LibreOffice ile; sayfa düzeni, yazı tipleri ve tablolar korunur.'}>
            <Segmented label="Biçim" value={formats.includes(o.format ?? '') ? o.format! : 'pdf'} onChange={(v) => setO({ format: v })} options={formats.map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
        </div>
      )
    }
    case 'sheet-convert':
      return (
        <div className="fields">
          <Field label="Biçim" hint={o.format === 'csv' || o.format === 'tsv' ? 'Birden çok sayfası olan tablolarda her sayfa ayrı dosya olur.' : undefined}>
            <Segmented label="Biçim" value={o.format ?? 'xlsx'} onChange={(v) => setO({ format: v })} options={SHEET_FORMATS.map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
        </div>
      )
    case 'sub-convert':
      return (
        <div className="fields">
          <Field label="Biçim">
            <Segmented label="Biçim" value={o.format ?? 'srt'} onChange={(v) => setO({ format: v })} options={SUB_FORMATS.map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
        </div>
      )
    case 'zip-create':
      return (
        <div className="fields">
          <Field label="Biçim">
            <Segmented
              label="Arşiv biçimi"
              value={o.format ?? 'zip'}
              onChange={(v) => setO({ format: v })}
              options={[
                { value: 'zip', label: 'ZIP' },
                { value: 'tar', label: 'TAR' },
                { value: 'tgz', label: 'TAR.GZ' },
              ]}
            />
          </Field>
        </div>
      )
    case 'img-adjust':
      return <AdjustOptions o={o} setO={setO} file={targets[0]} />
    case 'meta-edit':
      return <MetaOptions o={o} setO={setO} file={targets[0]} many={targets.length > 1} />
    case 'img-edit':
      return <EditButtons files={targets} />
    case 'pdf-edit':
      return <PdfEditButtons files={targets} />
    case 'pdf-organize':
      return <PdfOrganizer o={o} setO={setO} file={targets[0]} many={targets.length > 1} />
    case 'media-audio':
      return (
        <div className="fields">
          <Field label="Biçim">
            <Segmented label="Biçim" value={o.format ?? 'mp3'} onChange={(v) => setO({ format: v })} options={['mp3', 'm4a', 'wav'].map((f) => ({ value: f, label: f.toUpperCase() }))} />
          </Field>
        </div>
      )
    case 'media-resize':
      return (
        <div className="fields">
          <Field label="Yükseklik">
            <Segmented label="Çözünürlük" value={o.maxHeight ?? 720} onChange={(v) => setO({ maxHeight: v })} options={[480, 720, 1080, 1440].map((h) => ({ value: h, label: `${h}p` }))} />
          </Field>
        </div>
      )
    case 'media-trim':
    case 'media-gif':
    case 'media-snapshot':
      return <MediaRange tool={tool} o={o} setO={setO} file={targets[0]} many={targets.length > 1} />
    default:
      return null
  }
}

/** Fotoğraf düzenleme: kaydırıcılar ve canlı önizleme (önizleme tarayıcı filtreleriyle yaklaşık gösterilir) */
function AdjustOptions({ o, setO, file }: { o: ToolOptions; setO(p: Partial<ToolOptions>): void; file?: ToolFileInfo }) {
  const v = (k: 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'sharpen') => o[k] ?? 0
  const preset = o.preset ?? 'none'
  const filter = [
    `brightness(${1 + v('brightness') / 100})`,
    `contrast(${(1 + v('contrast') / 100) * (preset === 'vivid' ? 1.1 : preset === 'fade' ? 0.85 : 1)})`,
    `saturate(${Math.max(0, 1 + v('saturation') / 100) * (preset === 'vivid' ? 1.35 : preset === 'fade' ? 0.75 : 1)})`,
    preset === 'bw' ? 'grayscale(1)' : '',
    preset === 'sepia' ? 'sepia(1)' : v('warmth') > 0 ? `sepia(${v('warmth') / 250})` : v('warmth') < 0 ? `hue-rotate(${v('warmth') / 8}deg)` : '',
  ].join(' ')
  const sliders: [keyof ToolOptions & string, string][] = [
    ['brightness', 'Parlaklık'],
    ['contrast', 'Kontrast'],
    ['saturation', 'Doygunluk'],
    ['warmth', 'Sıcaklık'],
  ]
  return (
    <div className="fields">
      {file && (
        <div className="adjust-preview">
          <img src={`mandal://tool/${file.token}`} alt="Önizleme" style={{ filter }} />
        </div>
      )}
      <Field label="Hazır">
        <Segmented
          label="Hazır filtre"
          value={preset}
          onChange={(p) => setO({ preset: p })}
          options={[
            { value: 'none', label: 'Yok' },
            { value: 'vivid', label: 'Canlı' },
            { value: 'fade', label: 'Soluk' },
            { value: 'bw', label: 'Siyah-beyaz' },
            { value: 'sepia', label: 'Sepya' },
          ]}
        />
      </Field>
      {sliders.map(([k, label]) => (
        <Field key={k} label={label}>
          <Slider label={label} value={(o[k] as number) ?? 0} min={-100} max={100} step={5} onChange={(x) => setO({ [k]: x })} />
        </Field>
      ))}
      <Field label="Netlik">
        <Slider label="Netlik" value={o.sharpen ?? 0} min={0} max={100} step={5} onChange={(x) => setO({ sharpen: x })} />
      </Field>
      <div>
        <button className="btn quiet" onClick={() => setO({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpen: 0, preset: 'none' })}>
          Sıfırla
        </button>
      </div>
    </div>
  )
}

/** Bilgileri düzenle: ilk dosyanın mevcut bilgileri gösterilir */
function MetaOptions({ o, setO, file, many }: { o: ToolOptions; setO(p: Partial<ToolOptions>): void; file?: ToolFileInfo; many: boolean }) {
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    if (!file || loaded === file.token) return
    void window.mandal.toolsReadMeta(file.path).then((m) => {
      setO({ meta: m })
      setLoaded(file.token)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.token])
  if (!file) return null
  const kind = (['image', 'pdf', 'video', 'audio'] as const).find((k) => k === file.kind) ?? 'image'
  return (
    <div className="fields">
      {many && <p className="tool-note">Yazdıkların seçili bütün dosyalara uygulanır. Alanlar {file.name} dosyasından dolduruldu.</p>}
      {META_FIELDS[kind].map((k) => (
        <Field key={k} label={META_LABELS[k]}>
          <input className="text wide" value={o.meta?.[k] ?? ''} onChange={(e) => setO({ meta: { ...o.meta, [k]: e.target.value } })} spellCheck={false} />
        </Field>
      ))}
      <p className="tool-note">Kaydedince “(bilgiler)” ekli yeni bir dosya oluşur; asıl dosya değişmez.{kind === 'image' ? ' Konum ve kamera bilgileri yeni dosyaya taşınmaz.' : ''}</p>
    </div>
  )
}

/** Görsel düzenleyiciyi seçilen araçla açar */
function EditButtons({ files }: { files: ToolFileInfo[] }) {
  const api = window.mandal
  const f = files[0]
  if (!f) return null
  return (
    <div className="fields">
      <p className="tool-note">Düzenleyici açılır; kaydedince “(düzenlendi)” ekli bir kopya oluşur, asıl dosya değişmez.{files.length > 1 ? ` İlk dosya açılır: ${f.name}` : ''}</p>
      <div className="edit-buttons">
        <button className="btn big" onClick={() => api.editFile(f.path, 'arrow')}>
          İşaretle
          <span>ok, metin, şekil, adım numarası</span>
        </button>
        <button className="btn big" onClick={() => api.editFile(f.path, 'crop')}>
          Kırp
          <span>alan seç, Enter</span>
        </button>
        <button className="btn big" onClick={() => api.editFile(f.path, 'pixelate')}>
          Gizle
          <span>bir yeri bulanıklaştır</span>
        </button>
      </div>
    </div>
  )
}

/** PDF düzenleyiciyi açar (her dosya kendi penceresinde) */
function PdfEditButtons({ files }: { files: ToolFileInfo[] }) {
  const api = window.mandal
  return (
    <div className="fields">
      <p className="tool-note">
        Düzenleyici ayrı pencerede açılır: yazıya tıklayıp değiştirebilir, imza ve metin ekleyebilir, formu doldurabilirsin. Kaydedince “(düzenlendi)” ekli bir kopya oluşur; istersen asıl dosyanın üzerine de kaydedebilirsin.
      </p>
      <div className="edit-buttons">
        {files.slice(0, 6).map((f) => (
          <button key={f.path} className="btn big" onClick={() => api.pdfEditOpen(f.path)}>
            Düzenleyicide aç
            <span>{f.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** PDF sayfa düzenleyici: küçük resimler; sürükle, döndür, çoğalt, sil */
function PdfOrganizer({ o, setO, file, many }: { o: ToolOptions; setO(p: Partial<ToolOptions>): void; file?: ToolFileInfo; many: boolean }) {
  const [thumbs, setThumbs] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const dragFrom = useRef<number | null>(null)
  const ops = o.pageOps ?? []

  useEffect(() => {
    if (!file) return
    let stop = false
    setThumbs([])
    setError(null)
    void (async () => {
      try {
        const { pdfThumbnails } = await import('./render')
        let first = true
        for await (const { url, count } of pdfThumbnails(file.token)) {
          if (stop) return
          if (first) {
            setO({ pageOps: Array.from({ length: count }, (_, i) => ({ page: i, rotate: 0 })) })
            first = false
          }
          setThumbs((t) => [...t, url])
        }
      } catch (e) {
        setError((e as Error).message)
      }
    })()
    return () => {
      stop = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.token])

  const update = (next: { page: number; rotate: number }[]) => setO({ pageOps: next })
  if (!file) return null
  return (
    <div className="fields">
      {many && <p className="tool-note">Yalnızca ilk PDF düzenlenir: {file.name}</p>}
      {error && <p className="tool-note">{error}</p>}
      <p className="tool-note">Sürükleyerek sırala. Kaydedince “(düzenlendi)” ekli yeni bir PDF oluşur.</p>
      <div className="pages-grid">
        {ops.map((op, i) => (
          <div
            key={`${op.page}-${i}`}
            className="page-card"
            draggable
            onDragStart={() => (dragFrom.current = i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              e.stopPropagation()
              const from = dragFrom.current
              if (from === null || from === i) return
              const next = [...ops]
              const [m] = next.splice(from, 1)
              next.splice(i, 0, m)
              update(next)
              dragFrom.current = null
            }}
          >
            <div className="page-thumb">{thumbs[op.page] ? <img src={thumbs[op.page]} alt="" style={{ transform: `rotate(${op.rotate}deg) scale(${op.rotate % 180 ? 0.72 : 1})` }} draggable={false} /> : <span className="page-wait" />}</div>
            <div className="page-bar">
              <span>{op.page + 1}</span>
              <button title="Sola döndür" onClick={() => update(ops.map((x, j) => (j === i ? { ...x, rotate: (x.rotate + 270) % 360 } : x)))}>
                ⟲
              </button>
              <button title="Sağa döndür" onClick={() => update(ops.map((x, j) => (j === i ? { ...x, rotate: (x.rotate + 90) % 360 } : x)))}>
                ⟳
              </button>
              <button title="Çoğalt" onClick={() => update([...ops.slice(0, i + 1), { ...op }, ...ops.slice(i + 1)])}>
                ⧉
              </button>
              <button title="Sil" disabled={ops.length < 2} onClick={() => update(ops.filter((_, j) => j !== i))}>
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Video/ses önizlemesi ve başlangıç–bitiş (I / O) seçimi */
function MediaRange({ tool, o, setO, file, many }: { tool: ToolDef; o: ToolOptions; setO(p: Partial<ToolOptions>): void; file?: ToolFileInfo; many: boolean }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const [dur, setDur] = useState(0)
  const [now, setNow] = useState(0)
  const [failed, setFailed] = useState(false)
  const snapshot = tool.id === 'media-snapshot'

  useEffect(() => {
    setFailed(false)
    setDur(0)
  }, [file?.token])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && (t as HTMLInputElement).type !== 'range') return
      const v = ref.current
      if (!v) return
      if (e.key === 'i' || e.key === 'I') setO(snapshot ? { at: v.currentTime } : { start: v.currentTime })
      else if ((e.key === 'o' || e.key === 'O') && !snapshot && !e.ctrlKey) setO({ end: v.currentTime })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const end = o.end && o.end > 0 ? o.end : dur
  const TimeInput = ({ value, onChange, label }: { value: number; onChange(v: number): void; label: string }) => (
    <input
      key={value}
      className="text time"
      defaultValue={fmtTime(value)}
      aria-label={label}
      onBlur={(e) => {
        const v = parseTime(e.target.value)
        if (v !== null) onChange(v)
        else e.target.value = fmtTime(value)
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )

  return (
    <div className="fields">
      {file && !failed && (
        <div className="player">
          {file.kind === 'audio' ? (
            <audio ref={ref} src={`mandal://tool/${file.token}`} controls onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onError={() => setFailed(true)} />
          ) : (
            <video ref={ref} src={`mandal://tool/${file.token}`} controls preload="metadata" onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onError={() => setFailed(true)} />
          )}
          {dur > 0 && !snapshot && (
            <div className="range-bar" aria-hidden>
              <span className="range-sel" style={{ left: `${((o.start ?? 0) / dur) * 100}%`, width: `${Math.max(0, (end - (o.start ?? 0)) / dur) * 100}%` }} />
              <span className="range-now" style={{ left: `${(now / dur) * 100}%` }} />
            </div>
          )}
        </div>
      )}
      {failed && <p className="tool-note">Bu dosya burada oynatılamıyor; zamanları elle yazabilirsin.</p>}
      {many && <p className="tool-note">Aynı zamanlar seçili bütün dosyalara uygulanır.</p>}
      {snapshot ? (
        <Field label="An" hint="Videoyu istediğin kareye getir ve I tuşuna bas.">
          <span className="time-row">
            <TimeInput label="An" value={o.at ?? 0} onChange={(v) => setO({ at: v })} />
            <button className="btn" onClick={() => ref.current && setO({ at: ref.current.currentTime })} disabled={!ref.current}>
              Şu anki kare (I)
            </button>
          </span>
        </Field>
      ) : (
        <>
          <Field label="Başlangıç">
            <span className="time-row">
              <TimeInput label="Başlangıç" value={o.start ?? 0} onChange={(v) => setO({ start: v })} />
              <button className="btn" onClick={() => ref.current && setO({ start: ref.current.currentTime })} disabled={!ref.current}>
                Şu an (I)
              </button>
            </span>
          </Field>
          <Field label="Bitiş" hint={dur ? `Seçilen süre: ${fmtTime(Math.max(0, end - (o.start ?? 0)))}` : undefined}>
            <span className="time-row">
              <TimeInput label="Bitiş" value={end} onChange={(v) => setO({ end: v })} />
              <button className="btn" onClick={() => ref.current && setO({ end: ref.current.currentTime })} disabled={!ref.current}>
                Şu an (O)
              </button>
            </span>
          </Field>
        </>
      )}
      {tool.id === 'media-gif' && (
        <>
          <Field label="Genişlik">
            <Segmented label="Genişlik" value={o.width ?? 480} onChange={(v) => setO({ width: v })} options={[320, 480, 720].map((w) => ({ value: w, label: `${w} px` }))} />
          </Field>
          <Field label="Akıcılık">
            <Segmented label="Kare hızı" value={o.fps ?? 12} onChange={(v) => setO({ fps: v })} options={[8, 12, 20].map((f) => ({ value: f, label: `${f} kare/sn` }))} />
          </Field>
        </>
      )}
    </div>
  )
}


function Results({ run, hung, onHang, onContinue }: { run: RunState; hung: string | null; onHang(paths: string[]): void; onContinue(paths: string[]): void }) {
  const api = window.mandal
  const [copied, setCopied] = useState<number | null>(null)
  if (run.status === 'cancelled') return <div className="result note">Durduruldu.</div>
  if (run.status === 'error')
    return (
      <div className="result error" role="alert">
        <b>Olmadı.</b> {run.error}
      </div>
    )
  const outs = run.outputs ?? []
  const files = outs.filter((p) => /\.[a-z0-9]{2,5}$/i.test(p))
  const shrinks = run.tool === 'img-compress' || run.tool === 'media-compress' || run.tool === 'pdf-compress'
  const saved = shrinks && run.bytesIn && run.bytesOut && run.bytesOut < run.bytesIn ? Math.round((1 - run.bytesOut / run.bytesIn) * 100) : null
  return (
    <div className="result" role="status">
      {run.texts ? (
        <ul className="qr-list">
          {run.texts.map((t, i) => (
            <li key={t.file + i}>
              <span className="qr-file">{baseName(t.file)}</span>
              {t.text ? (
                <>
                  <code className="qr-text">{t.text}</code>
                  <button
                    className="btn quiet"
                    onClick={() => {
                      void api.hangText(t.text!)
                      setCopied(i)
                    }}
                  >
                    {copied === i ? 'Kopyalandı, ipe asıldı' : 'Kopyala ve ipe as'}
                  </button>
                </>
              ) : (
                <span className="qr-none">QR kod bulunamadı</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="result-head">
            <b>{outs.length ? (outs.length === 1 ? 'Hazır' : `${outs.length} çıktı hazır`) : 'Yeni dosya oluşmadı'}</b>
            {saved !== null && (
              <span className="saved">
                {fmtBytes(run.bytesIn!)} → {fmtBytes(run.bytesOut!)} · %{saved} küçüldü
              </span>
            )}
          </div>
          {outs.length > 0 && (
            <ul className="out-list">
              {outs.map((p) => (
                <li key={p}>
                  <span className="out-name" title={p}>
                    {baseName(p)}
                  </span>
                  <button className="btn quiet" onClick={() => api.toolsOpenPath(p)}>
                    Aç
                  </button>
                  <button className="btn quiet" onClick={() => api.toolsReveal(p)}>
                    Klasörde göster
                  </button>
                </li>
              ))}
            </ul>
          )}
          {files.length > 0 && (
            <div className="result-actions">
              {files.some((p) => /\.(png|jpe?g|webp|gif|avif|tiff?|mp4|mov|webm|mkv)$/i.test(p)) && (
                <button className="btn" onClick={() => onHang(files)}>
                  İpe as
                </button>
              )}
              <button className="btn" onClick={() => onContinue(files)}>
                Bunlarla devam et
              </button>
              {hung && <span className="hung">{hung}</span>}
            </div>
          )}
        </>
      )}
      {run.notes && run.notes.length > 0 && (
        <ul className="notes">
          {run.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

