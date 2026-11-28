// Sürükle-bırak çarkları: Gezgin'den dosya sürüklerken bir değiştirici tuşa basılı tutunca
// imlecin altında açılan dairesel menüler. Hangi dilimlerin görüneceği sürüklenen dosyaların
// türüne göre belirlenir (sürükleme sırasında yalnızca MIME türleri bilinir).
import type { FileKind, ToolId, ToolOptions } from './tools'

export type WheelKind = 'convert' | 'tools' | 'files'
export type WheelModifier = 'shift' | 'ctrl' | 'alt' | 'off'

export type FileOp = 'hang' | 'float' | 'copyPath' | 'copyFiles' | 'copyTo' | 'moveTo' | 'terminal' | 'share'

export type WheelRun =
  | { type: 'tool'; tool: ToolId; options: ToolOptions }
  | { type: 'file'; op: FileOp }
  /** Ayar isteyen araçlar: Araçlar sayfasında o araç seçili açılır */
  | { type: 'open'; tool: ToolId }
  /** Düzenleyicide aç: görseller belirli bir araçla, PDF'ler PDF düzenleyicide */
  | { type: 'edit'; tool: 'pen' | 'crop' | 'pixelate' | 'arrow' }

export type WheelIcon =
  | 'arrow'
  | 'compress'
  | 'resize'
  | 'clean'
  | 'frame'
  | 'qr'
  | 'collage'
  | 'rotate'
  | 'merge'
  | 'split'
  | 'text'
  | 'audio'
  | 'mute'
  | 'gif'
  | 'camera'
  | 'level'
  | 'zip'
  | 'unzip'
  | 'line'
  | 'float'
  | 'path'
  | 'copy'
  | 'copyTo'
  | 'move'
  | 'terminal'
  | 'pdf'
  | 'doc'
  | 'sheet'
  | 'slides'
  | 'info'
  | 'adjust'
  | 'pen'
  | 'crop'
  | 'redact'
  | 'pages'
  | 'trim'
  | 'share'

export interface WheelAction {
  id: string
  label: string
  /** Kısa açıklama (dilimin altında) */
  sub?: string
  icon: WheelIcon
  run: WheelRun
  /** En az kaç dosya gerekiyor */
  min?: number
}

export const WHEEL_TITLES: Record<WheelKind, string> = {
  convert: 'Dönüştür',
  tools: 'Araçlar',
  files: 'Dosya',
}

export const MODIFIER_LABELS: Record<Exclude<WheelModifier, 'off'>, string> = {
  shift: 'Shift',
  ctrl: 'Ctrl',
  alt: 'Alt',
}

const MIME_KIND: Record<string, FileKind> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'document',
  'text/markdown': 'document',
  'text/x-markdown': 'document',
  'text/plain': 'document',
  'text/html': 'document',
  'application/epub+zip': 'document',
  'application/rtf': 'document',
  'text/rtf': 'document',
  'application/msword': 'document',
  'application/vnd.oasis.opendocument.text': 'document',
  'application/vnd.ms-excel': 'sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'slides',
  'application/vnd.openxmlformats-officedocument.presentationml.slideshow': 'slides',
  'application/vnd.ms-powerpoint': 'slides',
  'application/vnd.oasis.opendocument.presentation': 'slides',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'sheet',
  'application/vnd.oasis.opendocument.spreadsheet': 'sheet',
  'text/csv': 'sheet',
  'text/tab-separated-values': 'sheet',
  'text/vtt': 'subtitle',
  'application/x-subrip': 'subtitle',
  'application/zip': 'archive',
  'application/x-zip-compressed': 'archive',
  'application/x-tar': 'archive',
  'application/gzip': 'archive',
  'application/x-gzip': 'archive',
  'application/x-compressed': 'archive',
  'application/vnd.rar': 'archive',
  'application/x-rar-compressed': 'archive',
  'application/x-7z-compressed': 'archive',
}

/** MIME türünden tahmini uzantı (aynı biçime dönüştürme dilimini gizlemek için) */
const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
  'video/avi': 'avi',
  'video/x-ms-wmv': 'wmv',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/aiff': 'aiff',
  'audio/x-aiff': 'aiff',
  'audio/x-ms-wma': 'wma',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/markdown': 'md',
  'text/plain': 'txt',
  'text/html': 'html',
  'application/epub+zip': 'epub',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'text/csv': 'csv',
  'text/tab-separated-values': 'tsv',
  'text/vtt': 'vtt',
  'application/x-subrip': 'srt',
}

