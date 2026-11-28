import { app, nativeImage, type NativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { ItemKind, LineItem } from '../shared/types'

export interface StoredItem {
  id: string
  kind: ItemKind
  createdAt: number
  hash: string
  source: 'clipboard' | 'folder'
  text?: string
  /** Görsel/video dosyasının tam yolu. */
  file?: string
  /** Dosya bize mi ait (panodan gelip bizim klasörümüze kaydedildi)? İpten alınınca silinir. */
  ownsFile?: boolean
  thumb?: string
  /** Küçük resim üretildiğinde kaynak dosyanın değişiklik zamanı. */
  thumbOf?: number
  width?: number
  height?: number
  name?: string
  ocrText?: string
  ocrDone?: boolean
  /** Sabitlenen öğe sınırdan ve otomatik temizlikten etkilenmez. */
  pinned?: boolean
  /** Koleksiyon adı. Koleksiyondaki öğeler de silinmez. */
  collection?: string
}

/** Sınıra ve otomatik temizliğe tabi mi? */
const isFree = (it: StoredItem) => !it.pinned && !it.collection

const MAX_TEXT = 2_000_000
const UI_TEXT = 4000
const THUMB_HEIGHT = 420
const UNDO_LIMIT = 20

const sha1 = (data: string | Buffer) => crypto.createHash('sha1').update(data).digest('hex')

export const isLink = (text: string) => /^(https?:\/\/|www\.)[^\s]+$/i.test(text.trim()) && text.trim().length < 4000

export class Store extends EventEmitter {
  private items: StoredItem[] = []
  private undo: StoredItem[][] = []
  private saveTimer: NodeJS.Timeout | null = null
  readonly root = path.join(app.getPath('userData'), 'ip')
  readonly itemsDir = path.join(this.root, 'items')
  readonly thumbsDir = path.join(this.root, 'thumbs')
  readonly tmpDir = path.join(this.root, 'tmp')
  private readonly indexFile = path.join(this.root, 'items.json')

  load() {
    for (const d of [this.itemsDir, this.thumbsDir, this.tmpDir]) fs.mkdirSync(d, { recursive: true })
    try {
      const raw = JSON.parse(fs.readFileSync(this.indexFile, 'utf8')) as StoredItem[]
      this.items = raw.filter((it) => !it.file || fs.existsSync(it.file))
    } catch {
      this.items = []
    }
    this.cleanupOrphans()
    // Önceki oturumdan kalan geçici dosyaları temizle.
    for (const f of safeReaddir(this.tmpDir)) safeUnlink(path.join(this.tmpDir, f))
  }

  list(): StoredItem[] {
    return this.items
  }

  get(id: string): StoredItem | undefined {
    return this.items.find((it) => it.id === id)
  }

  canUndo() {
    return this.undo.length > 0
  }

  /** Metin ya da bağlantı ekler. Aynısı zaten ipteyse en başa taşır. */
  addText(text: string): { item: StoredItem; isNew: boolean } | null {
    if (!text.trim() || text.length > MAX_TEXT) return null
    const kind: ItemKind = isLink(text) ? 'link' : 'text'
    const hash = sha1(kind + ':' + text)
    const existing = this.items.find((it) => it.hash === hash)
    if (existing) return { item: this.touch(existing), isNew: false }
    const item: StoredItem = { id: crypto.randomUUID(), kind, createdAt: Date.now(), hash, source: 'clipboard', text }
    this.insert(item)
    return { item, isNew: true }
  }

  /** Panodaki görseli kendi klasörümüze PNG olarak kaydedip ipe asar. */
  addClipboardImage(img: NativeImage, opts: { skipTwin?: boolean } = {}): { item: StoredItem; isNew: boolean } | null {
    if (img.isEmpty()) return null
    const size = img.getSize()
    const hash = sha1(img.toBitmap())
    const existing = this.items.find((it) => it.hash === hash)
    if (existing) return { item: this.touch(existing), isNew: false }
    // Windows 11'de Win+Shift+S hem panoya kopyalar hem de Ekran Görüntüleri klasörüne kaydeder.
    // Aynı boyutta ve birkaç saniye içinde klasörden gelmiş bir görsel varsa ikinci kez asmayalım.
    if (!opts.skipTwin && this.recentTwin('folder', size.width, size.height)) return null
    const id = crypto.randomUUID()
    const file = path.join(this.itemsDir, `${id}.png`)
    fs.writeFileSync(file, img.toPNG())
    const item: StoredItem = {
      id,
      kind: 'image',
      createdAt: Date.now(),
      hash,
      source: 'clipboard',
      file,
      ownsFile: true,
      width: size.width,
      height: size.height,
    }
    this.makeImageThumb(item, img)
    this.insert(item)
    return { item, isNew: true }
  }

  /** İzlenen bir klasörde yeni oluşan görseli ya da videoyu ipe asar (dosya yerinde kalır). */
  async addFolderFile(
    file: string,
    kind: 'image' | 'video',
    opts: { img?: NativeImage; skipTwin?: boolean } = {},
  ): Promise<StoredItem | null> {
    const hash = sha1('file:' + path.resolve(file).toLowerCase())
    if (this.items.some((it) => it.hash === hash)) return null
    const item: StoredItem = {
      id: crypto.randomUUID(),
      kind,
      createdAt: Date.now(),
      hash,
      source: 'folder',
      file,
      ownsFile: false,
      name: path.basename(file),
    }
    if (kind === 'image') {
      const img = opts.img ?? nativeImage.createFromPath(file)
      if (!img.isEmpty()) {
        const size = img.getSize()
        if (!opts.skipTwin && this.recentTwin('clipboard', size.width, size.height)) return null
        item.width = size.width
        item.height = size.height
        this.makeImageThumb(item, img)
      } else {
        // PNG/JPEG dışındaki biçimler (WebP, GIF, BMP) için Windows'un küçük resmini kullan.
        await this.makeShellThumb(item)
        if (!item.thumb) return null
      }
    } else {
      await this.makeShellThumb(item)
    }
    this.insert(item)
    return item
  }

  remove(id: string) {
    const item = this.get(id)
    if (!item) return
    this.items = this.items.filter((it) => it.id !== id)
    this.pushUndo([item])
    this.changed()
  }

  clear() {
    if (!this.items.length) return
    this.pushUndo(this.items)
    this.items = []
    this.changed()
  }

  /** Son ipten alınanları geri asar. */
  restore(): boolean {
    const batch = this.undo.pop()
    if (!batch) return false
    const alive = batch.filter((it) => !it.file || fs.existsSync(it.file))
    const ids = new Set(this.items.map((it) => it.id))
    this.items = [...alive.filter((it) => !ids.has(it.id)), ...this.items].sort((a, b) => b.createdAt - a.createdAt)
    this.changed()
    return true
  }

  /** Sabitlenmemiş ve koleksiyonda olmayan öğelerden en eskileri sınırı aşınca düşer. */
  enforceLimit(max: number) {
    let free = 0
    const dropped: StoredItem[] = []
    const keep: StoredItem[] = []
    for (const it of this.items) {
      if (isFree(it) && ++free > max) dropped.push(it)
      else keep.push(it)
    }
    if (!dropped.length) return
    this.items = keep
    for (const it of dropped) this.deleteFiles(it)
    this.changed()
  }

  /** Belirtilen süreden eski, sabitlenmemiş ve koleksiyonda olmayan öğeleri kalıcı olarak toplar. */
  expire(maxAgeMs: number) {
    const limit = Date.now() - maxAgeMs
    const dropped = this.items.filter((it) => isFree(it) && it.createdAt < limit)
    if (!dropped.length) return 0
    const ids = new Set(dropped.map((it) => it.id))
    this.items = this.items.filter((it) => !ids.has(it.id))
    for (const it of dropped) this.deleteFiles(it)
    this.changed()
    return dropped.length
  }

  /** Birden çok öğeyi ipten alır (tek seferde geri getirilebilir). */
  removeMany(ids: string[]) {
    const set = new Set(ids)
    const batch = this.items.filter((it) => set.has(it.id))
    if (!batch.length) return
    this.items = this.items.filter((it) => !set.has(it.id))
    this.pushUndo(batch)
    this.changed()
  }

  /** pinned null ise: seçilenlerden biri bile sabit değilse hepsini sabitle, değilse hepsini çöz. */
  setPinned(ids: string[], pinned: boolean | null) {
    const list = this.items.filter((it) => ids.includes(it.id))
    if (!list.length) return
    const value = pinned ?? list.some((it) => !it.pinned)
    for (const it of list) it.pinned = value || undefined
    this.changed()
  }

  setCollection(ids: string[], name: string | null) {
    const clean = name?.trim() || undefined
    let any = false
    for (const it of this.items) {
      if (ids.includes(it.id)) {
        it.collection = clean
        any = true
      }
    }
    if (any) this.changed()
  }

  /** Bir koleksiyonun adını değiştirir ya da (to null ise) koleksiyonu kaldırır; öğeler ipte kalır. */
  renameCollection(from: string, to: string | null) {
    let any = false
    for (const it of this.items) {
      if (it.collection === from) {
        it.collection = to?.trim() || undefined
        any = true
      }
    }
    if (any) this.changed()
  }

  collections(): string[] {
    return [...new Set(this.items.map((it) => it.collection).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'tr'))
  }

  /** Metin öğesini düzenler (bağlantıysa bağlantı olarak kalır). */
  updateText(id: string, text: string) {
    const it = this.get(id)
    if (!it || (it.kind !== 'text' && it.kind !== 'link') || !text.trim()) return false
    it.text = text
    it.kind = isLink(text) ? 'link' : 'text'
    it.hash = sha1(it.kind + ':' + text)
    this.changed()
    return true
  }

  setOcr(id: string, text: string | null) {
    const item = this.get(id)
    if (!item) return
    item.ocrDone = true
    if (text) item.ocrText = text
    this.changed()
  }

  /** Görsel Paint gibi bir uygulamada düzenlendiyse küçük resmini yeniler. */
  refreshThumbs() {
    let dirty = false
    for (const it of this.items) {
      if (it.kind !== 'image' || !it.file) continue
      const mtime = mtimeOf(it.file)
      if (mtime && mtime !== it.thumbOf) {
        const img = nativeImage.createFromPath(it.file)
        if (!img.isEmpty()) {
          const size = img.getSize()
          it.width = size.width
          it.height = size.height
          this.makeImageThumb(it, img)
          it.ocrDone = false
          it.ocrText = undefined
          dirty = true
        }
      }
    }
    if (dirty) this.changed()
    return dirty
  }

  /** Arayüze gidecek hafif kopya. */
  toLineItem(it: StoredItem): LineItem {
    const v = it.thumbOf ?? it.createdAt
    return {
      id: it.id,
      kind: it.kind,
      createdAt: it.createdAt,
      text: it.text ? it.text.slice(0, UI_TEXT) : undefined,
      truncated: (it.text?.length ?? 0) > UI_TEXT,
      // Küçük resmi kaybolmuş görseller (eski sürümden taşınan, silinmiş önbellek) asıl dosyayla gösterilir.
      thumbUrl: it.thumb
        ? `mandal://thumb/${it.id}?v=${v}`
        : it.kind === 'image' && it.file
          ? `mandal://file/${it.id}?v=${v}`
          : undefined,
      fileUrl: it.kind === 'video' && it.file ? `mandal://file/${it.id}` : undefined,
      width: it.width,
      height: it.height,
      name: it.name,
      ocrText: it.ocrText ? it.ocrText.slice(0, UI_TEXT) : undefined,
      pinned: it.pinned || undefined,
      collection: it.collection,
    }
  }

  /** Bir metni geçici .txt dosyasına yazar (sürükleme / açma için). */
  textToTempFile(it: StoredItem): string {
    const first = (it.text ?? '').split(/\r?\n/)[0].trim().slice(0, 40).replace(/[\\/:*?"<>|]+/g, ' ').trim()
    const file = path.join(this.tmpDir, `${first || 'not'}.txt`)
    fs.writeFileSync(file, '﻿' + (it.text ?? ''), 'utf8')
    return file
  }

  /** Uygulama kapanırken: geri alma yığınında bekleyen dosyaları sil, kaydı yaz. */
  flush() {
    for (const batch of this.undo) for (const it of batch) this.deleteFiles(it)
    this.undo = []
    this.saveNow()
  }

  // --- iç yardımcılar ---

  private insert(item: StoredItem) {
    this.items.unshift(item)
    this.changed()
  }

  private touch(item: StoredItem) {
    item.createdAt = Date.now()
    this.items = [item, ...this.items.filter((it) => it.id !== item.id)]
    this.changed()
    return item
  }

  private recentTwin(source: 'clipboard' | 'folder', w: number, h: number) {
    const now = Date.now()
    return this.items.some(
      (it) => it.kind === 'image' && it.source === source && it.width === w && it.height === h && now - it.createdAt < 8000,
    )
  }

  private pushUndo(batch: StoredItem[]) {
    this.undo.push(batch)
    while (this.undo.length > UNDO_LIMIT) {
      const old = this.undo.shift()!
      for (const it of old) this.deleteFiles(it)
    }
  }

  private makeImageThumb(item: StoredItem, img: NativeImage) {
    const size = img.getSize()
    const thumbImg = size.height > THUMB_HEIGHT ? img.resize({ height: THUMB_HEIGHT, quality: 'good' }) : img
    const thumb = path.join(this.thumbsDir, `${item.id}.png`)
    fs.writeFileSync(thumb, thumbImg.toPNG())
    item.thumb = thumb
    item.thumbOf = item.file ? mtimeOf(item.file) ?? Date.now() : Date.now()
  }

  private async makeShellThumb(item: StoredItem) {
    if (!item.file) return
    try {
      const img = await nativeImage.createThumbnailFromPath(item.file, { width: 640, height: 400 })
      if (img.isEmpty()) return
      const size = img.getSize()
      item.width = size.width
      item.height = size.height
      const thumb = path.join(this.thumbsDir, `${item.id}.png`)
      fs.writeFileSync(thumb, img.toPNG())
      item.thumb = thumb
      item.thumbOf = mtimeOf(item.file) ?? Date.now()
    } catch {
      // Küçük resim alınamazsa arayüz videonun ilk karesini gösterir.
    }
  }

  private deleteFiles(it: StoredItem) {
    if (it.thumb) safeUnlink(it.thumb)
    if (it.ownsFile && it.file) safeUnlink(it.file)
  }

  private cleanupOrphans() {
    const keep = new Set<string>()
    for (const it of this.items) {
      if (it.file) keep.add(path.resolve(it.file))
      if (it.thumb) keep.add(path.resolve(it.thumb))
    }
    for (const dir of [this.itemsDir, this.thumbsDir]) {
      for (const f of safeReaddir(dir)) {
        const full = path.resolve(dir, f)
        if (!keep.has(full)) safeUnlink(full)
      }
    }
  }

  private changed() {
    this.emit('change')
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.saveNow(), 400)
  }

  private saveNow() {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    try {
      const tmp = this.indexFile + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(this.items))
      fs.renameSync(tmp, this.indexFile)
    } catch (err) {
      console.error('Kayıt yazılamadı', err)
    }
  }
}

function mtimeOf(file: string): number | null {
  try {
    return Math.round(fs.statSync(file).mtimeMs)
  } catch {
    return null
  }
}

function safeUnlink(file: string) {
  try {
    fs.unlinkSync(file)
  } catch {
    /* yoksay */
  }
}

function safeReaddir(dir: string): string[] {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}
