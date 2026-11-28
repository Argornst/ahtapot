// Video ve ses araçları: FFmpeg komut satırı ile.
import fs from 'node:fs'
import type { MetaField, ToolId, ToolOptions } from '../../shared/tools'
import type { FfmpegManager } from './ffmpeg'
import { baseOf, checkCancel, extOf, outputFor, type RunContext } from './util'

const AUDIO_OUT = ['mp3', 'm4a', 'wav', 'flac', 'opus', 'ogg', 'aiff', 'wma'] as const
const VIDEO_KEEP = ['mp4', 'mov', 'm4v', 'mkv', 'webm']

function audioCodec(ext: string, quality: 'high' | 'normal' | 'low' = 'normal'): string[] {
  const kbps = quality === 'high' ? 192 : quality === 'low' ? 96 : 160
  switch (ext) {
    case 'mp3':
      return ['-c:a', 'libmp3lame', '-q:a', quality === 'low' ? '6' : '2']
    case 'wav':
      return ['-c:a', 'pcm_s16le']
    case 'flac':
      return ['-c:a', 'flac']
    case 'opus':
    case 'webm':
      return ['-c:a', 'libopus', '-b:a', `${Math.min(kbps, 128)}k`]
    case 'ogg':
      return ['-c:a', 'libvorbis', '-q:a', quality === 'low' ? '3' : '5']
    case 'aiff':
      return ['-c:a', 'pcm_s16be']
    case 'wma':
    case 'wmv':
      return ['-c:a', 'wmav2', '-b:a', `${kbps}k`]
    case 'avi':
      return ['-c:a', 'libmp3lame', '-q:a', '3']
    default:
      return ['-c:a', 'aac', '-b:a', `${kbps}k`]
  }
}

/** Kaba kalite seviyesi → H.264 CRF / VP9 CRF */
function videoCodec(ext: string, level: 'light' | 'medium' | 'strong' | 'keep' = 'keep'): string[] {
  if (ext === 'wmv') {
    const q = { keep: 3, light: 5, medium: 8, strong: 12 }[level]
    return ['-c:v', 'wmv2', '-q:v', String(q)]
  }
  if (ext === 'webm') {
    const crf = { keep: 31, light: 34, medium: 38, strong: 44 }[level]
    return ['-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4']
  }
  const crf = { keep: 20, light: 24, medium: 28, strong: 32 }[level]
  return ['-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p']
}

const fastStart = (ext: string) => (ext === 'mp4' || ext === 'mov' || ext === 'm4v' ? ['-movflags', '+faststart'] : [])

/** Aynı kapta kalabiliyorsa onu, kalamıyorsa MP4 (ses için M4A) döner. */
const keepVideoExt = (f: string) => (VIDEO_KEEP.includes(extOf(f)) ? extOf(f) : 'mp4')
const keepAudioExt = (f: string) => ((AUDIO_OUT as readonly string[]).includes(extOf(f)) ? extOf(f) : 'm4a')

const SUFFIX: Partial<Record<ToolId, string>> = {
  'media-compress': 'sıkıştırıldı',
  'media-trim': 'kırpıldı',
  'media-mute': 'sessiz',
  'media-resize': 'yeniden boyutlandı',
  'media-loudnorm': 'ses dengelendi',
  'media-strip': 'temiz',
  'media-convert': 'dönüştürüldü',
  'media-audio': 'ses',
  'media-gif': 'gif',
  'media-snapshot': 'kare',
  'meta-edit': 'bilgiler',
}

const t = (n: number) => n.toFixed(3)

