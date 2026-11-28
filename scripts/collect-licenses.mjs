// Kurulumla dağıtılan bütün üçüncü taraf bileşenlerin lisans metinlerini licenses/ klasörüne toplar
// ve THIRD-PARTY-NOTICES.txt dosyasını üretir. `npm run build` sırasında çalışır.
import { build } from 'esbuild'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const OUT = 'licenses'
const nm = (p) => path.join('node_modules', p)

/** Bilinen paketlerin ne için kullanıldığı (listede olmayanlar "bağımlılık" olarak yazılır) */
const USES = {
  electron: 'Application runtime (Chromium + Node.js). Chromium credits: LICENSES.chromium.html next to Ahtapot.exe',
  react: 'User interface',
  'react-dom': 'User interface',
  koffi: 'Calls to Windows APIs (clipboard, windows, keyboard, drag detection)',
  sharp: 'Image tools (convert, resize, compress, adjust, frame, collage, metadata)',
  '@img/sharp-win32-x64': 'Prebuilt sharp + libvips binaries for Windows (see the libvips section below)',
  'pdf-lib': 'PDF tools (merge, split, pages, rotate, metadata, images to PDF)',
  'pdfjs-dist': 'PDF page rendering and text extraction',
  jsqr: 'QR code reading',
  yazl: 'Creating ZIP files',
  'extract-zip': 'Extracting ZIP files and the FFmpeg download',
  tar: 'Creating and extracting TAR / TAR.GZ archives',
  docx: 'Writing Word (DOCX) documents',
  pptxgenjs: 'Writing PowerPoint (PPTX) presentations',
  exceljs: 'Reading and writing Excel (XLSX) spreadsheets',
  mammoth: 'Reading Word (DOCX) documents',
  marked: 'Reading Markdown',
  turndown: 'Writing Markdown',
  fflate: 'EPUB and ODS (zip) reading and writing',
  'exif-reader': 'Reading image metadata (EXIF)',
  'electron-updater': 'Automatic updates from GitHub Releases',
  jszip: 'Bundled by docx, pptxgenjs and mammoth (used under the MIT option of its MIT OR GPL-3.0 dual license)',
  '@fontsource-variable/bricolage-grotesque': 'Bricolage Grotesque typeface used in the interface',
}

/** Paketlenen kodun içindeki bütün npm paketlerini esbuild ile bulur (ana süreç + arayüz). */
async function bundledPackages() {
  const common = { bundle: true, write: false, metafile: true, logLevel: 'silent', outdir: path.join(os.tmpdir(), 'ahtapot-lic') }
  const main = await build({ ...common, platform: 'node', format: 'cjs', entryPoints: ['electron/main.ts', 'electron/preload.ts'], external: ['electron', 'koffi', 'sharp'] })
  const ui = await build({
    ...common,
    platform: 'browser',
    format: 'esm',
    splitting: true,
    entryPoints: fs.readdirSync('src', { withFileTypes: true }).flatMap((d) => (d.isDirectory() && fs.existsSync(`src/${d.name}/main.tsx`) ? [`src/${d.name}/main.tsx`] : [])).concat('src/main.tsx'),
    loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty', '.woff2': 'empty', '.woff': 'empty', '.ttf': 'empty' },
  })
  const names = new Set()
  for (const m of [main, ui])
    for (const k of Object.keys(m.metafile.inputs)) {
      const r = k.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/g)
      if (r) names.add(r[r.length - 1].replace('node_modules/', ''))
    }
  // Paketlenmeyen, kurulumla node_modules içinde dağıtılanlar
  for (const n of ['electron', 'koffi', 'sharp', '@img/sharp-win32-x64', '@img/colour', 'detect-libc', 'semver']) names.add(n)
  return [...names].sort((a, b) => (USES[b] ? 1 : 0) - (USES[a] ? 1 : 0) || a.localeCompare(b))
}

const PACKAGES = (await bundledPackages()).map((n) => [n, USES[n] ?? 'Dependency of the components above'])