/** Sürükleme sırasında görülen MIME türünden dosya türü */
export function kindFromMime(type: string): FileKind {
  const t = type.toLowerCase()
  if (MIME_KIND[t]) return MIME_KIND[t]
  if (t.startsWith('image/')) return t === 'image/heic' || t === 'image/heif' || t === 'image/x-icon' || t === 'image/bmp' ? 'other' : 'image'
  if (t.startsWith('video/')) return 'video'
  if (t.startsWith('audio/')) return 'audio'
  return 'other'
}

export const extFromMime = (type: string) => MIME_EXT[type.toLowerCase()] ?? ''

const tool = (t: ToolId, options: ToolOptions = {}): WheelRun => ({ type: 'tool', tool: t, options })

const fmt = (id: string, label: string, sub: string, run: WheelRun, icon: WheelIcon = 'arrow'): WheelAction => ({ id, label, sub, icon, run })
const doc = (f: string, label: string, sub: string, icon: WheelIcon = 'doc') => fmt(f, label, sub, tool('pdf-convert', { format: f }), icon)
const docIn = (f: string, label: string, sub: string, icon: WheelIcon = 'doc') => fmt(f, label, sub, tool('doc-convert', { format: f }), icon)
const media = (f: string, label: string, sub: string) => fmt(f, label, sub, tool('media-convert', { format: f }))
const sheet = (f: string, label: string, sub: string) => fmt(f, label, sub, tool('sheet-convert', { format: f }), 'sheet')

const CONVERT: Partial<Record<FileKind, WheelAction[]>> = {
  image: [
    fmt('png', 'PNG', 'kayıpsız', tool('img-convert', { format: 'png' })),
    fmt('jpg', 'JPG', 'her yerde açılır', tool('img-convert', { format: 'jpg', quality: 88 })),
    fmt('webp', 'WebP', 'web için küçük', tool('img-convert', { format: 'webp', quality: 85 })),
    fmt('avif', 'AVIF', 'en küçük', tool('img-convert', { format: 'avif', quality: 80 })),
    fmt('tiff', 'TIFF', 'baskı', tool('img-convert', { format: 'tiff' })),
    fmt('bmp', 'BMP', 'eski programlar', tool('img-convert', { format: 'bmp' })),
    fmt('gif', 'GIF', 'eski uyumluluk', tool('img-convert', { format: 'gif' })),
    fmt('ico', 'ICO', 'Windows simgesi', tool('img-convert', { format: 'ico' })),
    fmt('pdf', 'PDF', 'hepsi tek dosya', tool('img-to-pdf', { pageSize: 'a4', margin: 24 }), 'pdf'),
  ],
  pdf: [
    doc('docx', 'DOCX', 'Word'),
    doc('pptx', 'PPTX', 'PowerPoint', 'slides'),
    doc('xlsx', 'XLSX', 'Excel tabloları', 'sheet'),
    doc('epub', 'EPUB', 'e-kitap'),
    doc('md', 'MD', 'Markdown'),
    doc('txt', 'TXT', 'yalnızca metin', 'text'),
    fmt('png', 'PNG', 'her sayfa ayrı', tool('pdf-to-images', { format: 'png', dpi: 150 })),
    fmt('jpg', 'JPG', 'her sayfa ayrı', tool('pdf-to-images', { format: 'jpg', dpi: 150 })),
  ],
  document: [
    docIn('pdf', 'PDF', 'yazdırılabilir', 'pdf'),
    docIn('docx', 'DOCX', 'Word'),
    docIn('md', 'MD', 'Markdown'),
    docIn('txt', 'TXT', 'yalnızca metin', 'text'),
    docIn('html', 'HTML', 'web sayfası'),
    docIn('epub', 'EPUB', 'e-kitap'),
  ],
  sheet: [
    sheet('xlsx', 'XLSX', 'Excel'),
    sheet('ods', 'ODS', 'LibreOffice'),
    sheet('csv', 'CSV', 'virgülle ayrılmış'),
    sheet('tsv', 'TSV', 'sekmeyle ayrılmış'),
    fmt('pdf', 'PDF', 'yazdırılabilir', tool('sheet-convert', { format: 'pdf' }), 'pdf'),
    sheet('html', 'HTML', 'web tablosu'),
  ],
  slides: [
    fmt('pdf', 'PDF', 'LibreOffice ile', tool('office-convert', { format: 'pdf' }), 'pdf'),
    fmt('pptx', 'PPTX', 'PowerPoint', tool('office-convert', { format: 'pptx' }), 'slides'),
    fmt('odp', 'ODP', 'LibreOffice', tool('office-convert', { format: 'odp' }), 'slides'),
  ],
  subtitle: [
    fmt('srt', 'SRT', 'çoğu oynatıcı', tool('sub-convert', { format: 'srt' })),
    fmt('vtt', 'VTT', 'web videoları', tool('sub-convert', { format: 'vtt' })),
    fmt('txt', 'TXT', 'yalnızca metin', tool('sub-convert', { format: 'txt' }), 'text'),
  ],
  video: [
    media('mp4', 'MP4', 'her yerde oynar'),
    media('mov', 'MOV', 'Apple'),
    media('mkv', 'MKV', 'çok kanallı'),
    media('webm', 'WebM', 'web için'),
    media('avi', 'AVI', 'eski oynatıcılar'),
    media('wmv', 'WMV', 'Windows'),
    fmt('gif', 'GIF', 'ilk 10 sn', tool('media-gif', { start: 0, end: 10, fps: 12, width: 480 }), 'gif'),
    media('mp3', 'MP3', 'yalnızca ses'),
    media('m4a', 'M4A', 'yalnızca ses'),
  ],
  audio: [
    media('mp3', 'MP3', 'her yerde çalar'),
    media('m4a', 'M4A', 'Apple, küçük'),
    media('wav', 'WAV', 'sıkıştırmasız'),
    media('flac', 'FLAC', 'kayıpsız'),
    media('ogg', 'OGG', 'açık biçim'),
    media('opus', 'Opus', 'en küçük'),
    media('aiff', 'AIFF', 'Apple, kayıpsız'),
    media('wma', 'WMA', 'Windows'),
  ],
}

