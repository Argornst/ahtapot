# Ahtapot geliştirme notları

## Başlarken

```bash
npm install
npm run dev      # Vite + Electron, kod değişince yeniden yükler
npm run build    # tip kontrolü + derleme + lisans dosyaları
npm run dist     # release/ içine Windows kurulumu (.exe) ve taşınabilir sürüm
```

Gereken: Node.js 22+. Linux'ta Windows kurulumu derlemek için `NSIS_NO_WINE=1 npx electron-builder --win --x64`.

Testlerde bileşen indirmeden çalışmak için:

- `AHTAPOT_FFMPEG_DIR`: ffmpeg/ffprobe'un bulunduğu klasör
- `AHTAPOT_SOFFICE`: LibreOffice'in `soffice` dosyası
- `AHTAPOT_TEST=1`: test kancalarını açar (`globalThis.__ahtapot`)

## Sürüm yayınlama

`package.json`'daki `version`'ı artırıp main'e göndermek yeter. İstersen önce sürüm notunu
`.github/notlar/v<sürüm>.md` olarak yaz; yoksa notlar commit'lerden üretilir. GitHub Actions
(`.github/workflows/release.yml`) Windows'ta derler, `v<sürüm>` adlı taslak bir sürüm açar, kurulumu, taşınabilir sürümü
ve `latest.yml`'ı yükler, hepsi yerindeyse yayımlar; kurulu uygulamalar güncellemeyi buradan alır
(`electron-builder.yml` → `publish`). O sürüm eksiksiz yayındaysa iş atlanır, yarım kalmışsa silinip baştan kurulur.
Elle başlatmak için: Actions → Sürüm yayınla → Run workflow.

Tanıtım sayfası `docs/` klasöründedir; GitHub Pages (main dalı, `/docs`) ile yayınlanır.

## Yapı

```
electron/
  main.ts              Öğe işlemleri, IPC, tepsi, başlangıç, mandal:// protokolü
  line-window.ts       İpin şeffaf penceresi; üst kenarı izler, düzen (tek ip / alt alta), önceki uygulamaya yapıştırma
  capture.ts · editor.ts   Ekran görüntüsü aracı ve düzenleyici pencereleri
  pdf-editor.ts        PDF düzenleyici pencereleri, kayıt motoru (pdf-lib + fontkit), imzalar
  pdf-text.ts          İçerik akışından metin silme (düzenlenen satırların eski harfleri)
  main-window.ts       Ana pencere
  store.ts             Öğeler, sabitleme, koleksiyonlar, geri alma, kendiliğinden temizlik
  migrate.ts           Mandal / Hezarfen → Ahtapot veri taşıma
  drag-wheel.ts        Sürükle-bırak çarkları: Gezgin sürüklemesini algılar, çarkı imlecin altında açar
  float.ts             Yüzen (hep üstte) görsel / video pencereleri
  native.ts            Windows API çağrıları (koffi)
  tools/               Dosya araçları: image.ts (sharp), pdf.ts (pdf-lib), media.ts + ffmpeg.ts, archive.ts, office.ts
  components/          Bileşenler: LibreOffice indirme/doğrulama/dönüştürme, Türkçe OCR paketi
src/                   İp arayüzü (React): askılar, önizleme, komut paleti, seçim
src/app/               Ana pencere: main.tsx (iskelet), Command.tsx (Ctrl+K), pages/ (Ana sayfa, Pano ipi, Geçmiş,
                       Kısayollar, Ayarlar), tools/ (dosya araçları, pdf.js çizimi, belge dönüştürme)
src/pdfedit/           PDF düzenleyici arayüzü (pdf.js ile sayfa çizimi, nesneler, imza, formlar)
src/wheel/ · src/float/  Çark ve yüzen pencere arayüzleri
shared/                Ortak tipler, araç kataloğu (tools.ts), çark dilimleri (wheel.ts), kısayol yardımcıları
scripts/               Derleme, lisans toplama (collect-licenses.mjs), simgeler (make-icons.mjs)
docs/                  Tanıtım sayfası (GitHub Pages)
build/                 icon-source.ico ve logo.png (tasarım kaynakları), installer.nsh (sağ tık menüsü), üretilen simgeler
licenses/              Üretilen lisans bildirimleri (kurulumla dağıtılır)
```

## Lisanslar

Ahtapot [MIT lisanslıdır](LICENSE). Kullanılan bütün bileşenler ve lisansları `licenses/THIRD-PARTY-NOTICES.txt`
dosyasındadır (uygulamada: Ayarlar → Hakkında → Lisanslar ve teşekkürler). Özet:

- Electron, React, koffi, pdf-lib, yazl: MIT · sharp, pdf.js, jsQR: Apache-2.0 · extract-zip: BSD-2-Clause ·
  Bricolage Grotesque: SIL OFL 1.1
- libvips ve sharp'ın Windows DLL'lerindeki bazı kütüphaneler LGPL-3.0'dır; DLL olarak (değiştirilebilir biçimde)
  dağıtılır, kaynak bağlantıları bildirim dosyasındadır.
- FFmpeg (GPL-3.0) uygulamayla dağıtılmaz; kullanıcının isteğiyle resmî yapıdan indirilir ve ayrı program olarak çalışır.
