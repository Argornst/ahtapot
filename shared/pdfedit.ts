// PDF düzenleyici: arayüz ile ana süreç arasında paylaşılan türler.
//
// Koordinatlar "sayfa görünüm alanı" birimindedir: PDF puanı (1/72 inç), sol üst köşe başlangıç,
// y aşağı doğru artar; sayfanın kendi /Rotate değeri uygulanmış hâli (ekranda görüldüğü gibi).
// Ana süreç bunları arayüzün gönderdiği matrisle PDF'in kendi koordinatlarına çevirir.

export type FontFamily = 'arial' | 'times' | 'calibri' | 'segoe' | 'georgia' | 'verdana' | 'tahoma' | 'courier'

export const FONT_FAMILIES: { id: FontFamily; label: string; css: string }[] = [
  { id: 'arial', label: 'Arial', css: 'Arial, "Liberation Sans", Helvetica, sans-serif' },
  { id: 'calibri', label: 'Calibri', css: 'Calibri, Carlito, Arial, sans-serif' },
  { id: 'segoe', label: 'Segoe UI', css: '"Segoe UI", Arial, sans-serif' },
  { id: 'verdana', label: 'Verdana', css: 'Verdana, "DejaVu Sans", sans-serif' },
  { id: 'tahoma', label: 'Tahoma', css: 'Tahoma, "DejaVu Sans", sans-serif' },
  { id: 'times', label: 'Times New Roman', css: '"Times New Roman", "Liberation Serif", Times, serif' },
  { id: 'georgia', label: 'Georgia', css: 'Georgia, "DejaVu Serif", serif' },
  { id: 'courier', label: 'Courier New', css: '"Courier New", "Liberation Mono", monospace' },
]

export interface TextStyle {
  family: FontFamily
  /** Yazı boyutu, puan */
  size: number
  bold: boolean
  italic: boolean
  /** #rrggbb */
  color: string
}

/** Kaydederken sayfaya çizilecek yalın çizim komutları */
export type DrawOp =
  | { k: 'text'; x: number; baseline: number; text: string; style: TextStyle }
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; width?: number; opacity?: number; multiply?: boolean }
  | { k: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill?: string; stroke?: string; width?: number; opacity?: number }
  /** SVG yolu (görünüm alanında, y aşağı) */
  | { k: 'path'; d: string; stroke?: string; fill?: string; width: number; opacity?: number }
  | { k: 'image'; x: number; y: number; w: number; h: number; data: Uint8Array; mime: 'png' | 'jpg' }

export interface EraseBox {
  x: number
  y: number
  w: number
  h: number
  /** Satırdaki (boşluksuz) harf sayısı: silinen azsa kutu zemin rengiyle örtülür */
  chars: number
  /** Örtü rengi (satırın zemini) */
  bg: string
}

export interface SavePage {
  /** Asıl belgedeki sayfa sırası (0'dan); boş sayfa için null */
  src: number | null
  /** Kullanıcının eklediği döndürme */
  rotate: 0 | 90 | 180 | 270
  /** Görünüm alanının boyutu (puan) */
  w: number
  h: number
  /** Görünüm alanından (y yukarı) PDF koordinatına matris; boş sayfada null */
  matrix: number[] | null
  ops: DrawOp[]
  /** "Metni düzenle" ile değiştirilen satırlar: asıl harfler içerik akışından silinir */
  erase?: EraseBox[]
  /** Sayfada karartma var: kayıttan sonra sayfa görüntüye çevrilip metni silinecek */
  redact: boolean
}

export type FieldValue = string | boolean

export interface PdfSaveRequest {
  /** save: son kaydedilen yere (ilk seferde "(düzenlendi)" kopyası), overwrite: asıl dosya, as: farklı kaydet */
  mode: 'save' | 'overwrite' | 'as'
  pages: SavePage[]
  /** Değişen form alanları (tam ad → değer) */
  form: Record<string, FieldValue>
  /** Form alanlarını düzleştir (artık değiştirilemez) */
  flatten: boolean
}

export interface PdfSaveResult {
  ok: boolean
  message?: string
  path?: string
  notes?: string[]
  /** Karartılan sayfalar görüntüye çevrilmeli: arayüz bu baytlardan sayfaları çizip pdfEditRaster ile geri gönderir */
  raster?: { bytes: Uint8Array; pages: number[] }
}

export interface PdfRasterPage {
  index: number
  png: Uint8Array
  /** Sayfanın görünen boyutu (puan) */
  w: number
  h: number
}

export interface PdfEditLoad {
  name: string
  path: string
  bytes: Uint8Array
  /** Her sayfada kullanılan yazı tipi adları (alt küme öneki atılmış): metin eşleştirmede ipucu */
  fonts: string[][]
  /** Kaydedilen son dosya (bu oturumda) */
  savedPath?: string
  error?: string
}

export interface SavedSignature {
  id: string
  url: string
}

// --- matris yardımcıları (PDF düzeni: [a b c d e f], x' = a·x + c·y + e, y' = b·x + d·y + f) ---

/** Önce b, sonra a uygulanır */
export function composeMatrix(a: number[], b: number[]): number[] {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ]
}

export function invertMatrix(m: number[]): number[] {
  const det = m[0] * m[3] - m[1] * m[2]
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]
}

/**
 * pdf.js görünüm dönüşümünden (ölçek 1; PDF → görünüm, y aşağı) kayıt matrisini üretir:
 * görünüm alanı (y yukarı, yükseklik H) → PDF kullanıcı alanı.
 */
export function viewToPdfMatrix(viewportTransform: number[], H: number): number[] {
  return composeMatrix(invertMatrix(viewportTransform), [1, 0, 0, -1, 0, H])
}
