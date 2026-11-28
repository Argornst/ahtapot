// ZIP yap / ZIP aç. Çıkarma, zip-slip korumalı extract-zip ile yapılır.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import zlib from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import extract from 'extract-zip'
import * as tar from 'tar'
import yazl from 'yazl'
import { baseOf, checkCancel, extOf, outputFolder, outputNamed, type RunContext } from './util'

export async function create(files: string[], ctx: RunContext, format: string = 'zip') {
  if (format === 'tar' || format === 'tgz') return createTar(files, ctx, format)
  const zip = new yazl.ZipFile()
  const used = new Set<string>()
  const add = (abs: string, rel: string) => {
    const st = fs.statSync(abs)
    if (st.isDirectory()) {
      for (const c of fs.readdirSync(abs)) add(path.join(abs, c), `${rel}/${c}`)
      return
    }
    let name = rel
    for (let i = 2; used.has(name.toLowerCase()); i++) name = rel.replace(/(\.[^./]+)?$/, ` ${i}$1`)
    used.add(name.toLowerCase())
    zip.addFile(abs, name, { mtime: st.mtime })
  }
  for (const f of files) add(f, path.basename(f))
  const name = files.length === 1 ? `${baseOf(files[0])}.zip` : `${baseOf(files[0])} ve ${files.length - 1} dosya.zip`
  const out = outputNamed(ctx, files[0], name)
  await new Promise<void>((resolve, reject) => {
    const ws = fs.createWriteStream(out)
    ws.on('close', resolve)
    ws.on('error', reject)
    zip.outputStream.on('error', reject).pipe(ws)
    zip.end()
    ctx.signal.addEventListener('abort', () => {
      ws.destroy()
      reject(new Error('İptal edildi'))
    })
  }).catch((e) => {
    fs.rmSync(out, { force: true })
    throw e
  })
  ctx.progress(1)
  return [out]
}

async function createTar(files: string[], ctx: RunContext, format: 'tar' | 'tgz') {
  const ext = format === 'tgz' ? 'tar.gz' : 'tar'
  const name = files.length === 1 ? `${baseOf(files[0])}.${ext}` : `${baseOf(files[0])} ve ${files.length - 1} dosya.${ext}`
  const out = outputNamed(ctx, files[0], name)
  // Dosyalar farklı klasörlerde olabilir: her birini kendi klasörüne göre ekle
  const byDir = new Map<string, string[]>()
  for (const f of files) byDir.set(path.dirname(f), [...(byDir.get(path.dirname(f)) ?? []), path.basename(f)])
  if (byDir.size === 1) {
    const [[cwd, names]] = [...byDir]
    await tar.create({ file: out, cwd, gzip: format === 'tgz', portable: true }, names)
  } else {
    // Ayrı klasörlerden: geçici bir klasörde topla
    const tmp = fs.mkdtempSync(path.join(path.dirname(out), '.ahtapot-'))
    try {
      const names: string[] = []
      for (const f of files) {
        let n = path.basename(f)
        for (let i = 2; names.includes(n); i++) n = `${baseOf(f)} ${i}${path.extname(f)}`
        fs.cpSync(f, path.join(tmp, n), { recursive: true })
        names.push(n)
      }
      await tar.create({ file: out, cwd: tmp, gzip: format === 'tgz', portable: true }, names)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }
  ctx.progress(1)
  return [out]
}

/** Windows 10/11'in kendi tar.exe'si (libarchive): RAR ve 7Z açabilir (Windows 11'de). */
function systemTar(file: string, dir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    if (process.platform !== 'win32' || !fs.existsSync(exe)) return reject(new Error('Bu Windows sürümü RAR/7Z açamıyor'))
    const p = spawn(exe, ['-xf', file, '-C', dir], { windowsHide: true })
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', reject)
    p.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(/unsupported|unrecognized|not recognized/i.test(err) ? 'Bu Windows sürümü bu arşivi açamıyor (Windows 11 23H2 ve sonrası gerekir)' : err.trim() || `tar ${code}`)),
    )
  })
}

const archiveBase = (f: string) => path.basename(f).replace(/\.(tar\.gz|tgz|tar|zip|rar|7z|gz)$/i, '')

export async function unzip(files: string[], ctx: RunContext) {
  const outs: string[] = []
  for (let i = 0; i < files.length; i++) {
    checkCancel(ctx)
    const f = files[i]
    ctx.progress(i / files.length, f)
    const lower = f.toLowerCase()
    const ext = extOf(f)
    // Tek dosyalık .gz (ör. rapor.csv.gz): klasör değil dosya çıkar
    if (ext === 'gz' && !lower.endsWith('.tar.gz')) {
      const out = outputNamed(ctx, f, path.basename(f).replace(/\.gz$/i, ''))
      await pipeline(fs.createReadStream(f), zlib.createGunzip(), fs.createWriteStream(out))
      outs.push(out)
      continue
    }
    const dir = outputFolder(ctx, f, archiveBase(f))
    try {
      if (ext === 'zip') await extract(f, { dir: path.resolve(dir) })
      else if (ext === 'tar' || ext === 'tgz' || lower.endsWith('.tar.gz')) await tar.extract({ file: f, cwd: dir, strict: true })
      else await systemTar(f, dir)
    } catch (e) {
      fs.rmSync(dir, { recursive: true, force: true })
      throw new Error(`${path.basename(f)} açılamadı: ${(e as Error).message}`)
    }
    outs.push(dir)
  }
  ctx.progress(1)
  return outs
}
