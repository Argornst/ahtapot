// Dosya araçları kataloğu: hangi araç hangi dosyalarla çalışır, ne üretir.
// Ana süreç ve arayüz aynı tanımı kullanır.

export type ToolGroup = 'image' | 'pdf' | 'document' | 'sheet' | 'media' | 'archive'

export type ToolId =
  | 'img-convert'
  | 'img-resize'
  | 'img-compress'
  | 'img-rotate'
  | 'img-strip'
  | 'img-frame'
  | 'img-collage'
  | 'img-to-pdf'
  | 'img-qr'
  | 'img-adjust'
  | 'img-edit'
  | 'meta-edit'
  | 'doc-convert'
  | 'office-convert'
  | 'pdf-convert'
  | 'sheet-convert'
  | 'sub-convert'
  | 'pdf-edit'
  | 'pdf-organize'
  | 'pdf-qr'
  | 'pdf-merge'
  | 'pdf-split'
  | 'pdf-pages'
  | 'pdf-rotate'
  | 'pdf-to-images'
  | 'pdf-compress'
  | 'pdf-strip'
  | 'pdf-text'
  | 'media-convert'
  | 'media-compress'
  | 'media-trim'
  | 'media-audio'
  | 'media-mute'
  | 'media-gif'
  | 'media-resize'
  | 'media-snapshot'
  | 'media-loudnorm'
  | 'media-strip'
  | 'zip-create'
  | 'zip-extract'

export interface ToolDef {
  id: ToolId
  group: ToolGroup
  label: string
  desc: string
  /** Kabul edilen dosya türleri */
  accepts: FileKind[]
  /** each: her dosya için ayrı çıktı · all: bütün dosyalardan tek çıktı */
  mode: 'each' | 'all'
  /** Arayüzde çalışır (pdf.js ile sayfa çizimi gerekir) */
  renderer?: boolean
  /** FFmpeg gerekir */
  ffmpeg?: boolean
  /** LibreOffice gerekir */
  office?: boolean
  /** Birden çok türde görünen araçlar (ör. Bilgileri düzenle) */
  groups?: ToolGroup[]
}

/** Dosya türünün araç sekmesi */
export const KIND_GROUP: Record<FileKind, ToolGroup> = {
  image: 'image',
  pdf: 'pdf',
  video: 'media',
  audio: 'media',
  document: 'document',
  slides: 'document',
  subtitle: 'document',
  sheet: 'sheet',
  archive: 'archive',
  other: 'archive',
}

export const inGroup = (t: ToolDef, g: ToolGroup) => (t.groups ?? [t.group]).includes(g)

export type FileKind = 'image' | 'pdf' | 'video' | 'audio' | 'document' | 'sheet' | 'slides' | 'subtitle' | 'archive' | 'other'

const IMAGE = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'tif', 'tiff', 'gif', 'svg']
const DOCUMENT = ['docx', 'doc', 'odt', 'md', 'markdown', 'txt', 'html', 'htm', 'epub', 'rtf']
const SHEET = ['xlsx', 'xls', 'ods', 'csv', 'tsv']
const SLIDES = ['pptx', 'ppt', 'odp', 'pps', 'ppsx']
const SUBTITLE = ['srt', 'vtt']
const ARCHIVE = ['zip', 'tar', 'gz', 'tgz', 'rar', '7z']
const VIDEO = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'wmv', 'flv', '3gp', 'mpg', 'mpeg', 'ts']
const AUDIO = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'aif']

export function fileKind(path: string): FileKind {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE.includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (VIDEO.includes(ext)) return 'video'
  if (AUDIO.includes(ext)) return 'audio'
  if (DOCUMENT.includes(ext)) return 'document'
  if (SHEET.includes(ext)) return 'sheet'
  if (SLIDES.includes(ext)) return 'slides'
  if (SUBTITLE.includes(ext)) return 'subtitle'
  if (ARCHIVE.includes(ext)) return 'archive'
  return 'other'
}

const ALL: FileKind[] = ['image', 'pdf', 'video', 'audio', 'document', 'sheet', 'slides', 'subtitle', 'archive', 'other']

