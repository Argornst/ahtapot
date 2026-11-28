import type { ComponentStatus } from '../shared/components'
// Yalnızca tarayıcıda geliştirme/önizleme için örnek veri. Uygulama paketine girmez.
import type { AppInfo, LineItem, MandalApi, Settings, ShowMode, UiState } from '../shared/types'

const svg = (w: number, h: number, body: string) =>
  'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)

const codeShot = svg(
  1600,
  1000,
  `<rect width="1600" height="1000" fill="#1e1e2e"/><rect width="1600" height="48" fill="#181825"/>
  <circle cx="30" cy="24" r="8" fill="#f38ba8"/><circle cx="56" cy="24" r="8" fill="#f9e2af"/><circle cx="82" cy="24" r="8" fill="#a6e3a1"/>
  <rect width="260" height="952" y="48" fill="#11111b"/>
  ${Array.from({ length: 22 }, (_, i) => `<rect x="300" y="${90 + i * 38}" width="${120 + ((i * 137) % 700)}" height="14" rx="4" fill="${['#89b4fa', '#cba6f7', '#a6e3a1', '#fab387', '#94e2d5'][i % 5]}" opacity=".85"/>`).join('')}
  ${Array.from({ length: 14 }, (_, i) => `<rect x="28" y="${90 + i * 44}" width="${110 + ((i * 53) % 90)}" height="12" rx="4" fill="#45475a"/>`).join('')}`,
)

const sheetShot = svg(
  1400,
  900,
  `<rect width="1400" height="900" fill="#ffffff"/><rect width="1400" height="70" fill="#107c41"/>
  <text x="30" y="45" font-family="Segoe UI" font-size="28" fill="white" font-weight="600">Gezi Planı</text>
  ${Array.from({ length: 18 }, (_, r) => Array.from({ length: 8 }, (_, c) => `<rect x="${c * 175}" y="${70 + r * 46}" width="175" height="46" fill="${r === 0 ? '#e8f3ec' : r % 2 ? '#fff' : '#f8faf9'}" stroke="#d4dcd7"/>`).join('')).join('')}
  ${Array.from({ length: 17 }, (_, r) => `<rect x="20" y="${133 + r * 46}" width="${60 + ((r * 41) % 90)}" height="12" rx="3" fill="#9aa5a0"/><rect x="560" y="${133 + r * 46}" width="70" height="12" rx="3" fill="#107c41" opacity=".6"/>`).join('')}`,
)

const chartShot = svg(
  1200,
  1200,
  `<rect width="1200" height="1200" fill="#f6f4ef"/>
  <text x="70" y="120" font-family="Segoe UI" font-size="54" fill="#1c1917" font-weight="700">Aylık okuma</text>
  ${[420, 610, 520, 780, 700, 940, 860].map((v, i) => `<rect x="${110 + i * 145}" y="${1080 - v}" width="96" height="${v}" rx="10" fill="${i === 5 ? '#c2410c' : '#a8a29e'}"/>`).join('')}`,
)

const now = Date.now()
const items: LineItem[] = [
  { id: 'a1', kind: 'image', createdAt: now - 20_000, thumbUrl: codeShot, width: 1600, height: 1000, name: 'Ekran görüntüsü 2026-11-26 111502.png' },
  {
    id: 'a2',
    kind: 'text',
    createdAt: now - 3 * 60_000,
    text: 'Toplantı notları\nYeni web sitesi için sıra: tasarım → metinler → yayın.\nGörseller cuma günü bitecek.\nİletişim sayfasına harita eklenecek.',
  },
  { id: 'a3', kind: 'link', createdAt: now - 9 * 60_000, text: 'https://github.com/Argornst/ahtapot/issues/42' },
  { id: 'a4', kind: 'image', createdAt: now - 25 * 60_000, thumbUrl: sheetShot, width: 1400, height: 900 },
  { id: 'a5', kind: 'text', createdAt: now - 2 * 3600_000, text: 'SELECT kategori, SUM(tutar)\nFROM harcamalar\nGROUP BY kategori;' },
  { id: 'a6', kind: 'video', createdAt: now - 5 * 3600_000, thumbUrl: chartShot, width: 1200, height: 1200, name: 'Ekran kaydı.mp4' },
  { id: 'a7', kind: 'link', createdAt: now - 26 * 3600_000, text: 'www.openstreetmap.org' },
  { id: 'a8', kind: 'text', createdAt: now - 3 * 86400_000, text: 'Kargo takip no: 7341 2290 5518' },
]

