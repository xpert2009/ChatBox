import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { startBackendKeepAlive } from './lib/api'

function syncAuroraPlayback() {
  document.documentElement.style.setProperty(
    '--aurora-play-state',
    document.hidden ? 'paused' : 'running',
  )
}

document.addEventListener('visibilitychange', syncAuroraPlayback)
syncAuroraPlayback()

const scheduleIdleTask = window.requestIdleCallback || ((callback) => window.setTimeout(callback, 1))
scheduleIdleTask(() => startBackendKeepAlive())

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    scheduleIdleTask(() => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('Dream Chat service worker registration failed:', error)
    })
    })
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

window.setTimeout(() => {
  const startup = document.getElementById('app-startup')
  if (!startup) return
  startup.classList.add('is-hidden')
  window.setTimeout(() => startup.remove(), 220)
}, 420)