/** Belge dönüştürmede seçilebilecek biçimler (girdiye göre) */
export const DOC_FORMATS = {
  pdf: ['docx', 'pptx', 'xlsx', 'epub', 'md', 'txt', 'html'],
  document: ['pdf', 'docx', 'md', 'txt', 'html', 'epub'],
} as const
export const SHEET_FORMATS = ['xlsx', 'ods', 'csv', 'tsv', 'pdf', 'html'] as const
export const SUB_FORMATS = ['srt', 'vtt', 'txt'] as const

/** LibreOffice ile çıkabilecek biçimler (girdinin türüne göre) */
export const OFFICE_FORMATS: Partial<Record<FileKind, string[]>> = {
  document: ['pdf', 'docx', 'odt', 'rtf', 'txt'],
  sheet: ['pdf', 'xlsx', 'ods', 'csv'],
  slides: ['pdf', 'pptx', 'odp'],
}
/** Yalnızca LibreOffice'in okuyabildiği biçimler */
const OFFICE_ONLY = ['doc', 'odt', 'xls', 'ppt', 'pptx', 'odp', 'pps', 'ppsx']
/** LibreOffice'in birebir PDF'e çevirebildiği biçimler */
const OFFICE_EXT = [...OFFICE_ONLY, 'docx', 'rtf', 'xlsx', 'ods']

/**
 * Belge ve tablo dönüştürmede LibreOffice kullanılsın mı?
 * office: LibreOffice ile dönüştür · need: LibreOffice gerekli ama kurulu değil · null: Ahtapot kendisi yapar
 */
export function officeRoute(tool: ToolId, format: string | undefined, files: string[], installed: boolean): 'office' | 'need' | null {
  if (tool === 'office-convert') return installed ? 'office' : 'need'
  if (tool !== 'doc-convert' && tool !== 'sheet-convert') return null
  const exts = files.map((f) => f.split('.').pop()?.toLowerCase() ?? '')
  const kind = tool === 'doc-convert' ? 'document' : 'sheet'
  const fmt = format ?? (tool === 'doc-convert' ? 'pdf' : 'xlsx')
  const can = OFFICE_FORMATS[kind]!.includes(fmt)
  if (exts.some((e) => OFFICE_ONLY.includes(e))) return installed ? (can ? 'office' : null) : 'need'
  if (fmt === 'pdf' && installed && exts.every((e) => OFFICE_EXT.includes(e))) return 'office'
  return null
}