export async function run(ff: FfmpegManager, tool: ToolId, files: string[], o: ToolOptions, ctx: RunContext, notes: string[]) {
  if (!ff.installed()) throw new Error('FFmpeg kurulu değil')
  const outs: string[] = []
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    const f = files[i]
    ctx.progress(i / files.length, f)
    const info = await ff.probe(f)
    const isVideo = info.video && !['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'aif'].includes(extOf(f))
    const start = Math.max(0, o.start ?? 0)
    const end = o.end && o.end > start ? Math.min(o.end, info.duration || o.end) : info.duration
    let duration = info.duration
    let ext: string
    let args: string[]
    const input = ['-i', f]
    switch (tool) {
      case 'media-convert': {
        ext = (o.format ?? (isVideo ? 'mp4' : 'mp3')).toLowerCase()
        const audioOnly = (AUDIO_OUT as readonly string[]).includes(ext)
        if (audioOnly && !info.audio) throw new Error(`${baseOf(f)}: dosyada ses yok`)
        args = [...input, ...(audioOnly ? ['-vn', ...audioCodec(ext, 'high')] : [...videoCodec(ext), ...(info.audio ? audioCodec(ext) : ['-an']), ...fastStart(ext)])]
        break
      }
      case 'media-compress': {
        ext = keepVideoExt(f)
        const level = o.level ?? 'medium'
        const vf = o.maxHeight ? ['-vf', `scale=-2:'min(ih,${o.maxHeight})'`] : []
        args = [...input, ...vf, ...videoCodec(ext, level), ...(info.audio ? audioCodec(ext, level === 'strong' ? 'low' : 'normal') : ['-an']), ...fastStart(ext)]
        break
      }
      case 'media-trim': {
        if (!(end > start)) throw new Error('Bitiş, başlangıçtan sonra olmalı')
        ext = isVideo ? keepVideoExt(f) : keepAudioExt(f)
        duration = end - start
        args = ['-ss', t(start), ...input, '-t', t(duration), ...(isVideo ? [...videoCodec(ext), ...(info.audio ? audioCodec(ext, 'high') : ['-an']), ...fastStart(ext)] : ['-vn', ...audioCodec(ext, 'high')])]
        break
      }
      case 'media-audio': {
        if (!info.audio) throw new Error(`${baseOf(f)}: videoda ses yok`)
        ext = o.format && (AUDIO_OUT as readonly string[]).includes(o.format) ? o.format : 'mp3'
        args = [...input, '-vn', ...audioCodec(ext, 'high')]
        break
      }
      case 'media-mute':
        ext = keepVideoExt(f)
        args = [...input, '-map', '0:v', ...(ext === extOf(f) ? ['-c:v', 'copy'] : videoCodec(ext)), '-an', ...fastStart(ext)]
        break
      case 'media-resize': {
        ext = keepVideoExt(f)
        const h = o.maxHeight ?? 720
        args = [...input, '-vf', `scale=-2:${h}:flags=lanczos`, ...videoCodec(ext, 'light'), ...(info.audio ? ['-c:a', 'copy'] : ['-an']), ...fastStart(ext)]
        if (ext !== extOf(f) && info.audio) args.splice(args.indexOf('-c:a'), 2, ...audioCodec(ext))
        break
      }
      case 'media-gif': {
        ext = 'gif'
        const fps = Math.max(2, Math.min(30, o.fps ?? 12))
        const w = Math.max(80, Math.min(1920, o.width ?? 480))
        duration = Math.min(end - start, 60)
        args = [
          '-ss', t(start), '-t', t(duration), ...input,
          '-filter_complex', `fps=${fps},scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
          '-loop', '0',
        ]
        if (end - start > 60) notes.push(`${baseOf(f)}: GIF en fazla 60 saniye olabilir; ilk 60 saniye alındı.`)
        break
      }
      case 'media-snapshot': {
        ext = 'png'
        const at = Math.max(0, Math.min(o.at ?? 0, Math.max(0, info.duration - 0.05)))
        duration = 0
        args = ['-ss', t(at), ...input, '-frames:v', '1', '-update', '1']
        break
      }
      case 'media-loudnorm':
        ext = isVideo ? keepVideoExt(f) : keepAudioExt(f)
        if (!info.audio) throw new Error(`${baseOf(f)}: dosyada ses yok`)
        args = [...input, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', ...(isVideo ? (ext === extOf(f) ? ['-c:v', 'copy'] : videoCodec(ext)) : ['-vn']), ...audioCodec(ext, 'high'), ...fastStart(ext)]
        break
      case 'media-strip':
        ext = extOf(f)
        args = [...input, '-map', '0', '-map_metadata', '-1', '-map_chapters', '-1', '-c', 'copy', ...fastStart(ext)]
        break
      case 'meta-edit': {
        ext = extOf(f)
        const m = o.meta ?? {}
        const tags: [string, string | undefined][] = [
          ['title', m.title],
          ['artist', m.author],
          ['album', m.album],
          ['comment', m.comment],
          ['copyright', m.copyright],
        ]
        args = [...input, '-map', '0', '-c', 'copy', ...tags.filter(([, v]) => v !== undefined).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), ...fastStart(ext)]
        break
      }
      default:
        throw new Error(`Bilinmeyen araç: ${tool}`)
    }
    const out = outputFor(ctx, f, ext, SUFFIX[tool] ?? 'yeni')
    try {
      await ff.run([...args, out], {
        signal: ctx.signal,
        duration,
        onProgress: (p) => ctx.progress((i + p) / files.length, f),
      })
    } catch (e) {
      fs.rmSync(out, { force: true })
      throw e
    }
    if (tool === 'media-compress' && fs.statSync(out).size >= fs.statSync(f).size) {
      fs.rmSync(out, { force: true })
      notes.push(`${baseOf(f)}: zaten sıkıştırılmış; daha küçük hale getirilemedi. “Güçlü” seviyesini ya da daha düşük çözünürlüğü dene.`)
      continue
    }
    outs.push(out)
  }
  ctx.progress(1)
  return outs
}

/** Video/ses etiketleri (başlık, sanatçı, albüm, açıklama, telif) */
export async function readMeta(ff: FfmpegManager, file: string): Promise<Partial<Record<MetaField, string>>> {
  if (!ff.installed()) return {}
  const tags = await ff.tags(file)
  const get = (...keys: string[]) => keys.map((k) => tags[k] ?? tags[k.toUpperCase()]).find(Boolean) ?? ''
  return { title: get('title'), author: get('artist', 'author'), album: get('album'), comment: get('comment', 'description'), copyright: get('copyright') }
}