const settings: Settings = {
  captureImages: true,
  captureText: true,
  captureLinks: true,
  watchScreenshots: true,
  watchRecordings: true,
  extraFolders: [],
  trigger: 'normal',
  maxItems: 50,
  itemSize: 'medium',
  zoomOnHover: true,
  sounds: false,
  ocr: true,
  shortcut: 'Control+Alt+Space',
  captureShortcut: 'Control+Alt+S',
    dragWheels: { convert: 'shift', tools: 'ctrl', files: 'alt' },
    autoUpdate: true,
    theme: 'system',
    toolsRevealAfter: false,
    setupHidden: false,
    wheelScale: 1,
    wheelExclude: '',
    formatDefaults: { imageQuality: 88, videoLevel: 'medium', pdfToDocx: 'text' },
  peekOnImage: true,
  afterCapture: { copy: true, save: true, hang: true, edit: false },
  captureFolder: '',
  autoClean: 'never',
  toolsOutput: 'beside',
  toolsOutputFolder: '',
  paused: false,
  firstRunDone: true,
}

export function installMock() {
  const params = new URLSearchParams(location.search)
  if (params.get('size')) settings.itemSize = params.get('size') as Settings['itemSize']
  const info: AppInfo = {
    name: 'Ahtapot',
    version: '2.0.0',
    captureFolder: 'C:\\Users\\Kullanici\\Documents\\Ahtapot\\Ekran Görüntüleri',
    captureFolderIsDefault: true,
    toolsFolder: 'C:\\Users\\Kullanici\\Documents\\Ahtapot\\Araçlar',
    licensesFolder: 'C:\\Program Files\\Ahtapot\\resources\\licenses',
    dataFolder: 'C:\\Users\\Kullanici\\AppData\\Roaming\\Ahtapot\\ip',
    screenshotsFolder: 'C:\\Users\\Kullanici\\Pictures\\Screenshots',
    recordingsFolder: 'C:\\Users\\Kullanici\\Videos\\Screen Recordings',
    nativeAvailable: true,
    loginItem: true,
    portable: false,
    canRestore: false,
    shortcuts: { line: settings.shortcut, capture: settings.captureShortcut, lineOk: true, captureOk: !params.has('conflict') },
  }
  if (params.has('paused')) settings.paused = true
  let state: UiState = { items: params.has('empty') ? [] : items, settings, info, collections: ['Gezi', 'Toplantılar'] }
  if (!params.has('empty')) {
    state.items[0].pinned = true
    state.items[3].collection = 'Gezi'
  }
  let removed: LineItem[][] = []
  const showCbs: ((m: ShowMode) => void)[] = []
  const stateCbs: ((s: UiState) => void)[] = []
  const emit = () => {
    const cols = [...new Set([...state.collections, ...state.items.map((i) => i.collection).filter(Boolean)])] as string[]
    state = {
      ...state,
      items: [...state.items],
      collections: cols.sort(),
      settings: { ...settings },
      info: { ...info, canRestore: removed.length > 0, shortcuts: { ...info.shortcuts, line: settings.shortcut, capture: settings.captureShortcut } },
    }
    stateCbs.forEach((cb) => cb(state))
  }
  const patchItems = (ids: string[], fn: (it: LineItem) => LineItem) => {
    state.items = state.items.map((it) => (ids.includes(it.id) ? fn(it) : it))
    emit()
  }
  const api: MandalApi = {
    getState: async () => state,
    onState: (cb) => {
      stateCbs.push(cb)
      return () => {}
    },
    onShow: (cb) => {
      showCbs.push(cb)
      if (!params.has('hidden')) setTimeout(() => cb('hover'), 150)
      return () => {}
    },
    onHide: () => () => {},
    onItemAdded: () => () => {},
    copy: async () => true,
    open: () => {},
    edit: () => {},
    remove: () => {},
    startDrag: () => {},
    contextMenu: () => {},
    setIgnoreMouse: () => {},
    requestFocus: () => {},
    setSticky: () => {},
    hide: () => {},
    capture: () => {},
    captureReady: () => {},
    captureDone: (r) => console.log('captureDone', JSON.stringify(r)),
    captureCancel: () => {},
    getShortcuts: async () => ({ line: settings.shortcut, capture: settings.captureShortcut, lineOk: true, captureOk: true }),
    setShortcut: async (kind, accel) => {
      if (accel === 'Control+Alt+Q') return { ok: false, error: 'Ctrl + Alt + Q başka bir uygulama ya da Windows tarafından kullanılıyor. Başka bir kombinasyon dene.' }
      if (kind === 'line') settings.shortcut = accel
      else settings.captureShortcut = accel
      emit()
      return { ok: true }
    },
    setRecording: () => {},
    closeWindow: () => console.log('closeWindow'),
    getCaptureWindows: async () => [
      { x: 120, y: 90, width: 720, height: 460, title: 'Takvim — Kasım 2026' },
      { x: 600, y: 300, width: 560, height: 360, title: 'Belge1 - Word' },
      { x: 0, y: 680, width: 1280, height: 40, title: '' },
    ],
    editorSource: async () => ({
      url: params.get('img') === 'chart' ? chartShot : sheetShot,
      kind: params.get('kind') === 'capture' ? 'capture' : 'item',
      name: 'Ekran görüntüsü',
      width: 1400,
      height: 900,
    }),
    editorResult: async (action, png) => {
      console.log('editorResult', action, png.length)
      return { ok: true, message: action === 'copy' ? 'Panoya kopyalandı' : 'Kaydedildi' }
    },
    editorCancel: () => {},
    editorSetDirty: () => {},
    onEditorFinishRequest: () => () => {},
    updateSettings: (patch) => {
      Object.assign(settings, patch)
      emit()
    },
    appAction: (a) => console.log('appAction', JSON.stringify(a)),
    onNavigate: () => () => {},
    copyMany: async (ids) => (console.log('copyMany', ids.join(',')), true),
    pasteItems: (ids) => console.log('pasteItems', ids.join(',')),
    pinItems: (ids, pinned) => {
      const list = state.items.filter((i) => ids.includes(i.id))
      const v = pinned ?? list.some((i) => !i.pinned)
      patchItems(ids, (it) => ({ ...it, pinned: v || undefined }))
    },
    removeItems: (ids) => {
      removed.push(state.items.filter((i) => ids.includes(i.id)))
      state.items = state.items.filter((i) => !ids.includes(i.id))
      emit()
    },
    restoreItems: () => {
      const b = removed.pop()
      if (b) state.items = [...b, ...state.items].sort((a, c) => c.createdAt - a.createdAt)
      emit()
    },
    setCollection: (ids, name) => patchItems(ids, (it) => ({ ...it, collection: name ?? undefined })),
    renameCollection: (from, to) => {
      state.collections = state.collections.filter((c) => c !== from).concat(to ? [to] : [])
      patchItems(state.items.filter((i) => i.collection === from).map((i) => i.id), (it) => ({ ...it, collection: to ?? undefined }))
    },
    exportItems: (ids) => console.log('exportItems', ids.join(',')),
    updateText: async (id, text) => (patchItems([id], (it) => ({ ...it, text })), true),
    setLineLayout: (l) => console.log('layout', l),
    openApp: (p) => console.log('openApp', p),
    ...toolsMock(),
  }
  window.mandal = api
  if (location.pathname.endsWith('index.html') || location.pathname === '/')
    document.body.style.background = params.get('bg') ?? 'linear-gradient(135deg,#3a6186,#89253e)'
}