export const TOOLS: ToolDef[] = [
  { id: 'img-convert', group: 'image', label: 'Biçim dönüştür', desc: 'PNG, JPG, WebP, AVIF, TIFF, BMP, GIF ya da ICO olarak kaydet.', accepts: ['image'], mode: 'each' },
  { id: 'img-adjust', group: 'image', label: 'Fotoğrafı düzenle', desc: 'Parlaklık, kontrast, renk, sıcaklık, netlik ve hazır filtreler.', accepts: ['image'], mode: 'each' },
  { id: 'img-edit', group: 'image', label: 'İşaretle, kırp, gizle', desc: 'Düzenleyicide ok, metin, şekil ekle; kırp ya da bir yeri bulanıklaştır.', accepts: ['image'], mode: 'each' },
  { id: 'img-resize', group: 'image', label: 'Boyutlandır', desc: 'Yüzde, genişlik ya da yükseklikle küçült/büyüt.', accepts: ['image'], mode: 'each' },
  { id: 'img-compress', group: 'image', label: 'Sıkıştır', desc: 'Dosya boyutunu küçült, görünümü koru.', accepts: ['image'], mode: 'each' },
  { id: 'img-rotate', group: 'image', label: 'Döndür ve çevir', desc: '90° döndür, yatay ya da dikey çevir.', accepts: ['image'], mode: 'each' },
  { id: 'img-strip', group: 'image', label: 'Gizli bilgileri temizle', desc: 'Konum, kamera ve tarih bilgilerini (EXIF) sil.', accepts: ['image'], mode: 'each' },
  { id: 'img-frame', group: 'image', label: 'Çerçevele', desc: 'Ekran görüntüsünü renkli zemin, yuvarlak köşe ve gölgeyle sun.', accepts: ['image'], mode: 'each' },
  { id: 'img-collage', group: 'image', label: 'Kolaj', desc: 'Görselleri yan yana, alt alta ya da ızgara olarak birleştir.', accepts: ['image'], mode: 'all' },
  { id: 'img-to-pdf', group: 'image', label: 'Görsellerden PDF', desc: 'Seçilen görselleri sırayla tek bir PDF yap.', accepts: ['image'], mode: 'all' },
  { id: 'meta-edit', group: 'image', groups: ['image', 'pdf', 'media'], label: 'Bilgileri düzenle', desc: 'Başlık, yazar, telif, açıklama gibi bilgileri gör ve değiştir.', accepts: ['image', 'pdf', 'video', 'audio'], mode: 'each' },
  { id: 'img-qr', group: 'image', label: 'QR kodu oku', desc: 'Görseldeki QR kodun içeriğini bul ve kopyala.', accepts: ['image'], mode: 'each', renderer: true },
  { id: 'pdf-convert', group: 'pdf', label: 'Belgeye dönüştür', desc: 'Word (DOCX), PowerPoint (PPTX), Excel (XLSX), EPUB, Markdown, TXT ya da HTML yap.', accepts: ['pdf'], mode: 'each', renderer: true },
  { id: 'pdf-edit', group: 'pdf', label: 'Düzenle ve imzala', desc: 'Yazıyı değiştir; metin, imza, görsel ekle; formu doldur, vurgula, karart.', accepts: ['pdf'], mode: 'each' },
  { id: 'pdf-organize', group: 'pdf', label: 'Sayfaları düzenle', desc: 'Sayfaları sürükleyip sırala, döndür, çoğalt ya da sil.', accepts: ['pdf'], mode: 'each' },
  { id: 'pdf-merge', group: 'pdf', label: 'Birleştir', desc: 'PDF’leri listedeki sırayla tek dosya yap.', accepts: ['pdf'], mode: 'all' },
  { id: 'pdf-split', group: 'pdf', label: 'Böl', desc: 'Her sayfayı ayrı dosya yap ya da aralıklara böl.', accepts: ['pdf'], mode: 'each' },
  { id: 'pdf-pages', group: 'pdf', label: 'Sayfa seç / sil', desc: 'İstediğin sayfaları al ya da istemediklerini çıkar.', accepts: ['pdf'], mode: 'each' },
  { id: 'pdf-rotate', group: 'pdf', label: 'Döndür', desc: 'Sayfaları 90° döndür.', accepts: ['pdf'], mode: 'each' },
  { id: 'pdf-to-images', group: 'pdf', label: 'Görsellere dönüştür', desc: 'Her sayfayı PNG ya da JPG olarak kaydet.', accepts: ['pdf'], mode: 'each', renderer: true },
  { id: 'pdf-compress', group: 'pdf', label: 'Sıkıştır', desc: 'PDF’in boyutunu küçült.', accepts: ['pdf'], mode: 'each', renderer: true },
  { id: 'pdf-text', group: 'pdf', label: 'Metni çıkar', desc: 'PDF’teki yazıları düz metin (TXT) olarak kaydet.', accepts: ['pdf'], mode: 'each', renderer: true },
  { id: 'pdf-qr', group: 'pdf', label: 'QR kodlarını oku', desc: 'Sayfalardaki QR kodları bul ve kopyala.', accepts: ['pdf'], mode: 'each', renderer: true },
  { id: 'pdf-strip', group: 'pdf', label: 'Gizli bilgileri temizle', desc: 'Yazar, program ve tarih bilgilerini sil.', accepts: ['pdf'], mode: 'each' },
  { id: 'office-convert', group: 'document', groups: ['document', 'sheet'], label: 'Office ile dönüştür', desc: 'LibreOffice ile birebir: Word, Excel, PowerPoint ve OpenDocument dosyalarını PDF’e ya da başka Office biçimine çevir.', accepts: ['document', 'sheet', 'slides'], mode: 'each', office: true },
  { id: 'doc-convert', group: 'document', label: 'Dönüştür', desc: 'PDF, Word (DOCX), Markdown, TXT, HTML ya da EPUB yap.', accepts: ['document'], mode: 'each', renderer: true },
  { id: 'sheet-convert', group: 'sheet', label: 'Dönüştür', desc: 'Excel (XLSX), OpenDocument (ODS), CSV, TSV, PDF ya da HTML yap.', accepts: ['sheet'], mode: 'each', renderer: true },
  { id: 'sub-convert', group: 'document', label: 'Altyazı dönüştür', desc: 'SRT, VTT ya da düz metin (TXT) yap.', accepts: ['subtitle'], mode: 'each' },
  { id: 'media-convert', group: 'media', label: 'Dönüştür', desc: 'MP4, MOV, MKV, WebM, AVI, WMV, MP3, M4A, WAV, FLAC, AIFF, WMA ve diğerleri.', accepts: ['video', 'audio'], mode: 'each', ffmpeg: true },
  { id: 'media-compress', group: 'media', label: 'Sıkıştır', desc: 'Videonun boyutunu küçült.', accepts: ['video'], mode: 'each', ffmpeg: true },
  { id: 'media-trim', group: 'media', label: 'Kırp', desc: 'Başlangıç ve bitiş noktasını seç, aradaki kısmı al.', accepts: ['video', 'audio'], mode: 'each', ffmpeg: true },
  { id: 'media-audio', group: 'media', label: 'Sesini çıkar', desc: 'Videodaki sesi MP3, M4A ya da WAV olarak kaydet.', accepts: ['video'], mode: 'each', ffmpeg: true },
  { id: 'media-mute', group: 'media', label: 'Sesi kaldır', desc: 'Videoyu sessiz yap.', accepts: ['video'], mode: 'each', ffmpeg: true },
  { id: 'media-gif', group: 'media', label: 'GIF yap', desc: 'Videonun bir bölümünden hareketli GIF üret.', accepts: ['video'], mode: 'each', ffmpeg: true },
  { id: 'media-resize', group: 'media', label: 'Çözünürlüğü değiştir', desc: '480p, 720p ya da 1080p yap.', accepts: ['video'], mode: 'each', ffmpeg: true },
  { id: 'media-snapshot', group: 'media', label: 'Kare yakala', desc: 'Videonun istediğin anını PNG olarak kaydet.', accepts: ['video'], mode: 'each', ffmpeg: true },
  { id: 'media-loudnorm', group: 'media', label: 'Ses seviyesini dengele', desc: 'Çok kısık ya da çok yüksek sesi standart seviyeye getir.', accepts: ['video', 'audio'], mode: 'each', ffmpeg: true },
  { id: 'media-strip', group: 'media', label: 'Gizli bilgileri temizle', desc: 'Konum, cihaz ve tarih bilgilerini sil. Görüntü ve ses aynen kalır.', accepts: ['video', 'audio'], mode: 'each', ffmpeg: true },
  { id: 'zip-create', group: 'archive', label: 'Arşiv yap', desc: 'Seçilen dosyaları tek bir ZIP, TAR ya da TAR.GZ dosyasında topla.', accepts: ALL, mode: 'all' },
  { id: 'zip-extract', group: 'archive', label: 'Arşivi aç', desc: 'ZIP, TAR, GZ, RAR ya da 7Z dosyasını aynı adlı klasöre çıkar.', accepts: ['archive'], mode: 'each' },
]

