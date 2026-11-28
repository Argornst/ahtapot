// Görsel araçları: sharp (libvips) ile. Bütün işlemler EXIF yönüne göre önce düzeltilir.
import fs from 'node:fs'
import sharp from 'sharp'

type Sharp = ReturnType<typeof sharp>
type OverlayOptions = NonNullable<Parameters<Sharp['composite']>[0]>[number]
import exifReader from 'exif-reader'
import { FRAME_BACKGROUNDS, type MetaField, type ToolOptions } from '../../shared/tools'
import { checkCancel, extOf, outputFor, outputNamed, baseOf, type RunContext } from './util'

sharp.cache(false)

export type ImageFormat = 'png' | 'jpg' | 'webp' | 'avif' | 'tiff' | 'gif'

const norm = (ext: string): ImageFormat | null => {
  if (ext === 'jpeg' || ext === 'jpg') return 'jpg'
  if (ext === 'tif' || ext === 'tiff') return 'tiff'
  if (ext === 'png' || ext === 'webp' || ext === 'avif' || ext === 'gif') return ext
  return null
}

const load = (file: string) => sharp(file, { animated: extOf(file) === 'gif', limitInputPixels: 268_402_689 }).rotate()

/** Biçime göre kodlayıcı ayarı. quality: 1–100 */
function encode(img: Sharp, format: ImageFormat, quality = 85, compress = false): Sharp {
  switch (format) {
    case 'jpg':
      return img.flatten({ background: '#ffffff' }).jpeg({ quality, mozjpeg: true })
    case 'png':
      return compress ? img.png({ palette: true, quality, effort: 10, compressionLevel: 9 }) : img.png({ compressionLevel: 9 })
    case 'webp':
      return img.webp({ quality, effort: compress ? 6 : 4 })
    case 'avif':
      return img.avif({ quality: Math.round(quality * 0.75), effort: compress ? 6 : 4 })
    case 'tiff':
      return img.tiff({ compression: 'lzw' })
    case 'gif':
      return img.gif({ effort: compress ? 10 : 7 })
  }
}

async function eachImage(files: string[], ctx: RunContext, fn: (file: string) => Promise<string | null>): Promise<string[]> {
  const out: string[] = []
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    ctx.progress(i / files.length, files[i])
    const r = await fn(files[i])
    if (r) out.push(r)
  }
  ctx.progress(1)
  return out
}

export function convert(files: string[], o: ToolOptions, ctx: RunContext) {
  if (o.format === 'bmp' || o.format === 'ico') {
    const kind = o.format
    return eachImage(files, ctx, async (f) => {
      const out = outputFor(ctx, f, kind, 'dönüştürüldü')
      fs.writeFileSync(out, kind === 'bmp' ? await toBmp(f) : await toIco(f))
      return out
    })
  }
  const format = (norm(o.format ?? 'png') ?? 'png') as ImageFormat
  const ext = format === 'jpg' ? 'jpg' : format
  return eachImage(files, ctx, async (f) => {
    const out = outputFor(ctx, f, ext, 'dönüştürüldü')
    await encode(load(f), format, o.quality ?? 90).toFile(out)
    return out
  })
}

/** 24 bit BMP (saydam yerler beyaz olur; BMP'yi açan her program okur) */
async function toBmp(file: string): Promise<Buffer> {
  const { data, info } = await load(file).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  const row = Math.ceil((w * 3) / 4) * 4
  const size = 54 + row * h
  const buf = Buffer.alloc(size)
  buf.write('BM', 0)
  buf.writeUInt32LE(size, 2)
  buf.writeUInt32LE(54, 10)
  buf.writeUInt32LE(40, 14)
  buf.writeInt32LE(w, 18)
  buf.writeInt32LE(h, 22)
  buf.writeUInt16LE(1, 26)
  buf.writeUInt16LE(24, 28)
  buf.writeUInt32LE(row * h, 34)
  buf.writeInt32LE(3780, 38)
  buf.writeInt32LE(3780, 42)
  for (let y = 0; y < h; y++) {
    const dst = 54 + (h - 1 - y) * row
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 3
      buf[dst + x * 3] = data[s + 2]
      buf[dst + x * 3 + 1] = data[s + 1]
      buf[dst + x * 3 + 2] = data[s]
    }
  }
  return buf
}