const open = (t: ToolId): WheelRun => ({ type: 'open', tool: t })
const edit = (t: 'pen' | 'crop' | 'pixelate'): WheelRun => ({ type: 'edit', tool: t })

const TOOLS: Partial<Record<FileKind, WheelAction[]>> = {
  image: [
    { id: 'compress', label: 'Sıkıştır', sub: 'görünüm aynı', icon: 'compress', run: tool('img-compress', { level: 'medium' }) },
    { id: 'meta', label: 'Bilgiler', sub: 'gör, değiştir', icon: 'info', run: open('meta-edit') },
    { id: 'adjust', label: 'Düzenle', sub: 'ışık, renk', icon: 'adjust', run: open('img-adjust') },
    { id: 'annotate', label: 'İşaretle', sub: 'ok, metin, şekil', icon: 'pen', run: edit('pen') },
    { id: 'frame', label: 'Zemin ekle', sub: 'renkli çerçeve', icon: 'frame', run: open('img-frame') },
    { id: 'crop', label: 'Kırp', sub: 'alan seç', icon: 'crop', run: edit('crop') },
    { id: 'redact', label: 'Gizle', sub: 'bulanıklaştır', icon: 'redact', run: edit('pixelate') },
    { id: 'qr', label: 'QR oku', sub: 'kopyalar', icon: 'qr', run: tool('img-qr') },
    { id: 'half', label: 'Küçült', sub: '%50', icon: 'resize', run: tool('img-resize', { resizeMode: 'percent', percent: 50 }) },
    { id: 'collage', label: 'Kolaj', sub: 'ızgara', icon: 'collage', run: tool('img-collage', { layout: 'grid', gap: 2, background: 'kagit' }), min: 2 },
  ],
  pdf: [
    { id: 'edit', label: 'Düzenle', sub: 'yazı, imza, form', icon: 'pen', run: { type: 'edit', tool: 'pen' } },
    { id: 'compress', label: 'Sıkıştır', sub: 'kayıpsız', icon: 'compress', run: tool('pdf-compress', { compressMode: 'light' }) },
    { id: 'meta', label: 'Bilgiler', sub: 'başlık, yazar', icon: 'info', run: open('meta-edit') },
    { id: 'organize', label: 'Sayfaları düzenle', sub: 'sırala, sil', icon: 'pages', run: open('pdf-organize') },
    { id: 'split', label: 'Böl', sub: 'her sayfa ayrı', icon: 'split', run: tool('pdf-split', { splitMode: 'each' }) },
    { id: 'merge', label: 'Birleştir', sub: 'tek PDF', icon: 'merge', run: tool('pdf-merge'), min: 2 },
    { id: 'qr', label: 'QR oku', sub: 'sayfalarda ara', icon: 'qr', run: tool('pdf-qr') },
    { id: 'rotate', label: 'Döndür', sub: '90° sağa', icon: 'rotate', run: tool('pdf-rotate', { rotate: 90 }) },
    { id: 'clean', label: 'Bilgileri sil', sub: 'yazar, tarih', icon: 'clean', run: tool('pdf-strip') },
  ],
  video: [
    { id: 'compress', label: 'Sıkıştır', sub: 'dengeli', icon: 'compress', run: tool('media-compress', { level: 'medium', maxHeight: 0 }) },
    { id: 'trim', label: 'Kırp', sub: 'başı, sonu', icon: 'trim', run: open('media-trim') },
    { id: 'meta', label: 'Bilgiler', sub: 'başlık, açıklama', icon: 'info', run: open('meta-edit') },
    { id: '720', label: '720p', sub: 'çözünürlük', icon: 'resize', run: tool('media-resize', { maxHeight: 720 }) },
    { id: 'audio', label: 'Sesini al', sub: 'MP3', icon: 'audio', run: tool('media-audio', { format: 'mp3' }) },
    { id: 'mute', label: 'Sessiz yap', sub: 'sesi kaldır', icon: 'mute', run: tool('media-mute') },
    { id: 'snap', label: 'Kare yakala', sub: 'PNG', icon: 'camera', run: open('media-snapshot') },
    { id: 'clean', label: 'Bilgileri sil', sub: 'konum, cihaz', icon: 'clean', run: tool('media-strip') },
  ],
  audio: [
    { id: 'trim', label: 'Kırp', sub: 'başı, sonu', icon: 'trim', run: open('media-trim') },
    { id: 'level', label: 'Sesi dengele', sub: 'standart seviye', icon: 'level', run: tool('media-loudnorm') },
    { id: 'meta', label: 'Bilgiler', sub: 'sanatçı, albüm', icon: 'info', run: open('meta-edit') },
    { id: 'clean', label: 'Bilgileri sil', sub: 'etiketler', icon: 'clean', run: tool('media-strip') },
  ],
  archive: [{ id: 'unzip', label: 'Arşivi aç', sub: 'klasöre çıkar', icon: 'unzip', run: tool('zip-extract') }],
}

