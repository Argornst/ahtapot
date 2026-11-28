// PDF düzenleyici: pencereler, kayıt motoru (pdf-lib + fontkit) ve kayıtlı imzalar.
//
// Arayüz düzenlemeleri yalın çizim komutlarına (DrawOp) çevirip gönderir; burada asıl dosyanın
// bellekteki kopyasına uygulanır. Böylece aynı oturumda kaç kez kaydedilirse kaydedilsin
// değişiklikler asıl belgenin üstüne bir kez çizilir.
import fontkit from '@pdf-lib/fontkit'
import { app, BrowserWindow, dialog, nativeImage, nativeTheme, shell, type WebContents } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  BlendMode,
  concatTransformationMatrix,
  degrees,
  LineCapStyle,
  LineJoinStyle,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFTextField,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib'
import type { DrawOp, FontFamily, PdfEditLoad, PdfRasterPage, PdfSaveRequest, PdfSaveResult, SavedSignature, SavePage, TextStyle } from '../shared/pdfedit'
import { loadPage, preloadPath } from './pages'
import { eraseTextInBoxes, type UserBox } from './pdf-text'

interface Session {
  win: BrowserWindow
  file: string
  /** Açılıştaki dosya; düzenlemeler her kayıtta buna uygulanır */
  orig: Uint8Array
  /** Son kaydedilen yer */
  target?: string
  /** Görüntüye çevrilmeyi bekleyen kayıt */
  pending?: { bytes: Uint8Array; out: string; notes: string[] }
  dirty: boolean
  closing: boolean
}

export interface PdfEditorHooks {
  iconPath: string
  onSaved(input: string, output: string): void
}

const TITLE_BAR_HEIGHT = 48

function themeColors() {
  return nativeTheme.shouldUseDarkColors ? { background: '#0f1f1a', symbol: '#e6f2ed' } : { background: '#ffffff', symbol: '#13201b' }
}

export class PdfEditorManager {
  private sessions = new Map<number, Session>()

  constructor(private hooks: PdfEditorHooks) {
    nativeTheme.on('updated', () => {
      const c = themeColors()
      for (const s of this.sessions.values()) {
        if (s.win.isDestroyed()) continue
        s.win.setBackgroundColor(c.background)
        try {
          s.win.setTitleBarOverlay({ color: c.background, symbolColor: c.symbol, height: TITLE_BAR_HEIGHT })
        } catch {
          /* katman yoksa yoksay */
        }
      }
    })
  }

  /** Dosya verilmezse seçtirir. */
  /** front: başka bir süreçten (Gezgin) istendi; pencereyi öne çıkarmak için zorla */
  async open(file?: string, parent?: BrowserWindow | null, front = false) {
    if (!file) {
      const opts: Electron.OpenDialogOptions = { title: 'Düzenlenecek PDF’i seç', filters: [{ name: 'PDF', extensions: ['pdf'] }], properties: ['openFile', 'multiSelections'] }
      const res = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
      if (res.canceled) return
      for (const f of res.filePaths) await this.open(f)
      return
    }
    file = path.resolve(file)
    for (const s of this.sessions.values()) {
      if (s.file.toLowerCase() === file.toLowerCase() && !s.win.isDestroyed()) {
        if (s.win.isMinimized()) s.win.restore()
        bringToFront(s.win, front)
        return
      }
    }
    let orig: Uint8Array
    try {
      orig = new Uint8Array(fs.readFileSync(file))
    } catch (err) {
      dialog.showErrorBox('Ahtapot', `PDF açılamadı:\n${(err as Error).message}`)
      return
    }
    this.create(file, orig, front)
  }

  has(wc: WebContents) {
    return this.sessions.has(wc.id)
  }

