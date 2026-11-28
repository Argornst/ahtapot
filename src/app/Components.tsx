// Bileşenler: FFmpeg, LibreOffice ve Türkçe OCR paketi. Tek tıkla indirilir, doğrulanır, kurulur.
import { useEffect, useState, type ReactNode } from 'react'
import { COMPONENTS, type ComponentId, type ComponentInfo, type ComponentStatus } from '../../shared/components'
import { Icon } from './ui'

const ICON: Record<ComponentId, ReactNode> = { ffmpeg: Icon.play, libreoffice: Icon.file, ocr: Icon.image }

export function useComponents() {
  const api = window.mandal
  const [list, setList] = useState<ComponentStatus[] | null>(null)
  useEffect(() => {
    void api.componentsList().then(setList)
    return api.onComponents(setList)
  }, [api])
  const get = (id: ComponentId) => list?.find((c) => c.id === id)
  return { list, get }
}

/** Kurulumu sürmeyen, kurulu olmayan ve yönetici izni istemeyen bileşenler */
export const missingSimple = (list: ComponentStatus[] | null) =>
  (list ?? []).filter((c) => c.supported && !c.installed && !c.busy && !COMPONENTS.find((x) => x.id === c.id)?.admin)

function stateText(info: ComponentInfo, st: ComponentStatus): ReactNode {
  if (st.busy) return `${st.phase ?? 'Kuruluyor'}${st.progress !== undefined && st.phase === 'İndiriliyor' ? ` %${Math.round(st.progress * 100)}` : ''}…`
  if (!st.supported) return 'Bu bilgisayarda kullanılamıyor'
  if (st.unknown) return 'Denetleniyor…'
  if (st.installed) {
    if (st.id === 'ocr') return 'Kurulu'
    if (st.system) return 'Bilgisayarındaki kurulum kullanılıyor'
    return `Kurulu${st.version ? ` · ${st.version}` : ''}`
  }
  return `Kurulu değil · ${info.size}`
}

export function ComponentCard({ info, st, compact }: { info: ComponentInfo; st: ComponentStatus; compact?: boolean }) {
  const api = window.mandal
  const [error, setError] = useState<string | null>(null)
  const install = async () => {
    setError(null)
    const r = await api.componentInstall(info.id)
    if (!r.ok) setError(r.error ?? 'Kurulamadı')
  }
  const err = error ?? st.error
  return (
    <div className={`comp${st.installed ? ' ok' : ''}${compact ? ' compact' : ''}`}>
      <div className="comp-icon">{ICON[info.id]}</div>
      <div className="comp-main">
        <div className="comp-name">
          {info.name}
          <span className="comp-role">{info.role}</span>
        </div>
        <p className="comp-desc">{info.enables}</p>
        {st.busy ? (
          <div className="comp-progress">
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((st.progress ?? 0) * 100)}>
              <span className={st.progress === undefined ? 'indeterminate' : ''} style={{ width: `${st.progress === undefined ? 35 : Math.max(3, st.progress * 100)}%` }} />
            </div>
            <span className="progress-text">{stateText(info, st)}</span>
          </div>
        ) : (
          <div className="comp-state">
            <span className="dot" />
            {stateText(info, st)}
            {info.admin && !st.installed && st.supported && <span className="comp-admin">Windows yönetici izni ister</span>}
          </div>
        )}
        {err && !st.busy && <p className="comp-error">{err}</p>}
      </div>
      <div className="comp-actions">
        {!st.installed && st.supported && !st.busy && (
          <button className="btn primary" onClick={() => void install()}>
            {err ? 'Tekrar dene' : 'Yükle'}
          </button>
        )}
        {st.installed && st.removable && !compact && (
          <button className="btn quiet danger" onClick={() => api.componentRemove(info.id)} title="Ahtapot’un indirdiği kopyayı siler">
            Kaldır
          </button>
        )}
      </div>
    </div>
  )
}

/** Ayarlar → Bileşenler */
export function ComponentsPanel() {
  const api = window.mandal
  const { list } = useComponents()
  const [refreshing, setRefreshing] = useState(false)
  useEffect(() => {
    setRefreshing(true)
    void api.componentsRefresh().finally(() => setRefreshing(false))
  }, [api])
  if (!list) return null
  const missing = missingSimple(list)
  const busy = list.some((c) => c.busy)
  const title = busy ? 'Kuruluyor; bu sırada Ahtapot’u kullanmaya devam edebilirsin' : missing.length ? `${missing.length} bileşen eksik` : 'Video, ses ve Office bileşenleri hazır'
  return (
    <>
      <div className="comp-head">
        <div>
          <b>{title}</b>
          <p>
            Görsel, PDF, belge ve arşiv araçları ek bir şey istemez. Aşağıdakiler ilk kullanımda bir kez indirilir, doğrulanır ve yalnızca bu bilgisayarda çalışır; sistem ayarlarına
            dokunulmaz.
          </p>
        </div>
        {missing.length > 0 && !busy && (
          <button
            className="btn primary"
            onClick={async () => {
              for (const c of missing) await api.componentInstall(c.id)
            }}
          >
            Eksikleri yükle
          </button>
        )}
      </div>
      <div className="comp-list">
        {COMPONENTS.map((info) => {
          const st = list.find((c) => c.id === info.id)
          return st ? <ComponentCard key={info.id} info={info} st={st} /> : null
        })}
      </div>
      <p className="comp-foot">
        {refreshing ? 'Durum denetleniyor… · ' : ''}Kaynaklar: FFmpeg — BtbN/FFmpeg-Builds (SHA-256 doğrulamalı) · LibreOffice — The Document Foundation’ın resmî Windows paketi (SHA-256 ve imza
        doğrulamalı) · Türkçe yazı tanıma — Windows Update.
      </p>
    </>
  )
}

/** Araçta gereken bileşen kurulu değilse çalıştır düğmesinin yerinde gösterilir */
export function ComponentNeed({ id, list }: { id: ComponentId; list: ComponentStatus[] | null }) {
  const info = COMPONENTS.find((c) => c.id === id)!
  const st = list?.find((c) => c.id === id) ?? { id, installed: false, supported: true }
  return (
    <div className="comp-need">
      <b>Bu işlem için {info.name} gerekiyor</b>
      <ComponentCard info={info} st={st} compact />
    </div>
  )
}