/** Windows simgesi: 16–256 piksel arası yedi boyut, her biri PNG olarak */
async function toIco(file: string): Promise<Buffer> {
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const src = await load(file).ensureAlpha().png().toBuffer()
  const pngs = await Promise.all(
    sizes.map((n) => sharp(src).resize(n, n, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' }).png().toBuffer()),
  )
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  sizes.forEach((n, i) => {
    const e = 6 + i * 16
    header[e] = n === 256 ? 0 : n
    header[e + 1] = n === 256 ? 0 : n
    header.writeUInt16LE(1, e + 4)
    header.writeUInt16LE(32, e + 6)
    header.writeUInt32LE(pngs[i].length, e + 8)
    header.writeUInt32LE(offset, e + 12)
    offset += pngs[i].length
  })
  return Buffer.concat([header, ...pngs])
}

/** Fotoğraf düzenleme: parlaklık, kontrast, doygunluk, sıcaklık, netlik ve filtreler */
export function adjust(files: string[], o: ToolOptions, ctx: RunContext) {
  return eachImage(files, ctx, async (f) => {
    const format = norm(extOf(f)) ?? 'png'
    let img = load(f)
    const b = 1 + (o.brightness ?? 0) / 100
    const sat = Math.max(0, 1 + (o.saturation ?? 0) / 100)
    const c = 1 + (o.contrast ?? 0) / 100
    const warm = (o.warmth ?? 0) * 0.35
    let preset = { b: 1, s: 1, c: 1 }
    if (o.preset === 'vivid') preset = { b: 1.02, s: 1.35, c: 1.1 }
    if (o.preset === 'fade') preset = { b: 1.06, s: 0.75, c: 0.85 }
    img = img.modulate({ brightness: b * preset.b, saturation: sat * preset.s })
    const cc = c * preset.c
    img = img.linear([cc, cc, cc], [128 * (1 - cc) + warm, 128 * (1 - cc), 128 * (1 - cc) - warm])
    if (o.preset === 'bw') img = img.grayscale()
    if (o.preset === 'sepia')
      img = img.recomb([
        [0.393, 0.769, 0.189],
        [0.349, 0.686, 0.168],
        [0.272, 0.534, 0.131],
      ])
    if ((o.sharpen ?? 0) > 0) img = img.sharpen({ sigma: 0.5 + (o.sharpen! / 100) * 1.5 })
    const out = outputFor(ctx, f, format === 'jpg' ? extOf(f) : format, 'düzenlendi')
    await encode(img, format, 92).toFile(out)
    return out
  })
}

/** EXIF'teki başlık, yazar, telif ve açıklama */
export async function readMeta(file: string): Promise<Partial<Record<MetaField, string>>> {
  const m = await sharp(file).metadata()
  if (!m.exif) return {}
  try {
    const exif = exifReader(m.exif) as { Image?: Record<string, unknown> }
    const img = exif.Image ?? {}
    const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\0+$/, '').trim() : Buffer.isBuffer(v) ? xpString(v) : '')
    return {
      title: str(img.XPTitle) || str(img.DocumentName),
      author: str(img.Artist) || str(img.XPAuthor),
      copyright: str(img.Copyright),
      comment: str(img.ImageDescription) || str(img.XPComment),
    }
  } catch {
    return {}
  }
}

/** Windows'un XP* alanları UTF-16LE tutar */
const xpString = (b: Buffer) => b.toString('utf16le').replace(/\0+$/, '').trim()

export function writeMeta(files: string[], o: ToolOptions, ctx: RunContext) {
  return eachImage(files, ctx, async (f) => {
    const format = norm(extOf(f)) ?? 'png'
    const meta = o.meta ?? {}
    const IFD0: Record<string, string> = {}
    if (meta.title) IFD0.DocumentName = meta.title
    if (meta.author) IFD0.Artist = meta.author
    if (meta.copyright) IFD0.Copyright = meta.copyright
    if (meta.comment) IFD0.ImageDescription = meta.comment
    const out = outputFor(ctx, f, format === 'jpg' ? extOf(f) : format, 'bilgiler')
    // Görüntü yeniden kodlanmadan önce yönü uygulanır; EXIF yalnızca yazılan alanlarla kurulur.
    await encode(load(f).withExif({ IFD0 }), format, 95).toFile(out)
    return out
  })
}