  async load(wc: WebContents): Promise<PdfEditLoad | null> {
    const s = this.sessions.get(wc.id)
    if (!s) return null
    const base: PdfEditLoad = { name: path.basename(s.file), path: s.file, bytes: s.orig.slice(), fonts: [], savedPath: s.target }
    try {
      const doc = await PDFDocument.load(s.orig, { updateMetadata: false })
      base.fonts = doc.getPages().map(pageFontNames)
    } catch (err) {
      if (/encrypt/i.test(String((err as Error).message))) {
        base.error = 'Bu PDF şifreli (düzenlemeye karşı korumalı). Görüntüleyebilirsin ama Ahtapot şimdilik korumalı PDF’leri kaydedemiyor.'
      }
      // Yazı tipi ipuçları olmadan da açılabilir; asıl hatayı pdf.js gösterir.
    }
    return base
  }

  setDirty(wc: WebContents, dirty: boolean) {
    const s = this.sessions.get(wc.id)
    if (s) s.dirty = dirty
  }

  close(wc: WebContents) {
    const s = this.sessions.get(wc.id)
    if (!s) return
    s.closing = true
    s.win.close()
  }

  reveal(wc: WebContents) {
    const s = this.sessions.get(wc.id)
    if (s?.target) shell.showItemInFolder(s.target)
  }

  async save(wc: WebContents, req: PdfSaveRequest): Promise<PdfSaveResult> {
    const s = this.sessions.get(wc.id)
    if (!s) return { ok: false, message: 'Pencere bulunamadı' }
    const out = await this.chooseTarget(s, req.mode)
    if (!out) return { ok: false }
    try {
      const { bytes, raster, notes } = await applyEdits(s.orig, req)
      if (raster.length) {
        s.pending = { bytes, out, notes }
        return { ok: true, raster: { bytes, pages: raster } }
      }
      return this.write(s, out, bytes, notes)
    } catch (err) {
      return { ok: false, message: describeError(err) }
    }
  }

  async raster(wc: WebContents, pages: PdfRasterPage[]): Promise<PdfSaveResult> {
    const s = this.sessions.get(wc.id)
    const p = s?.pending
    if (!s || !p) return { ok: false, message: 'Kayıt bulunamadı' }
    s.pending = undefined
    try {
      const bytes = await rasterizePages(p.bytes, pages)
      return this.write(s, p.out, bytes, [...p.notes, `${pages.length} sayfa karartıldı; bu sayfalardaki yazılar artık seçilemez.`])
    } catch (err) {
      return { ok: false, message: describeError(err) }
    }
  }

  // --- imzalar ---

  private signatureDir() {
    return path.join(app.getPath('userData'), 'imzalar')
  }

  listSignatures(): SavedSignature[] {
    const dir = this.signatureDir()
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.png'))
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .map(({ f }) => ({ id: f.slice(0, -4), url: `data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}` }))
  }

  saveSignature(png: Uint8Array): SavedSignature | null {
    const img = nativeImage.createFromBuffer(Buffer.from(png))
    if (img.isEmpty()) return null
    const dir = this.signatureDir()
    fs.mkdirSync(dir, { recursive: true })
    const id = crypto.randomUUID()
    fs.writeFileSync(path.join(dir, `${id}.png`), Buffer.from(png))
    return { id, url: `data:image/png;base64,${Buffer.from(png).toString('base64')}` }
  }

  removeSignature(id: string) {
    if (!/^[\w-]+$/.test(id)) return
    fs.rmSync(path.join(this.signatureDir(), `${id}.png`), { force: true })
  }

  // --- iç ---

