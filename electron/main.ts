import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  Notification,
  protocol,
  shell,
  type MenuItemConstructorOptions,
} from 'electron'
import { spawn, execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { AppAction, AppInfo, AppPage, CaptureRect, EditorAction, EditorTool, HistoryEntry, LineLayout, Settings, ShortcutKind, UiState } from '../shared/types'
import { formatShortcut } from '../shared/shortcuts'
import { CaptureTool } from './capture'
import { EditorManager } from './editor'
import { PdfEditorManager } from './pdf-editor'
import { Components } from './components'
import type { ComponentId } from '../shared/components'
import type { PdfRasterPage, PdfSaveRequest } from '../shared/pdfedit'
import { ClipboardWatcher } from './clipboard-watcher'
import { FolderWatcher } from './folder-watcher'
import { LineWindow } from './line-window'
import { MainWindow } from './main-window'
import { migrateFromOldNames, oldLoginItemWasOn } from './migrate'
import { native } from './native'
import { OcrQueue } from './ocr'
import { autoCleanMs, captureFolder, defaultCaptureFolder, defaultToolsFolder, getSettings, loadSettings, onSettingsChange, toolsOutDir, updateSettings } from './settings'
import { ToolRunner, type ToolFile } from './tools'
import { DragWheel } from './drag-wheel'
import { Updater } from './updater'
import { History } from './history'
import { openFloat } from './float'
import type { FileOp } from '../shared/wheel'
import type { ToolJob } from '../shared/tools'
import { isLink, Store, type StoredItem } from './store'
import { Shortcuts } from './shortcuts'
import { assetPath, TrayMenu } from './tray'

const APP_ID = 'com.adil.mandal'
const APP_NAME = 'Ahtapot'
/** Windows açılışında arka planda başlatılırken pencere açılmasın. */
const HIDDEN_ARG = '--hidden'
const startedHidden = process.argv.includes(HIDDEN_ARG)
/** Gezgin'deki "Ahtapot ile düzenle" ve "Birlikte aç": Ahtapot.exe --pdf-edit "<dosya>" */
const PDF_EDIT_ARG = '--pdf-edit'
/**
 * Komut satırındaki PDF'ler. Çalışan Ahtapot'a iletilen ikinci örnek argümanlarında Chromium kendi anahtarlarını
 * (--original-process-start-time gibi) dosya yolundan önce araya ekleyebiliyor; bu yüzden "--pdf-edit"in hemen
 * arkasına bakmak yerine var olan bütün .pdf yolları alınır.
 */
function pdfArgs(argv: string[], cwd?: string): string[] {
  const out = new Set<string>()
  for (const a of argv.slice(1)) {
    const v = a.startsWith(`${PDF_EDIT_ARG}=`) ? a.slice(PDF_EDIT_ARG.length + 1) : a
    if (!/\.pdf$/i.test(v) || v.startsWith('-')) continue
    const p = path.resolve(cwd ?? process.cwd(), v)
    if (fs.existsSync(p)) out.add(p)
  }
  return [...out]
}
const startupPdfs = pdfArgs(process.argv)

// Ham argümanlar ek veri olarak da iletilir: Chromium'un ikinci örnek için yeniden kurduğu liste sırasını koruyamıyor.
if (!app.requestSingleInstanceLock({ argv: process.argv, cwd: process.cwd() })) {
  // Gezgin'den başlatılan bu süreç öne çıkma hakkına sahip; çalışan Ahtapot'un penceresini öne getirebilmesi için devret.
  native.allowForeground()
  app.quit()
  process.exit(0)
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'mandal', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
])