export function resize(files: string[], o: ToolOptions, ctx: RunContext) {
  return eachImage(files, ctx, async (f) => {
    const img = load(f)
    const meta = await sharp(f).rotate().metadata()
    const w0 = meta.autoOrient?.width ?? meta.width ?? 0
    const h0 = meta.autoOrient?.height ?? meta.height ?? 0
    let w: number | undefined
    let h: number | undefined
    if (o.resizeMode === 'width' && o.width) w = o.width
    else if (o.resizeMode === 'height' && o.height) h = o.height
    else {
      const pct = Math.max(1, Math.min(400, o.percent ?? 50)) / 100
      w = Math.max(1, Math.round(w0 * pct))
      h = Math.max(1, Math.round(h0 * pct))
    }
    const format = norm(extOf(f)) ?? 'png'
    const out = outputFor(ctx, f, format === 'jpg' ? extOf(f) : format, 'boyutlandırıldı')
    await encode(img.resize({ width: w, height: h, fit: w && h ? 'fill' : 'inside', kernel: 'lanczos3' }), format, 92).toFile(out)
    return out
  })
}

export function compress(files: string[], o: ToolOptions, ctx: RunContext, notes: string[]) {
  const q = o.level === 'strong' ? 55 : o.level === 'light' ? 85 : 72
  return eachImage(files, ctx, async (f) => {
    const format = norm(extOf(f)) ?? 'png'
    const out = outputFor(ctx, f, format === 'jpg' ? extOf(f) : format, 'sıkıştırıldı')
    let img = load(f)
    if (o.maxHeight) img = img.resize({ width: o.maxHeight, height: o.maxHeight, fit: 'inside', withoutEnlargement: true })
    await encode(img, format, q, true).toFile(out)
    const before = fs.statSync(f).size
    const after = fs.statSync(out).size
    if (after >= before) {
      fs.rmSync(out, { force: true })
      notes.push(`${baseOf(f)}: zaten olabildiğince küçük, değiştirilmedi.`)
      return null
    }
    return out
  })
}

export function rotate(files: string[], o: ToolOptions, ctx: RunContext) {
  return eachImage(files, ctx, async (f) => {
    const format = norm(extOf(f)) ?? 'png'
    let img = load(f)
    if (o.rotate) img = sharp(await img.toBuffer()).rotate(o.rotate)
    if (o.flip === 'h') img = img.flop()
    if (o.flip === 'v') img = img.flip()
    const out = outputFor(ctx, f, format === 'jpg' ? extOf(f) : format, 'döndürüldü')
    await encode(img, format, 95).toFile(out)
    return out
  })
}

export function strip(files: string[], _o: ToolOptions, ctx: RunContext) {
  return eachImage(files, ctx, async (f) => {
    const format = norm(extOf(f)) ?? 'png'
    const out = outputFor(ctx, f, format === 'jpg' ? extOf(f) : format, 'temiz')
    // sharp varsayılan olarak bütün meta verileri (EXIF, XMP, IPTC, GPS) atar.
    await encode(load(f), format, 95).toFile(out)
    return out
  })
}

// ---------- çerçeve ve kolaj ----------

const esc = (s: string) => s.replace(/[^#0-9a-fA-F]/g, '')

function backgroundSvg(id: string | undefined, w: number, h: number): Buffer | null {
  const bg = FRAME_BACKGROUNDS.find((b) => b.id === id) ?? FRAME_BACKGROUNDS[0]
  if (!bg.stops.length) return null
  const fill =
    bg.stops.length === 1
      ? esc(bg.stops[0])
      : 'url(#g)'
  const defs =
    bg.stops.length > 1
      ? `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${bg.stops
          .map((c, i) => `<stop offset="${i / (bg.stops.length - 1)}" stop-color="${esc(c)}"/>`)
          .join('')}</linearGradient></defs>`
      : ''
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${defs}<rect width="100%" height="100%" fill="${fill}"/></svg>`)
}

async function canvas(id: string | undefined, w: number, h: number): Promise<Sharp> {
  const svg = backgroundSvg(id, w, h)
  if (svg) return sharp(await sharp(svg).png().toBuffer())
  return sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
}

export function frame(files: string[], o: ToolOptions, ctx: RunContext) {
  return eachImage(files, ctx, async (f) => {
    const { data, info } = await load(f).ensureAlpha().png().toBuffer({ resolveWithObject: true })
    const w = info.width
    const h = info.height
    const scale = Math.max(1, Math.min(w, h) / 700)
    const pad = Math.round((Math.max(w, h) * (o.padding ?? 8)) / 100)
    const r = Math.round((o.radius ?? 14) * scale)
    const W = w + pad * 2
    const H = h + pad * 2
    const layers: OverlayOptions[] = []
    if (o.shadow !== false && pad > 0) {
      const blur = Math.max(6, Math.round(pad / 3))
      const shadow = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><filter id="s" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><rect x="${pad}" y="${pad + Math.round(blur / 2)}" width="${w}" height="${h}" rx="${r}" fill="#000" fill-opacity="0.38" filter="url(#s)"/></svg>`
      layers.push({ input: await sharp(Buffer.from(shadow)).png().toBuffer(), left: 0, top: 0 })
    }
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" fill="#fff"/></svg>`)
    const rounded = await sharp(data).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
    layers.push({ input: rounded, left: pad, top: pad })
    const out = outputFor(ctx, f, 'png', 'çerçeveli')
    await (await canvas(o.background, W, H)).composite(layers).png({ compressionLevel: 9 }).toFile(out)
    return out
  })
}