const MIT_BODY = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`

const licenseFile = (dir) =>
  fs
    .readdirSync(dir)
    .filter((f) => /^(licen[cs]e|copying|notice)/i.test(f))
    .map((f) => path.join(dir, f))

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(path.join(OUT, 'packages'), { recursive: true })
fs.mkdirSync(path.join(OUT, 'texts'), { recursive: true })

const rows = []
for (const [name, use] of PACKAGES) {
  const dir = nm(name)
  if (!fs.existsSync(dir)) throw new Error(`Paket bulunamadı: ${name}`)
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  let files = licenseFile(dir)
  if (!files.length) {
    // Bazı paketler lisans metnini yalnızca README'de verir
    const readme = fs.readdirSync(dir).find((f) => /^readme/i.test(f))
    const text = readme ? fs.readFileSync(path.join(dir, readme), 'utf8') : ''
    const i = text.search(/^#+\s*licen[cs]e/im)
    const tmp = path.join(os.tmpdir(), `lic-${name.replace('/', '_')}.txt`)
    if (i >= 0) fs.writeFileSync(tmp, text.slice(i))
    else if (pkg.license === 'MIT') {
      // Paket lisans metnini içermiyor: package.json'daki MIT beyanı ve yazar adıyla standart metin
      const author = typeof pkg.author === 'string' ? pkg.author : (pkg.author?.name ?? 'the authors')
      fs.writeFileSync(tmp, `(The package declares "license": "MIT" in package.json but ships no license file; standard MIT text below.)\n\nMIT License\n\nCopyright (c) ${author}\n\n${MIT_BODY}`)
    } else throw new Error(`Lisans metni bulunamadı: ${name}`)
    files = [tmp]
  }
  const safe = name.replace('/', '__')
  const text = files.map((f) => fs.readFileSync(f, 'utf8').trim()).join('\n\n----\n\n')
  fs.writeFileSync(path.join(OUT, 'packages', `${safe}.txt`), `${name} ${pkg.version}\n${pkg.homepage ?? ''}\n\n${text}\n`)
  rows.push({ name, version: pkg.version, license: typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license), use, file: `packages/${safe}.txt` })
}

// pdf.js'in yazı tipleri ve wasm çözücülerinin lisansları
for (const dir of ['standard_fonts', 'wasm']) {
  for (const f of fs.readdirSync(nm(`pdfjs-dist/${dir}`)).filter((f) => f.startsWith('LICENSE'))) {
    fs.copyFileSync(nm(`pdfjs-dist/${dir}/${f}`), path.join(OUT, 'packages', `pdfjs-dist__${dir}__${f}.txt`))
  }
}

for (const f of fs.readdirSync('scripts/license-texts')) fs.copyFileSync(path.join('scripts/license-texts', f), path.join(OUT, 'texts', f))
fs.copyFileSync('LICENSE', path.join(OUT, 'Ahtapot-LICENSE.txt'))

const sharpReadme = fs.readFileSync(nm('@img/sharp-win32-x64/README.md'), 'utf8')
const libvipsTable = sharpReadme.slice(sharpReadme.indexOf('This software contains')).trim()
const versions = JSON.parse(fs.readFileSync(nm('@img/sharp-win32-x64/versions.json'), 'utf8'))
const pdfjsVersion = JSON.parse(fs.readFileSync(nm('pdfjs-dist/package.json'), 'utf8')).version

const line = '='.repeat(78)
const out = []
out.push(`Ahtapot — third-party notices
${line}

Bu dosya Ahtapot'un içerdiği açık kaynak bileşenleri ve lisanslarını listeler.
This file lists the open-source components included in Ahtapot and their licenses.

Ahtapot itself is released under the MIT License (Ahtapot-LICENSE.txt).
Full license texts are in the "packages" and "texts" folders next to this file.
`)

out.push(`${line}
1. Components distributed with Ahtapot
${line}
`)
for (const r of rows) out.push(`- ${r.name} ${r.version} — ${r.license}\n  Used for: ${r.use}\n  License text: ${r.file}\n`)

out.push(`- pdf.js standard fonts and WebAssembly decoders (from pdfjs-dist ${pdfjsVersion})
  Foxit fonts (BSD-style), Liberation fonts (SIL OFL 1.1), OpenJPEG (BSD-2-Clause),
  JBIG2 decoder, QCMS (MIT) and QuickJS (MIT). License texts: packages/pdfjs-dist__*.txt
`)

out.push(`${line}
2. libvips and the libraries inside the sharp Windows binaries
${line}

The files libvips-42.dll and libvips-cpp-${versions.vips}.dll (in resources\\app.asar.unpacked\\node_modules\\@img\\sharp-win32-x64\\lib)
are dynamically linked libraries. They can be replaced with modified versions built from source.

Source code and build scripts for these exact binaries:
  https://github.com/lovell/sharp-libvips/releases (the release that builds libvips ${versions.vips})
  https://github.com/libvips/libvips/releases/tag/v${versions.vips}

${libvipsTable}

Library versions in this build: ${Object.entries(versions)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ')}

The GNU LGPL v3 text is in texts/LGPL-3.0.txt and the GNU GPL v3 text (which LGPL v3
refers to) in texts/GPL-3.0.txt. The Mozilla Public License 1.1 (cairo) is in texts/MPL-1.1.txt.
`)

out.push(`${line}
3. FFmpeg (downloaded on request, not included in the installer)
${line}

The video and audio tools use FFmpeg (https://ffmpeg.org). FFmpeg is NOT part of the
Ahtapot installer. When the user chooses "FFmpeg'i indir", Ahtapot downloads an
unmodified Windows build published by the BtbN/FFmpeg-Builds project:
  https://github.com/BtbN/FFmpeg-Builds/releases
verifies its SHA-256 checksum and stores it in %LOCALAPPDATA%\\Ahtapot\\tools\\ffmpeg,
together with its LICENSE.txt. Ahtapot runs ffmpeg.exe and ffprobe.exe as separate
programs.

That build is licensed under the GNU General Public License v3 or later (texts/GPL-3.0.txt).
Source code: https://github.com/FFmpeg/FFmpeg and build scripts: https://github.com/BtbN/FFmpeg-Builds
FFmpeg is a trademark of Fabrice Bellard, originator of the FFmpeg project.
`)

out.push(`${line}
4. Acknowledgements and inspiration
${line}

Tangerine — macOS app by LEAP STUDIO
  The drag-with-a-modifier action wheels and the range of file tools in Ahtapot were
  inspired by Tangerine. Ahtapot is an independent Windows application written from
  scratch; it is not affiliated with or endorsed by LEAP STUDIO and contains no
  Tangerine code.

Tendedero — https://tendedero.app
  The clipboard "clothesline" idea comes from the macOS app Tendedero. Ahtapot is an
  independent Windows application, it is not affiliated with or endorsed by the authors
  of Tendedero, and contains no Tendedero code.

Windows, PowerShell and Windows OCR are trademarks of Microsoft Corporation.
All other trademarks are the property of their respective owners.
`)

fs.writeFileSync(path.join(OUT, 'THIRD-PARTY-NOTICES.txt'), out.join('\n'))
console.log(`licenses/: ${rows.length} paket, THIRD-PARTY-NOTICES.txt yazıldı`)
