import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './ui-fixes.css'

/** The first-paint loader in `index.html`, if it is still on the page. */
function dismissBootLoader() {
  ;(window as unknown as { __iquoteMounted?: boolean }).__iquoteMounted = true
  const loader = document.getElementById('boot-loader')
  if (!loader) return
  loader.classList.add('is-leaving')
  // Matches the 220 ms transition in index.html. Removing it (rather than
  // leaving an opacity-0 layer on top) restores clicks on the page beneath.
  window.setTimeout(() => loader.remove(), 240)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Dismissed after the first paint, not before it: the fade should reveal the
// app, not a blank frame.
requestAnimationFrame(() => requestAnimationFrame(dismissBootLoader))

/**
 * Mobile Phase 3 — stack data tables as cards on phones.
 *
 * Below 640px `Workspace.css` draws every `.data-table` row as a card and
 * prints each cell's heading from `data-label`. Tables are written by hand in
 * ~25 panels, so the labels are copied from each table's own `<thead>` cells
 * here instead of being repeated at every call site. A single MutationObserver
 * covers tables that mount later (tabs, dialogs, async lists). Setting the
 * attribute is idempotent, so the observer ignoring our own writes is fine —
 * the next batch simply sees nothing left to do.
 */
function enhanceDataTables(root: ParentNode = document) {
  root.querySelectorAll<HTMLTableElement>('table.data-table').forEach((table) => {
    if (table.hasAttribute('data-table-cards')) return
    const labels = Array.from(table.querySelectorAll(':scope > thead > tr:first-child > th')).map((th) =>
      (th.textContent ?? '').replace(/\s+/g, ' ').trim(),
    )
    if (labels.length === 0) return
    table.querySelectorAll(':scope > tbody > tr').forEach((row) => {
      Array.from(row.children).forEach((cell, index) => {
        if (cell.tagName !== 'TD' || cell.hasAttribute('data-label')) return
        const label = labels[index]
        if (label) cell.setAttribute('data-label', label)
      })
    })
    table.setAttribute('data-table-cards', '')
  })
}

enhanceDataTables()
new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue
      const el = node as Element
      if (el.matches('table.data-table')) {
        enhanceDataTables(el.parentNode ?? document)
      } else if (el.querySelector?.('table.data-table')) {
        enhanceDataTables(el)
      }
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true })

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // `controllerchange` fires for two different reasons: the first-ever
    // install claiming this page, and a deployed update taking over. Only the
    // second needs a reload — reloading on the first meant every new visitor
    // loaded the whole application twice, which also replayed the page
    // entrance animation right after the user had started reading.
    const hadController = Boolean(navigator.serviceWorker.controller)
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
        if (reloaded || !hadController) return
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