export const GROUP_LABELS: Record<ToolGroup, string> = {
  image: 'Görsel',
  pdf: 'PDF',
  document: 'Belge',
  sheet: 'Tablo',
  media: 'Video ve ses',
  archive: 'Arşiv',
}

/** Araç seçenekleri: her araç yalnızca kendi alanlarını kullanır. */
export interface ToolOptions {
  format?: string
  quality?: number
  resizeMode?: 'percent' | 'width' | 'height'
  percent?: number
  width?: number
  height?: number
  rotate?: 0 | 90 | 180 | 270
  flip?: 'none' | 'h' | 'v'
  pageSize?: 'fit' | 'a4'
  margin?: number
  splitMode?: 'each' | 'ranges'
  ranges?: string
  pagesMode?: 'keep' | 'remove'
  pages?: string
  dpi?: number
  compressMode?: 'light' | 'strong'
  level?: 'light' | 'medium' | 'strong'
  maxHeight?: number
  start?: number
  end?: number
  fps?: number
  at?: number
  background?: string
  padding?: number
  radius?: number
  shadow?: boolean
  layout?: 'row' | 'column' | 'grid'
  gap?: number
  /** Fotoğraf düzenleme: -100…100 */
  brightness?: number
  contrast?: number
  saturation?: number
  warmth?: number
  sharpen?: number
  preset?: 'none' | 'bw' | 'sepia' | 'vivid' | 'fade'
  /** Bilgileri düzenle */
  meta?: Partial<Record<MetaField, string>>
  /** Sayfaları düzenle: yeni sırayla sayfa numarası (0 tabanlı) ve döndürme */
  pageOps?: { page: number; rotate: number }[]
  /** Belgeden PDF/DOCX: sayfa görünümünü koru (sayfaları görsel olarak koy) */
  layoutMode?: 'text' | 'pages'
}

