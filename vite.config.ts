import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Geliştirme sırasında Vite'in satır içi scriptleri CSP'ye takılmasın diye
// içerik güvenlik politikasını yalnızca üretim derlemesinde bırakıyoruz.
const stripCspInDev = (): Plugin => ({
  name: 'strip-csp-in-dev',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''),
})

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), stripCspInDev()],
  server: { port: 5179, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
    // Ayrı pencereler: ip, ekran görüntüsü seçici, düzenleyici, ana pencere
    rolldownOptions: {
      input: {
        index: 'index.html',
        capture: 'capture.html',
        app: 'app.html',
        editor: 'editor.html',
        wheel: 'wheel.html',
        float: 'float.html',
        pdfedit: 'pdfedit.html',
      },
    },
  },
})
