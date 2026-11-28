// LibreOffice ile dönüştürme (Word, Excel, PowerPoint, OpenDocument → PDF ve diğer Office biçimleri).
import fs from 'node:fs'
import path from 'node:path'
import { fileKind, OFFICE_FORMATS, type ToolOptions } from '../../shared/tools'
import type { LibreOfficeManager } from '../components/libreoffice'
import { checkCancel, extOf, outputFor, type RunContext } from './util'

const CSV_NOTE = 'CSV’ye tablonun yalnızca ilk sayfası yazılır.'

export async function convert(lo: LibreOfficeManager, files: string[], o: ToolOptions, ctx: RunContext, notes: string[]): Promise<string[]> {
  const outs: string[] = []
  for (const [i, f] of files.entries()) {
    checkCancel(ctx)
    ctx.progress(i / files.length, f)
    const kind = fileKind(f)
    const allowed = OFFICE_FORMATS[kind] ?? []
    const format = o.format && allowed.includes(o.format) ? o.format : 'pdf'
    if (o.format && format !== o.format) notes.push(`${f.split(/[\\/]/).pop()}: ${o.format.toUpperCase()} bu dosya için yapılamıyor, PDF yapıldı.`)
    const tmp = await lo.convert(f, format, ctx.signal)
    const dest = outputFor(ctx, f, format, 'dönüştürüldü')
    try {
      fs.renameSync(tmp, dest)
    } catch {
      fs.copyFileSync(tmp, dest)
    }
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true })
    if (format === 'csv' && extOf(f) !== 'csv' && !notes.includes(CSV_NOTE)) notes.push(CSV_NOTE)
    outs.push(dest)
  }
  ctx.progress(1)
  return [...new Set(outs)]
}
