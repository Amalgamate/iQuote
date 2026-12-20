// Build stamp. Vite replaces __BUILD_ID__ at build time (see vite.config.ts),
// so every deploy produces a new value and therefore a new set of cache names.
// Without this, a returning user's browser keeps serving the previous
// bundle from Cache Storage and the UI looks stuck on the old version.
const BUILD_ID = '__BUILD_ID__'

const SHELL_CACHE = `iquote-shell-${BUILD_ID}`
const STATIC_CACHE = `iquote-static-${BUILD_ID}`
const SERVICE_ITEMS_CACHE = `iq-service-items-v1`
const CUSTOMERS_CACHE = `iq-customers-v1`
const QUEUE_DB = 'iquote-offline'
const QUEUE_STORE = 'quote-queue'
const CACHE_TTL = {
  '/api/service-items': 24 * 60 * 60 * 1000,
  '/api/customers': 60 * 60 * 1000,
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.add('/offline.html'))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Any cache from an earlier build is stale by definition — drop it all.
      .then((keys) => Promise.all(keys.filter((key) => ![SERVICE_ITEMS_CACHE, CUSTOMERS_CACHE].includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
  if (event.data?.type === 'SYNC_OFFLINE_QUEUE') event.waitUntil(syncQuoteQueue())
  if (event.data?.type === 'GET_OFFLINE_QUEUE_SIZE') {
    event.waitUntil(getQueuedQuotes().then((items) => event.source?.postMessage({ type: 'OFFLINE_QUEUE_SIZE', count: items.length })))
  }
})

self.addEventListener('sync', (event) => {
  if (event.tag === 'iq-quote-sync') event.waitUntil(syncQuoteQueue())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try { payload = event.data?.json() ?? {} } catch { payload = { body: event.data?.text() ?? '' } }
  event.waitUntil(self.registration.showNotification(String(payload.title ?? 'iQuote update'), {
    body: String(payload.body ?? 'You have a new update.'),
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { url: typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url ?? '/'
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin)
    if (existing) {
      await existing.focus()
      if ('navigate' in existing) await existing.navigate(url)
    } else {
      await self.clients.openWindow(url)
    }
  }))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.method !== 'GET' && ['/api/auth/login', '/api/auth/logout', '/api/auth/switch-org'].includes(url.pathname)) {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok) {
        await clearPrivateCaches()
      }
      return response
    }))
    return
  }

  if (request.method !== 'GET' && /^\/api\/(service-items|customers)(\/|$)/.test(url.pathname)) {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok) await clearDataCache(url.pathname.startsWith('/api/service-items') ? SERVICE_ITEMS_CACHE : CUSTOMERS_CACHE)
      return response
    }))
    return
  }

  // A CSV import writes straight to the catalogue / customers tables, so the cached copy
  // the quote form reads from is stale the moment the import succeeds. Drop just the
  // cache the import touched (suppliers are not cached) so the next read is fresh.
  // Service workers already installed by earlier builds do not have this rule: the page
  // clears the same cache itself after an import (DataTransferPanel).
  if (request.method === 'POST' && /^\/api\/data-transfer\/(catalogue|customers)\/apply$/.test(url.pathname)) {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok) await clearDataCache(url.pathname.includes('/catalogue/') ? SERVICE_ITEMS_CACHE : CUSTOMERS_CACHE)
      return response
    }))
    return
  }

  if (request.method === 'GET' && Object.hasOwn(CACHE_TTL, url.pathname)) {
    event.respondWith(cacheApiResponse(request, url.pathname))
    return
  }

  if ((request.method === 'POST' && url.pathname === '/api/quotes') || (request.method === 'PUT' && /^\/api\/quotes\/[^/]+$/.test(url.pathname))) {
    event.respondWith(fetch(request.clone()).catch(() => enqueueQuoteRequest(request)))
    return
  }

  if (request.method !== 'GET') return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) || Response.error()))
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    // Cache-first is safe here because Vite emits content-hashed filenames, and
    // STATIC_CACHE is versioned per build — a new deploy lands in a brand new
    // cache, so a previous build's assets can never be served by mistake.
    event.respondWith(caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) {
        await cache.put(request, response.clone())
        const entries = await cache.keys()
        if (entries.length > 40) await Promise.all(entries.slice(0, entries.length - 40).map((entry) => cache.delete(entry)))
      }
      return response
    }))
  }
})

