// Ayarlar: tek sayfada bölümler (sol listeden seçilir).
import { useEffect, useState } from 'react'
import type { Settings, SettingsSection, UiState, UpdateStatus } from '../../../shared/types'
import { formatShortcut } from '../../../shared/shortcuts'
import { ComponentsPanel } from '../Components'
import type { Go } from '../main'
import { Group, Kbd, PageHead, Row, Segmented, ToggleRow } from '../ui'

const SECTIONS: { id: SettingsSection; label: string; desc: string }[] = [
  { id: 'general', label: 'Genel', desc: 'Görünüm, başlangıç ve sesler.' },
  { id: 'capture', label: 'Ekran görüntüsü', desc: 'Aldıktan sonra ne olsun, nereye kaydedilsin.' },
  { id: 'line', label: 'Pano ipi', desc: 'Neler asılsın, ip ne zaman insin, ne kadar kalsın.' },
  { id: 'tools', label: 'Dosya araçları', desc: 'Çıktıların yeri, tek tıkla işlemlerin varsayılanları ve çarklar.' },
  { id: 'components', label: 'Bileşenler', desc: 'Video, ses ve Office dönüştürmeleri için tek tıkla kurulan ek programlar.' },
  { id: 'folders', label: 'Klasörler', desc: 'Ahtapot’un kullandığı bütün klasörler.' },
  { id: 'updates', label: 'Güncellemeler', desc: 'Yeni sürümler.' },
  { id: 'about', label: 'Hakkında', desc: 'Sürüm, lisanslar ve teşekkürler.' },
]

export function SettingsPage({ state, set, section, go }: { state: UiState; set(p: Partial<Settings>): void; section: SettingsSection; go: Go }) {
  const cur = SECTIONS.find((x) => x.id === section) ?? SECTIONS[0]
  return (
    <div className="page settings">
      <PageHead title="Ayarlar" />
      <div className="settings-grid">
        <nav className="subnav" aria-label="Ayar bölümleri">
          {SECTIONS.map((x) => (
            <button key={x.id} className="subnav-item" aria-current={x.id === cur.id ? 'page' : undefined} onClick={() => go('settings', { section: x.id })}>
              {x.label}
            </button>
          ))}
        </nav>
        <div className="settings-body" key={cur.id}>
          <h2 className="section-title">{cur.label}</h2>
          <p className="section-desc">{cur.desc}</p>
          {cur.id === 'general' && <General state={state} set={set} />}
          {cur.id === 'capture' && <Capture state={state} set={set} go={go} />}
          {cur.id === 'line' && <Line state={state} set={set} />}
          {cur.id === 'tools' && <Tools state={state} set={set} go={go} />}
          {cur.id === 'folders' && <Folders state={state} go={go} />}
          {cur.id === 'components' && <ComponentsPanel />}
          {cur.id === 'updates' && <UpdatesGroup autoUpdate={state.settings.autoUpdate} set={set} version={state.info.version} />}
          {cur.id === 'about' && <About state={state} />}
        </div>
      </div>
    </div>
  )
}

type P = { state: UiState; set(p: Partial<Settings>): void }