const mockComponents: ComponentStatus[] = [
  { id: 'ffmpeg', installed: true, version: 'n9.0.2', supported: true, removable: true },
  { id: 'libreoffice', installed: false, supported: true, busy: true, progress: 0.42, phase: 'İndiriliyor' },
  { id: 'ocr', installed: false, supported: true, system: true },
]

/** Tarayıcıda araç sayfasını denemek için sahte dosya araçları */
function toolsMock(): Pick<
  MandalApi,
  | 'toolsRegister' | 'toolsPick' | 'toolsTakePending' | 'toolsRun' | 'toolsCancel' | 'toolsRead' | 'toolsOutDir' | 'toolsWrite'
  | 'toolsPdfRendered' | 'toolsReveal' | 'toolsOpenPath' | 'toolsHang' | 'toolsChooseFolder' | 'ffmpegStatus' | 'ffmpegInstall'
  | 'ffmpegRemove' | 'onToolsProgress' | 'onToolsAdd' | 'onFfmpeg' | 'openInTools' | 'hangText' | 'pathForFile'
  | 'toolsWriteBeside' | 'openFilesInTools' | 'onWheel' | 'onWheelHide' | 'wheelBusy' | 'wheelHide' | 'wheelDismiss' | 'wheelFileOp'
  | 'editFile' | 'toolsHtmlToPdf' | 'toolsReadMeta' | 'updateStatus' | 'updateCheck' | 'updateInstall' | 'onUpdate'
  | 'historyList' | 'historyAdd' | 'historyRemove' | 'historyClear' | 'onHistory'
  | 'pdfEditOpen' | 'pdfEditLoad' | 'pdfEditSave' | 'pdfEditRaster' | 'pdfEditDirty' | 'pdfEditClose' | 'pdfEditReveal'
  | 'onPdfEditSaveRequest' | 'onPdfEditReload' | 'signaturesList' | 'signatureSave' | 'signatureRemove'
  | 'componentsList' | 'componentsRefresh' | 'componentInstall' | 'componentRemove' | 'onComponents'
