import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { AppPage, CaptureWindow, EditorSource, MandalApi, ShortcutState, ShowMode, HistoryEntry, ToolFileInfo, UiState, UpdateStatus, WheelShow } from '../shared/types'
import type { FfmpegStatus, ToolProgress } from '../shared/tools'
import type { PdfEditLoad, PdfSaveResult, SavedSignature } from '../shared/pdfedit'
import type { ComponentStatus } from '../shared/components'

function listen<T extends unknown[]>(channel: string, cb: (...args: T) => void) {
  const handler = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as T))
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: MandalApi = {
  getState: () => ipcRenderer.invoke('state:get') as Promise<UiState>,
  onState: (cb) => listen<[UiState]>('state', cb),
  onShow: (cb) => listen<[ShowMode]>('line:show', cb),
  onHide: (cb) => listen<[]>('line:hide', cb),
  onItemAdded: (cb) => listen<[string]>('item:added', cb),
  copy: (id) => ipcRenderer.invoke('item:copy', id) as Promise<boolean>,
  open: (id) => ipcRenderer.send('item:open', id),
  edit: (id, tool) => ipcRenderer.send('item:edit', id, tool),
  remove: (id) => ipcRenderer.send('item:remove', id),
  copyMany: (ids) => ipcRenderer.invoke('items:copy', ids) as Promise<boolean>,
  pasteItems: (ids) => ipcRenderer.send('items:paste', ids),
  pinItems: (ids, pinned) => ipcRenderer.send('items:pin', ids, pinned),
  removeItems: (ids) => ipcRenderer.send('items:remove', ids),
  restoreItems: () => ipcRenderer.send('items:restore'),
  setCollection: (ids, name) => ipcRenderer.send('items:collection', ids, name),
  renameCollection: (from, to) => ipcRenderer.send('collection:rename', from, to),
  exportItems: (ids) => ipcRenderer.send('items:export', ids),
  updateText: (id, text) => ipcRenderer.invoke('item:update-text', id, text) as Promise<boolean>,
  setLineLayout: (layout) => ipcRenderer.send('line:layout', layout),
  openApp: (page) => ipcRenderer.send('app:open', page),
  startDrag: (id) => ipcRenderer.send('item:drag', id),
  contextMenu: (id) => ipcRenderer.send('item:menu', id),
  setIgnoreMouse: (ignore) => ipcRenderer.send('line:ignore-mouse', ignore),
  requestFocus: () => ipcRenderer.send('line:focus'),
  setSticky: (sticky) => ipcRenderer.send('line:sticky', sticky),
  hide: () => ipcRenderer.send('line:hide'),
  capture: () => ipcRenderer.send('capture:start'),

  captureReady: () => ipcRenderer.send('capture:ready'),
  getCaptureWindows: () => ipcRenderer.invoke('capture:windows') as Promise<CaptureWindow[]>,
  captureDone: (rect) => ipcRenderer.send('capture:done', rect),
  captureCancel: () => ipcRenderer.send('capture:cancel'),

  getShortcuts: () => ipcRenderer.invoke('shortcuts:get') as Promise<ShortcutState>,
  setShortcut: (kind, accel) => ipcRenderer.invoke('shortcuts:set', kind, accel) as Promise<{ ok: boolean; error?: string }>,
  setRecording: (on) => ipcRenderer.send('shortcuts:recording', on),
  closeWindow: () => ipcRenderer.send('window:close'),

  updateSettings: (patch) => ipcRenderer.send('settings:update', patch),
  appAction: (action) => ipcRenderer.send('app:action', action),
  onNavigate: (cb) => listen<[AppPage]>('app:navigate', cb),

  editorSource: () => ipcRenderer.invoke('editor:source') as Promise<EditorSource>,
  editorResult: (action, png) => ipcRenderer.invoke('editor:result', action, png) as Promise<{ ok: boolean; message?: string }>,
  editorCancel: () => ipcRenderer.send('editor:cancel'),
  editorSetDirty: (dirty) => ipcRenderer.send('editor:dirty', dirty),
  onEditorFinishRequest: (cb) => listen<[]>('editor:finish-request', cb),

  toolsRegister: (paths) => ipcRenderer.invoke('tools:register', paths) as Promise<ToolFileInfo[]>,
  toolsPick: () => ipcRenderer.invoke('tools:pick') as Promise<ToolFileInfo[]>,
  toolsTakePending: () => ipcRenderer.invoke('tools:take-pending') as Promise<{ files: ToolFileInfo[]; tool?: string }>,
  toolsRun: (job) => ipcRenderer.invoke('tools:run', job) as Promise<string>,
  toolsCancel: (id) => ipcRenderer.send('tools:cancel', id),
  toolsRead: (token) => ipcRenderer.invoke('tools:read', token) as Promise<Uint8Array | null>,
  toolsOutDir: (token, name) => ipcRenderer.invoke('tools:out-dir', token, name) as Promise<string | null>,
  toolsWrite: (dir, name, bytes) => ipcRenderer.invoke('tools:write', dir, name, bytes) as Promise<string | null>,
  toolsPdfRendered: (token, pages) => ipcRenderer.invoke('tools:pdf-rendered', token, pages) as Promise<{ output: string | null; notes: string[] }>,
  toolsReveal: (p) => ipcRenderer.send('tools:reveal', p),
  toolsOpenPath: (p) => ipcRenderer.send('tools:open-path', p),
  toolsHang: (paths) => ipcRenderer.invoke('tools:hang', paths) as Promise<number>,
  toolsChooseFolder: () => ipcRenderer.send('tools:choose-folder'),
  ffmpegStatus: () => ipcRenderer.invoke('tools:ffmpeg-status') as Promise<FfmpegStatus>,
  ffmpegInstall: () => ipcRenderer.invoke('tools:ffmpeg-install') as Promise<{ ok: boolean; error?: string }>,
  ffmpegRemove: () => ipcRenderer.send('tools:ffmpeg-remove'),
  onToolsProgress: (cb) => listen<[ToolProgress]>('tools:progress', cb),
  onToolsAdd: (cb) => listen<[ToolFileInfo[], string | undefined]>('tools:add', cb),
  onFfmpeg: (cb) => listen<[FfmpegStatus]>('tools:ffmpeg', cb),
  openInTools: (ids) => ipcRenderer.send('tools:open-items', ids),
  hangText: (text) => ipcRenderer.invoke('text:hang', text) as Promise<boolean>,
  pathForFile: (file) => webUtils.getPathForFile(file),
  toolsWriteBeside: (token, name, bytes) => ipcRenderer.invoke('tools:write-beside', token, name, bytes) as Promise<string | null>,
  openFilesInTools: (paths, tool) => ipcRenderer.send('tools:open-files', paths, tool),
  editFile: (file, tool) => ipcRenderer.send('tools:edit-file', file, tool),
  toolsHtmlToPdf: (token, html, name) => ipcRenderer.invoke('tools:html-pdf', token, html, name) as Promise<string | null>,
  toolsReadMeta: (file) => ipcRenderer.invoke('tools:read-meta', file),
  updateStatus: () => ipcRenderer.invoke('update:status') as Promise<UpdateStatus>,
  updateCheck: () => ipcRenderer.send('update:check'),
  updateInstall: () => ipcRenderer.send('update:install'),
  onUpdate: (cb) => listen<[UpdateStatus]>('update:status', cb),
  historyList: () => ipcRenderer.invoke('history:list') as Promise<HistoryEntry[]>,
  historyAdd: (e) => ipcRenderer.send('history:add', e),
  historyRemove: (ids) => ipcRenderer.send('history:remove', ids),
  historyClear: () => ipcRenderer.send('history:clear'),
  onHistory: (cb) => listen<[]>('history:changed', cb),

  onWheel: (cb) => listen<[WheelShow]>('wheel:show', cb),
  onWheelHide: (cb) => listen<[]>('wheel:hide', cb),
  wheelBusy: (busy) => ipcRenderer.send('wheel:busy', busy),
  wheelHide: () => ipcRenderer.send('wheel:hide'),
  wheelDismiss: () => ipcRenderer.send('wheel:dismiss'),
  wheelFileOp: (op, paths) => ipcRenderer.invoke('wheel:file-op', op, paths) as Promise<{ ok: boolean; message?: string; outputs?: string[] }>,

  pdfEditOpen: (p) => ipcRenderer.send('pdfedit:open', p),
  pdfEditLoad: () => ipcRenderer.invoke('pdfedit:load') as Promise<PdfEditLoad | null>,
  pdfEditSave: (req) => ipcRenderer.invoke('pdfedit:save', req) as Promise<PdfSaveResult>,
  pdfEditRaster: (pages) => ipcRenderer.invoke('pdfedit:raster', pages) as Promise<PdfSaveResult>,
  pdfEditDirty: (dirty) => ipcRenderer.send('pdfedit:dirty', dirty),
  pdfEditClose: () => ipcRenderer.send('pdfedit:close'),
  pdfEditReveal: () => ipcRenderer.send('pdfedit:reveal'),
  onPdfEditSaveRequest: (cb) => listen<[]>('pdfedit:save-request', cb),
  onPdfEditReload: (cb) => listen<[]>('pdfedit:reload', cb),
  signaturesList: () => ipcRenderer.invoke('signatures:list') as Promise<SavedSignature[]>,
  signatureSave: (png) => ipcRenderer.invoke('signatures:save', png) as Promise<SavedSignature | null>,
  signatureRemove: (id) => ipcRenderer.send('signatures:remove', id),
  componentsList: () => ipcRenderer.invoke('components:list') as Promise<ComponentStatus[]>,
  componentsRefresh: () => ipcRenderer.invoke('components:refresh') as Promise<ComponentStatus[]>,
  componentInstall: (id) => ipcRenderer.invoke('components:install', id) as Promise<{ ok: boolean; error?: string }>,
  componentRemove: (id) => ipcRenderer.send('components:remove', id),
  onComponents: (cb) => listen<[ComponentStatus[]]>('components', cb),
}

contextBridge.exposeInMainWorld('mandal', api)