function General({ state, set }: P) {
  const api = window.mandal
  const { settings: s, info } = state
  return (
    <>
      <Group title="Görünüm">
        <Row title="Tema" desc="Sistem, Windows’un açık ya da koyu ayarını izler.">
          <Segmented
            label="Tema"
            value={s.theme}
            onChange={(v) => set({ theme: v })}
            options={[
              { value: 'system', label: 'Sistem' },
              { value: 'light', label: 'Açık' },
              { value: 'dark', label: 'Koyu' },
            ]}
          />
        </Row>
        <ToggleRow title="Sesler" desc="Bir şey asılınca ve kopyalanınca küçük bir ses çalar." checked={s.sounds} onChange={(v) => set({ sounds: v })} />
      </Group>
      <Group title="Başlangıç">
        <ToggleRow
          title="Windows açılınca başlat"
          desc={info.portable ? 'Taşınabilir sürümde, dosyayı taşırsan bu ayarı yeniden aç.' : 'Arka planda, pencere açmadan başlar.'}
          checked={info.loginItem}
          onChange={(v) => api.appAction({ type: 'setLoginItem', on: v })}
        />
        <ToggleRow title="Yakalamayı duraklat" desc="Duraklatınca kopyaladıkların ve ekran görüntülerin ipe asılmaz." checked={s.paused} onChange={(v) => set({ paused: v })} />
      </Group>
      <Group title="Uygulama">
        <Row title="Uygulamadan çık" desc="Pencereyi kapatmak uygulamayı kapatmaz; tepside çalışmaya devam eder.">
          <button className="btn danger" onClick={() => api.appAction({ type: 'quit' })}>
            Uygulamadan çık
          </button>
        </Row>
      </Group>
    </>
  )
}

function Capture({ state, set, go }: P & { go: Go }) {
  const api = window.mandal
  const { settings: s, info } = state
  const t = s.afterCapture
  const setTask = (patch: Partial<Settings['afterCapture']>) => set({ afterCapture: { ...t, ...patch } })
  const nothing = !t.copy && !t.save && !t.hang
  return (
    <>
      <Group title="Kısayol">
        <Row title="Ekran görüntüsü al" desc="Bu tuşlara her yerden basabilirsin.">
          <Kbd accel={s.captureShortcut} />
          <button className="btn" onClick={() => go('shortcuts')}>
            Değiştir
          </button>
        </Row>
      </Group>

      <Group title="Aldıktan sonra" desc={nothing ? 'Hiçbir görev seçili değil; aldığın görüntü bir yere gitmez.' : undefined}>
        <ToggleRow title="Panoya kopyala" desc="Hemen bir yere yapıştırabilirsin." checked={t.copy} onChange={(v) => setTask({ copy: v })} />
        <ToggleRow title="Klasöre kaydet" path={info.captureFolder} checked={t.save} onChange={(v) => setTask({ save: v })} />
        <ToggleRow title="İpe as" desc="Ekranın üstündeki ipte ve Pano ipi sayfasında görünür." checked={t.hang} onChange={(v) => setTask({ hang: v })} />
        <ToggleRow
          title="Önce düzenleyiciyi aç"
          desc="Ok, kutu, yazı ekle ya da bir yeri bulanıklaştır. Bitti deyince yukarıdakiler yapılır."
          checked={t.edit}
          onChange={(v) => setTask({ edit: v })}
        />
      </Group>

      <Group title="Kayıt klasörü">
        <Row title={info.captureFolderIsDefault ? 'Belgeler klasöründe' : 'Seçtiğin klasör'} path={info.captureFolder}>
          <button className="btn" onClick={() => api.appAction({ type: 'openCaptureFolder' })}>
            Aç
          </button>
          <button className="btn" onClick={() => api.appAction({ type: 'chooseCaptureFolder' })}>
            Değiştir…
          </button>
          {!info.captureFolderIsDefault && (
            <button className="btn quiet" onClick={() => api.appAction({ type: 'resetCaptureFolder' })}>
              Varsayılan
            </button>
          )}
        </Row>
      </Group>

      <Group title="Windows’un kendi araçları" desc="Win + Shift + S ve Ekran Alıntısı Aracı ile aldıkların da ipe asılır.">
        <ToggleRow title="Ekran görüntüleri klasörünü izle" path={info.screenshotsFolder} checked={s.watchScreenshots} onChange={(v) => set({ watchScreenshots: v })} />
        <ToggleRow title="Ekran kayıtları klasörünü izle" path={info.recordingsFolder} checked={s.watchRecordings} onChange={(v) => set({ watchRecordings: v })} />
      </Group>

      <Group title="Ayrıca">
        <ToggleRow title="Yeni görüntü gelince ipi kısaca indir" desc="Görüntünün asıldığını görürsün, ip birkaç saniye sonra geri çekilir." checked={s.peekOnImage} onChange={(v) => set({ peekOnImage: v })} />
        <ToggleRow
          title="Görüntülerdeki yazıları oku"
          desc="Ararken ekran görüntülerinin içindeki yazılar da bulunur. Windows’un kendi tanıma motoru kullanılır, internet gerekmez."
          checked={s.ocr}
          onChange={(v) => set({ ocr: v })}
        />
      </Group>
    </>
  )
}

