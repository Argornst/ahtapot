import type { ComponentId, ComponentStatus } from './components'
import type { PdfEditLoad, PdfRasterPage, PdfSaveRequest, PdfSaveResult, SavedSignature } from './pdfedit'
import type { FfmpegStatus, FileKind, ToolJob, ToolProgress } from './tools'
import type { WheelKind, WheelModifier, FileOp } from './wheel'
// Ana süreç ile arayüz arasında paylaşılan tipler.

export type ItemKind = 'image' | 'video' | 'text' | 'link'

/** Arayüze gönderilen, ipte asılı bir öğe. */
export interface LineItem {
  id: string
  kind: ItemKind
  createdAt: number
  /** Metin ya da bağlantı içeriği (görüntüleme için kısaltılmış olabilir). */
  text?: string
  /** Metin arayüze gönderilirken kısaltıldı mı? */
  truncated?: boolean
  /** Küçük resim adresi (mandal://thumb/...). */
  thumbUrl?: string
  /** Video oynatma adresi (mandal://file/...). */
  fileUrl?: string
  width?: number
  height?: number
  /** Klasörden gelen dosyaların adı. */
  name?: string
  /** Ekran görüntüsünden okunan yazı (arama için). */
  ocrText?: string
  pinned?: boolean
  collection?: string
}

export interface AfterCapture {
  /** Panoya kopyala */
  copy: boolean
  /** Ekran görüntüsü klasörüne kaydet */
  save: boolean
  /** İpe as */
  hang: boolean
  /** Önce düzenleyiciyi aç (diğerleri "Bitti" deyince yapılır) */
  edit: boolean
}

export type AutoClean = 'never' | '1d' | '7d' | '30d'

export type TriggerMode = 'fast' | 'normal' | 'slow' | 'shortcut'
export type ItemSize = 'small' | 'medium' | 'large'

export interface Settings {
  captureImages: boolean
  captureText: boolean
  captureLinks: boolean
  watchScreenshots: boolean
  watchRecordings: boolean
  extraFolders: string[]
  trigger: TriggerMode
  maxItems: number
  itemSize: ItemSize
  zoomOnHover: boolean
  sounds: boolean
  ocr: boolean
  /** İpi gösterme/gizleme kısayolu. Boş = kapalı. */
  shortcut: string
  /** Uygulamanın kendi ekran görüntüsü kısayolu. Boş = kapalı. */
  captureShortcut: string
  /** Yeni sürümleri kendiliğinden indir */
  autoUpdate: boolean
  /** Görünüm: sistem, açık ya da koyu */
  theme: 'system' | 'light' | 'dark'
  /** Bir araç bitince çıktıyı Gezgin'de göster */
  toolsRevealAfter: boolean
  /** Ana sayfadaki "eksik bileşenler" kartı gizlendi */
  setupHidden: boolean
  /** Çark boyutu (0.8–1.3) */
  wheelScale: number
  /** Bu uygulamalar öndeyken çarklar açılmaz (virgülle ayrılmış .exe adları) */
  wheelExclude: string
  /** Çarktaki tek tıkla işlemler için varsayılanlar */
  formatDefaults: FormatDefaults
  /** Dosya sürüklerken basılı tutulunca açılan çarklar */
  dragWheels: { convert: WheelModifier; tools: WheelModifier; files: WheelModifier }
  /** Yeni görsel/kayıt asılınca ip kısaca insin mi? */
  peekOnImage: boolean
  /** Uygulamanın kendi ekran görüntüsünden sonra yapılacaklar. */
  afterCapture: AfterCapture
  /** Ekran görüntülerinin kaydedileceği klasör. Boş = Belgeler\Ahtapot\Ekran Görüntüleri */
  captureFolder: string
  /** Eski öğeler kendiliğinden toplansın mı? (Sabitlenenler ve koleksiyondakiler hariç) */
  autoClean: AutoClean
  /** Dosya araçlarının çıktıları: orijinalin yanına mı, seçilen klasöre mi? */
  toolsOutput: 'beside' | 'folder'
  toolsOutputFolder: string
  paused: boolean
  firstRunDone: boolean
}

