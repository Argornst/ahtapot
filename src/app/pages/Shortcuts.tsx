// Kısayollar: değiştirilebilenler üstte, her bölümün tuşları altta tek tabloda.
import type { Settings, UiState } from '../../../shared/types'
import type { WheelModifier } from '../../../shared/wheel'
import { ShortcutRow } from '../ShortcutRow'
import { Keys, PageHead, Segmented } from '../ui'

type Wheel = keyof Settings['dragWheels']

/** [tuşlar, ne yapar] — "/" alternatif, "+" birlikte basılır */
type Ref = [string, string][]

const LINE: Ref = [
  ['1–9', 'O sıradaki öğeyi seç'],
  ['← / →', 'Öğeler arasında gez'],
  ['Shift + ←', 'Seçimi genişlet (→ ile de)'],
  ['Enter', 'Kopyala'],
  ['Ctrl + Enter', 'Kopyala ve önceki pencereye yapıştır'],
  ['Space', 'Büyük önizleme'],
  ['E', 'Metni düzenle, görseli düzenleyicide aç'],
  ['C', 'Görseli kırp'],
  ['M', 'Görselin üzerine çiz'],
  ['P', 'Sabitle (silinmez, sayıya girmez)'],
  ['S / Delete', 'İpten al'],
  ['Backspace', 'Son alınanı geri as'],
  ['T', 'Dosya araçlarında aç'],
  ['Q', 'Görseldeki QR kodu oku'],
  ['O', 'Varsayılan programla aç'],
  ['L', 'Kütüphaneyi (bu pencereyi) aç'],
  ['Tab', 'Görseller · Metinler · Bağlantılar · Alt alta'],
  ['Ctrl + K', 'Bütün komutlar'],
  ['Ctrl + F / /', 'İpte ara'],
  ['Ctrl + A', 'Hepsini seç'],
  ['Ctrl + S', 'Seçilenleri diske kaydet'],
  ['Esc', 'Seçimi kaldır, ipi kapat'],
]

const CAPTURE: Ref = [
  ['Sürükle', 'Alan seç'],
  ['Tıkla', 'İmlecin altındaki pencereyi al'],
  ['Enter', 'Tüm ekranı al'],
  ['Esc', 'Vazgeç'],
]

const EDITOR: Ref = [
  ['V', 'Seç ve taşı'],
  ['R', 'Dikdörtgen'],
  ['E', 'Elips'],
  ['A', 'Ok'],
  ['L', 'Çizgi'],
  ['P', 'Kalem'],
  ['H', 'Fosforlu kalem'],
  ['T', 'Metin'],
  ['N', 'Adım numarası'],
  ['B', 'Bulanıklaştır'],
  ['C', 'Kırp'],
  ['Ctrl + Z', 'Geri al'],
  ['Ctrl + Y', 'Yinele'],
  ['Ctrl + C', 'Panoya kopyala'],
  ['Ctrl + S', 'Kaydet'],
  ['Ctrl + + / Ctrl + -', 'Yakınlaştır, uzaklaştır'],
  ['Ctrl + 0', 'Ekrana sığdır'],
  ['Delete', 'Seçili şekli sil'],
  ['Enter', 'Bitti'],
]

const PDF: Ref = [
  ['V', 'Seç ve taşı'],
  ['E', 'Yazıyı düzenle'],
  ['T', 'Metin ekle'],
  ['S', 'İmza'],
  ['I', 'Görsel ekle'],
  ['P', 'Kalem'],
  ['H', 'Vurgula'],
  ['R', 'Şekil'],
  ['W', 'Beyazlat'],
  ['K', 'Karart'],
  ['Ctrl + S', 'Kaydet'],
  ['Ctrl + Shift + S', 'Farklı kaydet'],
  ['Ctrl + Z / Ctrl + Y', 'Geri al, yinele'],
  ['Ctrl + V', 'Görsel ya da yazı yapıştır'],
  ['Ctrl + tekerlek', 'Yakınlaştır'],
  ['Delete', 'Seçileni sil'],
  ['Esc', 'Yazmayı bitir, vazgeç'],
]

const TOOLS: Ref = [
  ['Ctrl + O', 'Dosya seç'],
  ['Ctrl + V', 'Gezgin’de kopyalanan dosyaları ekle'],
  ['Ctrl + Enter', 'Seçili aracı çalıştır'],
  ['I / O', 'Video kırparken başlangıç ve bitiş'],
]

const WINDOW: Ref = [
  ['Ctrl + K', 'Ara ya da bir şey yap'],
  ['Ctrl + 1', 'Ana sayfa'],
  ['Ctrl + 2', 'Pano ipi'],
  ['Ctrl + 3', 'Dosya araçları'],
  ['Ctrl + 4', 'Geçmiş'],
  ['Ctrl + 5', 'Kısayollar'],
  ['Ctrl + 6 / Ctrl + ,', 'Ayarlar'],
]

