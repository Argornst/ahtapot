import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

async function boot() {
  // Tarayıcıda (Electron dışında) geliştirirken örnek verilerle çalış.
  if (!window.mandal && import.meta.env.DEV) {
    const { installMock } = await import('./mock')
    installMock()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void boot()