/** İp penceresinin boyutu: tek ip, alt alta üç ip, ya da önizleme/palet için uzun. */
export type LineLayout = 'normal' | 'stack' | 'tall'

/** İpin nasıl açıldığı: üst kenarda bekleyerek mi, kısayolla mı, tanıtım için mi. */
export type ShowMode = 'hover' | 'shortcut' | 'search' | 'peek'

/** Ana pencerenin gösterdiği uygulama bilgileri. */
export interface AppInfo {
  name: string
  version: string
  captureFolder: string
  captureFolderIsDefault: boolean
  /** Araç çıktılarının toplandığı klasör ("Tek bir klasöre" seçiliyse) */
  toolsFolder: string
  /** Lisans metinlerinin bulunduğu klasör */
  licensesFolder: string
  dataFolder: string
  screenshotsFolder: string
  recordingsFolder: string
  nativeAvailable: boolean
  loginItem: boolean
  portable: boolean
  canRestore: boolean
  shortcuts: ShortcutState
}

export interface UiState {
  items: LineItem[]
  settings: Settings
  info: AppInfo
  /** Kullanıcının oluşturduğu koleksiyonlar (ad sırasıyla) */
  collections: string[]
}

export type EditorTool = 'select' | 'rect' | 'ellipse' | 'arrow' | 'line' | 'pen' | 'marker' | 'text' | 'step' | 'pixelate' | 'crop'

export type AppPage = 'home' | 'line' | 'tools' | 'history' | 'shortcuts' | 'settings' | 'capture' | 'general'

export type SettingsSection = 'general' | 'capture' | 'line' | 'tools' | 'components' | 'folders' | 'updates' | 'about'

export interface HistoryEntry {
  id: string
  time: number
  tool: string
  /** Kısa açıklama: "Biçim dönüştür · JPG" */
  label: string
  source: 'tools' | 'wheel'
  inputs: string[]
  outputs: string[]
  /** Çıktıların hiçbiri artık yerinde değil */
  missing?: boolean
}

export interface FormatDefaults {
  /** JPG, WebP ve AVIF kalitesi (40–100) */
  imageQuality: number
  /** Video sıkıştırma seviyesi */
  videoLevel: 'light' | 'medium' | 'strong'
  /** PDF'ten Word: düzenlenebilir metin ya da sayfa görünümü */
  pdfToDocx: 'text' | 'pages'
}

/** Ana pencereden tetiklenen işlemler. */
export type AppAction =
  | { type: 'capture' }
  | { type: 'showLine' }
  | { type: 'openCaptureFolder' }
  | { type: 'chooseCaptureFolder' }
  | { type: 'resetCaptureFolder' }
  | { type: 'openDataFolder' }
  | { type: 'openPath'; path: string }
  | { type: 'addWatchFolder' }
  | { type: 'removeWatchFolder'; path: string }
  | { type: 'setLoginItem'; on: boolean }
  | { type: 'restore' }
  | { type: 'clearAll' }
  | { type: 'quit' }

export type ShortcutKind = 'line' | 'capture'

export interface ShortcutState {
  line: string
  capture: string
  lineOk: boolean
  captureOk: boolean
}

export interface CaptureRect {
  x: number
  y: number
  width: number
  height: number
}

export interface CaptureWindow extends CaptureRect {
  title: string
}

export type EditorAction = 'copy' | 'save' | 'saveAs' | 'done'

export interface EditorSource {
  url: string
  /** item: ipteki bir öğe düzenleniyor; capture: yeni alınan ekran görüntüsü */
  kind: 'item' | 'capture'
  /** Düzenleyici hangi araçla açılsın (C = kırp, M = işaretle) */
  tool?: EditorTool
  name: string
  width: number
  height: number
}

