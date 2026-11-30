import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './ui-fixes.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').then((registration) => {
      const publishWaitingWorker = () => {
        if (!registration.waiting) return
        window.dispatchEvent(new CustomEvent('iquote-sw-update', { detail: { update: () => registration.waiting?.postMessage({ type: 'SKIP_WAITING' }) } }))
      }
      publishWaitingWorker()
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) publishWaitingWorker()
        })
      })
      window.setInterval(() => { if (document.visibilityState === 'visible') void registration.update() }, 60 * 60 * 1000)
      let reloaded = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return
        reloaded = true
        window.location.reload()
      })
    }).catch((error) => console.warn('iQuote offline support could not start.', error))
  })
}

// The service worker only re-checks for updates once an hour and only while the
// tab is visible, so a long-lived tab can keep serving the previous build.
// Compare the running build with the one the server is currently serving and
// reload straight away when they differ. The version lives in the document as
// a meta tag, so this needs no network round trip beyond the page itself.
{
  const runningVersion = document.querySelector('meta[name="iquote-build"]')?.getAttribute('content')
  if (runningVersion) {
    const storedVersion = window.localStorage.getItem('iquote-build-version')
    if (storedVersion && storedVersion !== runningVersion) {
      // A newer build is live. Remember it before reloading so the next load
      // compares equal and does not reload again in a loop.
      window.localStorage.setItem('iquote-build-version', runningVersion)
      window.location.reload()
    } else if (!storedVersion) {
      window.localStorage.setItem('iquote-build-version', runningVersion)
    }
  }
}