const isPortable = !!process.env.PORTABLE_EXECUTABLE_FILE
const store = new Store()
const clipWatcher = new ClipboardWatcher()
const folderWatcher = new FolderWatcher()
const line = new LineWindow({ beforeShow: () => store.refreshThumbs() })
const mainWindow = new MainWindow(assetPath('icon.png'))
let tray: TrayMenu
const tools = new ToolRunner(() => toolsOutDir())
/** Lisans metinleri: paketli uygulamada resources\licenses, geliştirmede depo içindeki licenses */
const licensesFolder = () => (app.isPackaged ? path.join(process.resourcesPath, 'licenses') : path.join(__dirname, '../licenses'))
/** Ana pencere açılmadan araçlara gönderilen dosyalar */
let pendingToolFiles: ToolFile[] = []
const wheel = new DragWheel(() => getSettings())
const updater = new Updater(!!process.env.PORTABLE_EXECUTABLE_FILE)
const history = new History()
history.onChange = () => mainWindow.send('history:changed')
updater.onChange = (st) => mainWindow.send('update:status', st)
/** Araç olaylarını hem ana pencereye hem çarka gönderir */
const broadcast = (channel: string, ...args: unknown[]) => {
  mainWindow.send(channel, ...args)
  wheel.send(channel, ...args)
}
tools.onProgress = (p) => broadcast('tools:progress', p)
const components = new Components(tools)
components.onChange = (list) => broadcast('components', list)
tools.ffmpeg.onChange = (st) => {
  broadcast('tools:ffmpeg', st)
  components.emit()
}
if (process.env.AHTAPOT_TEST) (globalThis as unknown as { __ahtapot: unknown }).__ahtapot = { wheel, tools, get pdfEditor() { return pdfEditor }, get components() { return components } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const capture = new CaptureTool({
  async beforeCapture() {
    // İp ya da tepsi menüsü görüntüye girmesin.
    if (line.isVisible()) {
      line.hide()
      await sleep(340)
    } else {
      await sleep(120)
    }
  },
  onCaptured(img) {
    if (getSettings().afterCapture.edit) editor.openCapture(img)
    else void runAfterCapture(img)
  },
  onError(message) {
    notify('Ekran görüntüsü alınamadı', message)
  },
})

const pdfEditor = new PdfEditorManager({
  iconPath: assetPath('icon.png'),
  onSaved: (input, output) => history.add({ tool: 'pdf-edit', label: 'PDF düzenle', source: 'tools', inputs: [input], outputs: [output] }),
})

const editor = new EditorManager({
  getItem: (id) => store.get(id),
  onItemSaved: (id) => {
    store.refreshThumbs()
    const it = store.get(id)
    if (it && it.kind === 'image' && it.file && getSettings().ocr) ocr.add(it.id, it.file)
  },
  onCaptureDone: (img) => runAfterCapture(img),
  copyImage: (img) => clipWatcher.writeImage(img),
  registerFile: (f) => tools.register([f])[0]?.token ?? '',
  saveAsNewItem: async (img) => {
    const file = saveCaptureFile(img)
    const it = await store.addFolderFile(file, 'image', { img, skipTwin: true })
    if (it) afterAdd(it, true)
    return file
  },
  iconPath: assetPath('icon.png'),
})

/** Ekran görüntüsünü klasöre "Ekran görüntüsü 2026-11-26 134512.png" adıyla kaydeder. */
function saveCaptureFile(img: Electron.NativeImage): string {
  const dir = captureFolder()
  const d = new Date()
  const p2 = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`
  let file = path.join(dir, `Ekran görüntüsü ${stamp}.png`)
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `Ekran görüntüsü ${stamp} (${i}).png`)
  fs.writeFileSync(file, img.toPNG())
  return file
}

/** Yakalama sonrası görevler: kaydet, panoya kopyala, ipe as. */
async function runAfterCapture(img: Electron.NativeImage) {
  const t = getSettings().afterCapture
  let file: string | null = null
  try {
    if (t.save) file = saveCaptureFile(img)
  } catch (err) {
    notify('Ekran görüntüsü kaydedilemedi', err instanceof Error ? err.message : String(err))
  }
  if (t.copy) await clipWatcher.writeImage(img).catch(() => {})
  if (t.hang) {
    if (file) {
      const it = await store.addFolderFile(file, 'image', { img, skipTwin: true })
      if (it) afterAdd(it, true)
    } else {
      const r = store.addClipboardImage(img, { skipTwin: true })
      if (r) afterAdd(r.item, r.isNew)
    }
  } else if (file || t.copy) {
    notify('Ekran görüntüsü alındı', [file ? `Kaydedildi: ${path.basename(file)}` : '', t.copy ? 'Panoya kopyalandı.' : ''].filter(Boolean).join('\n'))
  }
}

const shortcuts = new Shortcuts({
  toggleLine: () => line.toggle('shortcut'),
  capture: () => void capture.start(),
  onConflict: (kind: ShortcutKind, accel: string) =>
    notify(
      'Kısayol kullanılamıyor',
      `${formatShortcut(accel)} (${kind === 'line' ? 'ipi göster' : 'ekran görüntüsü'}) başka bir uygulama tarafından kullanılıyor. Ahtapot’u açıp Kısayollar bölümünden başka bir tane seçebilirsin.`,
    ),
  onChange: () => pushState(),
})

const ocr = new OcrQueue((id, text) => store.setOcr(id, text))

// ---------------------------------------------------------------------------
// Durum → arayüz

let pushTimer: NodeJS.Timeout | null = null
function appInfo(): AppInfo {
  const s = getSettings()
  return {
    name: APP_NAME,
    version: app.getVersion(),
    captureFolder: s.captureFolder || defaultCaptureFolder(),
    captureFolderIsDefault: !s.captureFolder,
    toolsFolder: s.toolsOutputFolder || defaultToolsFolder(),
    licensesFolder: licensesFolder(),
    dataFolder: store.root,
    screenshotsFolder: path.join(app.getPath('pictures'), 'Screenshots'),
    recordingsFolder: path.join(app.getPath('videos'), 'Screen Recordings'),
    nativeAvailable: native.available(),
    loginItem: isLoginItem(),
    portable: isPortable,
    canRestore: store.canUndo(),
    shortcuts: shortcuts.state(),
  }
}
function uiState(): UiState {
  return {
    items: store.list().map((it) => store.toLineItem(it)),
    settings: getSettings(),
    info: appInfo(),
    collections: store.collections(),
  }
}
/** Durumu açık olan bütün pencerelere (ip, ana pencere) gönderir. */
function pushState() {
  if (pushTimer) return
  pushTimer = setTimeout(() => {
    pushTimer = null
    const state = uiState()
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('state', state)
    tray?.refresh()
  }, 40)
}

// ---------------------------------------------------------------------------
// Yeni öğeler

function afterAdd(item: StoredItem, isNew: boolean) {
  const s = getSettings()
  store.enforceLimit(s.maxItems)
  if (!isNew) return
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('item:added', item.id)
  if (item.kind === 'image' && item.file && s.ocr) ocr.add(item.id, item.file)
  // Yeni ekran görüntüsü/kaydı: ip kısaca insin, asıldığını göster.
  if ((item.kind === 'image' || item.kind === 'video') && s.peekOnImage) {
    setTimeout(() => {
      if (line.isVisible() || capture.isBusy() || native.isBusyFullscreen()) return
      line.show('peek')
    }, 90)
  }
}

clipWatcher.on('text', (text: string) => {
  const s = getSettings()
  if (isLink(text) ? !s.captureLinks : !s.captureText) return
  const r = store.addText(text)
  if (r) afterAdd(r.item, r.isNew)
})

clipWatcher.on('image', (img: Electron.NativeImage) => {
  if (!getSettings().captureImages) return
  const r = store.addClipboardImage(img)
  if (r) afterAdd(r.item, r.isNew)
})

folderWatcher.on('file', async (file: string, kind: 'image' | 'video') => {
  if (getSettings().paused) return
  try {
    const item = await store.addFolderFile(file, kind)
    if (item) afterAdd(item, true)
  } catch (err) {
    console.warn('Dosya asılamadı', file, err)
  }
})

function watchedFolders(): string[] {
  const s = getSettings()
  const list: string[] = []
  if (s.watchScreenshots) list.push(path.join(app.getPath('pictures'), 'Screenshots'))
  if (s.watchRecordings) list.push(path.join(app.getPath('videos'), 'Screen Recordings'))
  return [...list, ...s.extraFolders]
}

// ---------------------------------------------------------------------------
// Öğe işlemleri

async function copyItem(it: StoredItem): Promise<boolean> {
  try {
    if ((it.kind === 'text' || it.kind === 'link') && it.text) {
      await clipWatcher.writeText(it.text)
      return true
    }
    if (it.kind === 'image' && it.file) {
      const img = nativeImage.createFromPath(it.file)
      // PNG/JPEG değilse (ör. WebP, GIF) dosya olarak kopyala.
      if (img.isEmpty()) await clipWatcher.writeFile(it.file)
      else await clipWatcher.writeImage(img)
      return true
    }
    if (it.kind === 'video' && it.file) {
      // Videoyu dosya olarak kopyala (Gezgin'e, Discord'a, WhatsApp'a yapıştırılabilsin).
      try {
        await clipWatcher.writeFile(it.file)
      } catch {
        if (process.platform === 'win32') {
          const safe = it.file.replace(/'/g, "''")
          execFile(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-Command', `Set-Clipboard -LiteralPath '${safe}'`],
            { windowsHide: true },
            () => {},
          )
        }
      }
      return true
    }
  } catch (err) {
    console.warn('Kopyalanamadı', err)
  }
  return false
}

function openItem(it: StoredItem) {
  if (it.kind === 'link' && it.text) {
    const url = /^https?:\/\//i.test(it.text.trim()) ? it.text.trim() : `https://${it.text.trim()}`
    void shell.openExternal(url)
  } else if (it.kind === 'text') {
    void shell.openPath(store.textToTempFile(it))
  } else if (it.file) {
    void shell.openPath(it.file)
  }
}