export interface MandalApi {
  getState(): Promise<UiState>
  onState(cb: (state: UiState) => void): () => void
  onShow(cb: (mode: ShowMode) => void): () => void
  onHide(cb: () => void): () => void
  onItemAdded(cb: (id: string) => void): () => void
  copy(id: string): Promise<boolean>
  open(id: string): void
  edit(id: string, tool?: EditorTool): void
  remove(id: string): void
  copyMany(ids: string[]): Promise<boolean>
  /** Kopyala, ipi kapat ve önceki uygulamaya yapıştır (Ctrl+Enter) */
  pasteItems(ids: string[]): void
  /** pinned null: tersine çevir */
  pinItems(ids: string[], pinned: boolean | null): void
  removeItems(ids: string[]): void
  restoreItems(): void
  setCollection(ids: string[], name: string | null): void
  renameCollection(from: string, to: string | null): void
  exportItems(ids: string[]): void
  updateText(id: string, text: string): Promise<boolean>
  setLineLayout(layout: LineLayout): void
  openApp(page?: AppPage): void
  startDrag(id: string): void
  contextMenu(id: string): void
  setIgnoreMouse(ignore: boolean): void
  requestFocus(): void
  setSticky(sticky: boolean): void
  hide(): void
  /** Uygulamanın kendi ekran görüntüsü aracını başlatır. */
  capture(): void

  // Ekran görüntüsü penceresi
  captureReady(): void
  /** Dondurulan ekrandaki pencereler (pencere içi CSS pikseli, üstteki önce). */
  getCaptureWindows(): Promise<CaptureWindow[]>
  captureDone(rect: CaptureRect | null): void
  captureCancel(): void

  // Kısayol penceresi
  getShortcuts(): Promise<ShortcutState>
  setShortcut(kind: ShortcutKind, accel: string): Promise<{ ok: boolean; error?: string }>
  setRecording(on: boolean): void
  closeWindow(): void

  // Ana pencere
  updateSettings(patch: Partial<Settings>): void
  appAction(action: AppAction): void
  onNavigate(cb: (page: AppPage) => void): () => void

  // Düzenleyici penceresi
  editorSource(): Promise<EditorSource>
  editorResult(action: EditorAction, png: Uint8Array): Promise<{ ok: boolean; message?: string }>
  editorCancel(): void
  editorSetDirty(dirty: boolean): void
  onEditorFinishRequest(cb: () => void): () => void

