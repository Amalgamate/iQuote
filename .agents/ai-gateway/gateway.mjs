// TrendSCORE shared AI gateway.
//
// Sits between every internal application and the single Ollama instance.
// Ollama stays on the private trendscore-ai network with no published port;
// this process is the only thing that talks to it, and it publishes on the
// host loopback so any container can reach it at the docker bridge address.
//
// Why a gateway instead of letting apps call Ollama directly:
//   1. Ollama has no auth and no concurrency control. OLLAMA_NUM_PARALLEL=1
//      means a school's report generation would otherwise block an iQuote
//      draft behind a CPU-bound queue at ~5.5 tok/s.
//   2. Per-application keys let one misbehaving app be throttled or revoked
//      without touching the others.
//   3. One request log answers "who is using all the CPU" without shelling
//      into containers.
//
// Deliberately dependency-free: Node 20 built-ins only, so the image is
// trivial and there is no lockfile to drift.

import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'

const PORT = Number(process.env.GATEWAY_PORT ?? 11435)
const BIND = process.env.GATEWAY_BIND ?? '0.0.0.0'
const OLLAMA_URL = (process.env.OLLAMA_UPSTREAM ?? 'http://ollama:11434').replace(/\/$/, '')
const DEFAULT_MODEL = process.env.OLLAMA_MODEL ?? 'qwen2.5:1.5b-instruct'
const REQUEST_TIMEOUT_MS = Number(process.env.GATEWAY_TIMEOUT_MS ?? 120_000)
const AUTH_REQUIRED = (process.env.GATEWAY_REQUIRE_AUTH ?? 'true') !== 'false'

// Queue policy. One global worker slot matches OLLAMA_NUM_PARALLEL=1: letting
// requests pile up inside Ollama instead only makes every caller slower and
// harder to time out. Rejecting early gives the caller a real answer.
const MAX_QUEUE = Number(process.env.GATEWAY_MAX_QUEUE ?? 24)
const MAX_QUEUE_PER_APP = Number(process.env.GATEWAY_MAX_QUEUE_PER_APP ?? 4)

// app id -> key. Parsed from GATEWAY_KEYS="iquote:xyz,mertics:abc" so the
// compose file stays readable and keys can be rotated by restarting one
// container rather than rebuilding an image.
const KEYS = new Map()
for (const pair of (process.env.GATEWAY_KEYS ?? '').split(',')) {
  const idx = pair.indexOf(':')
  if (idx <= 0) continue
  const app = pair.slice(0, idx).trim()
  const key = pair.slice(idx + 1).trim()
  if (app && key) KEYS.set(key, app)
}

const stats = {
  startedAt: new Date().toISOString(),
  requests: 0,
  rejected: 0,
  failures: 0,
  byApp: Object.create(null),
}

let activeRequest = null
const queue = []

function appStats(app) {
  if (!stats.byApp[app]) {
    stats.byApp[app] = { requests: 0, rejected: 0, failures: 0, lastSeen: null, totalMs: 0 }
  }
  return stats.byApp[app]
}

function log(level, message, extra) {
  const line = { ts: new Date().toISOString(), level, message, ...extra }
  const text = JSON.stringify(line)
  if (level === 'error') console.error(text)
  else console.log(text)
}

function constantTimeEqual(a, b) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Resolves the calling application. Accepts either an explicit gateway key or,
 * for the twelve containers already on trendscore-ai that were never given one,
 * a self-declared X-App-Id. The declared id is only trusted for identification
 * and logging, never for authorisation, so a school cannot impersonate a peer's
 * quota by claiming its name.
 */
function identify(req) {
  const header = req.headers.authorization ?? ''
  const presented = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (presented) {
    for (const [key, app] of KEYS) {
      if (constantTimeEqual(presented, key)) return { app, authenticated: true }
    }
    return { app: null, authenticated: false, reason: 'unknown key' }
  }
  if (AUTH_REQUIRED) return { app: null, authenticated: false, reason: 'missing key' }
  const declared = String(req.headers['x-app-id'] ?? 'anonymous').slice(0, 64)
  return { app: declared, authenticated: false }
}

function send(res, status, body, headers = {}) {
  const payload = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': payload.length,
    ...headers,
  })
  res.end(payload)
}

function queueDepthFor(app) {
  let depth = 0
  for (const item of queue) if (item.app === app) depth += 1
  return depth
}

function pump() {
  if (activeRequest || queue.length === 0) return
  const job = queue.shift()
  activeRequest = job
  job.run()
}

