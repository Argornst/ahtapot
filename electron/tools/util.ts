import fs from 'node:fs'
import path from 'node:path'

export class Cancelled extends Error {
  constructor() {
    super('İptal edildi')
  }
}

export interface RunContext {
  /** Çıktı klasörü; boşsa girdinin yanına yazılır */
  outDir: string | null
  signal: AbortSignal
  /** 0–1 arası ilerleme (bütün iş için) */
  progress(p: number, file?: string): void
}

export function checkCancel(ctx: RunContext) {
  if (ctx.signal.aborted) throw new Cancelled()
}

/** Aynı adda dosya varsa "ad 2.ext", "ad 3.ext" … dener. */
export function uniquePath(p: string): string {
  if (!fs.existsSync(p)) return p
  const dir = path.dirname(p)
  const ext = path.extname(p)
  const base = path.basename(p, ext)
  for (let i = 2; ; i++) {
    const c = path.join(dir, `${base} ${i}${ext}`)
    if (!fs.existsSync(c)) return c
  }
}

/**
 * Girdiden çıktı yolu üretir. Uzantı değişiyorsa ek gerekmez ("foto.png" → "foto.webp");
 * aynı uzantıda ek eklenir ("foto.png" → "foto (küçültüldü).png").
 */
export function outputFor(ctx: RunContext, input: string, ext: string, suffix: string): string {
  const dir = ctx.outDir ?? path.dirname(input)
  fs.mkdirSync(dir, { recursive: true })
  const base = path.basename(input, path.extname(input))
  const same = path.extname(input).toLowerCase() === '.' + ext.toLowerCase()
  return uniquePath(path.join(dir, same ? `${base} (${suffix}).${ext}` : `${base}.${ext}`))
}

/** Birden çok dosyanın gideceği yeni bir klasör açar ("rapor (sayfalar)"). */
export function outputFolder(ctx: RunContext, near: string, name: string): string {
  const dir = uniquePath(path.join(ctx.outDir ?? path.dirname(near), name))
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function outputNamed(ctx: RunContext, near: string, fileName: string): string {
  const dir = ctx.outDir ?? path.dirname(near)
  fs.mkdirSync(dir, { recursive: true })
  return uniquePath(path.join(dir, fileName))
}

export const extOf = (p: string) => path.extname(p).slice(1).toLowerCase()
export const baseOf = (p: string) => path.basename(p, path.extname(p))