  // Dosya araçları
  toolsRegister(paths: string[]): Promise<ToolFileInfo[]>
  toolsPick(): Promise<ToolFileInfo[]>
  toolsTakePending(): Promise<{ files: ToolFileInfo[]; tool?: string }>
  toolsRun(job: ToolJob): Promise<string>
  toolsCancel(jobId: string): void
  toolsRead(token: string): Promise<Uint8Array | null>
  toolsOutDir(token: string, name: string): Promise<string | null>
  toolsWrite(dir: string, name: string, bytes: Uint8Array): Promise<string | null>
  toolsPdfRendered(token: string, pages: { jpeg: Uint8Array; width: number; height: number }[]): Promise<{ output: string | null; notes: string[] }>
  toolsReveal(path: string): void
  toolsOpenPath(path: string): void
  toolsHang(paths: string[]): Promise<number>
  toolsChooseFolder(): void
  ffmpegStatus(): Promise<FfmpegStatus>
  ffmpegInstall(): Promise<{ ok: boolean; error?: string }>
  ffmpegRemove(): void
  onToolsProgress(cb: (p: ToolProgress) => void): () => void
  onToolsAdd(cb: (files: ToolFileInfo[], tool?: string) => void): () => void
  onFfmpeg(cb: (s: FfmpegStatus) => void): () => void
  /** İpteki öğeleri Araçlar sayfasında açar */
  openInTools(ids: string[]): void
  /** Metni ipe asar ve panoya kopyalar */
  hangText(text: string): Promise<boolean>
  /** Sürüklenen dosyanın diskteki yolu */
  pathForFile(file: File): string
  /** Seçilen dosyanın yanına (ya da çıktı klasörüne) yeni dosya yazar */
  toolsWriteBeside(token: string, name: string, bytes: Uint8Array): Promise<string | null>
  /** Diskteki bir görseli düzenleyicide açar (asıl dosyanın üstüne yazılmaz) */
  editFile(path: string, tool?: EditorTool): void
  /** HTML'i PDF'e çevirip girdinin yanına yazar */
  toolsHtmlToPdf(token: string, html: string, name: string): Promise<string | null>
  /** Ana süreçteki araç bilgisi: görsel/PDF/medya meta verileri */
  toolsReadMeta(path: string): Promise<Partial<Record<import('./tools').MetaField, string>>>
  /** Güncellemeler */
  updateStatus(): Promise<UpdateStatus>
  updateCheck(): void
  updateInstall(): void
  onUpdate(cb: (s: UpdateStatus) => void): () => void
  historyList(): Promise<HistoryEntry[]>
  historyAdd(e: Omit<HistoryEntry, 'id' | 'time' | 'missing'>): void
  historyRemove(ids: string[]): void
  historyClear(): void
  onHistory(cb: () => void): () => void
  /** Araçlar sayfasını verilen dosyalar (ve isteğe bağlı araç) ile açar */
  openFilesInTools(paths: string[], tool?: string): void

  // Sürükle-bırak çarkı penceresi
  onWheel(cb: (state: WheelShow) => void): () => void
  onWheelHide(cb: () => void): () => void
  wheelBusy(busy: boolean): void
  wheelHide(): void
  /** Dosyalar çarkın dışında kaldı: bu sürükleme için çarkı kapat */
  wheelDismiss(): void
  wheelFileOp(op: FileOp, paths: string[]): Promise<{ ok: boolean; message?: string; outputs?: string[] }>

  // PDF düzenleyici
  /** PDF'i düzenleyicide açar; yol verilmezse seçtirir */
  pdfEditOpen(path?: string): void
  pdfEditLoad(): Promise<PdfEditLoad | null>
  pdfEditSave(req: PdfSaveRequest): Promise<PdfSaveResult>
  pdfEditRaster(pages: PdfRasterPage[]): Promise<PdfSaveResult>
  pdfEditDirty(dirty: boolean): void
  pdfEditClose(): void
  pdfEditReveal(): void
  onPdfEditSaveRequest(cb: () => void): () => void
  onPdfEditReload(cb: () => void): () => void
  signaturesList(): Promise<SavedSignature[]>
  signatureSave(png: Uint8Array): Promise<SavedSignature | null>
  signatureRemove(id: string): void

  // Bileşenler (FFmpeg, LibreOffice, Türkçe OCR)
  componentsList(): Promise<ComponentStatus[]>
  componentsRefresh(): Promise<ComponentStatus[]>
  componentInstall(id: ComponentId): Promise<{ ok: boolean; error?: string }>
  componentRemove(id: ComponentId): void
  onComponents(cb: (list: ComponentStatus[]) => void): () => void
}

export interface UpdateStatus {
  /** Güncelleme kaynağı ayarlı mı (yayın deposu) */
  configured: boolean
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'none' | 'error'
  version?: string
  progress?: number
  error?: string
  lastCheck?: number
}

export interface WheelShow {
  kind: WheelKind
  formatDefaults: FormatDefaults
  revealAfter: boolean
  /** Kullanıcının ayarladığı değiştirici tuşlar (açıklama için) */
  modifiers: Settings['dragWheels']
}

export interface ToolFileInfo {
  token: string
  path: string
  name: string
  kind: FileKind
  size: number
  isDir: boolean
}