function editItem(it: StoredItem, tool?: EditorTool) {
  if (it.kind === 'image' && it.file) {
    line.hide()
    editor.openItem(it.id, tool)
  } else {
    openItem(it)
  }
}

/**
 * Birden çok öğeyi kopyalar. Hepsi metin/bağlantıysa alt alta tek metin olarak;
 * içinde görsel ya da video varsa dosya olarak (Gezgin'e, sohbet uygulamalarına yapıştırılabilir).
 */
async function copyMany(ids: string[]): Promise<boolean> {
  const items = ids.map((id) => store.get(id)).filter((it): it is StoredItem => !!it)
  if (!items.length) return false
  if (items.length === 1) return copyItem(items[0])
  try {
    if (items.every((it) => it.kind === 'text' || it.kind === 'link')) {
      await clipWatcher.writeText(items.map((it) => it.text ?? '').join('\n'))
      return true
    }
    const files = items.map((it) => (it.kind === 'text' || it.kind === 'link' ? store.textToTempFile(it) : it.file)).filter((f): f is string => !!f)
    await clipWatcher.writeFiles(files)
    return true
  } catch (err) {
    console.warn('Toplu kopyalanamadı', err)
    return false
  }
}

/** Seçilen öğeleri diskte bir klasöre kaydeder. */
async function exportItems(ids: string[], win?: BrowserWindow) {
  const items = ids.map((id) => store.get(id)).filter((it): it is StoredItem => !!it)
  if (!items.length) return
  const opts: Electron.OpenDialogOptions = { title: 'Seçilenleri hangi klasöre kaydedelim?', properties: ['openDirectory', 'createDirectory'] }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  const dir = res.filePaths[0]
  if (res.canceled || !dir) return
  const unique = (name: string) => {
    const { name: base, ext } = path.parse(name)
    let file = path.join(dir, name)
    for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${base} (${i})${ext}`)
    return file
  }
  let n = 0
  for (const it of items) {
    try {
      if ((it.kind === 'text' || it.kind === 'link') && it.text) {
        const first = it.text.split(/\r?\n/)[0].trim().slice(0, 40).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'metin'
        fs.writeFileSync(unique(`${first}.txt`), '\ufeff' + it.text, 'utf8')
      } else if (it.file) {
        fs.copyFileSync(it.file, unique(it.name ?? path.basename(it.file)))
      }
      n++
    } catch (err) {
      console.warn('Kaydedilemedi', err)
    }
  }
  notify('Kaydedildi', `${n} öğe ${dir} klasörüne kaydedildi.`)
}

function openInPaint(it: StoredItem) {
  if (it.kind === 'image' && it.file) {
    if (process.platform === 'win32') {
      const file = it.file
      const child = spawn('mspaint.exe', [file], { detached: true, stdio: 'ignore', windowsHide: false })
      child.on('error', () => void shell.openPath(file))
      child.unref()
    } else {
      void shell.openPath(it.file)
    }
    line.hide()
  } else {
    openItem(it)
  }
}

async function saveItemAs(it: StoredItem) {
  const isText = it.kind === 'text' || it.kind === 'link'
  const base = isText
    ? 'not.txt'
    : it.name ?? `mandal-${new Date(it.createdAt).toISOString().slice(0, 19).replace(/[:T]/g, '-')}${path.extname(it.file ?? '.png')}`
  const dir = it.kind === 'video' ? app.getPath('videos') : isText ? app.getPath('documents') : app.getPath('pictures')
  line.hide()
  const res = await dialog.showSaveDialog({ defaultPath: path.join(dir, base) })
  if (res.canceled || !res.filePath) return
  if (isText) fs.writeFileSync(res.filePath, it.text ?? '', 'utf8')
  else if (it.file) fs.copyFileSync(it.file, res.filePath)
}

function itemMenu(it: StoredItem): MenuItemConstructorOptions[] {
  const t: MenuItemConstructorOptions[] = [{ label: 'Kopyala', click: () => void copyItem(it) }]
  if (it.kind === 'link') t.push({ label: 'Tarayıcıda aç', click: () => openItem(it) })
  else if (it.kind === 'text') t.push({ label: 'Not Defteri’nde aç', click: () => openItem(it) })
  else t.push({ label: 'Aç', click: () => openItem(it) })
  if (it.kind === 'image') {
    t.push({ label: 'Düzenle', click: () => editItem(it) })
    t.push({ label: 'Paint’te aç', click: () => openInPaint(it) })
  }
  if (it.ocrText) {
    t.push({
      label: 'İçindeki yazıyı kopyala',
      click: () => void clipWatcher.writeText(it.ocrText!),
    })
  }
  if (it.file && (it.kind === 'image' || it.kind === 'video')) {
    t.push({ label: 'Araçlarda aç (dönüştür, sıkıştır…)', click: () => openItemsInTools([it.id]) })
  }
  t.push({ type: 'separator' })
  t.push({ label: 'Farklı kaydet…', click: () => void saveItemAs(it) })
  if (it.file) t.push({ label: 'Klasörde göster', click: () => shell.showItemInFolder(it.file!) })
  t.push({ type: 'separator' })
  t.push({ label: 'İpten al', click: () => store.remove(it.id) })
  return t
}

// ---------------------------------------------------------------------------
// IPC

ipcMain.handle('state:get', () => uiState())
ipcMain.handle('item:copy', async (_e, id: string) => {
  const it = store.get(id)
  return it ? copyItem(it) : false
})
ipcMain.on('item:open', (_e, id: string) => {
  const it = store.get(id)
  if (it) {
    openItem(it)
    line.hide()
  }
})
ipcMain.on('item:edit', (_e, id: string, tool?: EditorTool) => {
  const it = store.get(id)
  if (it) editItem(it, tool)
})
ipcMain.handle('items:copy', (_e, ids: string[]) => copyMany(ids))
ipcMain.on('items:paste', async (_e, ids: string[]) => {
  if (await copyMany(ids)) line.pasteToPrevious()
})
ipcMain.on('items:pin', (_e, ids: string[], pinned: boolean | null) => store.setPinned(ids, pinned))
ipcMain.on('items:remove', (_e, ids: string[]) => store.removeMany(ids))
ipcMain.on('items:restore', () => store.restore())
ipcMain.on('items:collection', (_e, ids: string[], name: string | null) => store.setCollection(ids, name))
ipcMain.on('collection:rename', (_e, from: string, to: string | null) => store.renameCollection(from, to))
ipcMain.on('items:export', (e, ids: string[]) => void exportItems(ids, BrowserWindow.fromWebContents(e.sender) ?? undefined))
ipcMain.handle('item:update-text', (_e, id: string, text: string) => store.updateText(id, text))
ipcMain.on('line:layout', (_e, layout: LineLayout) => line.setLayout(layout))
ipcMain.on('app:open', (_e, page?: AppPage) => {
  line.hide()
  mainWindow.open(page)
})
ipcMain.on('item:remove', (_e, id: string) => store.remove(id))
ipcMain.on('item:drag', (e, id: string) => {
  const it = store.get(id)
  if (!it) return
  const file = it.kind === 'text' || it.kind === 'link' ? store.textToTempFile(it) : it.file
  if (!file) return
  let icon = it.thumb ? nativeImage.createFromPath(it.thumb) : nativeImage.createFromPath(assetPath('icon.png'))
  if (!icon.isEmpty()) icon = icon.resize({ height: 72 })
  e.sender.startDrag({ file, icon })
})
ipcMain.on('item:menu', (e, id: string) => {
  const it = store.get(id)
  if (!it) return
  const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
  if (win === line.win) line.requestFocus()
  Menu.buildFromTemplate(itemMenu(it)).popup({ window: win })
})
ipcMain.on('line:ignore-mouse', (_e, ignore: boolean) => line.setIgnoreMouse(!!ignore))
ipcMain.on('line:focus', () => line.requestFocus())
ipcMain.on('line:sticky', (_e, sticky: boolean) => line.setSticky(!!sticky))
ipcMain.on('line:hide', () => line.hide())
ipcMain.on('capture:start', () => void capture.start())
ipcMain.on('capture:ready', () => capture.ready())
ipcMain.handle('capture:windows', () => capture.windows())
ipcMain.on('capture:done', (_e, rect: CaptureRect | null) => capture.finish(rect))
ipcMain.on('capture:cancel', () => capture.cancel())
ipcMain.handle('editor:source', (e) => editor.source(e.sender))
ipcMain.handle('editor:result', (e, action: EditorAction, png: Uint8Array) => editor.result(e.sender, action, png))
ipcMain.on('editor:cancel', (e) => editor.cancel(e.sender))
ipcMain.on('editor:dirty', (e, dirty: boolean) => editor.setDirty(e.sender, !!dirty))
ipcMain.on('pdfedit:open', (e, file?: string) => {
  wheel.hide()
  void pdfEditor.open(typeof file === 'string' && /\.pdf$/i.test(file) && fs.existsSync(file) ? file : undefined, winOf(e))
})
ipcMain.handle('pdfedit:load', (e) => pdfEditor.load(e.sender))
ipcMain.handle('pdfedit:save', (e, req: PdfSaveRequest) => pdfEditor.save(e.sender, req))
ipcMain.handle('pdfedit:raster', (e, pages: PdfRasterPage[]) => pdfEditor.raster(e.sender, Array.isArray(pages) ? pages : []))
ipcMain.on('pdfedit:dirty', (e, dirty: boolean) => pdfEditor.setDirty(e.sender, !!dirty))
ipcMain.on('pdfedit:close', (e) => pdfEditor.close(e.sender))
ipcMain.on('pdfedit:reveal', (e) => pdfEditor.reveal(e.sender))
ipcMain.handle('signatures:list', () => pdfEditor.listSignatures())
ipcMain.handle('signatures:save', (_e, png: Uint8Array) => (png instanceof Uint8Array ? pdfEditor.saveSignature(png) : null))
ipcMain.on('signatures:remove', (_e, id: string) => pdfEditor.removeSignature(String(id)))
ipcMain.handle('shortcuts:get', () => shortcuts.state())
ipcMain.handle('shortcuts:set', (_e, kind: ShortcutKind, accel: string) => shortcuts.set(kind, accel))
ipcMain.on('shortcuts:recording', (_e, on: boolean) => shortcuts.setRecording(!!on))
ipcMain.on('window:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close())

// ---------------------------------------------------------------------------
// Dosya araçları

let jobSeq = 0
const winOf = (e: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) => BrowserWindow.fromWebContents(e.sender) ?? undefined

ipcMain.handle('tools:register', (_e, paths: string[]) => tools.register(Array.isArray(paths) ? paths.filter((p) => typeof p === 'string') : []))
ipcMain.handle('tools:pick', async (e) => {
  const opts: Electron.OpenDialogOptions = { title: 'Dosya seç', properties: ['openFile', 'multiSelections'] }
  const win = winOf(e)
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  return res.canceled ? [] : tools.register(res.filePaths)
})
ipcMain.handle('tools:take-pending', () => {
  const f = { files: pendingToolFiles, tool: pendingTool }
  pendingToolFiles = []
  pendingTool = undefined
  return f
})
ipcMain.handle('tools:run', (_e, job: ToolJob) => {
  const id = typeof job.id === 'string' && job.id ? job.id : `job-${++jobSeq}`
  setImmediate(() => void tools.run(id, job))
  return id
})
ipcMain.on('tools:cancel', (_e, id: string) => tools.cancel(id))
ipcMain.handle('tools:read', (_e, token: string) => {
  const p = tools.pathOf(token)
  return p ? new Uint8Array(fs.readFileSync(p)) : null
})
ipcMain.handle('tools:out-dir', (_e, token: string, name: string) => tools.makeOutDir(token, String(name)))
ipcMain.handle('tools:write', (_e, dir: string, name: string, bytes: Uint8Array) => tools.writeInto(dir, name, bytes))
ipcMain.handle('tools:pdf-rendered', (_e, token: string, pages: { jpeg: Uint8Array; width: number; height: number }[]) =>
  tools.pdfFromRendered(token, pages),
)
ipcMain.on('tools:reveal', (_e, p: string) => shell.showItemInFolder(p))
ipcMain.on('tools:open-path', (_e, p: string) => void shell.openPath(p))
ipcMain.handle('tools:hang', async (_e, paths: string[]) => {
  let n = 0
  for (const p of paths) {
    const kind = /\.(png|jpe?g|webp|gif|bmp|avif|tiff?)$/i.test(p) ? 'image' : /\.(mp4|mov|m4v|mkv|webm|avi|wmv)$/i.test(p) ? 'video' : null
    if (kind && fs.existsSync(p) && (await store.addFolderFile(p, kind, { skipTwin: true }))) n++
  }
  return n
})
ipcMain.handle('tools:ffmpeg-status', () => tools.ffmpeg.status())
ipcMain.handle('tools:ffmpeg-install', async () => {
  try {
    await tools.ffmpeg.install()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: (err as Error).message }
  }
})
ipcMain.on('tools:ffmpeg-remove', () => tools.ffmpeg.remove())
const COMPONENT_IDS: ComponentId[] = ['ffmpeg', 'libreoffice', 'ocr']
ipcMain.handle('components:list', () => components.list())
ipcMain.handle('components:refresh', () => components.refresh())
ipcMain.handle('components:install', (_e, id: ComponentId) => (COMPONENT_IDS.includes(id) ? components.install(id) : { ok: false, error: 'Bilinmeyen bileşen' }))
ipcMain.on('components:remove', (_e, id: ComponentId) => COMPONENT_IDS.includes(id) && components.remove(id))
ipcMain.on('tools:open-items', (_e, ids: string[]) => openItemsInTools(ids))
ipcMain.on('tools:open-files', (_e, paths: string[], tool?: string) => {
  wheel.hide()
  openPathsInTools(paths, tool)
})
ipcMain.handle('tools:write-beside', (_e, token: string, name: string, bytes: Uint8Array) => tools.writeBeside(token, String(name), bytes))
ipcMain.on('tools:edit-file', (_e, file: string, tool?: EditorTool) => {
  if (typeof file !== 'string' || !tools.isRegistered(file)) return
  if (/\.pdf$/i.test(file)) void pdfEditor.open(file)
  else editor.openFile(file, tool)
})
ipcMain.handle('tools:read-meta', (_e, file: string) => tools.readMeta(String(file)))
ipcMain.handle('tools:html-pdf', async (_e, token: string, html: string, name: string) => {
  const input = tools.pathOf(token)
  if (!input) return null
  return tools.writeBeside(token, name, await htmlToPdf(String(html)))
})
ipcMain.handle('history:list', () => history.list())
ipcMain.on('history:add', (_e, entry: HistoryEntry) => entry && history.add(entry))
ipcMain.on('history:remove', (_e, ids: string[]) => Array.isArray(ids) && history.remove(ids))
ipcMain.on('history:clear', () => history.clear())
ipcMain.handle('update:status', () => updater.get())
ipcMain.on('update:check', () => updater.check())
ipcMain.on('update:install', () => updater.install())
ipcMain.on('wheel:busy', (_e, busy: boolean) => wheel.setBusy(!!busy))
ipcMain.on('wheel:hide', () => wheel.hide())
ipcMain.on('wheel:dismiss', () => wheel.dismiss())
ipcMain.handle('wheel:file-op', (_e, op: FileOp, paths: string[]) => runFileOp(op, paths.filter((p) => typeof p === 'string' && fs.existsSync(p))))
ipcMain.handle('text:hang', (_e, text: string) => {
  const r = store.addText(String(text))
  if (r) clipWatcher.writeText(String(text))
  return !!r
})
ipcMain.on('tools:choose-folder', async (e) => {
  const opts: Electron.OpenDialogOptions = {
    title: 'Araç çıktılarının kaydedileceği klasörü seç',
    defaultPath: getSettings().toolsOutputFolder || defaultToolsFolder(),
    properties: ['openDirectory', 'createDirectory'],
  }
  const win = winOf(e)
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (!res.canceled && res.filePaths[0]) updateSettings({ toolsOutput: 'folder', toolsOutputFolder: res.filePaths[0] })
})

/** İpteki öğeleri (dosyası olanları) Araçlar sayfasına gönderir. */
function openItemsInTools(ids: string[]) {
  const files = ids.map((id) => store.get(id)?.file).filter((f): f is string => !!f && fs.existsSync(f))
  line.hide()
  openPathsInTools(files)
}

let pendingTool: string | undefined
function openPathsInTools(paths: string[], tool?: string) {
  const reg = tools.register(paths)
  // Sayfa henüz açık değilse dosyalar açılınca alınır; açıksa olayla gelir (ikisi de aynı dosyayı bir kez ekler)
  pendingToolFiles.push(...reg)
  pendingTool = tool
  mainWindow.open('tools')
  if (mainWindow.isReady()) mainWindow.send('tools:add', reg, tool)
}

const isVisual = (p: string) => (/\.(png|jpe?g|webp|gif|bmp|avif|tiff?)$/i.test(p) ? 'image' : /\.(mp4|mov|m4v|mkv|webm|avi|wmv)$/i.test(p) ? 'video' : null)

/** Çarktaki "Dosya" işlemleri */
async function runFileOp(op: FileOp, paths: string[]): Promise<{ ok: boolean; message?: string; outputs?: string[] }> {
  if (!paths.length) return { ok: false, message: 'Dosya bulunamadı' }
  switch (op) {
    case 'hang': {
      let n = 0
      for (const p of paths) {
        const kind = isVisual(p)
        if (kind && (await store.addFolderFile(p, kind, { skipTwin: true }))) n++
      }
      return n ? { ok: true, message: `${n} dosya ipe asıldı` } : { ok: false, message: 'İpe yalnızca görsel ve videolar asılabilir' }
    }
    case 'float': {
      const vis = paths.filter((p) => isVisual(p)).slice(0, 6)
      if (!vis.length) return { ok: false, message: 'Yüzen pencere görsel ve videolar için' }
      vis.forEach((p, i) => openFloat(tools.register([p])[0].token, isVisual(p)!, p, i))
      return { ok: true, message: vis.length > 1 ? `${vis.length} yüzen pencere açıldı` : 'Yüzen pencere açıldı' }
    }
    case 'copyPath':
      await clipWatcher.writeText(paths.join('\r\n'))
      return { ok: true, message: paths.length > 1 ? `${paths.length} yol kopyalandı` : 'Yol kopyalandı' }
    case 'copyFiles':
      await clipWatcher.writeFiles(paths)
      return { ok: true, message: 'Panoya alındı; istediğin yere yapıştır' }
    case 'copyTo':
    case 'moveTo': {
      wheel.setBusy(true)
      const res = await dialog.showOpenDialog({
        title: op === 'copyTo' ? 'Nereye kopyalansın?' : 'Nereye taşınsın?',
        defaultPath: path.dirname(paths[0]),
        properties: ['openDirectory', 'createDirectory'],
      })
      if (res.canceled || !res.filePaths[0]) return { ok: false, message: 'Vazgeçildi' }
      const dest = res.filePaths[0]
      const outputs: string[] = []
      for (const p of paths) {
        const ext = path.extname(p)
        let target = path.join(dest, path.basename(p))
        if (path.resolve(target).toLowerCase() === path.resolve(p).toLowerCase()) continue
        for (let i = 2; fs.existsSync(target); i++) target = path.join(dest, `${path.basename(p, ext)} ${i}${ext}`)
        if (op === 'copyTo') fs.cpSync(p, target, { recursive: true, errorOnExist: true })
        else {
          try {
            fs.renameSync(p, target)
          } catch {
            // Farklı sürücüler arasında taşıma: kopyala, sonra sil
            fs.cpSync(p, target, { recursive: true, errorOnExist: true })
            fs.rmSync(p, { recursive: true, force: true })
          }
        }
        outputs.push(target)
      }
      return { ok: true, message: `${outputs.length} dosya ${op === 'copyTo' ? 'kopyalandı' : 'taşındı'}`, outputs }
    }
    case 'share': {
      const ok = await shareFile(paths[0])
      if (!ok) {
        shell.showItemInFolder(paths[0])
        return { ok: false, message: 'Paylaşım açılamadı; Gezgin’de dosyaya sağ tıklayıp Paylaş’ı seç' }
      }
      return { ok: true, message: paths.length > 1 ? 'İlk dosya paylaşılıyor' : 'Paylaşım açıldı' }
    }
    case 'terminal': {
      const first = paths[0]
      const dir = fs.statSync(first).isDirectory() ? first : path.dirname(first)
      openTerminal(dir)
      return { ok: true, message: 'Terminal açıldı' }
    }
  }
}

/** HTML'i Chromium'un yazdırma motoruyla A4 PDF'e çevirir (betikler kapalı, ağ erişimi yok). */
async function htmlToPdf(html: string): Promise<Buffer> {
  const tmp = path.join(app.getPath('temp'), `ahtapot-${process.pid}-${Date.now()}.html`)
  fs.writeFileSync(tmp, html)
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } })
  try {
    win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, cb) => cb({ cancel: true }))
    await win.loadFile(tmp)
    // Sayfa boyutu ve kenar boşlukları HTML'deki @page kuralından gelir
    return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
  } finally {
    win.destroy()
    fs.rmSync(tmp, { force: true })
  }
}

/** Windows'un paylaşım penceresi (Gezgin'deki "Paylaş" ile aynı) */
function shareFile(file: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(false)
    const esc = (v: string) => v.replace(/'/g, "''")
    const script = [
      `$sh = New-Object -ComObject Shell.Application`,
      `$it = $sh.Namespace('${esc(path.dirname(file))}').ParseName('${esc(path.basename(file))}')`,
      `if (-not $it) { exit 2 }`,
      `$it.InvokeVerb('Windows.ModernShare')`,
      // Paylaşım penceresi açık kaldığı sürece bu süreç yaşamalı
      `Start-Sleep -Seconds 90`,
    ].join('; ')
    const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true })
    let done = false
    p.on('error', () => !done && ((done = true), resolve(false)))
    p.on('close', (code) => !done && ((done = true), resolve(code === 0)))
    setTimeout(() => !done && ((done = true), resolve(true)), 2500)
  })
}

function openTerminal(dir: string) {
  if (process.platform !== 'win32') return
  const wt = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'wt.exe')
  if (fs.existsSync(wt)) {
    spawn(wt, ['-d', dir], { detached: true, stdio: 'ignore' }).unref()
    return
  }
  spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoExit'], { cwd: dir, detached: true, stdio: 'ignore', windowsHide: true }).unref()
}

/** Ana pencereden gelen ayar değişiklikleri: yalnızca bilinen alanlar kabul edilir. */
const EDITABLE: (keyof Settings)[] = [
  'captureImages', 'captureText', 'captureLinks', 'watchScreenshots', 'watchRecordings', 'trigger', 'maxItems',
  'itemSize', 'zoomOnHover', 'sounds', 'ocr', 'paused', 'peekOnImage', 'afterCapture', 'autoClean', 'toolsOutput', 'toolsOutputFolder', 'dragWheels', 'autoUpdate', 'theme', 'toolsRevealAfter', 'wheelScale', 'wheelExclude', 'formatDefaults', 'setupHidden',
]
ipcMain.on('settings:update', (_e, patch: Partial<Settings>) => {
  const clean: Partial<Settings> = {}
  for (const k of EDITABLE) if (patch && k in patch) (clean as Record<string, unknown>)[k] = patch[k]
  if (clean.afterCapture) clean.afterCapture = { ...getSettings().afterCapture, ...clean.afterCapture }
  if (clean.dragWheels) clean.dragWheels = { ...getSettings().dragWheels, ...clean.dragWheels }
  if (clean.formatDefaults) clean.formatDefaults = { ...getSettings().formatDefaults, ...clean.formatDefaults }
  if (clean.wheelScale !== undefined) clean.wheelScale = Math.min(1.3, Math.max(0.8, Number(clean.wheelScale) || 1))
  if (clean.theme) nativeTheme.themeSource = clean.theme
  if (Object.keys(clean).length) updateSettings(clean)
})
ipcMain.on('app:action', (e, action: AppAction) => void runAppAction(action, BrowserWindow.fromWebContents(e.sender) ?? undefined))

async function runAppAction(action: AppAction, win?: BrowserWindow) {
  switch (action.type) {
    case 'capture':
      return void capture.start()
    case 'showLine':
      return line.show('shortcut')
    case 'openCaptureFolder':
      return void shell.openPath(captureFolder())
    case 'chooseCaptureFolder': {
      const opts: Electron.OpenDialogOptions = {
        title: 'Ekran görüntülerinin kaydedileceği klasörü seç',
        defaultPath: captureFolder(),
        properties: ['openDirectory', 'createDirectory'],
      }
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      if (!res.canceled && res.filePaths[0]) updateSettings({ captureFolder: res.filePaths[0] })
      return
    }
    case 'resetCaptureFolder':
      return void updateSettings({ captureFolder: '' })
    case 'openDataFolder':
      return void shell.openPath(store.root)
    case 'openPath':
      if (fs.existsSync(action.path)) void shell.openPath(action.path)
      return
    case 'addWatchFolder': {
      const opts: Electron.OpenDialogOptions = { title: 'İzlenecek klasörü seç', properties: ['openDirectory'] }
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      const dir = res.filePaths[0]
      if (res.canceled || !dir) return
      const s = getSettings()
      if (!s.extraFolders.includes(dir)) updateSettings({ extraFolders: [...s.extraFolders, dir] })
      return
    }
    case 'removeWatchFolder':
      return void updateSettings({ extraFolders: getSettings().extraFolders.filter((f) => f !== action.path) })
    case 'setLoginItem':
      return setLoginItem(action.on)
    case 'restore':
      store.restore()
      return pushState()
    case 'clearAll':
      store.clear()
      return pushState()
    case 'quit':
      return app.quit()
  }
}

// ---------------------------------------------------------------------------
// Kısayol, açılışta başlatma

function loginItemOptions() {
  return { path: process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath, args: [HIDDEN_ARG] }
}
function isLoginItem() {
  return app.getLoginItemSettings(loginItemOptions()).openAtLogin
}
function setLoginItem(on: boolean) {
  app.setLoginItemSettings({ ...loginItemOptions(), openAtLogin: on })
  pushState()
}
/** Eski sürümler açılış kaydını "--hidden" olmadan yapıyordu; açılışta pencere açılmasın diye güncelle. */
function migrateLoginItem() {
  const plain = { path: loginItemOptions().path }
  if (!isLoginItem() && app.getLoginItemSettings(plain).openAtLogin) {
    app.setLoginItemSettings({ ...plain, openAtLogin: false })
    app.setLoginItemSettings({ ...loginItemOptions(), openAtLogin: true })
  }
}

function notify(title: string, body: string) {
  if (!Notification.isSupported()) return
  new Notification({ title, body, icon: nativeImage.createFromPath(assetPath('icon.png')), silent: true }).show()
}

// ---------------------------------------------------------------------------
// Ayar değişiklikleri

onSettingsChange((s, prev) => {
  clipWatcher.setPaused(s.paused)
  if (
    s.watchScreenshots !== prev.watchScreenshots ||
    s.watchRecordings !== prev.watchRecordings ||
    s.extraFolders.join('|') !== prev.extraFolders.join('|')
  ) {
    folderWatcher.setFolders(watchedFolders())
  }
  if (s.shortcut !== prev.shortcut || s.captureShortcut !== prev.captureShortcut) shortcuts.register()
  if (s.maxItems !== prev.maxItems) store.enforceLimit(s.maxItems)
  if (s.autoClean !== prev.autoClean) runAutoClean()
  if (s.itemSize !== prev.itemSize || s.zoomOnHover !== prev.zoomOnHover) line.relayout()
  if (s.ocr && !prev.ocr) {
    for (const it of store.list()) if (it.kind === 'image' && it.file && !it.ocrDone) ocr.add(it.id, it.file)
  }
  if (!s.ocr && prev.ocr) ocr.clear()
  pushState()
})

// ---------------------------------------------------------------------------
// Başlangıç

// Başlat menüsünden yeniden açılınca ana pencereyi göster.
app.on('second-instance', (_e, argv, workingDirectory, additionalData) => {
  const extra = additionalData as { argv?: unknown; cwd?: unknown } | null
  const raw = Array.isArray(extra?.argv) ? (extra.argv as unknown[]).map(String) : argv
  const cwd = typeof extra?.cwd === 'string' ? extra.cwd : workingDirectory
  const pdfs = pdfArgs(raw, cwd)
  if (pdfs.length) for (const f of pdfs.slice(0, 8)) void pdfEditor.open(f, null, true)
  else if (!raw.includes(HIDDEN_ARG)) mainWindow.open()
})
app.on('window-all-closed', () => {
  /* tepside çalışmaya devam */
})
app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  clipWatcher.stop()
  folderWatcher.stop()
  store.flush()
})

/** Ayarlardaki süreden eski (sabitlenmemiş, koleksiyonda olmayan) öğeleri toplar. */
function runAutoClean() {
  const ms = autoCleanMs(getSettings())
  if (ms) store.expire(ms)
}

app.whenReady().then(() => {
  app.setAppUserModelId(APP_ID)
  // Eski adıyla (Mandal) kaydedilmiş ayarları ve ipteki öğeleri yeni ada taşı.
  const migrated = migrateFromOldNames()
  loadSettings()
  store.load()
  runAutoClean()
  setInterval(runAutoClean, 30 * 60 * 1000)
  store.on('change', pushState)

  // Düzenleyici görseli tuvale çizip dışa aktarabilsin diye CORS başlığı ekliyoruz.
  const cors = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
  protocol.handle('mandal', async (req) => {
    const u = new URL(req.url)
    if (u.hostname === 'capture') {
      const buf = capture.preview()
      if (!buf) return new Response('', { status: 404 })
      return new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/jpeg', ...cors } })
    }
    if (u.hostname === 'editor') {
      const buf = editor.serve(u.pathname.replace(/^\//, ''))
      if (!buf) return new Response('', { status: 404 })
      return new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/png', ...cors } })
    }
    if (u.hostname === 'pdfjs') {
      // pdf.js yazı tipleri, karakter haritaları ve wasm çözücüleri
      const rel = path.normalize(decodeURIComponent(u.pathname)).replace(/^[\\/]+/, '')
      const roots = [path.join(__dirname, '../dist/pdfjs'), path.join(__dirname, '../node_modules/pdfjs-dist')]
      const file = roots.map((r) => path.join(r, rel)).find((f) => !rel.includes('..') && fs.existsSync(f))
      if (!file || !/^(cmaps|standard_fonts|wasm)[\\/]/.test(rel)) return new Response('', { status: 404 })
      const type = file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
      return new Response(new Uint8Array(fs.readFileSync(file)), { headers: { 'content-type': type, ...cors } })
    }
    if (u.hostname === 'tool') {
      const p = tools.pathOf(u.pathname.replace(/^\//, ''))
      if (!p || !fs.existsSync(p)) return new Response('', { status: 404 })
      const res = await net.fetch(pathToFileURL(p).toString(), { headers: req.headers })
      const headers = new Headers(res.headers)
      headers.set('access-control-allow-origin', '*')
      return new Response(res.body, { status: res.status, headers })
    }
    const it = store.get(u.pathname.replace(/^\//, ''))
    const thumb = it?.thumb && fs.existsSync(it.thumb) ? it.thumb : it?.kind === 'image' ? it.file : undefined
    const file = u.hostname === 'thumb' ? thumb : u.hostname === 'file' ? it?.file : undefined
    if (!file || !fs.existsSync(file)) return new Response('', { status: 404 })
    const res = await net.fetch(pathToFileURL(file).toString(), { headers: req.headers })
    const headers = new Headers(res.headers)
    headers.set('access-control-allow-origin', '*')
    return new Response(res.body, { status: res.status, headers })
  })
  captureFolder()

  line.create()
  line.startPolling()
  history.load()
  nativeTheme.themeSource = getSettings().theme
  wheel.create()
  wheel.start()
  updater.start(() => getSettings().autoUpdate)

  tray = new TrayMenu({
    capture: () => void capture.start(),
    showLine: () => line.show('shortcut'),
    openApp: () => mainWindow.open(),
  })
  tray.create()

  const s = getSettings()
  clipWatcher.setPaused(s.paused)
  void clipWatcher.start()
  folderWatcher.setFolders(watchedFolders())
  shortcuts.register(true)

  // OCR'ı yarım kalan görseller için sürdür.
  if (s.ocr) for (const it of store.list()) if (it.kind === 'image' && it.file && !it.ocrDone) ocr.add(it.id, it.file)

  if (app.isPackaged) migrateLoginItem()
  if (migrated && app.isPackaged && !isPortable && oldLoginItemWasOn()) setLoginItem(true)
  if (!s.firstRunDone) {
    updateSettings({ firstRunDone: true })
    if (app.isPackaged && !isPortable) setLoginItem(true)
  }
  // Elle açıldıysa (Başlat menüsü, kurulum sonrası) ana pencereyi göster; Windows açılışında sessiz başla.
  if (startupPdfs.length) for (const f of startupPdfs.slice(0, 8)) void pdfEditor.open(f, null, true)
  else if (!startedHidden) mainWindow.open()
})
