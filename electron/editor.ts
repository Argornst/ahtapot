import { BrowserWindow, dialog, nativeImage, screen, type NativeImage, type WebContents } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { EditorAction, EditorSource, EditorTool } from '../shared/types'
import { loadPage, preloadPath } from './pages'
import type { StoredItem } from './store'

interface Session {
  token: string
  win: BrowserWindow
  kind: 'item' | 'capture' | 'file'
  itemId?: string
  /** Diskteki dosya (Gezgin'den ya da araçlardan açıldıysa) ve mandal://tool belirteci */
  file?: string
  fileToken?: string
  /** Düzenlenen kopyanın yolu (ilk kayıtta belirlenir) */
  savedAs?: string
  /** Yeni alınan ekran görüntüsü (capture) */
  png?: Buffer
  tool?: EditorTool
  width: number
  height: number
  dirty: boolean
  finished: boolean
}

export interface EditorHooks {
  getItem(id: string): StoredItem | undefined
  /** Öğenin dosyası değişti: küçük resmi ve OCR'ı yenile. */
  onItemSaved(id: string): void
  /** Ekran görüntüsü düzenlendi ve "Bitti" dendi: yakalama sonrası görevleri çalıştır. */
  onCaptureDone(img: NativeImage): Promise<void>
  copyImage(img: NativeImage): Promise<void>
  /** Düzenlenen görsel yeni bir dosya olarak ekran görüntüsü klasörüne kaydedilip ipe asılır. */
  saveAsNewItem(img: NativeImage): Promise<string>
  /** Diskteki dosyayı mandal://tool/ üzerinden sunmak için kaydeder */
  registerFile(file: string): string
  iconPath: string
}

/** Görüntü düzenleyici pencerelerini yönetir. */
export class EditorManager {
  private byContents = new Map<number, Session>()
  private byToken = new Map<string, Session>()

  constructor(private hooks: EditorHooks) {}

  /** mandal://editor/<token> — yeni alınan ekran görüntüsünün PNG'si */
  serve(token: string): Buffer | null {
    return this.byToken.get(token)?.png ?? null
  }

  openItem(itemId: string, tool?: EditorTool) {
    const item = this.hooks.getItem(itemId)
    if (!item || item.kind !== 'image' || !item.file) return
    for (const s of this.byContents.values()) {
      if (s.itemId === itemId && !s.win.isDestroyed()) {
        s.win.show()
        s.win.focus()
        return
      }
    }
    const img = nativeImage.createFromPath(item.file)
    const size = img.isEmpty() ? { width: item.width ?? 1280, height: item.height ?? 720 } : img.getSize()
    this.open({ kind: 'item', itemId, tool, width: size.width, height: size.height })
  }

  /** Diskteki bir görseli düzenler. Asıl dosyanın üstüne yazılmaz; yanına "(düzenlendi)" kopyası kaydedilir. */
  openFile(file: string, tool?: EditorTool) {
    for (const s of this.byContents.values()) {
      if (s.file === file && !s.win.isDestroyed()) {
        s.win.show()
        s.win.focus()
        return
      }
    }
    const img = nativeImage.createFromPath(file)
    const size = img.isEmpty() ? { width: 1280, height: 720 } : img.getSize()
    this.open({ kind: 'file', file, fileToken: this.hooks.registerFile(file), tool, width: size.width, height: size.height })
  }

  openCapture(img: NativeImage) {
    const size = img.getSize()
    this.open({ kind: 'capture', png: img.toPNG(), width: size.width, height: size.height })
  }

  source(wc: WebContents): EditorSource | null {
    const s = this.byContents.get(wc.id)
    if (!s) return null
    if (s.kind === 'capture') {
      return { url: `mandal://editor/${s.token}`, kind: 'capture', name: 'Yeni ekran görüntüsü', width: s.width, height: s.height }
    }
    if (s.kind === 'file') {
      return { url: `mandal://tool/${s.fileToken}`, kind: 'item', tool: s.tool, name: path.basename(s.file!), width: s.width, height: s.height }
    }
    const item = s.itemId ? this.hooks.getItem(s.itemId) : undefined
    const v = item?.file ? Math.round(fs.statSync(item.file).mtimeMs) : Date.now()
    return {
      url: `mandal://file/${s.itemId}?v=${v}`,
      kind: 'item',
      tool: s.tool,
      name: item?.name ?? 'Görsel',
      width: s.width,
      height: s.height,
    }
  }

  setDirty(wc: WebContents, dirty: boolean) {
    const s = this.byContents.get(wc.id)
    if (s) s.dirty = dirty
  }

  cancel(wc: WebContents) {
    const s = this.byContents.get(wc.id)
    if (!s) return
    s.finished = true
    s.win.close()
  }