function Line({ state, set }: P) {
  const api = window.mandal
  const { settings: s, info } = state
  return (
    <>
          <Group title="Ne asılsın">
            <ToggleRow title="Kopyalanan görseller" desc="Tarayıcıdan, Paint’ten ya da Win + Shift + S ile panoya kopyalananlar." checked={s.captureImages} onChange={(v) => set({ captureImages: v })} />
            <ToggleRow title="Kopyalanan metinler" checked={s.captureText} onChange={(v) => set({ captureText: v })} />
            <ToggleRow title="Kopyalanan bağlantılar" checked={s.captureLinks} onChange={(v) => set({ captureLinks: v })} />
          </Group>

          <Group title="İzlenen klasörler" desc="Bu klasörlere yeni bir görsel ya da video düşünce ipe asılır. Dosyalar yerinde kalır.">
            <ToggleRow title="Ekran görüntüleri" path={info.screenshotsFolder} checked={s.watchScreenshots} onChange={(v) => set({ watchScreenshots: v })} />
            <ToggleRow title="Ekran kayıtları" path={info.recordingsFolder} checked={s.watchRecordings} onChange={(v) => set({ watchRecordings: v })} />
            {s.extraFolders.map((f) => (
              <Row key={f} title={f.split(/[\\/]/).filter(Boolean).pop() ?? f} path={f}>
                <button className="btn quiet" onClick={() => api.appAction({ type: 'openPath', path: f })}>
                  Aç
                </button>
                <button className="btn quiet danger" onClick={() => api.appAction({ type: 'removeWatchFolder', path: f })}>
                  Kaldır
                </button>
              </Row>
            ))}
            <Row title="Başka bir klasör" desc="Örneğin indirilenler ya da bir proje klasörü.">
              <button className="btn" onClick={() => api.appAction({ type: 'addWatchFolder' })}>
                Klasör ekle…
              </button>
            </Row>
          </Group>

          <Group title="İp ne zaman insin" desc="İmleci ekranın en üst kenarına götürüp beklediğinde ip iner.">
            <Row title="Bekleme süresi" desc={s.trigger === 'shortcut' ? `İp yalnızca ${formatShortcut(s.shortcut) || 'kısayolla'} iner.` : undefined}>
              <Segmented
                label="Bekleme süresi"
                value={s.trigger}
                onChange={(v) => set({ trigger: v })}
                options={[
                  { value: 'fast', label: 'Kısa' },
                  { value: 'normal', label: 'Normal' },
                  { value: 'slow', label: 'Uzun' },
                  { value: 'shortcut', label: 'Yalnızca kısayol' },
                ]}
              />
            </Row>
          </Group>

          <Group title="Temizlik" desc="Sabitlenen ve bir koleksiyona eklenen öğeler hiçbir zaman kendiliğinden silinmez.">
            <Row title="Eski öğeleri kendiliğinden topla" desc="Belirtilen süreden eski öğeler ipten alınır.">
              <Segmented
                label="Eski öğeleri kendiliğinden topla"
                value={s.autoClean}
                onChange={(v) => set({ autoClean: v })}
                options={[
                  { value: 'never', label: 'Hiçbir zaman' },
                  { value: '1d', label: '1 gün' },
                  { value: '7d', label: '1 hafta' },
                  { value: '30d', label: '1 ay' },
                ]}
              />
            </Row>
          </Group>

          <Group title="Görünüm">
            <Row title="Kaç öğe kalsın" desc="Fazlası en eskiden başlayarak ipten alınır. Sabitlenenler ve koleksiyondakiler bu sayıya dahil değil.">
              <Segmented
                label="Kaç öğe kalsın"
                value={s.maxItems}
                onChange={(v) => set({ maxItems: v })}
                options={[20, 50, 100, 200].map((n) => ({ value: n, label: String(n) }))}
              />
            </Row>
            <Row title="Öğe boyutu" desc="Ekranın üstündeki ipte.">
              <Segmented
                label="Öğe boyutu"
                value={s.itemSize}
                onChange={(v) => set({ itemSize: v })}
                options={[
                  { value: 'small', label: 'Küçük' },
                  { value: 'medium', label: 'Orta' },
                  { value: 'large', label: 'Büyük' },
                ]}
              />
            </Row>
            <ToggleRow title="Üzerine gelince büyüt" checked={s.zoomOnHover} onChange={(v) => set({ zoomOnHover: v })} />
            <ToggleRow title="Sesler" desc="Bir şey asılınca ve kopyalanınca küçük bir ses çalar." checked={s.sounds} onChange={(v) => set({ sounds: v })} />
          </Group>
            </>
  )
}