> {
  const sample = [
    { name: 'Bütçe tablosu.png', kind: 'image', size: 1_482_331 },
    { name: 'Tatil videosu.mp4', kind: 'video', size: 48_220_118 },
    { name: 'Kullanım kılavuzu.pdf', kind: 'pdf', size: 2_204_551 },
    { name: 'Bahçe fotoğrafı.jpg', kind: 'image', size: 3_918_004 },
  ] as const
  const progressCbs: ((p: import('../shared/tools').ToolProgress) => void)[] = []
  const ffCbs: ((s: import('../shared/tools').FfmpegStatus) => void)[] = []
  let ff: import('../shared/tools').FfmpegStatus = { installed: false }
  let seq = 0
  let pendingTaken = false
  const files = (names: readonly { name: string; kind: string; size: number }[]) =>
    names.map((f, i) => ({ token: `t${seq++}-${i}`, path: `C:\\Users\\Kullanici\\Belgeler\\${f.name}`, name: f.name, kind: f.kind, size: f.size, isDir: false })) as import('../shared/types').ToolFileInfo[]
  return {
    toolsRegister: async (paths) => files(paths.map((p) => ({ name: p.split(/[\\/]/).pop()!, kind: 'image', size: 1000 }))),
    toolsPick: async () => files(sample),
    toolsTakePending: async () => {
      if (!new URLSearchParams(location.search).has('files') || pendingTaken) return { files: [] }
      pendingTaken = true
      return { files: files(sample) }
    },
    toolsRun: async (job) => {
      const id = `job-${seq++}`
      let p = 0
      const t = setInterval(() => {
        p += 0.2
        if (p >= 1) {
          clearInterval(t)
          progressCbs.forEach((cb) =>
            cb({ jobId: id, progress: 1, status: 'done', outputs: job.files.map((f) => f.replace(/(\.[^.]+)$/, ' (sıkıştırıldı)$1')), bytesIn: 5_400_000, bytesOut: 1_900_000 }),
          )
        } else progressCbs.forEach((cb) => cb({ jobId: id, progress: p, status: 'running', file: job.files[0] }))
      }, 300)
      return id
    },
    toolsCancel: () => {},
    toolsRead: async () => null,
    toolsOutDir: async () => null,
    toolsWrite: async () => null,
    toolsPdfRendered: async () => ({ output: null, notes: [] }),
    toolsReveal: (p) => console.log('reveal', p),
    toolsOpenPath: (p) => console.log('open', p),
    toolsHang: async (p) => p.length,
    toolsChooseFolder: () => console.log('choose folder'),
    ffmpegStatus: async () => ff,
    ffmpegInstall: async () => {
      for (let i = 1; i <= 10; i++) {
        await new Promise((r) => setTimeout(r, 120))
        ff = { installed: false, downloading: i / 10 }
        ffCbs.forEach((cb) => cb(ff))
      }
      ff = { installed: true, version: 'n9.0.2' }
      ffCbs.forEach((cb) => cb(ff))
      return { ok: true }
    },
    ffmpegRemove: () => {
      ff = { installed: false }
      ffCbs.forEach((cb) => cb(ff))
    },
    onToolsProgress: (cb) => (progressCbs.push(cb), () => {}),
    onToolsAdd: () => () => {},
    onFfmpeg: (cb) => (ffCbs.push(cb), () => {}),
    openInTools: (ids) => console.log('openInTools', ids.join(',')),
    hangText: async (t) => (console.log('hangText', t), true),
    pathForFile: (f) => f.name,
    toolsWriteBeside: async () => null,
    openFilesInTools: (p, t) => console.log('openFilesInTools', p, t),
    onWheel: (cb) => {
      const kind = new URLSearchParams(location.search).get('wheel')
      if (kind)
        setTimeout(
          () =>
            cb({
              kind: kind as 'convert',
              modifiers: { convert: 'shift', tools: 'ctrl', files: 'alt' },
              formatDefaults: { imageQuality: 88, videoLevel: 'medium', pdfToDocx: 'text' },
              revealAfter: false,
            }),
          100,
        )
      return () => {}
    },
    onWheelHide: () => () => {},
    wheelBusy: () => {},
    wheelHide: () => console.log('wheelHide'),
    wheelDismiss: () => console.log('wheelDismiss'),
    wheelFileOp: async (op) => ({ ok: true, message: `${op} tamam` }),
    editFile: (f, t) => console.log('editFile', f, t),
    pdfEditOpen: (p) => console.log('pdfEditOpen', p),
    pdfEditLoad: async () => null,
    pdfEditSave: async () => ({ ok: false, message: 'Tarayıcıda kaydedilemez' }),
    pdfEditRaster: async () => ({ ok: false }),
    pdfEditDirty: () => {},
    pdfEditClose: () => {},
    pdfEditReveal: () => {},
    onPdfEditSaveRequest: () => () => {},
    onPdfEditReload: () => () => {},
    signaturesList: async () => [],
    signatureSave: async () => null,
    signatureRemove: () => {},
    componentsList: async () => mockComponents,
    componentsRefresh: async () => mockComponents,
    componentInstall: async () => ({ ok: true }),
    componentRemove: () => {},
    onComponents: () => () => {},
    toolsHtmlToPdf: async () => null,
    toolsReadMeta: async () => ({ title: 'Tatil videosu', author: 'Adil', comment: '' }),
    updateStatus: async () => ({ configured: false, state: 'idle' }),
    updateCheck: () => {},
    updateInstall: () => {},
    onUpdate: () => () => {},
    historyList: async () => mockHistory,
    historyAdd: (e) => mockHistory.unshift({ ...e, id: String(Date.now()), time: Date.now() }),
    historyRemove: () => {},
    historyClear: () => {},
    onHistory: () => () => {},
  }
}

