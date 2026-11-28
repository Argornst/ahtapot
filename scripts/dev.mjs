// Geliştirme modu: Vite sunucusunu başlatır, ana süreci derler ve Electron'u açar.
// Ana süreç dosyaları değişince Electron'u yeniden başlatır.
import { createServer } from 'vite'
import { context } from 'esbuild'
import { spawn } from 'node:child_process'
import electronPath from 'electron'

const server = await createServer({ configFile: 'vite.config.ts' })
await server.listen()
const url = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5179/'

let child = null
const restart = () => {
  if (child) {
    child.removeAllListeners('exit')
    child.kill()
  }
  child = spawn(electronPath, ['.'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: url },
  })
  child.on('exit', () => {
    server.close()
    process.exit(0)
  })
}

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: 'inline',
  external: ['electron', 'koffi'],
}
let first = true
const reload = {
  name: 'reload',
  setup(b) {
    b.onEnd((r) => {
      if (r.errors.length) return
      if (first) return
      restart()
    })
  },
}
const main = await context({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.js', plugins: [reload] })
const preload = await context({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.js', plugins: [reload] })
await main.rebuild()
await preload.rebuild()
first = false
restart()
await main.watch()
await preload.watch()
