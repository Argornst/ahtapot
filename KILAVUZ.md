# Ahtapot kullanım kılavuzu

Kısayollar, araçlar ve ayarların ayrıntıları. Genel tanıtım için [README](README.md)'ye, tanıtım sayfası için
[argornst.github.io/ahtapot](https://argornst.github.io/ahtapot/)'a bak.

## Ana pencere

Başlat menüsünden ya da tepsi simgesine tıklayarak açılır. Soldaki menü:
**Ana sayfa** (derin yeşil bantta asılı son öğeler, ana işler, son yapılanlar) · **Pano ipi** (kütüphane) ·
**Dosya araçları** · **Geçmiş** (üretilen bütün dosyalar) · **Kısayollar** · **Ayarlar** (Genel, Ekran görüntüsü,
Pano ipi, Dosya araçları, Bileşenler, Klasörler, Güncellemeler, Hakkında).

Üstteki arama çubuğu (**Ctrl + K**) araçları, ayarları, ipteki öğeleri ve geçmişteki dosyaları tek yerden bulur.
**Ctrl + 1…6** sayfalar arasında geçer. Tema Ayarlar → Genel'den seçilir (sistem, açık, koyu).
Pencereyi kapatınca uygulama tepside çalışmaya devam eder.

## Ekran görüntüsü

- **Ctrl + Alt + S** (değiştirilebilir). Ekran donar: **sürükle** alan seç · **pencerenin üstüne gel, tıkla** o pencere ·
  **Enter** tüm ekran · **Esc** vazgeç.
- Varsayılan olarak `Belgeler\Ahtapot\Ekran Görüntüleri` klasörüne kaydedilir, panoya kopyalanır, ipe asılır ve ip açılır.
- **Düzenleyici:** seç (V), dikdörtgen (R), elips (E), ok (A), çizgi (L), kalem (P), fosforlu kalem (H), metin (T),
  adım numarası (N), bulanıklaştır (B), kırp (C). Ctrl+Z / Ctrl+Y, Ctrl+C kopyala, Ctrl+S kaydet, Enter **Bitti**.

## Pano ipi

İmleci ekranın en üst kenarında beklet ya da **Ctrl + Alt + Boşluk**. Fareyle: tıkla kopyala, çift tıkla aç,
basılı tut düzenle, sürükle bırak, sağ tıkla menü. Klavyeyle:

| Tuş | İş |
| --- | --- |
| 1–9, ← →, Home / End | Öğe seç |
| Shift + ok, Ctrl + tık, Shift + tık, Ctrl + A | Birden çok öğe seç |
| Enter | Kopyala (çoklu seçimde metinler alt alta, dosyalar birlikte) |
| Ctrl + Enter | Kopyala ve önceki uygulamaya yapıştır |
| Boşluk | Büyük önizleme |
| E | Metni düzenle (Esc kaydeder) / görseli düzenleyicide aç |
| C · M | Kırp · üzerine çiz (Enter kopyalar) |
| P | Sabitle (sabitlenenler hiç silinmez, sayı sınırına girmez) |
| S ya da Delete | İpten al · **Backspace** geri getir |
| T | Dosya araçlarında aç · **Q** QR kodu oku |
| Tab / Shift + Tab | Tümü · Görseller · Metinler · Bağlantılar · Alt alta (üç ip birden) |
| Ctrl + K | Bütün komutlar · **Ctrl + F** ya da **/** ara · **Ctrl + S** diske kaydet · **L** kütüphane |

Seçim çubuğundan ve Ctrl + K'dan **toplu silme**, **sabitleme** ve **koleksiyona ekleme** yapılır.
Kütüphanede (ana pencere → Pano ipi) aynı işler, koleksiyon / sabitlenen filtreleri ve
**Eski öğeleri kendiliğinden topla** (1 gün / 1 hafta / 1 ay) ayarı vardır.

## Sürükle-bırak çarkları

Gezgin'den ya da masaüstünden dosya sürüklerken bir tuşa basılı tut; imlecin altında bir çark açılır.
Dosyayı bir dilime bırak, işlem hemen uygulanır. Ortaya bırakırsan dosyalar Dosya araçları sayfasında açılır.
Vazgeçmek için çarkın dışına sürüklemeye devam et; çark kapanır ve normal sürükle-bırak sürer.

| Tuş | Çark | Dilimler (dosya türüne göre) |
| --- | --- | --- |
| Shift | Dönüştür | Görsel: PNG, JPG, WebP, AVIF, TIFF, BMP, GIF, ICO, PDF · PDF: DOCX, PPTX, XLSX, EPUB, MD, TXT, PNG, JPG · Belge (DOCX, MD, TXT, HTML, EPUB, RTF): PDF, DOCX, MD, TXT, HTML, EPUB · Tablo (XLSX, ODS, CSV, TSV): XLSX, ODS, CSV, TSV, PDF, HTML · Altyazı: SRT, VTT, TXT · Video: MP4, MOV, MKV, WebM, AVI, WMV, GIF, MP3, M4A · Ses: MP3, M4A, WAV, FLAC, OGG, Opus, AIFF, WMA |
| Ctrl | Araçlar | Görsel: sıkıştır, bilgiler, düzenle (ışık/renk), işaretle, zemin ekle, kırp, gizle, QR oku, küçült, kolaj · PDF: sıkıştır, bilgiler, sayfaları düzenle, böl, birleştir, QR oku, döndür, bilgileri sil · Video: sıkıştır, kırp, bilgiler, 720p, sesini al, sessiz yap, kare yakala, bilgileri sil · Ses: kırp, sesi dengele, bilgiler, bilgileri sil · Arşiv: aç |
| Alt | Dosya | Paylaş, ipe as, yüzen pencere, yolu kopyala, panoya al, kopyala…, taşı…, ZIP yap, terminal |

Ayar isteyen dilimler (bilgiler, düzenle, zemin ekle, sayfaları düzenle, kırp) Dosya araçları sayfasını o araç seçili açar;
işaretle / kırp / gizle görsel düzenleyiciyi açar. Diğerleri hemen uygulanır.

Tuşlar Kısayollar sayfasından değiştirilir ya da kapatılır. Çarka bırakılan dosya her zaman kopya olarak alınır;
Gezgin'deki asıl dosyaya dokunulmaz (Taşı… seçilmedikçe).

## Dosya araçları

Dosyaları sürükle-bırak, **Ctrl + O** ile seç ya da Gezgin'de kopyalayıp **Ctrl + V** ile yapıştır.
Çıktılar asıl dosyanın yanına ya da seçtiğin tek bir klasöre yazılır; **asıl dosyalar hiç değiştirilmez**.

| Tür | Araçlar | Motor |
| --- | --- | --- |
| Görsel | Biçim dönüştür (PNG, JPG, WebP, AVIF, TIFF, GIF) · Boyutlandır · Sıkıştır · Döndür / çevir · Gizli bilgileri (EXIF, konum) temizle · Çerçevele · Kolaj · Görsellerden PDF · QR kodu oku | sharp (libvips), jsQR |
| PDF | Birleştir · Böl · Sayfa seç / sil / sırala · Döndür · Görsellere dönüştür · Metni çıkar (TXT) · Sıkıştır (kayıpsız / güçlü) · Gizli bilgileri temizle | pdf-lib, pdf.js |
| Video ve ses | Dönüştür (MP4, WebM, MOV, MKV, MP3, M4A, WAV, FLAC, Opus, OGG) · Sıkıştır · Kırp (I / O) · Sesini çıkar · Sesi kaldır · GIF yap · Çözünürlük · Kare yakala · Ses seviyesini dengele · Gizli bilgileri temizle | FFmpeg |
| Belge | PDF → DOCX, PPTX, XLSX, EPUB, MD, TXT, HTML · DOCX / MD / TXT / HTML / EPUB / RTF → PDF, DOCX, MD, TXT, HTML, EPUB | pdf.js, docx, pptxgenjs, exceljs, mammoth, marked, turndown |
| Tablo | XLSX, ODS, CSV, TSV ↔ birbirine; PDF ve HTML | exceljs, fflate |
| Office (LibreOffice ile) | Word, Excel, PowerPoint, OpenDocument (DOCX, DOC, ODT, RTF, XLSX, XLS, ODS, PPTX, PPT, ODP) → birebir PDF ya da başka Office biçimi | LibreOffice bileşeni |
| Altyazı | SRT ↔ VTT, TXT | — |
| Arşiv | ZIP, TAR, TAR.GZ yap · ZIP, TAR, GZ, RAR, 7Z aç (RAR/7Z için Windows 11) | yazl, extract-zip, tar, Windows tar.exe |

PDF'ten Word'e çevirmede başlıklar, paragraflar, maddeler ve tablolar düzenlenebilir olarak gelir; taranmış sayfalar görsel
olarak eklenir. "Sayfa görünümü" seçilirse her sayfa birebir görünür. PDF'ten PowerPoint'e her sayfa bir slayt olur.

Video/ses ve Office araçlarının ihtiyaç duyduğu **FFmpeg** ve **LibreOffice** kurulum dosyasında yoktur; ilk kullanımda
ya da Ayarlar → Bileşenler'den tek tıkla indirilir (aşağıda). LibreOffice kuruluysa Word ve Excel'den PDF'e çevirme de
onunla yapılır (sayfa düzeni birebir korunur).

## PDF düzenleyici

Ücretli bir PDF programı gerekmeden PDF'leri düzenler. Açmanın yolları: Gezgin'de PDF'e sağ tık →
**Ahtapot ile düzenle** (Windows 11'de "Diğer seçenekleri göster" altında), Ana sayfadaki **PDF düzenle ve imzala**
kutusu, Dosya araçları → PDF → **Düzenle ve imzala**, Ctrl çarkında **Düzenle** ya da komut paletinde (Ctrl+K)
"PDF düzenle". Kurulum Ahtapot'u PDF'ler için "Birlikte aç" listesine de ekler; istersen varsayılan PDF uygulaması
yapabilirsin (bunu Ahtapot kendisi değiştirmez).

| Araç | Ne yapar |
| --- | --- |
| Düzenle (E) | Yazıya tıkla ve değiştir. Eski harfler sayfanın içeriğinden silinir; kopyalama ve arama eski yazıyı bulmaz. Yazı tipi, boyut, kalınlık ve renk asıla göre seçilir. |
| Metin (T) | İstediğin yere yazı ekler (Arial, Calibri, Times New Roman, Segoe UI…; Türkçe harflerle). |
| İmza (S) | İmzayı fareyle/kalemle çiz, yazıyla oluştur ya da fotoğrafından al (beyaz zemin kaldırılır). İmzalar bu bilgisayarda saklanır. |
| Görsel (I) | Görsel ekler; sayfaya sürükleyerek ya da Ctrl+V ile de olur. |
| Kalem, Vurgula, Şekil | Serbest çizim; satırlara oturan vurgu; dikdörtgen, elips, çizgi, ok. |
| Beyazlat (W) | Bir yerin üstünü örter (altındaki yazı belgede kalır). |
| Karart (K) | Gizlenecek yeri kapatır; kaydederken o sayfa görüntüye çevrilir ve altındaki yazı kalıcı olarak silinir. |
| Formlar | Doldurulabilir alanlar (metin, onay kutusu, seçenek, liste) doğrudan doldurulur; istenirse düzleştirilir. |
| Sayfalar | Küçük resimlerden döndür, sil, sürükleyip sırala, boş sayfa ekle. |

Kaydet asıl dosyayı değiştirmez, yanına "(düzenlendi)" ekli kopya yazar; menüden **Asıl dosyanın üzerine kaydet** ya
da **Farklı kaydet** seçilebilir. Parolayla korunan PDF'ler düzenlenemez.

## Bileşenler

Kurulum dosyasını küçük tutmak için bazı yardımcı programlar Ahtapot'la gelmez; **Ayarlar → Bileşenler**'den
(ya da Ana sayfadaki "Kurulumu tamamla" kartından) tek tıkla yüklenir. Görsel, PDF, belge ve arşiv araçları bunlar
olmadan çalışır.

| Bileşen | Ne için | Nereden |
| --- | --- | --- |
| FFmpeg | Video ve ses araçları | BtbN/FFmpeg-Builds (GitHub), SHA-256 doğrulamalı |
| LibreOffice | Word, Excel, PowerPoint ve OpenDocument dosyalarını birebir PDF'e çevirme; DOC, XLS, PPT okuma | The Document Foundation'ın resmî MSI paketi; SHA-256 ve imza (Authenticode) doğrulamalı, yönetici izni istemeden açılır. Bilgisayarda kurulu LibreOffice varsa o kullanılır. |
| Türkçe yazı tanıma | Ekran görüntülerinde Türkçe harflerin doğru okunması | Windows Update (`Language.OCR~~~tr-TR`); yönetici izni ister |

İndirilenler `%LOCALAPPDATA%\Ahtapot\tools` altına açılır, sistem ayarlarına dokunulmaz ve Bileşenler sayfasından
kaldırılabilir.

## Güncellemeler

Yeni sürümler [GitHub Releases](https://github.com/Argornst/ahtapot/releases)'tan gelir: uygulama açılışta ve 6 saatte
bir bakar, yeni sürümü arka planda indirir, kapatırken kurar (Ayarlar → Güncellemeler'den kapatılabilir).
Taşınabilir sürüm kendini güncellemez.

## Gizlilik

Hesap yok, takip yok. Öğeler `%APPDATA%\Ahtapot\ip` klasöründe kalır; dönüştürme, PDF düzenleme ve yazı tanıma
bilgisayarda yapılır. İnternete yalnızca yeni sürüm denetimi ve senin istediğin bileşen indirmeleri (FFmpeg,
LibreOffice, Türkçe yazı tanıma paketi) için çıkılır. OCR, Windows'un kendi çevrimdışı motoruyla yapılır. Parola
yöneticilerinin "geçmişe ekleme" diye işaretlediği kopyalar asla asılmaz.

## Bilinen sınırlamalar

- Uygulama imzalı değil; ilk açılışta Windows SmartScreen uyarı verebilir (**Ek bilgi → Yine de çalıştır**).
- Dil seçeneği (TR / EN / AZ) henüz yok.
- Sunumlar (PPTX, PPT, ODP) ve eski Office biçimleri (DOC, XLS) için LibreOffice bileşeni gerekir; sunumdan doğrudan
  görsel çıkmaz (önce PDF'e çevirip "PDF → görsel" kullanılır). Apple Pages ve HEIC görseller desteklenmiyor.
- PDF düzenleyicide yazı satır satır değiştirilir; paragraf yeniden akmaz (uzayan satır sağa taşar). Taranmış
  PDF'lerde değiştirilecek yazı yoktur; "Metin ekle" ve "Beyazlat" kullanılır. Belgedeki mevcut görseller
  taşınamaz.
- Web'den video indirme yok (sitelerin kullanım koşulları nedeniyle).
- Pencere seçimi pencerenin ekranda görünen hâlini alır; üstünde başka pencere varsa o da görüntüye girer.
- OCR için Windows'ta en az bir dilin OCR paketi yüklü olmalı.