function Tools({ state, set, go }: P & { go: Go }) {
  const api = window.mandal
  const { settings: s, info } = state
  const d = s.formatDefaults
  const setD = (patch: Partial<Settings['formatDefaults']>) => set({ formatDefaults: { ...d, ...patch } })
  return (
    <>
      <Group title="Yeni dosyalar" desc="Asıl dosyalar hiçbir zaman değiştirilmez; sonuç her zaman yeni bir dosyadır.">
        <Row title="Nereye kaydedilsin" path={s.toolsOutput === 'folder' ? info.toolsFolder : undefined} desc={s.toolsOutput === 'folder' ? undefined : 'Asıl dosyanın yanına, aynı klasöre.'}>
          <Segmented
            label="Çıktı yeri"
            value={s.toolsOutput}
            onChange={(v) => set({ toolsOutput: v })}
            options={[
              { value: 'beside', label: 'Yanına' },
              { value: 'folder', label: 'Tek klasöre' },
            ]}
          />
          {s.toolsOutput === 'folder' && (
            <button className="btn" onClick={() => api.toolsChooseFolder()}>
              Değiştir…
            </button>
          )}
        </Row>
        <ToggleRow title="Bitince Gezgin’de göster" desc="Dosya araçlarında ve çarklarda iş bitince yeni dosya seçili olarak açılır." checked={s.toolsRevealAfter} onChange={(v) => set({ toolsRevealAfter: v })} />
      </Group>

      <Group title="Tek tıkla işlemlerin ayarları" desc="Çarktan bir dilime bırakınca bu ayarlar kullanılır. Dosya araçları sayfasında her seferinde ayrıca seçebilirsin.">
        <Row title="Görsel kalitesi" desc="JPG, WebP ve AVIF’e dönüştürürken. Düşük değer daha küçük dosya demek.">
          <span className="slider">
            <input type="range" min={50} max={100} step={1} value={d.imageQuality} onChange={(e) => setD({ imageQuality: Number(e.target.value) })} aria-label="Görsel kalitesi" />
            <output>{d.imageQuality}</output>
          </span>
        </Row>
        <Row title="Video sıkıştırma" desc="“Güçlü” en küçük dosyayı verir; görüntü biraz yumuşar.">
          <Segmented
            label="Video sıkıştırma"
            value={d.videoLevel}
            onChange={(v) => setD({ videoLevel: v })}
            options={[
              { value: 'light', label: 'Hafif' },
              { value: 'medium', label: 'Dengeli' },
              { value: 'strong', label: 'Güçlü' },
            ]}
          />
        </Row>
        <Row title="PDF’ten Word’e" desc="Düzenlenebilir metin ya da her sayfanın birebir görünümü.">
          <Segmented
            label="PDF’ten Word’e"
            value={d.pdfToDocx}
            onChange={(v) => setD({ pdfToDocx: v })}
            options={[
              { value: 'text', label: 'Düzenlenebilir' },
              { value: 'pages', label: 'Sayfa görünümü' },
            ]}
          />
        </Row>
      </Group>

      <Group title="Sürükle-bırak çarkları">
        <Row title="Hangi tuş hangi çarkı açar" desc={`Şu an: ${(['convert', 'tools', 'files'] as const).map((k) => `${k === 'convert' ? 'Dönüştür' : k === 'tools' ? 'Araçlar' : 'Dosya'} ${s.dragWheels[k] === 'off' ? 'kapalı' : formatShortcut(s.dragWheels[k] === 'ctrl' ? 'Control' : s.dragWheels[k] === 'alt' ? 'Alt' : 'Shift')}`).join(' · ')}`}>
          <button className="btn" onClick={() => go('shortcuts')}>
            Değiştir
          </button>
        </Row>
        <Row title="Çark boyutu">
          <span className="slider">
            <input type="range" min={0.8} max={1.3} step={0.05} value={s.wheelScale} onChange={(e) => set({ wheelScale: Number(e.target.value) })} aria-label="Çark boyutu" />
            <output>%{Math.round(s.wheelScale * 100)}</output>
          </span>
        </Row>
        <Row title="Bu uygulamalarda çarkı açma" desc="Kendi sürükleme tuşları olan programlar için (ör. photoshop, illustrator). Program adlarını virgülle ayır.">
          <input className="text" defaultValue={s.wheelExclude} placeholder="photoshop, illustrator" spellCheck={false} onBlur={(e) => set({ wheelExclude: e.target.value })} />
        </Row>
      </Group>
    </>
  )
}

