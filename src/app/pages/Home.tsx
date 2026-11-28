// Ana sayfa: derin yeşil bantta asılı ip (son öğeler), ana işler ve son yapılanlar.
import { COMPONENTS } from '../../../shared/components'
import { missingSimple, useComponents } from '../Components'
import { useEffect, useState } from 'react'
import type { HistoryEntry, UiState } from '../../../shared/types'
import { formatShortcut } from '../../../shared/shortcuts'
import { LineRows } from '../LineRows'
import type { Go } from '../main'
import { Icon, Kbd, Keys } from '../ui'
import { ago, baseName, FileGlyph } from './History'

export function HomePage({ state, go, copy, fresh, copiedId }: { state: UiState; go: Go; copy(id: string): void; fresh: string[]; copiedId: string | null }) {
  const api = window.mandal
  const { settings: s, info, items } = state
  const [recent, setRecent] = useState<HistoryEntry[]>([])
  const [over, setOver] = useState(false)
  const [overPdf, setOverPdf] = useState(false)
  const { list: comps } = useComponents()
  const missing = missingSimple(comps)
  const shortcutProblem = (!!s.shortcut && !info.shortcuts.lineOk) || (!!s.captureShortcut && !info.shortcuts.captureOk)
  const w = s.dragWheels

  useEffect(() => {
    const load = () => void api.historyList().then((h) => setRecent(h.slice(0, 5)))
    load()
    return api.onHistory(load)
  }, [api])

  return (
    <div className="page home">
      <section className="sky">
        <div className="sky-head">
          <div>
            <h1 className="sky-title">{items.length ? `İpte ${items.length} şey asılı` : 'İp şimdilik boş'}</h1>
            <p className="sky-desc">
              {items.length ? 'Bir öğeye tıkla, panoya kopyalansın. Sürükleyip istediğin yere bırakabilirsin.' : 'Bir şey kopyala ya da ekran görüntüsü al; burada ve ekranın üstündeki ipte asılır.'}
            </p>
          </div>
          <div className="sky-actions">
            {items.length > 0 && (
              <button className="btn sky-btn ghost" onClick={() => go('line')}>
                Hepsini gör
              </button>
            )}
            <button className="btn sky-btn" onClick={() => api.appAction({ type: 'showLine' })}>
              İpi indir
              {s.shortcut && <Kbd accel={s.shortcut} />}
            </button>
          </div>
        </div>
        {items.length ? (
          <div className="sky-rope">
            <LineRows items={items} height={118} maxRows={1} fresh={fresh} copiedId={copiedId} onCopy={copy} />
          </div>
        ) : (
          <div className="sky-empty">
            <svg viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden>
              <path d="M0 8 Q300 40 600 8" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </div>
        )}
      </section>

      {!s.setupHidden && missing.length > 0 && (
        <div className="notice setup">
          <div className="row-text">
            <div className="row-title">Kurulumu tamamla</div>
            <div>
              {missing.map((c) => COMPONENTS.find((x) => x.id === c.id)?.role.toLocaleLowerCase('tr')).join(' ve ')} araçları için{' '}
              {missing.map((c) => COMPONENTS.find((x) => x.id === c.id)?.name).join(' ve ')} gerekiyor. Tek tıkla indirilir ve doğrulanır.
            </div>
          </div>
          <button className="btn quiet" onClick={() => go('settings', { section: 'components' })}>
            Ayrıntılar
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              go('settings', { section: 'components' })
              for (const c of missing) await api.componentInstall(c.id)
            }}
          >
            Eksikleri yükle
          </button>
          <button className="icon-x" title="Bu kartı gizle" aria-label="Gizle" onClick={() => api.updateSettings({ setupHidden: true })}>
            ×
          </button>
        </div>
      )}
      {s.paused && (
        <div className="notice">
          <div className="row-text">
            <div className="row-title">Yakalama duraklatıldı</div>
            <div>Kopyaladıkların ve ekran görüntülerin şu an ipe asılmıyor.</div>
          </div>
          <button className="btn" onClick={() => api.updateSettings({ paused: false })}>
            Devam et
          </button>
        </div>
      )}
      {shortcutProblem && (
        <div className="notice">
          <div className="row-text">
            <div className="row-title">Bir kısayol çalışmıyor</div>
            <div>Başka bir uygulama aynı tuşları kullanıyor. Farklı bir kombinasyon seç.</div>
          </div>
          <button className="btn" onClick={() => go('shortcuts')}>
            Kısayollara git
          </button>
        </div>
      )}

      <div className="tiles">
        <article className="tile">
          <div className="tile-icon">{Icon.camera}</div>
          <h2 className="tile-title">Ekran görüntüsü</h2>
          <p className="tile-desc">Alan seç, bir pencereye tıkla ya da Enter ile tüm ekranı al.</p>
          <div className="tile-foot">
            <Kbd accel={s.captureShortcut} />
            <span className="tile-spacer" />
            <button className="btn quiet" onClick={() => api.appAction({ type: 'openCaptureFolder' })} title="Ekran görüntüsü klasörünü aç">
              {Icon.folder}
            </button>
            <button className="btn primary" onClick={() => api.appAction({ type: 'capture' })}>
              Şimdi al
            </button>
          </div>
        </article>

        <article
          className={`tile drop-tile ${over ? 'over' : ''}`}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean)
            if (paths.length) api.openFilesInTools(paths)
          }}
          onClick={() => go('tools')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && go('tools')}
        >
          <div className="tile-icon">{Icon.tools}</div>
          <h2 className="tile-title">Dosya araçları</h2>
          <p className="tile-desc">Görsel, PDF, belge, tablo, video ve sesleri dönüştür, sıkıştır, düzenle.</p>
          <div className="tile-drop">{over ? 'Bırak' : 'Dosyaları buraya bırak'}</div>
        </article>

        <article
          className={`tile drop-tile ${overPdf ? 'over' : ''}`}
          onDragOver={(e) => (e.preventDefault(), setOverPdf(true))}
          onDragLeave={() => setOverPdf(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOverPdf(false)
            const pdfs = [...e.dataTransfer.files].filter((f) => /\.pdf$/i.test(f.name)).map((f) => api.pathForFile(f))
            for (const p of pdfs.slice(0, 6)) api.pdfEditOpen(p)
          }}
        >
          <div className="tile-icon">{Icon.file}</div>
          <h2 className="tile-title">PDF düzenle ve imzala</h2>
          <p className="tile-desc">Yazıya tıkla ve değiştir; imza, metin, görsel ekle; formu doldur. Gezgin’de PDF’e sağ tıklayıp da açabilirsin.</p>
          <div className="tile-foot">
            <span className="tile-spacer" />
            <button className="btn primary" onClick={() => api.pdfEditOpen()}>
              PDF seç
            </button>
          </div>
        </article>

        <article className="tile">
          <div className="tile-icon">{Icon.wheel}</div>
          <h2 className="tile-title">Sürükle-bırak çarkları</h2>
          <p className="tile-desc">Gezgin’den dosya sürüklerken tuşa basılı tut.</p>
          <ul className="tile-keys">
            {(
              [
                ['convert', 'Dönüştür'],
                ['tools', 'Araçlar'],
                ['files', 'Dosya işlemleri'],
              ] as const
            ).map(([k, label]) =>
              w[k] === 'off' ? null : (
                <li key={k}>
                  <Keys combo={w[k] === 'ctrl' ? 'Ctrl' : w[k] === 'alt' ? 'Alt' : 'Shift'} />
                  {label}
                </li>
              ),
            )}
          </ul>
        </article>
      </div>

      <div className="home-cols">
        <section className="group">
          <div className="group-head">
            <h2 className="group-title">Son işler</h2>
            {recent.length > 0 && (
              <button className="btn quiet" onClick={() => go('history')}>
                Geçmiş
              </button>
            )}
          </div>
          {recent.length ? (
            <div className="g-rows">
              {recent.map((h) => (
                <div className="row hist-mini" key={h.id}>
                  <FileGlyph path={h.outputs[0] ?? ''} />
                  <div className="row-text">
                    <div className="row-title">{h.outputs.length > 1 ? `${h.outputs.length} dosya` : baseName(h.outputs[0] ?? '')}</div>
                    <div className="row-desc">
                      {h.label} · {ago(h.time)}
                    </div>
                  </div>
                  {!h.missing && h.outputs[0] && (
                    <button className="btn quiet" onClick={() => api.toolsReveal(h.outputs[0])}>
                      Göster
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="soft-empty">Dönüştürdüğün, sıkıştırdığın dosyalar burada listelenir.</div>
          )}
        </section>

        <section className="group">
          <h2 className="group-title">Bilmekte fayda var</h2>
          <div className="g-rows">
            <div className="row tip">
              <div className="row-text">
                <div className="row-title">İpi indirmek</div>
                <div className="row-desc">İmleci ekranın en üst kenarında bir an beklet ya da {formatShortcut(s.shortcut) || 'kısayolu'} tuşlarına bas.</div>
              </div>
            </div>
            <div className="row tip">
              <div className="row-text">
                <div className="row-title">İpte klavyeyle</div>
                <div className="row-desc">1–9 ile seç, Enter kopyalar, Ctrl+Enter önceki pencereye yapıştırır, T araçlarda açar.</div>
              </div>
            </div>
            <div className="row tip">
              <div className="row-text">
                <div className="row-title">Her şey tek yerde</div>
                <div className="row-desc">Ctrl+K ile araç, ayar ya da ipteki bir öğeyi ara.</div>
              </div>
              <button className="btn quiet" onClick={() => go('shortcuts')}>
                Bütün kısayollar
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