  async result(wc: WebContents, action: EditorAction, bytes: Uint8Array): Promise<{ ok: boolean; message?: string }> {
    const s = this.byContents.get(wc.id)
    if (!s) return { ok: false, message: 'Pencere bulunamadı' }
    const img = nativeImage.createFromBuffer(Buffer.from(bytes))
    if (img.isEmpty()) return { ok: false, message: 'Görüntü oluşturulamadı' }
    try {
      switch (action) {
        case 'copy':
          await this.hooks.copyImage(img)
          return { ok: true, message: 'Panoya kopyalandı' }
        case 'saveAs': {
          const item = s.itemId ? this.hooks.getItem(s.itemId) : undefined
          const src = s.file ?? item?.file
          const base = src ? path.parse(src).name : 'Ekran görüntüsü'
          const dir = src ? path.dirname(src) : undefined
          const res = await dialog.showSaveDialog(s.win, {
            title: 'Farklı kaydet',
            defaultPath: dir ? path.join(dir, `${base} (düzenlendi).png`) : `${base}.png`,
            filters: [
              { name: 'PNG', extensions: ['png'] },
              { name: 'JPEG', extensions: ['jpg', 'jpeg'] },
            ],
          })
          if (res.canceled || !res.filePath) return { ok: false }
          writeImage(res.filePath, img)
          return { ok: true, message: `Kaydedildi: ${path.basename(res.filePath)}` }
        }
        case 'save': {
          if (s.kind === 'capture') {
            const file = await this.hooks.saveAsNewItem(img)
            s.dirty = false
            return { ok: true, message: `Kaydedildi: ${path.basename(file)}` }
          }
          const msg = await this.saveItem(s, img)
          s.dirty = false
          return { ok: true, message: msg }
        }
        case 'done': {
          s.finished = true
          if (s.kind === 'capture') {
            s.win.close()
            await this.hooks.onCaptureDone(img)
          } else {
            await this.saveItem(s, img)
            await this.hooks.copyImage(img)
            s.win.close()
          }
          return { ok: true }
        }
      }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) }
    }
  }

  // --- iç ---

  private async saveItem(s: Session, img: NativeImage): Promise<string> {
    if (s.kind === 'file' && s.file) {
      // Aynı oturumda ikinci kayıt aynı kopyanın üstüne yazılır
      if (!s.savedAs) {
        const p = path.parse(s.file)
        let out = path.join(p.dir, `${p.name} (düzenlendi).png`)
        for (let i = 2; fs.existsSync(out); i++) out = path.join(p.dir, `${p.name} (düzenlendi ${i}).png`)
        s.savedAs = out
      }
      fs.writeFileSync(s.savedAs, img.toPNG())
      return `Kaydedildi: ${path.basename(s.savedAs)}`
    }
    const item = s.itemId ? this.hooks.getItem(s.itemId) : undefined
    if (!item?.file) throw new Error('Öğe artık ipte değil')
    const ext = path.extname(item.file).toLowerCase()
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      writeImage(item.file, img)
      this.hooks.onItemSaved(item.id)
      return 'Kaydedildi'
    }
    // WebP/GIF gibi biçimlerin üstüne yazmak yerine yeni PNG olarak kaydet.
    const file = await this.hooks.saveAsNewItem(img)
    return `Yeni dosya olarak kaydedildi: ${path.basename(file)}`
  }

  private open(init: Omit<Session, 'token' | 'win' | 'dirty' | 'finished'>) {
    const cursor = screen.getCursorScreenPoint()
    const wa = screen.getDisplayNearestPoint(cursor).workArea
    const scale = screen.getDisplayNearestPoint(cursor).scaleFactor || 1
    const want = { width: init.width / scale + 120, height: init.height / scale + 150 }
    const width = Math.round(Math.min(wa.width * 0.95, Math.max(1140, want.width)))
    const height = Math.round(Math.max(660, Math.min(wa.height * 0.92, want.height)))

    const win = new BrowserWindow({
      width,
      height,
      x: Math.round(wa.x + (wa.width - width) / 2),
      y: Math.round(wa.y + (wa.height - height) / 2),
      minWidth: 900,
      minHeight: 560,
      title: init.kind === 'capture' ? 'Ahtapot — Ekran görüntüsünü düzenle' : 'Ahtapot — Düzenle',
      icon: nativeImage.createFromPath(this.hooks.iconPath),
      backgroundColor: '#16171b',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: preloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    })
    win.setMenu(null)
    // Yeni ekran görüntüsü penceresi kapatılırsa sormadan atılmasın.
    const session: Session = { ...init, token: crypto.randomUUID(), win, dirty: init.kind === 'capture', finished: false }
    const wcId = win.webContents.id
    this.byContents.set(wcId, session)
    this.byToken.set(session.token, session)

    win.once('ready-to-show', () => {
      win.show()
      win.focus()
    })
    win.on('close', (e) => {
      if (session.finished || !session.dirty) return
      e.preventDefault()
      const isCapture = session.kind === 'capture'
      const choice = dialog.showMessageBoxSync(win, {
        type: 'question',
        title: 'Ahtapot',
        message: isCapture ? 'Ekran görüntüsü ne olsun?' : 'Değişiklikler kaydedilsin mi?',
        buttons: isCapture ? ['Bitti (kaydet)', 'At', 'İptal'] : ['Kaydet', 'Kaydetme', 'İptal'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      })
      if (choice === 0) win.webContents.send('editor:finish-request')
      else if (choice === 1) {
        session.finished = true
        win.close()
      }
    })
    win.on('closed', () => {
      this.byContents.delete(wcId)
      this.byToken.delete(session.token)
    })
    void loadPage(win, 'editor.html')
  }
}

function writeImage(file: string, img: NativeImage) {
  const ext = path.extname(file).toLowerCase()
  const data = ext === '.jpg' || ext === '.jpeg' ? img.toJPEG(95) : img.toPNG()
  fs.writeFileSync(file, data)
}
