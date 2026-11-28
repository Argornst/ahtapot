// Ahtapot'un kurulum dosyasında olmayan, istenince tek tıkla indirilen yardımcı programlar.
// Görsel, PDF, belge ve arşiv araçları bunlar olmadan çalışır.

export type ComponentId = 'ffmpeg' | 'libreoffice' | 'ocr'

export interface ComponentInfo {
  id: ComponentId
  name: string
  /** Ne işe yarar (kısa) */
  role: string
  /** Neleri açar */
  enables: string
  /** İndirme / disk boyutu */
  size: string
  license: string
  homepage: string
  /** Windows yönetici izni ister (UAC) */
  admin?: boolean
}

export const COMPONENTS: ComponentInfo[] = [
  {
    id: 'ffmpeg',
    name: 'FFmpeg',
    role: 'Video ve ses',
    enables: 'Video ve sesleri dönüştürme, sıkıştırma, kırpma, GIF yapma, sesi ayırma.',
    size: 'yaklaşık 90 MB',
    license: 'GPL 3',
    homepage: 'https://ffmpeg.org',
  },
  {
    id: 'libreoffice',
    name: 'LibreOffice',
    role: 'Office belgeleri',
    enables: 'Word, Excel ve PowerPoint dosyalarını birebir PDF’e çevirme; DOC, XLS, PPT, ODT gibi eski ve açık biçimleri okuma.',
    size: 'yaklaşık 360 MB indirme, 1 GB yer',
    license: 'MPL 2.0',
    homepage: 'https://www.libreoffice.org',
  },
  {
    id: 'ocr',
    name: 'Türkçe yazı tanıma',
    role: 'Ekran görüntüsündeki yazı',
    enables: 'Ekran görüntülerindeki Türkçe yazıyı (ğ, ş, ı, İ) doğru okuma ve ipte aranabilir yapma. Windows’un kendi dil paketi.',
    size: 'birkaç MB, Windows Update’ten',
    license: 'Windows bileşeni',
    homepage: 'https://learn.microsoft.com/windows/powertoys/text-extractor',
    admin: true,
  },
]

export interface ComponentStatus {
  id: ComponentId
  installed: boolean
  /** Bilgisayarda zaten kurulu olan kullanılıyor (Ahtapot indirmedi) */
  system?: boolean
  version?: string
  /** Kurulum sürüyor */
  busy?: boolean
  /** 0–1; belirsizse yok */
  progress?: number
  /** "İndiriliyor", "Doğrulanıyor", "Açılıyor" … */
  phase?: string
  error?: string
  /** Bu bilgisayarda kurulabilir mi (ör. yalnızca Windows) */
  supported: boolean
  /** Ahtapot'un indirdiği kopya kaldırılabilir */
  removable?: boolean
  /** Durum henüz denetlenmedi */
  unknown?: boolean
}
