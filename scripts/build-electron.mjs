// Ana süreç (main) ve preload dosyalarını esbuild ile tek dosyaya paketler.
import { build } from 'esbuild'
import fs from 'node:fs'

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: false,
  logLevel: 'info',
  // koffi ve sharp yerel (.node) modül içerdiği için paketlenmez, node_modules'tan yüklenir.
  external: ['electron', 'koffi', 'sharp'],
}

await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.js' })
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.js' })

// pdf.js'in ihtiyaç duyduğu yazı tipleri, karakter haritaları ve wasm çözücüleri (lisanslarıyla birlikte)
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  fs.cpSync(`node_modules/pdfjs-dist/${dir}`, `dist/pdfjs/${dir}`, { recursive: true })
}
fs.copyFileSync('node_modules/pdfjs-dist/LICENSE', 'dist/pdfjs/LICENSE')
