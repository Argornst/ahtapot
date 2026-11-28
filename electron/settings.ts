import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../shared/types'

export const DEFAULT_SHORTCUT = 'Control+Alt+Space'
export const DEFAULT_CAPTURE_SHORTCUT = 'Control+Alt+S'

const defaults: Settings = {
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
  sounds: true,
  ocr: true,
  shortcut: DEFAULT_SHORTCUT,
  captureShortcut: DEFAULT_CAPTURE_SHORTCUT,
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
  firstRunDone: false,
}

const file = () => path.join(app.getPath('userData'), 'settings.json')

let current: Settings = { ...defaults }
const listeners = new Set<(s: Settings, prev: Settings) => void>()

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'))
    current = {
      ...defaults,
      ...raw,
      afterCapture: { ...defaults.afterCapture, ...(raw.afterCapture ?? {}) },
      dragWheels: { ...defaults.dragWheels, ...(raw.dragWheels ?? {}) },
      formatDefaults: { ...defaults.formatDefaults, ...(raw.formatDefaults ?? {}) },
    }
  } catch {
    current = { ...defaults }
  }
  return current
}

export function getSettings(): Settings {
  return current
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const prev = current
  current = { ...current, ...patch }
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true })
    fs.writeFileSync(file(), JSON.stringify(current, null, 2))
  } catch (err) {
    console.error('Ayarlar kaydedilemedi', err)
  }
  for (const l of listeners) l(current, prev)
  return current
}

export function onSettingsChange(cb: (s: Settings, prev: Settings) => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export const defaultCaptureFolder = () => path.join(app.getPath('documents'), 'Ahtapot', 'Ekran Görüntüleri')

export const defaultToolsFolder = () => path.join(app.getPath('documents'), 'Ahtapot', 'Araçlar')

/** Araç çıktılarının klasörü; null: girdinin yanına. */
export function toolsOutDir(s: Settings = current): string | null {
  return s.toolsOutput === 'folder' ? s.toolsOutputFolder || defaultToolsFolder() : null
}

/** Ekran görüntülerinin kaydedileceği klasör (yoksa oluşturur). */
export function captureFolder(s: Settings = current): string {
  const dir = s.captureFolder || defaultCaptureFolder()
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch (err) {
    console.warn('Ekran görüntüsü klasörü oluşturulamadı', dir, err)
  }
  return dir
}

export function autoCleanMs(s: Settings): number | null {
  const day = 24 * 60 * 60 * 1000
  return s.autoClean === '1d' ? day : s.autoClean === '7d' ? 7 * day : s.autoClean === '30d' ? 30 * day : null
}

/** Üst kenarda kaç milisaniye beklenince ipin ineceği. */
export function triggerDelay(s: Settings): number | null {
  switch (s.trigger) {
    case 'fast':
      return 250
    case 'normal':
      return 550
    case 'slow':
      return 1000
    case 'shortcut':
      return null
  }
}

/** Öğe yüksekliği (piksel). */
export function itemHeight(s: Settings): number {
  return s.itemSize === 'small' ? 104 : s.itemSize === 'large' ? 196 : 144
}
