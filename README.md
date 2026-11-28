<p align="center">
  <img src="docs/img/logo.png" width="128" alt="Ahtapot amblemi">
</p>

<h1 align="center">Ahtapot</h1>

<p align="center">
  <b>Kopyala, yakala, dönüştür, imzala.</b><br>
  Windows’ta her gün yaptığın küçük işler tek uygulamada: pano geçmişi, ekran görüntüsü, dosya dönüştürme ve PDF düzenleme.
</p>

<p align="center">
  <a href="https://github.com/Argornst/ahtapot/releases/latest"><img alt="Son sürüm" src="https://img.shields.io/github/v/release/Argornst/ahtapot?label=s%C3%BCr%C3%BCm&color=0c8f61"></a>
  <a href="https://github.com/Argornst/ahtapot/releases"><img alt="İndirme" src="https://img.shields.io/github/downloads/Argornst/ahtapot/total?label=indirme&color=0c8f61"></a>
  <img alt="Windows 10 ve 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-072620">
  <a href="LICENSE"><img alt="MIT lisansı" src="https://img.shields.io/badge/lisans-MIT-e9a432"></a>
</p>

<p align="center">
  <a href="https://github.com/Argornst/ahtapot/releases/latest"><b>Windows için indir</b></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://argornst.github.io/ahtapot/">Tanıtım sayfası</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="KILAVUZ.md">Kullanım kılavuzu</a>
</p>

<p align="center">
  <img src="docs/img/home.webp" width="860" alt="Ahtapot ana sayfası: ipe asılı son kopyalananlar ve ana işler">
</p>

## Neler yapar

**Pano ipi.** Kopyaladığın yazılar, bağlantılar ve görseller ekranın üstündeki bir ipe asılır. <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Boşluk</kbd> ile ipi indir, ihtiyacın olanı sürükleyip bırak. Ekran görüntülerindeki yazılar okunur ve aranabilir; önemli olanları sabitle, koleksiyonlara ayır.

**Ekran görüntüsü ve düzenleyici.** <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>S</kbd> ile alan, pencere ya da tüm ekran. Ok, kutu, adım numarası, metin ekle; görünmemesi gereken yeri bulanıklaştır; tek tuşla panoya kopyala.

**Dosya araçları.** Görsel, PDF, video, ses, belge, tablo ve arşivler için kırkı aşkın araç: biçim dönüştür, sıkıştır, boyutlandır, kırp, birleştir, böl. PDF’i Word, Excel ve PowerPoint’e; Office belgelerini birebir PDF’e çevir. Asıl dosyalar hiç değişmez.

**Sürükle-bırak çarkları.** Gezgin’de bir dosyayı sürüklerken <kbd>Shift</kbd>, <kbd>Ctrl</kbd> ya da <kbd>Alt</kbd>’a bas: imlecin altında bir çark açılır, dosyayı bir dilime bırak, iş biter.

<p align="center">
  <img src="docs/img/wheel-convert.webp" width="270" alt="Dönüştür çarkı">
  <img src="docs/img/wheel-pdf.webp" width="270" alt="Araçlar çarkı">
  <img src="docs/img/wheel-files.webp" width="270" alt="Dosya çarkı">
</p>

**PDF düzenle ve imzala.** Ücretli PDF programına gerek yok. Yazıya tıkla ve değiştir; eski yazı belgeden gerçekten silinir. İmzanı çiz ya da fotoğrafından al, formu doldur, vurgula, kalıcı olarak karart, sayfaları düzenle. Gezgin’de PDF’e sağ tıkla: **Ahtapot ile düzenle**.

<p align="center">
  <img src="docs/img/pdf.webp" width="860" alt="PDF düzenleyici: değiştirilmiş fatura numarası, vurgu ve imza">
</p>

**Bileşenler.** Video için FFmpeg, Office belgeleri için LibreOffice, Türkçe yazı tanıma için Windows’un dil paketi. İlk ihtiyaçta tek tıkla indirilir, doğrulanır ve kurulur; sistem ayarlarına dokunulmaz.

## Kurulum

1. [Son sürümden](https://github.com/Argornst/ahtapot/releases/latest) `Ahtapot-Kurulum-…exe` dosyasını indir. Kurmadan denemek istersen `Ahtapot-Tasinabilir-…exe`.
2. Çalıştır. Yönetici izni istemez, yalnızca senin kullanıcı hesabına kurulur.
3. Windows mavi bir uyarı gösterirse **Ek bilgi** → **Yine de çalıştır**. Uygulama henüz ücretli bir kod imzalama sertifikasıyla imzalanmadığı için çıkar; kurulum dosyası bu depodaki koddan GitHub Actions ile derlenir.

Ahtapot görev çubuğunda, saatin yanındaki simgeden çalışır ve yeni sürümleri kendisi indirir. Windows 10 ve 11 (64 bit).

## Gizlilik

Hesap yok, reklam yok, takip yok. Dönüştürme, PDF düzenleme ve yazı tanıma bilgisayarında yapılır; dosyaların hiçbir sunucuya gönderilmez. İnternete yalnızca yeni sürüm denetimi ve senin istediğin bileşen indirmeleri için çıkılır.

## Daha fazlası

- [Kullanım kılavuzu](KILAVUZ.md): bütün kısayollar, araçlar, çark dilimleri, bilinen sınırlamalar.
- [Geliştirme notları](GELISTIRME.md): derleme, proje yapısı, sürüm yayınlama, lisanslar.
- Hata ya da fikir için [bir konu aç](https://github.com/Argornst/ahtapot/issues).

Pano ipi fikri macOS uygulaması [Tendedero](https://tendedero.app/)’dan, sürükle-bırak çarkları ve dosya araçları macOS uygulaması Tangerine’den (Leap Studio) ilham aldı. Kod sıfırdan yazıldı; bu uygulamaların kodu kullanılmadı. Önceki adları Mandal ve Hezarfen’di; eski ayarlar ve öğeler ilk açılışta kendiliğinden taşınır.

## Lisans

[MIT](LICENSE) © 2026 Adil. Kullanılan açık kaynak bileşenlerin lisansları uygulamada **Ayarlar → Hakkında → Lisanslar ve teşekkürler** altında ve [geliştirme notlarında](GELISTIRME.md#lisanslar).