const D = 'C:\\Users\\Kullanici\\Belgeler\\'
const mockHistory: import('../shared/types').HistoryEntry[] = [
  { id: 'h1', time: Date.now() - 4 * 60_000, tool: 'pdf-convert', label: 'Belgeye dönüştür · DOCX', source: 'wheel', inputs: [D + 'Kullanım kılavuzu.pdf'], outputs: [D + 'Kullanım kılavuzu.docx'] },
  { id: 'h2', time: Date.now() - 52 * 60_000, tool: 'img-compress', label: 'Sıkıştır', source: 'tools', inputs: [D + 'Bahçe fotoğrafı.jpg'], outputs: [D + 'Bahçe fotoğrafı (sıkıştırıldı).jpg'] },
  { id: 'h3', time: Date.now() - 26 * 3600_000, tool: 'media-convert', label: 'Dönüştür · MP3', source: 'wheel', inputs: [D + 'Tatil videosu.mp4'], outputs: [D + 'Tatil videosu.mp3'], missing: true },
  { id: 'h4', time: Date.now() - 3 * 86400_000, tool: 'sheet-convert', label: 'Dönüştür · XLSX', source: 'tools', inputs: [D + 'Bütçe.csv'], outputs: [D + 'Bütçe.xlsx'] },
]