export async function collage(files: string[], o: ToolOptions, ctx: RunContext) {
  const imgs: { buf: Buffer; w: number; h: number }[] = []
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    ctx.progress((i / files.length) * 0.6, files[i])
    const { data, info } = await load(files[i]).ensureAlpha().png().toBuffer({ resolveWithObject: true })
    imgs.push({ buf: data, w: info.width, h: info.height })
  }
  const layout = o.layout ?? 'grid'
  const sizes = imgs.map((i) => (layout === 'column' ? i.w : i.h)).sort((a, b) => a - b)
  const median = sizes[Math.floor(sizes.length / 2)]
  const gap = Math.round((o.gap ?? 2) * (Math.min(median, 1600) / 100))
  const pad = gap
  const parts: OverlayOptions[] = []
  let W = 0
  let H = 0
  if (layout === 'row' || layout === 'column') {
    const side = Math.min(median, 1600)
    let pos = pad
    for (const im of imgs) {
      const buf = await sharp(im.buf)
        .resize(layout === 'row' ? { height: side } : { width: side })
        .png()
        .toBuffer({ resolveWithObject: true })
      parts.push({ input: buf.data, left: layout === 'row' ? pos : pad, top: layout === 'row' ? pad : pos })
      pos += (layout === 'row' ? buf.info.width : buf.info.height) + gap
    }
    W = layout === 'row' ? pos - gap + pad : side + pad * 2
    H = layout === 'row' ? side + pad * 2 : pos - gap + pad
  } else {
    const cols = Math.ceil(Math.sqrt(imgs.length))
    const rows = Math.ceil(imgs.length / cols)
    const ratios = imgs.map((i) => i.h / i.w).sort((a, b) => a - b)
    const cw = Math.min(1000, imgs.map((i) => i.w).sort((a, b) => a - b)[Math.floor(imgs.length / 2)])
    const ch = Math.round(cw * ratios[Math.floor(ratios.length / 2)])
    for (let i = 0; i < imgs.length; i++) {
      const buf = await sharp(imgs[i].buf)
        .resize({ width: cw, height: ch, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer()
      parts.push({ input: buf, left: pad + (i % cols) * (cw + gap), top: pad + Math.floor(i / cols) * (ch + gap) })
    }
    W = pad * 2 + cols * cw + (cols - 1) * gap
    H = pad * 2 + rows * ch + (rows - 1) * gap
  }
  checkCancel(ctx)
  ctx.progress(0.8)
  const out = outputNamed(ctx, files[0], `Kolaj ${new Date().toISOString().slice(0, 10)}.png`)
  await (await canvas(o.background ?? 'kagit', W, H)).composite(parts).png({ compressionLevel: 9 }).toFile(out)
  ctx.progress(1)
  return [out]
}

/** PDF'e gömmek için görseli JPEG ya da PNG baytlarına çevirir. */
export async function forPdf(file: string): Promise<{ bytes: Buffer; type: 'jpg' | 'png'; width: number; height: number }> {
  const ext = extOf(file)
  const img = load(file)
  if (ext === 'jpg' || ext === 'jpeg') {
    const { data, info } = await img.jpeg({ quality: 92, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    return { bytes: data, type: 'jpg', width: info.width, height: info.height }
  }
  const { data, info } = await img.png().toBuffer({ resolveWithObject: true })
  return { bytes: data, type: 'png', width: info.width, height: info.height }
}

export async function info(file: string) {
  const m = await sharp(file).metadata()
  return { width: m.autoOrient?.width ?? m.width, height: m.autoOrient?.height ?? m.height, format: m.format }
}