  private async chooseTarget(s: Session, mode: PdfSaveRequest['mode']): Promise<string | null> {
    if (mode === 'overwrite') {
      const choice = await dialog.showMessageBox(s.win, {
        type: 'warning',
        title: 'Ahtapot',
        message: 'Asıl dosyanın üzerine kaydedilsin mi?',
        detail: `${path.basename(s.file)} değiştirilecek. Bu işlem geri alınamaz.`,
        buttons: ['Üzerine kaydet', 'İptal'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      })
      return choice.response === 0 ? s.file : null
    }
    if (mode === 'as') {
      const p = path.parse(s.target ?? s.file)
      const res = await dialog.showSaveDialog(s.win, {
        title: 'Farklı kaydet',
        defaultPath: path.join(p.dir, s.target ? p.base : `${p.name} (düzenlendi).pdf`),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      })
      if (res.canceled || !res.filePath) return null
      return /\.pdf$/i.test(res.filePath) ? res.filePath : `${res.filePath}.pdf`
    }
    if (s.target) return s.target
    const p = path.parse(s.file)
    let out = path.join(p.dir, `${p.name} (düzenlendi).pdf`)
    for (let i = 2; fs.existsSync(out); i++) out = path.join(p.dir, `${p.name} (düzenlendi ${i}).pdf`)
    return out
  }

  private write(s: Session, out: string, bytes: Uint8Array, notes: string[]): PdfSaveResult {
    const tmp = `${out}.ahtapot-${process.pid}.tmp`
    try {
      fs.writeFileSync(tmp, bytes)
      fs.renameSync(tmp, out)
    } catch (err) {
      fs.rmSync(tmp, { force: true })
      const code = (err as NodeJS.ErrnoException).code
      const busy = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES'
      return { ok: false, message: busy ? 'Dosyaya yazılamadı: başka bir programda açık olabilir. Kapatıp yeniden dene ya da “Farklı kaydet”i kullan.' : describeError(err) }
    }
    s.target = out
    s.dirty = false
    if (path.resolve(out).toLowerCase() === path.resolve(s.file).toLowerCase()) {
      // Asıl dosyanın üstüne yazıldı: bundan sonraki düzenlemeler yeni hâline uygulanmalı.
      // Arayüz yeniden yüklenir.
      s.orig = bytes
      s.win.webContents.send('pdfedit:reload')
    }
    this.hooks.onSaved(s.file, out)
    return { ok: true, path: out, message: `Kaydedildi: ${path.basename(out)}`, notes }
  }

  private create(file: string, orig: Uint8Array, front = false) {
    const c = themeColors()
    const win = new BrowserWindow({
      width: 1280,
      height: 860,
      minWidth: 860,
      minHeight: 560,
      show: false,
      title: `${path.basename(file)} — Ahtapot`,
      icon: nativeImage.createFromPath(this.hooks.iconPath),
      backgroundColor: c.background,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: c.background, symbolColor: c.symbol, height: TITLE_BAR_HEIGHT },
      autoHideMenuBar: true,
      webPreferences: { preload: preloadPath(), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
    })
    win.setMenu(null)
    const id = win.webContents.id
    const session: Session = { win, file, orig, dirty: false, closing: false }
    this.sessions.set(id, session)
    win.once('ready-to-show', () => {
      win.maximize()
      bringToFront(win, front)
    })
    win.on('close', (e) => {
      if (session.closing || !session.dirty) return
      e.preventDefault()
      const choice = dialog.showMessageBoxSync(win, {
        type: 'question',
        title: 'Ahtapot',
        message: 'Değişiklikler kaydedilsin mi?',
        detail: session.target ? `Kaydedilecek yer: ${path.basename(session.target)}` : `Asıl dosya değişmez; yanına “(düzenlendi)” ekli bir kopya kaydedilir.`,
        buttons: ['Kaydet', 'Kaydetme', 'İptal'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      })
      if (choice === 0) win.webContents.send('pdfedit:save-request')
      else if (choice === 1) {
        session.closing = true
        win.close()
      }
    })
    win.on('closed', () => this.sessions.delete(id))
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    void loadPage(win, 'pdfedit.html')
  }
}

/** Pencereyi gösterir ve öne getirir. Windows başka süreçlerin öne çıkmasını kısıtlar; Gezgin'den gelen
 *  isteklerde kısa bir "hep üstte" geçişiyle pencere görev çubuğunda yanıp sönmek yerine gerçekten öne gelir. */
function bringToFront(win: BrowserWindow, force: boolean) {
  win.show()
  if (force && process.platform === 'win32') {
    win.setAlwaysOnTop(true)
    win.focus()
    setTimeout(() => {
      if (!win.isDestroyed()) win.setAlwaysOnTop(false)
    }, 250)
  }
  win.moveTop()
  win.focus()
}

// ---------------------------------------------------------------------------
// Kayıt motoru

function describeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  if (/encrypt/i.test(msg)) return 'Bu PDF şifreli (düzenlemeye karşı korumalı); Ahtapot şimdilik korumalı PDF’leri kaydedemiyor.'
  return msg
}

/** Sayfanın kaynaklarındaki yazı tipi adları: "ABCDEF+Calibri-Bold" → "Calibri-Bold" */
function pageFontNames(page: PDFPage): string[] {
  const names = new Set<string>()
  try {
    const res = page.node.Resources()
    const fonts = res?.lookupMaybe(PDFName.of('Font'), PDFDict)
    if (!fonts) return []
    for (const [, ref] of fonts.entries()) {
      const dict = page.doc.context.lookupMaybe(ref, PDFDict)
      const base = dict?.lookupMaybe(PDFName.of('BaseFont'), PDFName)
      if (base) names.add(base.decodeText().replace(/^[A-Z]{6}\+/, ''))
    }
  } catch {
    /* ipucu yoksa olmasın */
  }
  return [...names]
}

const hex = (c: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim())
  const n = m ? parseInt(m[1], 16) : 0
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

// --- yazı tipleri ---

type Variant = 0 | 1 | 2 | 3 // düz, kalın, eğik, kalın eğik

const FONT_FILES: Record<FontFamily, { files: [string, string, string, string]; fallback?: FontFamily }> = {
  arial: { files: ['arial.ttf', 'arialbd.ttf', 'ariali.ttf', 'arialbi.ttf'] },
  times: { files: ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf'] },
  courier: { files: ['cour.ttf', 'courbd.ttf', 'couri.ttf', 'courbi.ttf'] },
  calibri: { files: ['calibri.ttf', 'calibrib.ttf', 'calibrii.ttf', 'calibriz.ttf'], fallback: 'arial' },
  segoe: { files: ['segoeui.ttf', 'segoeuib.ttf', 'segoeuii.ttf', 'segoeuiz.ttf'], fallback: 'arial' },
  georgia: { files: ['georgia.ttf', 'georgiab.ttf', 'georgiai.ttf', 'georgiaz.ttf'], fallback: 'times' },
  verdana: { files: ['verdana.ttf', 'verdanab.ttf', 'verdanai.ttf', 'verdanaz.ttf'], fallback: 'arial' },
  tahoma: { files: ['tahoma.ttf', 'tahomabd.ttf', 'tahoma.ttf', 'tahomabd.ttf'], fallback: 'arial' },
}

/** Windows dışı (geliştirme ve testler) için ölçüleri eşdeğer açık yazı tipleri */
const FREE_FILES: Partial<Record<FontFamily, [string, string, string, string]>> = {
  arial: ['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf', 'LiberationSans-Italic.ttf', 'LiberationSans-BoldItalic.ttf'],
  times: ['LiberationSerif-Regular.ttf', 'LiberationSerif-Bold.ttf', 'LiberationSerif-Italic.ttf', 'LiberationSerif-BoldItalic.ttf'],
  courier: ['LiberationMono-Regular.ttf', 'LiberationMono-Bold.ttf', 'LiberationMono-Italic.ttf', 'LiberationMono-BoldItalic.ttf'],
}

function fontDirs(): string[] {
  const dirs = [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts')]
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'))
  dirs.push('/usr/share/fonts/truetype/liberation', '/usr/share/fonts/truetype/liberation2', '/usr/share/fonts/truetype/dejavu')
  return dirs
}

function findFile(names: string[]): string | null {
  for (const dir of fontDirs()) {
    for (const n of names) {
      const p = path.join(dir, n)
      if (fs.existsSync(p)) return p
    }
  }
  return null
}

/** Ailenin istenen biçimdeki dosyası; yoksa en yakını (kalın eğik → kalın → düz; aile → yedek aile → Arial). */
export function resolveFontFile(family: FontFamily, v: Variant): string {
  const order: Variant[] = v === 3 ? [3, 1, 2, 0] : v === 0 ? [0] : [v, 0]
  const families: FontFamily[] = [family]
  if (FONT_FILES[family].fallback) families.push(FONT_FILES[family].fallback!)
  if (!families.includes('arial')) families.push('arial')
  for (const f of families) {
    for (const vv of order) {
      const p = findFile([FONT_FILES[f].files[vv], ...(FREE_FILES[f] ? [FREE_FILES[f]![vv]] : [])])
      if (p) return p
    }
  }
  const last = findFile(['DejaVuSans.ttf'])
  if (last) return last
  throw new Error('Yazı tipi bulunamadı (Windows\\Fonts içinde Arial olmalı).')
}

class FontCache {
  private cache = new Map<string, Promise<PDFFont>>()
  constructor(private doc: PDFDocument) {}
  get(style: Pick<TextStyle, 'family' | 'bold' | 'italic'>): Promise<PDFFont> {
    const v = ((style.bold ? 1 : 0) + (style.italic ? 2 : 0)) as Variant
    const file = resolveFontFile(style.family, v)
    let f = this.cache.get(file)
    if (!f) {
      f = this.doc.embedFont(fs.readFileSync(file), { subset: true, features: { liga: false } })
      this.cache.set(file, f)
    }
    return f
  }
}

// --- uygulama ---

/** Görünüm alanında (y yukarı) çizer; matris sayfanın kendi koordinatlarına çevirir. */
async function drawOps(doc: PDFDocument, page: PDFPage, matrix: number[] | null, H: number, ops: DrawOp[], fonts: FontCache) {
  if (!ops.length) return
  page.pushOperators(pushGraphicsState())
  if (matrix) page.pushOperators(concatTransformationMatrix(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]))
  page.pushOperators(setLineJoin(LineJoinStyle.Round))
  for (const op of ops) {
    switch (op.k) {
      case 'text': {
        const text = op.text.replace(/[\u0000-\u001f\u007f]/g, '')
        if (!text) break
        const font = await fonts.get(op.style)
        page.drawText(text, { x: op.x, y: H - op.baseline, size: op.style.size, font, color: hex(op.style.color) })
        break
      }
      case 'rect':
        page.drawRectangle({
          x: op.x,
          y: H - op.y - op.h,
          width: op.w,
          height: op.h,
          color: op.fill ? hex(op.fill) : undefined,
          borderColor: op.stroke ? hex(op.stroke) : undefined,
          borderWidth: op.stroke ? (op.width ?? 1) : 0,
          opacity: op.opacity,
          borderOpacity: op.opacity,
          blendMode: op.multiply ? BlendMode.Multiply : undefined,
        })
        break
      case 'ellipse':
        page.drawEllipse({
          x: op.cx,
          y: H - op.cy,
          xScale: op.rx,
          yScale: op.ry,
          color: op.fill ? hex(op.fill) : undefined,
          borderColor: op.stroke ? hex(op.stroke) : undefined,
          borderWidth: op.stroke ? (op.width ?? 1) : 0,
          opacity: op.opacity,
          borderOpacity: op.opacity,
        })
        break
      case 'path':
        page.drawSvgPath(op.d, {
          x: 0,
          y: H,
          color: op.fill ? hex(op.fill) : undefined,
          borderColor: op.stroke ? hex(op.stroke) : undefined,
          borderWidth: op.stroke ? op.width : 0,
          opacity: op.opacity,
          borderOpacity: op.opacity,
          borderLineCap: LineCapStyle.Round,
        })
        break
      case 'image': {
        const img = op.mime === 'png' ? await doc.embedPng(op.data) : await doc.embedJpg(op.data)
        page.drawImage(img, { x: op.x, y: H - op.y - op.h, width: op.w, height: op.h })
        break
      }
    }
  }
  page.pushOperators(popGraphicsState())
}

/** Görünüm alanındaki kutu (y aşağı) → PDF kullanıcı alanı */
function toUserBox(e: { x: number; y: number; w: number; h: number }, H: number, m: number[] | null): UserBox {
  const pts = [
    [e.x, H - e.y],
    [e.x + e.w, H - e.y - e.h],
  ].map(([u, v]) => (m ? [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]] : [u, v]))
  return { x0: Math.min(pts[0][0], pts[1][0]), y0: Math.min(pts[0][1], pts[1][1]), x1: Math.max(pts[0][0], pts[1][0]), y1: Math.max(pts[0][1], pts[1][1]) }
}

/** Sayfanın üst düğümlerden miras aldığı özellikleri kendine yazar (sayfa taşınınca kaybolmasın). */
function pinInherited(page: PDFPage) {
  page.node.normalize()
  const mb = page.getMediaBox()
  page.setMediaBox(mb.x, mb.y, mb.width, mb.height)
  if (page.node.CropBox()) {
    const cb = page.getCropBox()
    page.setCropBox(cb.x, cb.y, cb.width, cb.height)
  }
  page.setRotation(page.getRotation())
}

/** Silinen sayfalardaki form alanlarını formdan çıkarır (sahipsiz alan kalmasın). */
function removeFieldsOn(doc: PDFDocument, pages: PDFPage[], notes: string[]) {
  if (!pages.length) return
  const refs = new Set(pages.map((p) => p.ref.toString()))
  let form
  try {
    form = doc.getForm()
  } catch {
    return
  }
  let removed = 0
  for (const field of form.getFields()) {
    try {
      const widgets = field.acroField.getWidgets()
      if (!widgets.length) continue
      const onDeleted = widgets.every((w) => {
        const p = w.P()
        return p instanceof PDFRef && refs.has(p.toString())
      })
      if (onDeleted) {
        form.removeField(field)
        removed++
      }
    } catch {
      /* alan çıkarılamadıysa bırak */
    }
  }
  if (removed) notes.push(`Silinen sayfalardaki ${removed} form alanı da kaldırıldı.`)
}

export async function applyEdits(orig: Uint8Array, req: PdfSaveRequest): Promise<{ bytes: Uint8Array; raster: number[]; notes: string[] }> {
  const doc = await PDFDocument.load(orig, { updateMetadata: false })
  doc.registerFontkit(fontkit)
  const fonts = new FontCache(doc)
  const notes: string[] = []
  const src = doc.getPages()

  // 1) Form alanları (sayfalar yer değiştirmeden önce)
  const fieldNames = Object.keys(req.form)
  if (fieldNames.length || req.flatten) {
    const form = doc.getForm()
    let failed = 0
    for (const name of fieldNames) {
      const v = req.form[name]
      try {
        const f = form.getField(name)
        if (f instanceof PDFTextField) {
          const text = String(v)
          const max = f.getMaxLength()
          f.setText(max !== undefined && text.length > max ? text.slice(0, max) : text)
        } else if (f instanceof PDFCheckBox) {
          if (v) f.check()
          else f.uncheck()
        } else if (f instanceof PDFRadioGroup) {
          if (typeof v === 'string' && v && v !== 'Off') f.select(v)
          else f.clear()
        } else if (f instanceof PDFDropdown || f instanceof PDFOptionList) {
          if (typeof v === 'string' && v) f.select(v)
          else f.clear()
        }
      } catch {
        failed++
      }
    }
    if (failed) notes.push(`${failed} form alanı doldurulamadı.`)
    // Türkçe harfler için Unicode yazı tipiyle görünümleri yenile
    const ui = await fonts.get({ family: 'arial', bold: false, italic: false })
    try {
      form.updateFieldAppearances(ui)
    } catch {
      notes.push('Bazı form alanlarının görünümü yenilenemedi.')
    }
    if (req.flatten) {
      try {
        form.flatten({ updateFieldAppearances: false })
      } catch {
        notes.push('Form düzleştirilemedi; alanlar doldurulmuş hâliyle kaldı.')
      }
    }
  }

  // 2) Asıl sayfalar: düzenlenen satırların eski harflerini sil, sonra çiz
  let covered = 0
  for (const p of req.pages) {
    if (p.src === null) continue
    const page = src[p.src]
    if (!page) throw new Error('Sayfa bulunamadı')
    const ops = [...p.ops]
    if (p.erase?.length) {
      const boxes = p.erase.map((e) => toUserBox(e, p.h, p.matrix))
      let counts: number[]
      try {
        counts = eraseTextInBoxes(doc, page, boxes)
      } catch {
        counts = boxes.map(() => 0)
      }
      // Harflerin çoğu silinemediyse (ör. yazı bir form nesnesinin içinde) eski satır zemin rengiyle örtülür
      const covers: DrawOp[] = []
      p.erase.forEach((e, k) => {
        if (counts[k] < Math.max(1, e.chars * 0.75)) {
          covers.push({ k: 'rect', x: e.x, y: e.y, w: e.w, h: e.h, fill: e.bg })
          covered++
        }
      })
      ops.unshift(...covers)
    }
    await drawOps(doc, page, p.matrix, p.h, ops, fonts)
  }
  if (covered) notes.push(`${covered} satırın eski yazısı silinemedi, üstü örtüldü.`)

  // 3) Sıra, silme, boş sayfa
  const unchanged = req.pages.length === src.length && req.pages.every((p, i) => p.src === i)
  let final: PDFPage[] = src
  if (!unchanged) {
    const kept = new Set(req.pages.map((p) => p.src).filter((n): n is number => n !== null))
    removeFieldsOn(
      doc,
      src.filter((_, i) => !kept.has(i)),
      notes,
    )
    src.forEach(pinInherited)
    for (let i = doc.getPageCount() - 1; i >= 0; i--) doc.removePage(i)
    final = []
    const used = new Set<number>()
    for (const [i, p] of req.pages.entries()) {
      if (p.src !== null && !used.has(p.src)) {
        used.add(p.src)
        final.push(doc.insertPage(i, src[p.src]))
      } else {
        const blank = doc.insertPage(i, [p.w, p.h])
        await drawOps(doc, blank, p.matrix, p.h, p.ops, fonts)
        final.push(blank)
      }
    }
  }
  for (const [i, p] of req.pages.entries()) {
    if (p.rotate) final[i].setRotation(degrees((((final[i].getRotation().angle + p.rotate) % 360) + 360) % 360))
  }

  const raster = req.pages.flatMap((p, i) => (p.redact ? [i] : []))
  const bytes = await doc.save()
  return { bytes, raster, notes }
}

/** Karartma yapılan sayfaları, arayüzün çizdiği görüntüyle değiştirir: altındaki metin tamamen silinir. */
export async function rasterizePages(bytes: Uint8Array, pages: PdfRasterPage[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false })
  const all = doc.getPages()
  removeFieldsOn(
    doc,
    pages.map((p) => all[p.index]).filter(Boolean),
    [],
  )
  for (const p of [...pages].sort((a, b) => a.index - b.index)) {
    if (p.index < 0 || p.index >= doc.getPageCount()) continue
    const img = await doc.embedPng(p.png)
    const page = doc.insertPage(p.index, [p.w, p.h])
    page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h })
    doc.removePage(p.index + 1)
  }
  return doc.save()
}

export type { SavePage }
