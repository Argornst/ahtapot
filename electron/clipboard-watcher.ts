import { clipboard, ClipboardItem, nativeImage, type NativeImage } from 'electron'
import { EventEmitter } from 'node:events'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { native } from './native'

/**
 * Panoyu izler. Windows'ta GetClipboardSequenceNumber ile yalnızca pano gerçekten
 * değiştiğinde okur; böylece sürekli büyük görselleri okuyup işlemci harcamaz.
 * (Electron 44+ pano API'si asenkrondur: read()/readText()/write().)
 *
 * Olaylar: 'text' (string), 'image' (NativeImage)
 */
export class ClipboardWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | null = null
  private busy = false
  private lastSeq: number | null = null
  private selfSeq: number | null = null
  private selfHash: string | null = null
  private lastSignature = ''
  private paused = false

  async start() {
    // Açılıştaki pano içeriğini yeni kopyalama sayma.
    this.lastSeq = native.clipboardSequence()
    if (this.lastSeq === null) this.lastSignature = await this.signature()
    this.timer = setInterval(() => void this.tick(), native.available() ? 300 : 1000)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  setPaused(paused: boolean) {
    this.paused = paused
  }

  // --- panoya yazma (kendi yazdıklarımızı yeni kopya saymayız) ---

  async writeText(text: string) {
    await clipboard.writeText(text)
    await this.markSelfWrite(text)
  }

  async writeImage(img: NativeImage) {
    const png = img.toPNG()
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])
    await this.markSelfWrite(img.toBitmap())
  }

  /** Dosyayı panoya "dosya" olarak koyar (Gezgin'e, sohbet uygulamalarına yapıştırılabilir). */
  async writeFile(file: string) {
    await this.writeFiles([file])
  }

  async writeFiles(files: string[]) {
    const list = files.map((f) => pathToFileURL(f).href).join('\r\n')
    await clipboard.write([new ClipboardItem({ 'text/uri-list': list })])
    await this.markSelfWrite('files:' + files.join('|'))
  }

  private async markSelfWrite(source: string | Buffer) {
    this.selfSeq = native.clipboardSequence()
    this.selfHash = hash(source)
    if (this.selfSeq !== null) this.lastSeq = this.selfSeq
    else this.lastSignature = await this.signature()
  }

  // --- izleme ---

  private async tick() {
    if (this.busy) return
    this.busy = true
    try {
      const seq = native.clipboardSequence()
      if (seq !== null) {
        if (seq === this.lastSeq) return
        this.lastSeq = seq
        if (seq === this.selfSeq) return
      } else {
        // Yedek yöntem (Windows API yoksa): içerik imzası karşılaştır.
        const sig = await this.signature()
        if (sig === this.lastSignature) return
        this.lastSignature = sig
      }
      if (this.paused) return
      if (this.isPrivate()) return
      await this.readAndEmit()
    } catch (err) {
      console.warn('Pano okunamadı', err)
    } finally {
      this.busy = false
    }
  }

  private async readAndEmit() {
    // Excel/Word gibi uygulamalar metnin yanında bir de resim koyar; metin varsa metni tercih et.
    const text = await clipboard.readText()
    if (text && text.trim()) {
      if (this.selfHash && hash(text) === this.selfHash) return
      this.selfHash = null
      this.emit('text', text)
      return
    }
    const img = await readClipboardImage()
    if (img && !img.isEmpty()) {
      if (this.selfHash && hash(img.toBitmap()) === this.selfHash) return
      this.selfHash = null
      this.emit('image', img)
    }
  }

  /**
   * Parola yöneticileri ve bazı uygulamalar kopyaladıklarını pano geçmişine
   * girmesin diye işaretler. Bunları asla ipe asmayız.
   */
  private isPrivate(): boolean {
    if (process.platform !== 'win32') return false
    if (native.hasClipboardFormat('ExcludeClipboardContentFromMonitorProcessing')) return true
    if (native.hasClipboardFormat('Clipboard Viewer Ignore')) return true
    for (const name of ['CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard']) {
      if (native.readClipboardDword(name) === 0) return true
    }
    return false
  }

  private async signature(): Promise<string> {
    try {
      const items = await clipboard.read()
      const types = items.flatMap((i) => i.types).join(',')
      const text = await clipboard.readText()
      let img = ''
      for (const item of items) {
        if (item.types.includes('image/png')) {
          const blob = (await item.getType('image/png')) as Blob
          img = String(blob.size)
          break
        }
      }
      return `${types}|${hash(text)}|${img}`
    } catch {
      return this.lastSignature
    }
  }
}

async function readClipboardImage(): Promise<NativeImage | null> {
  const items = await clipboard.read()
  for (const type of ['image/png', 'image/jpeg']) {
    for (const item of items) {
      if (!item.types.includes(type)) continue
      const blob = (await item.getType(type)) as Blob
      const img = nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer()))
      if (!img.isEmpty()) return img
    }
  }
  return null
}

function hash(data: string | Buffer) {
  return crypto.createHash('sha1').update(data).digest('hex')
}