function Folders({ state, go }: { state: UiState; go: Go }) {
  const api = window.mandal
  const { settings: s, info } = state
  return (
    <>
      <Group title="Ahtapot’un klasörleri">
        <Row title="Ekran görüntüleri" path={info.captureFolder}>
          <button className="btn quiet" onClick={() => api.appAction({ type: 'openCaptureFolder' })}>
            Aç
          </button>
          <button className="btn" onClick={() => api.appAction({ type: 'chooseCaptureFolder' })}>
            Değiştir…
          </button>
        </Row>
        <Row title="Dosya araçlarının çıktıları" path={s.toolsOutput === 'folder' ? info.toolsFolder : undefined} desc={s.toolsOutput === 'folder' ? undefined : 'Şu an asıl dosyanın yanına kaydediliyor.'}>
          <button className="btn" onClick={() => go('settings', { section: 'tools' })}>
            Ayarla
          </button>
        </Row>
        <Row title="İpteki öğeler" desc="Hesap yok, takip yok; her şey bu bilgisayarda kalır." path={info.dataFolder}>
          <button className="btn quiet" onClick={() => api.appAction({ type: 'openDataFolder' })}>
            Aç
          </button>
        </Row>
      </Group>
      <Group title="İzlenen klasörler" desc="Buralara düşen yeni görsel ve videolar ipe asılır.">
        <Row title="Ekran görüntüleri" path={info.screenshotsFolder} desc={s.watchScreenshots ? undefined : 'İzlenmiyor'} />
        <Row title="Ekran kayıtları" path={info.recordingsFolder} desc={s.watchRecordings ? undefined : 'İzlenmiyor'} />
        {s.extraFolders.map((f) => (
          <Row key={f} title={f.split(/[\\/]/).filter(Boolean).pop() ?? f} path={f} />
        ))}
        <Row title="İzlenen klasörleri değiştir">
          <button className="btn" onClick={() => go('settings', { section: 'line' })}>
            Pano ipi ayarları
          </button>
        </Row>
      </Group>
    </>
  )
}