export type MetaField = 'title' | 'author' | 'subject' | 'keywords' | 'comment' | 'copyright' | 'album'

export const META_FIELDS: Record<'image' | 'pdf' | 'video' | 'audio', MetaField[]> = {
  image: ['title', 'author', 'copyright', 'comment'],
  pdf: ['title', 'author', 'subject', 'keywords'],
  video: ['title', 'author', 'comment', 'copyright'],
  audio: ['title', 'author', 'album', 'comment'],
}

export const META_LABELS: Record<MetaField, string> = {
  title: 'Başlık',
  author: 'Yazar / sanatçı',
  subject: 'Konu',
  keywords: 'Anahtar kelimeler',
  comment: 'Açıklama',
  copyright: 'Telif',
  album: 'Albüm',
}

export interface ToolJob {
  /** Arayüzün verdiği iş numarası (ilerleme olayları bununla eşleşir) */
  id?: string
  tool: ToolId
  files: string[]
  options: ToolOptions
}

export interface ToolResultText {
  file: string
  text: string | null
}

export interface ToolProgress {
  jobId: string
  /** 0–1 */
  progress: number
  file?: string
  status: 'running' | 'done' | 'error' | 'cancelled'
  outputs?: string[]
  texts?: ToolResultText[]
  notes?: string[]
  bytesIn?: number
  bytesOut?: number
  error?: string
}

export interface FfmpegStatus {
  installed: boolean
  version?: string
  /** İndirme sürüyorsa 0–1 */
  downloading?: number
  error?: string
}

/** "1-3, 5, 8-10" → [[1,3],[5,5],[8,10]] (1 tabanlı). Geçersizse null. */
export function parseRanges(text: string, pageCount: number): [number, number][] | null {
  const parts = text
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (!parts.length) return null
  const out: [number, number][] = []
  for (const p of parts) {
    const m = p.match(/^(\d+)\s*(?:-\s*(\d+)?)?$/)
    if (!m) return null
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : p.includes('-') ? pageCount : a
    if (a < 1 || b < a || b > pageCount) return null
    out.push([a, b])
  }
  return out
}

export function toolsFor(kinds: FileKind[]): ToolDef[] {
  if (!kinds.length) return []
  return TOOLS.filter((t) => kinds.every((k) => t.accepts.includes(k)))
}

/** Çerçeve zeminleri */
export const FRAME_BACKGROUNDS: { id: string; label: string; css: string; stops: string[] }[] = [
  { id: 'deniz', label: 'Deniz', css: 'linear-gradient(135deg,#05563b,#14a873)', stops: ['#05563b', '#14a873'] },
  { id: 'lapis', label: 'Lapis', css: 'linear-gradient(135deg,#1d2b7a,#4057d6)', stops: ['#1d2b7a', '#4057d6'] },
  { id: 'altin', label: 'Altın', css: 'linear-gradient(135deg,#f6c453,#e0812f)', stops: ['#f6c453', '#e0812f'] },
  { id: 'nane', label: 'Nane', css: 'linear-gradient(135deg,#7be0b6,#2a9d8f)', stops: ['#7be0b6', '#2a9d8f'] },
  { id: 'gunbatimi', label: 'Gün batımı', css: 'linear-gradient(135deg,#ff8a6b,#a43c8c)', stops: ['#ff8a6b', '#a43c8c'] },
  { id: 'kagit', label: 'Kâğıt', css: '#efe9dc', stops: ['#efe9dc'] },
  { id: 'gece', label: 'Gece', css: '#14161f', stops: ['#14161f'] },
  { id: 'seffaf', label: 'Şeffaf', css: 'repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/14px 14px', stops: [] },
]
