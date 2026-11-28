// Uygulama simgelerini hazırlar. Kaynaklar (tasarımcının verdiği dosyalar):
//   build/icon-source.ico  Windows simgesi (16–256 piksel)
//   build/logo.png         512 piksel, saydam zeminli amblem
// Çalıştırma: node scripts/make-icons.mjs
import fs from 'node:fs'
import sharp from 'sharp'

const ICO = 'build/icon-source.ico'
const LOGO = 'build/logo.png'

const png = (n) => sharp(LOGO).resize(n, n, { kernel: 'lanczos3', fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()

// Kurulum, uygulama ve tepsi simgesi: verilen .ico olduğu gibi (Windows boyutu kendisi seçer)
fs.copyFileSync(ICO, 'build/icon.ico')
fs.copyFileSync(ICO, 'assets/tray.ico')
fs.writeFileSync('build/icon.png', await png(512))
fs.writeFileSync('assets/icon.png', await png(256))
fs.writeFileSync('assets/tray.png', await png(32))
console.log('simgeler yazıldı')