const FILES: WheelAction[] = [
  { id: 'share', label: 'Paylaş', sub: 'Windows paylaşımı', icon: 'share', run: { type: 'file', op: 'share' } },
  { id: 'hang', label: 'İpe as', sub: 'pano ipine', icon: 'line', run: { type: 'file', op: 'hang' } },
  { id: 'float', label: 'Yüzen pencere', sub: 'hep üstte', icon: 'float', run: { type: 'file', op: 'float' } },
  { id: 'copyPath', label: 'Yolu kopyala', sub: 'metin olarak', icon: 'path', run: { type: 'file', op: 'copyPath' } },
  { id: 'copyFiles', label: 'Panoya al', sub: 'yapıştırmak için', icon: 'copy', run: { type: 'file', op: 'copyFiles' } },
  { id: 'copyTo', label: 'Kopyala…', sub: 'klasör seç', icon: 'copyTo', run: { type: 'file', op: 'copyTo' } },
  { id: 'moveTo', label: 'Taşı…', sub: 'klasör seç', icon: 'move', run: { type: 'file', op: 'moveTo' } },
  { id: 'zip', label: 'ZIP yap', sub: 'tek arşiv', icon: 'zip', run: tool('zip-create', { format: 'zip' }) },
  { id: 'terminal', label: 'Terminal', sub: 'bu klasörde', icon: 'terminal', run: { type: 'file', op: 'terminal' } },
]

/**
 * Çarkta görünecek dilimler. Karışık türlerde ilk türün dilimleri gösterilir;
 * bırakınca araç yalnızca uygun dosyalara uygulanır.
 */
export function wheelActions(kind: WheelKind, kinds: FileKind[], count: number, selfExt = ''): WheelAction[] {
  if (kind === 'files') {
    const visual = kinds.some((k) => k === 'image' || k === 'video')
    return FILES.filter((a) => {
      if (a.id === 'hang' || a.id === 'float') return visual || !kinds.length
      return true
    })
  }
  const table = kind === 'convert' ? CONVERT : TOOLS
  const first = kinds.find((k) => table[k]) ?? null
  const list = first ? (table[first] ?? []) : []
  return list
    .filter((a) => (a.min ?? 1) <= Math.max(count, 1))
    .filter((a) => !(kind === 'convert' && selfExt && (a.id === selfExt || (selfExt === 'jpeg' && a.id === 'jpg'))))
    .slice(0, 10)
}

/** Dosya türlerinin kısa özeti: "3 görsel", "1 PDF ve 2 video" */
export function describeKinds(kinds: FileKind[]): string {
  const names: Record<FileKind, string> = {
    image: 'görsel',
    pdf: 'PDF',
    video: 'video',
    audio: 'ses',
    document: 'belge',
    sheet: 'tablo',
    slides: 'sunum',
    subtitle: 'altyazı',
    archive: 'arşiv',
    other: 'dosya',
  }
  const counts = new Map<FileKind, number>()
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1)
  const parts = [...counts].map(([k, n]) => `${n} ${names[k]}`)
  return parts.length > 2 ? `${kinds.length} dosya` : parts.join(' ve ')
}