async function cacheApiResponse(request, pathname) {
  const cacheName = pathname === '/api/service-items' ? SERVICE_ITEMS_CACHE : CUSTOMERS_CACHE
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  if (cached) {
    const cachedAt = Number(cached.headers.get('x-iquote-cached-at'))
    if (Number.isFinite(cachedAt) && Date.now() - cachedAt < CACHE_TTL[pathname]) return cached
    await cache.delete(request)
  }

  const response = await fetch(request)
  if (response.ok && response.type !== 'opaque') {
    const headers = new Headers(response.headers)
    headers.set('x-iquote-cached-at', String(Date.now()))
    await cache.put(request, new Response(await response.clone().arrayBuffer(), {
      status: response.status,
      statusText: response.statusText,
      headers,
    }))
  }
  return response
}

function openQueueDatabase() {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(QUEUE_DB, 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(QUEUE_STORE, { keyPath: 'id', autoIncrement: true })
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })
}

async function withQueueStore(mode, action) {
  const database = await openQueueDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(QUEUE_STORE, mode)
    const store = transaction.objectStore(QUEUE_STORE)
    let result
    try { result = action(store) } catch (error) {
      database.close()
      reject(error)
      return
    }
    transaction.oncomplete = () => { database.close(); resolve(result?.result) }
    transaction.onerror = () => { database.close(); reject(transaction.error) }
    transaction.onabort = () => { database.close(); reject(transaction.error) }
  })
}

async function getQueuedQuotes() {
  return withQueueStore('readonly', (store) => store.getAll())
}

async function enqueueQuoteRequest(request) {
  const body = await request.clone().text()
  const draftKey = request.headers.get('X-IQuote-Offline-Draft')
  const entries = await getQueuedQuotes()
  const existing = entries.find((item) =>
    (draftKey && item.draftKey === draftKey) || (!draftKey && item.method === request.method && item.url === request.url),
  )
  const entry = {
    ...(existing ? { id: existing.id } : {}),
    method: request.method,
    url: request.url,
    body,
    timestamp: Date.now(),
    draftKey,
  }
  await withQueueStore('readwrite', (store) => existing ? store.put(entry) : store.add(entry))
  await notifyClients({ type: 'OFFLINE_QUEUE_SIZE', count: (await getQueuedQuotes()).length })
  try { await self.registration.sync?.register('iq-quote-sync') } catch { /* online event can trigger replay */ }
  return new Response(JSON.stringify({ offlineQueued: true, message: 'Draft queued on this device. It will sync when you reconnect.' }), {
    status: 202,
    headers: { 'Content-Type': 'application/json' },
  })
}

let syncing = false
async function syncQuoteQueue() {
  if (syncing) return
  syncing = true
  try {
    const entries = (await getQueuedQuotes()).sort((left, right) => left.id - right.id)
    for (const entry of entries) {
      let response
      try {
        response = await fetch(entry.url, {
          method: entry.method,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: entry.body,
        })
      } catch {
        return
      }
      if (response.status === 401 || response.status === 403 || response.status >= 500) return
      const payload = await response.clone().json().catch(() => ({}))
      await withQueueStore('readwrite', (store) => store.delete(entry.id))
      if (!response.ok) {
        await notifyClients({ type: 'OFFLINE_QUEUE_FAILED', draftKey: entry.draftKey, message: payload.message ?? 'A queued quote could not be saved.' })
      } else {
        await notifyClients({ type: 'OFFLINE_QUEUE_SYNCED', draftKey: entry.draftKey, payload })
      }
      await notifyClients({ type: 'OFFLINE_QUEUE_SIZE', count: (await getQueuedQuotes()).length })
    }
  } finally {
    syncing = false
  }
}

async function notifyClients(message) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  clients.forEach((client) => client.postMessage(message))
}

async function clearDataCache(cacheName) {
  await caches.delete(cacheName)
}

async function clearPrivateCaches() {
  await Promise.all([SERVICE_ITEMS_CACHE, CUSTOMERS_CACHE].map(clearDataCache))
}
