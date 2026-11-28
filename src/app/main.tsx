// Ana pencere: kenar çubuğu, komut çubuğu (Ctrl+K) ve sayfalar.
import '@fontsource-variable/bricolage-grotesque'
import iconUrl from '../../assets/icon.png'
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppPage, SettingsSection, UiState } from '../../shared/types'
import type { ToolId } from '../../shared/tools'
import { playCopy } from '../sound'
import { CommandPalette } from './Command'
import { HistoryPage } from './pages/History'
import { HomePage } from './pages/Home'
import { LibraryPage } from './pages/Library'
import { SettingsPage } from './pages/Settings'
import { ShortcutsPage } from './pages/Shortcuts'
import { ToolsPage } from './tools/ToolsPage'
import { Icon, Kbd, Keys, Switch } from './ui'
import '../styles.css'
import './app.css'

type Page = Exclude<AppPage, 'capture' | 'general'>
const PAGES: Page[] = ['home', 'line', 'tools', 'history', 'shortcuts', 'settings']

/** Eski sayfa adları (tepsi menüsü, ip) ayarların bölümlerine gider */
function resolve(p: string): { page: Page; section?: SettingsSection } {
  if (p === 'capture') return { page: 'settings', section: 'capture' }
  if (p === 'general') return { page: 'settings', section: 'general' }
  const [page, section] = p.split('/') as [Page, SettingsSection | undefined]
  return PAGES.includes(page) ? { page, section } : { page: 'home' }
}

export interface Nav {
  page: Page
  section: SettingsSection
  tool?: ToolId
}

export type Go = (page: Page | AppPage, opts?: { section?: SettingsSection; tool?: ToolId }) => void

function App() {
  const api = window.mandal
  const [state, setState] = useState<UiState | null>(null)
  const [nav, setNav] = useState<Nav>(() => {
    const r = resolve(location.hash.replace('#', ''))
    return { page: r.page, section: r.section ?? 'general' }
  })
  const [fresh, setFresh] = useState<string[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [palette, setPalette] = useState(false)

  const go: Go = useCallback((p, opts) => {
    const r = resolve(p)
    setNav((n) => ({ page: r.page, section: opts?.section ?? r.section ?? (r.page === 'settings' ? n.section : 'general'), tool: opts?.tool }))
  }, [])

  useEffect(() => {
    void api.getState().then(setState)
    const offs = [
      api.onState(setState),
      api.onNavigate((p) => go(p)),
      api.onItemAdded((id) => {
        setFresh((f) => [...f, id])
        setTimeout(() => setFresh((f) => f.filter((x) => x !== id)), 1500)
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [api, go])

  useEffect(() => {
    const hash = nav.page === 'settings' ? `#settings/${nav.section}` : `#${nav.page}`
    if (location.hash !== hash) history.replaceState(null, '', hash)
    document.getElementById('main')?.scrollTo({ top: 0 })
  }, [nav.page, nav.section])

  // Ctrl+K komutlar, Ctrl+1…6 sayfalar, Ctrl+, ayarlar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
      } else if (k === ',') {
        e.preventDefault()
        go('settings')
      } else if (/^[1-6]$/.test(k) && !e.shiftKey) {
        e.preventDefault()
        go(PAGES[Number(k) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  const copy = useCallback(
    async (id: string) => {
      const ok = await api.copy(id)
      if (!ok) return
      setCopiedId(id)
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1200)
      if (state?.settings.sounds) playCopy()
    },
    [api, state?.settings.sounds],
  )

  if (!state) return null
  const { settings: s, info, items } = state
  const set = (patch: Partial<UiState['settings']>) => api.updateSettings(patch)
  const shortcutProblem = (!!s.shortcut && !info.shortcuts.lineOk) || (!!s.captureShortcut && !info.shortcuts.captureOk)

  const item = (id: Page, label: string, icon: React.ReactNode, n: number, extra?: React.ReactNode) => (
    <button className="nav-item" aria-current={nav.page === id ? 'page' : undefined} onClick={() => go(id)} title={`${label} (Ctrl+${n})`}>
      {icon}
      {label}
      {extra}
    </button>
  )

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <img src={iconUrl} alt="" />
          <span className="brand-name">{info.name}</span>
        </div>
        {item('home', 'Ana sayfa', Icon.home, 1)}
        {item('line', 'Pano ipi', Icon.line, 2, <span className="nav-count">{items.length}</span>)}
        {item('tools', 'Dosya araçları', Icon.tools, 3)}
        {item('history', 'Geçmiş', Icon.history, 4)}
        <div className="nav-label">Uygulama</div>
        {item('shortcuts', 'Kısayollar', Icon.keyboard, 5, shortcutProblem ? <span className="nav-dot" title="Bir kısayol çalışmıyor" /> : null)}
        {item('settings', 'Ayarlar', Icon.gear, 6)}

        <div className="side-foot">
          <button className="capture-cta" onClick={() => api.appAction({ type: 'capture' })}>
            {Icon.camera}
            <span>Ekran görüntüsü al</span>
            {s.captureShortcut && <Kbd accel={s.captureShortcut} />}
          </button>
          <div className="side-toggle">
            <div className="side-toggle-text">
              <div className="side-toggle-title">{s.paused ? 'Yakalama duraklatıldı' : 'Yakalama açık'}</div>
              <div className="side-toggle-desc">{s.paused ? 'Kopyaladıkların ipe asılmıyor' : 'Kopyaladıkların ipe asılıyor'}</div>
            </div>
            <Switch checked={!s.paused} onChange={(on) => set({ paused: !on })} label="Yakalama açık" />
          </div>
        </div>
      </aside>

      <main id="main" className="main">
        <div className="cmdbar">
          <button className="cmd-trigger" onClick={() => setPalette(true)}>
            {Icon.search}
            Ara ya da bir şey yap…
            <Keys combo="Ctrl + K" />
          </button>
        </div>
        {nav.page === 'home' && <HomePage state={state} go={go} copy={copy} fresh={fresh} copiedId={copiedId} />}
        {nav.page === 'line' && <LibraryPage state={state} go={go} copy={copy} fresh={fresh} copiedId={copiedId} />}
        {nav.page === 'tools' && <ToolsPage state={state} set={set} requestTool={nav.tool} />}
        {nav.page === 'history' && <HistoryPage go={go} />}
        {nav.page === 'shortcuts' && <ShortcutsPage state={state} set={set} />}
        {nav.page === 'settings' && <SettingsPage state={state} set={set} section={nav.section} go={go} />}
      </main>

      {palette && <CommandPalette state={state} go={go} copy={copy} onClose={() => setPalette(false)} />}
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
      <App />
    </StrictMode>,
  )
}

void boot()