function RefCard({ title, desc, rows }: { title: string; desc?: string; rows: Ref }) {
  return (
    <section className="ref">
      <h2 className="group-title">{title}</h2>
      {desc && <p className="group-desc">{desc}</p>}
      <dl className="ref-list">
        {rows.map(([k, v]) => (
          <div key={k + v} className="ref-row">
            <dt>
              <Keys combo={k} />
            </dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const MODS: { value: WheelModifier; label: string }[] = [
  { value: 'shift', label: 'Shift' },
  { value: 'ctrl', label: 'Ctrl' },
  { value: 'alt', label: 'Alt' },
  { value: 'off', label: 'Kapalı' },
]

export function ShortcutsPage({ state, set }: { state: UiState; set(p: Partial<Settings>): void }) {
  const { info, settings: s } = state
  const wheels: { kind: Wheel; title: string; desc: string }[] = [
    { kind: 'convert', title: 'Dönüştür', desc: 'PNG, JPG, PDF, Word, Excel, MP4, MP3… dosyanın türüne göre.' },
    { kind: 'tools', title: 'Araçlar', desc: 'Sıkıştır, düzenle, bilgiler, kırp, birleştir, böl, QR oku.' },
    { kind: 'files', title: 'Dosya işlemleri', desc: 'Paylaş, ipe as, yüzen pencere, yolu kopyala, taşı, terminal.' },
  ]
  const setWheel = (kind: Wheel, mod: WheelModifier) => {
    const next = { ...s.dragWheels }
    // Aynı tuş iki çarkta olmasın: çakışırsa yer değiştir
    const other = (Object.keys(next) as Wheel[]).find((k) => k !== kind && next[k] === mod && mod !== 'off')
    if (other) next[other] = next[kind]
    next[kind] = mod
    set({ dragWheels: next })
  }

  return (
    <div className="page">
      <PageHead title="Kısayollar" desc="Üstteki tuşlar her yerde çalışır ve değiştirilebilir. Aşağıda her bölümün klavye kısayolları var." />

      <section className="group">
        <h2 className="group-title">Her yerde</h2>
        <p className="group-desc">Hangi uygulamada olursan ol çalışır. “Değiştir”e tıkla, yeni tuşlara bas; vazgeçmek için Esc.</p>
        <div className="g-rows">
          <ShortcutRow kind="capture" title="Ekran görüntüsü al" desc="Ekranı dondurur; alan, pencere ya da tüm ekran." accel={info.shortcuts.capture} ok={info.shortcuts.captureOk} />
          <ShortcutRow kind="line" title="İpi indir ya da kaldır" desc="Açınca yazmaya başlarsan ipte arar." accel={info.shortcuts.line} ok={info.shortcuts.lineOk} />
        </div>
        <p className="group-foot">
          Windows’un kendi <Keys combo="Win + Shift + S" /> kısayoluyla aldıkların da ipe asılır. Win’li kombinasyonların çoğu Windows’a ayrılmıştır; Ctrl ya da Alt’lı bir kombinasyon seç.
        </p>
      </section>

      <section className="group">
        <h2 className="group-title">Dosya sürüklerken</h2>
        <p className="group-desc">Gezgin’den ya da masaüstünden dosya sürüklerken tuşa basılı tut; imlecin altında bir çark açılır. Dosyayı bir dilime bırak; vazgeçmek için çarkın dışına sürükle.</p>
        <div className="g-rows">
          {wheels.map((w) => (
            <div className="row" key={w.kind}>
              <div className="wheel-key">{s.dragWheels[w.kind] === 'off' ? <span className="keys off">kapalı</span> : <Keys combo={MODS.find((m) => m.value === s.dragWheels[w.kind])!.label} />}</div>
              <div className="row-text">
                <div className="row-title">{w.title} çarkı</div>
                <div className="row-desc">{w.desc}</div>
              </div>
              <Segmented label={`${w.title} çarkı`} value={s.dragWheels[w.kind]} onChange={(v) => setWheel(w.kind, v)} options={MODS} />
            </div>
          ))}
        </div>
      </section>

      <div className="refs">
        <RefCard title="Pano ipi açıkken" rows={LINE} />
        <div className="refs-col">
          <RefCard title="Ekran görüntüsü alırken" rows={CAPTURE} />
          <RefCard title="Dosya araçlarında" rows={TOOLS} />
          <RefCard title="Bu pencerede" rows={WINDOW} />
        </div>
        <RefCard title="Düzenleyicide" desc="Ekran görüntüsünü ya da bir görseli düzenlerken." rows={EDITOR} />
        <RefCard title="PDF düzenleyicide" desc="PDF’te yazı değiştirirken, imza atarken, form doldururken." rows={PDF} />
      </div>
    </div>
  )
}