function About({ state }: { state: UiState }) {
  const api = window.mandal
  const { info } = state
  return (
    <>
      <Group title={`${info.name} ${info.version}`}>
        <Row title="Ne yapar" desc="Ekran görüntüsü, pano ipi ve dosya araçları bir arada. Dosyaların hiçbir zaman bilgisayarından çıkmaz." />
        <Row
          title="Windows bağlantısı"
          desc={
            info.nativeAvailable ? (
              <span className="status-ok">Etkin: pano, pencere algılama, sürükleme çarkları çalışıyor.</span>
            ) : (
              <span className="status-bad">Kullanılamıyor: pano daha yavaş izleniyor, pencere seçimi ve çarklar kapalı.</span>
            )
          }
        />
      </Group>
      <Group title="Lisanslar ve teşekkürler" desc="Ahtapot MIT lisanslıdır ve açık kaynak bileşenlerle yapıldı. Her bileşen kendi lisansını korur.">
        <Row title="Üçüncü taraf bildirimleri" desc="Kullanılan bütün kütüphaneler, sürümleri ve lisansları.">
          <button className="btn" onClick={() => api.toolsOpenPath(`${info.licensesFolder}\\THIRD-PARTY-NOTICES.txt`)}>
            Aç
          </button>
          <button className="btn quiet" onClick={() => api.toolsOpenPath(info.licensesFolder)}>
            Lisans klasörü
          </button>
        </Row>
        <Row
          title="Teşekkürler"
          desc="Pano ipi fikri macOS uygulaması Tendedero’dan, sürükle-bırak çarkları ve dosya araçları macOS uygulaması Tangerine’den ilham aldı. Ahtapot bağımsız bir uygulamadır; bu uygulamaların kodunu içermez."
        />
      </Group>
    </>
  )
}

export function UpdatesGroup({ autoUpdate, set, version }: { autoUpdate: boolean; set(p: Partial<Settings>): void; version: string }) {
  const api = window.mandal
  const [u, setU] = useState<UpdateStatus | null>(null)
  useEffect(() => {
    void api.updateStatus().then(setU)
    return api.onUpdate(setU)
  }, [api])
  if (!u) return null
  const text = !u.configured
    ? 'Bu kurulumda güncelleme kaynağı yok. Yeni sürümler GitHub sayfası açılınca kendiliğinden gelecek.'
    : u.state === 'checking'
      ? 'Denetleniyor…'
      : u.state === 'downloading'
        ? `Yeni sürüm ${u.version ?? ''} indiriliyor… %${Math.round((u.progress ?? 0) * 100)}`
        : u.state === 'ready'
          ? `Sürüm ${u.version} hazır. Uygulamayı kapatınca kurulur.`
          : u.state === 'none'
            ? 'En güncel sürümü kullanıyorsun.'
            : u.state === 'error'
              ? `Denetlenemedi: ${u.error}`
              : `Şu anki sürüm ${version}.`
  return (
    <Group title="Güncellemeler">
      <Row title={`Sürüm ${version}`} desc={text}>
        {u.state === 'ready' ? (
          <button className="btn primary" onClick={() => api.updateInstall()}>
            Şimdi yeniden başlat
          </button>
        ) : (
          <button className="btn" disabled={!u.configured || u.state === 'checking' || u.state === 'downloading'} onClick={() => api.updateCheck()}>
            Denetle
          </button>
        )}
      </Row>
      <ToggleRow title="Güncellemeleri kendiliğinden indir" desc="Yeni sürüm arka planda iner, bir sonraki açılışta kurulur." checked={autoUpdate} onChange={(v) => set({ autoUpdate: v })} disabled={!u.configured} />
    </Group>
  )
}