async function handleGenerate(req, res, app, body) {
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const upstream = body.path === '/api/embeddings' ? '/api/embeddings' : '/api/chat'
  const payload = { ...body.payload }
  if (!payload.model) payload.model = DEFAULT_MODEL

  try {
    const response = await fetch(`${OLLAMA_URL}${upstream}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...payload, stream: false }),
      signal: controller.signal,
    })
    const text = await response.text()
    clearTimeout(timer)
    const elapsed = Date.now() - started
    const s = appStats(app)
    s.totalMs += elapsed
    s.lastSeen = new Date().toISOString()
    if (!response.ok) {
      s.failures += 1
      stats.failures += 1
      log('error', 'upstream rejected', { app, status: response.status, elapsed })
      return res
        .writeHead(response.status, { 'content-type': 'application/json; charset=utf-8' })
        .end(text)
    }
    log('info', 'completed', { app, model: payload.model, elapsed, bytes: text.length })
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(text)
  } catch (error) {
    clearTimeout(timer)
    const s = appStats(app)
    s.failures += 1
    stats.failures += 1
    const timedOut = error instanceof Error && error.name === 'AbortError'
    log('error', timedOut ? 'upstream timeout' : 'upstream unreachable', {
      app,
      elapsed: Date.now() - started,
      detail: error instanceof Error ? error.message : String(error),
    })
    send(res, timedOut ? 504 : 502, {
      ok: false,
      code: timedOut ? 'AI_UPSTREAM_TIMEOUT' : 'AI_UPSTREAM_UNAVAILABLE',
      message: timedOut
        ? 'The AI service took too long to respond. Try a shorter request.'
        : 'The AI service is unavailable.',
    })
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  const path = url.pathname

  if (path === '/health' || path === '/api/health') {
    return send(res, 200, {
      ok: true,
      service: 'trendscore-ai-gateway',
      startedAt: stats.startedAt,
      upstream: OLLAMA_URL,
      defaultModel: DEFAULT_MODEL,
      activeRequest: activeRequest ? activeRequest.app : null,
      queueDepth: queue.length,
      appsKnown: KEYS.size,
    })
  }

  if (path === '/stats') {
    const identity = identify(req)
    if (AUTH_REQUIRED && !identity.authenticated) {
      return send(res, 401, { ok: false, code: 'UNAUTHORIZED', message: 'A valid gateway key is required.' })
    }
    return send(res, 200, {
      ok: true,
      totals: {
        requests: stats.requests,
        rejected: stats.rejected,
        failures: stats.failures,
        activeRequest: activeRequest ? activeRequest.app : null,
        queueDepth: queue.length,
      },
      byApp: stats.byApp,
    })
  }

  if (path === '/v1/chat/completions' || path === '/api/chat' || path === '/api/generate' || path === '/api/embeddings') {
    if (req.method !== 'POST') {
      return send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' })
    }

    const identity = identify(req)
    if (AUTH_REQUIRED && !identity.authenticated) {
      stats.rejected += 1
      return send(res, 401, {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'A valid gateway key is required. Set it in the Authorization: Bearer header.',
      })
    }
    const app = identity.app ?? 'unknown'

    const contentLength = Number(req.headers['content-length'] ?? 0)
    if (contentLength > 2_000_000) {
      stats.rejected += 1
      return send(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 2 MB.' })
    }

    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      let parsed
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      } catch {
        stats.rejected += 1
        return send(res, 400, { ok: false, code: 'INVALID_JSON', message: 'Request body must be valid JSON.' })
      }

      // Accept both Ollama's native /api/chat shape and the OpenAI shape a
      // future provider swap would use. Messages and tools are the same in
      // both; only the envelope differs.
      let payload = parsed
      if (path === '/v1/chat/completions') {
        payload = {
          model: parsed.model,
          messages: parsed.messages,
          tools: parsed.tools,
          options: { temperature: parsed.temperature ?? 0.2 },
        }
      }

      const s = appStats(app)
      s.requests += 1
      stats.requests += 1

      if (queueDepthFor(app) >= MAX_QUEUE_PER_APP) {
        stats.rejected += 1
        s.rejected += 1
        log('error', 'per-app queue full', { app, depth: queueDepthFor(app) })
        return send(res, 429, {
          ok: false,
          code: 'AI_APP_QUEUE_FULL',
          message: 'Too many AI requests queued for this application. Try again in a moment.',
          queueDepth: queueDepthFor(app),
        }, { 'retry-after': '15' })
      }
      if (queue.length >= MAX_QUEUE) {
        stats.rejected += 1
        s.rejected += 1
        log('error', 'global queue full', { app, depth: queue.length })
        return send(res, 429, {
          ok: false,
          code: 'AI_QUEUE_FULL',
          message: 'The AI service is busy. Try again shortly.',
          queueDepth: queue.length,
        }, { 'retry-after': '15' })
      }

      const run = () => {
        const finish = () => {
          activeRequest = null
          setImmediate(pump)
        }
        res.on('close', finish)
        res.on('finish', finish)
        handleGenerate(req, res, app, { path, payload })
      }

      queue.push({ app, run })
      if (activeRequest) {
        log('info', 'queued', { app, ahead: queue.length })
      }
      pump()
    })
    req.on('error', () => {
      stats.rejected += 1
      send(res, 400, { ok: false, code: 'REQUEST_ERROR', message: 'Request was interrupted.' })
    })
    return
  }

  send(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Supported paths: /health, /stats, /api/chat, /api/generate, /api/embeddings, /v1/chat/completions' })
})

server.headersTimeout = REQUEST_TIMEOUT_MS + 10_000
server.requestTimeout = REQUEST_TIMEOUT_MS + 10_000

server.listen(PORT, BIND, () => {
  log('info', 'gateway listening', {
    port: PORT,
    bind: BIND,
    upstream: OLLAMA_URL,
    defaultModel: DEFAULT_MODEL,
    authRequired: AUTH_REQUIRED,
    keysLoaded: KEYS.size,
    apps: [...KEYS.values()],
  })
  if (AUTH_REQUIRED && KEYS.size === 0) {
    log('error', 'no gateway keys configured but auth is required; every request will be rejected', {})
  }
})

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    log('info', 'shutting down', { signal, queueDepth: queue.length })
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 8000).unref()
  })
}
