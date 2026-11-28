// Komut paleti (Ctrl+K): sayfalar, ayarlar, araçlar, eylemler, ipteki öğeler ve geçmiş tek aramada.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { HistoryEntry, UiState } from '../../shared/types'
import { GROUP_LABELS, TOOLS } from '../../shared/tools'
import { matches } from '../lib'
import type { Go } from './main'
import { baseName } from './pages/History'
import { Icon, Keys } from './ui'

interface Cmd {
  id: string
  group: string
  label: string
  hint?: string
  keys?: string
  /** Sağda soluk gösterilen bilgi (ör. aracın türü) */
  meta?: string
  icon?: ReactNode
  run(): void
}

const norm = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i')

export function CommandPalette({ state, go, copy, onClose }: { state: UiState; go: Go; copy(id: string): void; onClose(): void }) {
  const api = window.mandal
  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const list = useRef<HTMLDivElement>(null)
  const s = state.settings

  useEffect(() => void api.historyList().then(setHistory), [api])

  const base: Cmd[] = useMemo(
    () => [
      { id: 'capture', group: 'Yap', label: 'Ekran görüntüsü al', icon: Icon.camera, keys: s.captureShortcut ? s.captureShortcut.replace('Control', 'Ctrl') : undefined, run: () => api.appAction({ type: 'capture' }) },
      { id: 'line', group: 'Yap', label: 'İpi indir', icon: Icon.line, run: () => api.appAction({ type: 'showLine' }) },
      { id: 'pick', group: 'Yap', label: 'Dosya seç ve araçlarda aç', icon: Icon.tools, hint: 'dönüştür sıkıştır', run: () => void api.toolsPick().then((f) => f.length && api.openFilesInTools(f.map((x) => x.path))) },
      { id: 'pdf-edit', group: 'Yap', label: 'PDF düzenle ve imzala', icon: Icon.file, hint: 'pdf yazı değiştir imza form doldur', run: () => api.pdfEditOpen() },
      { id: 'pause', group: 'Yap', label: s.paused ? 'Yakalamayı sürdür' : 'Yakalamayı duraklat', icon: Icon.bolt, run: () => api.updateSettings({ paused: !s.paused }) },
      { id: 'folder', group: 'Yap', label: 'Ekran görüntüsü klasörünü aç', icon: Icon.folder, run: () => api.appAction({ type: 'openCaptureFolder' }) },
      { id: 'restore', group: 'Yap', label: 'İpten son alınanı geri as', icon: Icon.history, run: () => api.appAction({ type: 'restore' }) },
      { id: 'p-home', group: 'Git', label: 'Ana sayfa', keys: 'Ctrl + 1', icon: Icon.home, run: () => go('home') },
      { id: 'p-line', group: 'Git', label: 'Pano ipi', hint: 'kütüphane', keys: 'Ctrl + 2', icon: Icon.line, run: () => go('line') },
      { id: 'p-tools', group: 'Git', label: 'Dosya araçları', keys: 'Ctrl + 3', icon: Icon.tools, run: () => go('tools') },
      { id: 'p-hist', group: 'Git', label: 'Geçmiş', keys: 'Ctrl + 4', icon: Icon.history, run: () => go('history') },
      { id: 'p-keys', group: 'Git', label: 'Kısayollar', keys: 'Ctrl + 5', icon: Icon.keyboard, run: () => go('shortcuts') },
      { id: 's-general', group: 'Ayarlar', label: 'Görünüm ve başlangıç', hint: 'tema koyu açık windows açılınca ses', icon: Icon.gear, run: () => go('settings', { section: 'general' }) },
      { id: 's-capture', group: 'Ayarlar', label: 'Ekran görüntüsü ayarları', hint: 'kaydet kopyala klasör ocr', icon: Icon.gear, run: () => go('settings', { section: 'capture' }) },
      { id: 's-line', group: 'Ayarlar', label: 'Pano ipi ayarları', hint: 'izlenen klasör temizlik kaç öğe', icon: Icon.gear, run: () => go('settings', { section: 'line' }) },
      { id: 's-tools', group: 'Ayarlar', label: 'Dosya aracı ayarları', hint: 'kalite çıktı klasör çark boyutu', icon: Icon.gear, run: () => go('settings', { section: 'tools' }) },
      { id: 's-folders', group: 'Ayarlar', label: 'Klasörler', icon: Icon.folder, run: () => go('settings', { section: 'folders' }) },
      { id: 's-components', group: 'Ayarlar', label: 'Bileşenler', hint: 'ffmpeg libreoffice ocr yükle indir office video ses türkçe', icon: Icon.bolt, run: () => go('settings', { section: 'components' }) },
      { id: 's-updates', group: 'Ayarlar', label: 'Güncellemeler', hint: 'sürüm yeni', icon: Icon.gear, run: () => go('settings', { section: 'updates' }) },
      { id: 's-about', group: 'Ayarlar', label: 'Hakkında ve lisanslar', icon: Icon.gear, run: () => go('settings', { section: 'about' }) },
      ...TOOLS.filter((t, i) => TOOLS.findIndex((x) => x.id === t.id) === i).map(
        (t): Cmd => ({ id: `t-${t.id}`, group: 'Araçlar', label: t.label, meta: GROUP_LABELS[t.group], hint: `${GROUP_LABELS[t.group]} ${t.desc}`, icon: Icon.tools, run: () => go('tools', { tool: t.id }) }),
      ),
    ],
    [api, go, s.captureShortcut, s.paused],
  )

  const results = useMemo(() => {
    const n = norm(q.trim())
    if (!n) return base.filter((c) => c.group !== 'Araçlar').slice(0, 14)
    const words = n.split(/\s+/)
    const hit = (c: Cmd) => words.every((w) => norm(`${c.label} ${c.hint ?? ''} ${c.group}`).includes(w))
    const cmds = base.filter(hit)
    const items: Cmd[] = state.items
      .filter((it) => matches(it, q))
      .slice(0, 5)
      .map((it) => ({
        id: `i-${it.id}`,
        group: 'İpte',
        label: it.kind === 'image' ? (it.ocrText?.slice(0, 60) || 'Görsel') : (it.text ?? '').slice(0, 80),
        icon: Icon.copy,
        hint: 'kopyalar',
        run: () => copy(it.id),
      }))
    const hist: Cmd[] = history
      .filter((h) => !h.missing && h.outputs.some((o) => norm(baseName(o)).includes(n)))
      .slice(0, 4)
      .map((h) => ({ id: `h-${h.id}`, group: 'Geçmiş', label: baseName(h.outputs[0]), hint: h.label, meta: h.label, icon: Icon.external, run: () => api.toolsOpenPath(h.outputs[0]) }))
    return [...cmds, ...items, ...hist].slice(0, 30)
  }, [q, base, state.items, history, copy, api])

  useEffect(() => setCursor(0), [q])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  const run = (c: Cmd | undefined) => {
    if (!c) return
    onClose()
    c.run()
  }

  let lastGroup = ''
  return (
    <div className="cmdk-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-label="Komutlar">
        <div className="cmdk-input">
          {Icon.search}
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Araç, ayar, ipteki bir şey ya da bir dosya ara"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setCursor((c) => Math.min(results.length - 1, c + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setCursor((c) => Math.max(0, c - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                run(results[cursor])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              }
            }}
          />
          <Keys combo="Esc" />
        </div>
        <div className="cmdk-list" ref={list}>
          {results.length === 0 && <div className="cmdk-empty">“{q}” için bir şey bulunamadı.</div>}
          {results.map((c, i) => {
            const head = c.group !== lastGroup
            lastGroup = c.group
            return (
              <div key={c.id}>
                {head && <div className="cmdk-group">{c.group}</div>}
                <button className="cmdk-item" data-i={i} aria-selected={i === cursor} onMouseMove={() => setCursor(i)} onClick={() => run(c)}>
                  <span className="cmdk-icon">{c.icon}</span>
                  <span className="cmdk-label">{c.label}</span>
                  {c.meta && <span className="cmdk-meta">{c.meta}</span>}
                  {c.keys && <Keys combo={c.keys.replace(/\+/g, ' + ').replace(/\s+\+\s+/g, ' + ')} />}
                </button>
              </div>
            )
          })}
        </div>
        <div className="cmdk-foot">
          <span>
            <Keys combo="↑ / ↓" /> gez
          </span>
          <span>
            <Keys combo="Enter" /> seç
          </span>
        </div>
      </div>
    </div>
  )
}
