// Altyazı dönüştürme: SRT ↔ VTT ↔ düz metin
import fs from 'node:fs'
import type { ToolOptions } from '../../shared/tools'
import { checkCancel, extOf, outputFor, type RunContext } from './util'

interface Cue {
  start: string
  end: string
  text: string
}

/** SRT ya da VTT'yi okur. Zamanlar "00:00:01.500" biçiminde tutulur. */
function parse(src: string): Cue[] {
  const text = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const blocks = text.split(/\n{2,}/)
  const cues: Cue[] = []
  for (const b of blocks) {
    const lines = b.split('\n').filter((l) => l.trim() !== '')
    const i = lines.findIndex((l) => l.includes('-->'))
    if (i < 0) continue
    const [a, z] = lines[i].split('-->').map((t) => t.trim().split(/\s+/)[0])
    const norm = (t: string) => {
      const p = t.replace(',', '.').split(':')
      if (p.length === 2) p.unshift('00')
      return `${p[0].padStart(2, '0')}:${p[1].padStart(2, '0')}:${p[2].padStart(6, '0')}`
    }
    cues.push({ start: norm(a), end: norm(z), text: lines.slice(i + 1).join('\n') })
  }
  return cues
}

const stripTags = (t: string) => t.replace(/<[^>]+>/g, '').replace(/\{\\[^}]+\}/g, '')

export async function convert(files: string[], o: ToolOptions, ctx: RunContext) {
  const format = o.format === 'vtt' || o.format === 'txt' ? o.format : 'srt'
  const outs: string[] = []
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    ctx.progress(i / files.length, files[i])
    const cues = parse(fs.readFileSync(files[i], 'utf8'))
    if (!cues.length) throw new Error(`${files[i].split(/[\\/]/).pop()}: altyazı satırı bulunamadı`)
    let body: string
    if (format === 'vtt') body = 'WEBVTT\n\n' + cues.map((c) => `${c.start} --> ${c.end}\n${c.text}`).join('\n\n') + '\n'
    else if (format === 'srt') body = cues.map((c, n) => `${n + 1}\n${c.start.replace('.', ',')} --> ${c.end.replace('.', ',')}\n${stripTags(c.text)}`).join('\n\n') + '\n'
    else body = cues.map((c) => stripTags(c.text)).join('\n')
    const out = outputFor(ctx, files[i], format, extOf(files[i]) === format ? 'yeni' : 'dönüştürüldü')
    fs.writeFileSync(out, (format === 'txt' ? '\uFEFF' : '') + body.replace(/\n/g, '\r\n'))
    outs.push(out)
  }
  ctx.progress(1)
  return outs
}
