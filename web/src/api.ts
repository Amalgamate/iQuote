// In production, the frontend is served by Nginx which proxies /api to the backend.
// VITE_API_URL is set at build time; when empty or unset, requests go to same-origin.
const API_BASE = import.meta.env.VITE_API_URL ?? ''

// Session expiry handler — allows the app to react to 401s globally
let onSessionExpired: (() => void) | null = null
let onSubscriptionPaymentRequired: (() => void) | null = null

/** Register a callback that fires when the API returns 401 (session expired/invalid) */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler
}

export function setSubscriptionPaymentRequiredHandler(handler: (() => void) | null) {
  onSubscriptionPaymentRequired = handler
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
    credentials: 'include',
  })

  // A proxy or gateway failure returns HTML, not JSON. Parsing it silently
  // produced the useless "Something went wrong." with no way to tell what had
  // actually happened, so keep the raw text for a useful message.
  const rawText = await response.text().catch(() => '')
  let data: Record<string, unknown> = {}
  let parsed = false
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Record<string, unknown>
      parsed = true
    } catch {
      parsed = false
    }
  }

  if (!response.ok) {
    // On 401 from non-public endpoints, trigger session expiry handler
    if (response.status === 401 && !path.startsWith('/api/public/') && onSessionExpired) {
      onSessionExpired()
    }
    if (response.status === 402 && data?.code === 'SUBSCRIPTION_PAYMENT_REQUIRED' && onSubscriptionPaymentRequired) {
      onSubscriptionPaymentRequired()
    }
    const message = parsed && typeof data.message === 'string' ? data.message : undefined
    const apiErr = new Error(message ?? defaultErrorMessage(response.status, parsed));
    (apiErr as Error & { code?: string }).code = typeof data?.code === 'string' ? data.code : undefined;
    throw apiErr
  }

  if (!parsed) throw new Error('The server returned an unreadable response. Please try again.')
  return data as T
}

/** A message that tells the user what kind of failure happened, not just that one did. */
function defaultErrorMessage(status: number, parsed: boolean): string {
  if (status === 401) return 'Your session has expired. Please sign in again.'
  if (status === 403) return 'Your plan does not include this feature.'
  if (status === 404) return 'That item could not be found.'
  if (status === 409) return 'That action conflicts with the current state. Refresh and try again.'
  if (status === 413) return 'That file is too large to upload.'
  if (status === 429) return 'Too many requests. Please wait a moment and try again.'
  if (status >= 500) return 'The server had a problem handling that request. Please try again shortly.'
  if (!parsed) return 'The server did not respond properly. Check your connection and try again.'
  return 'Something went wrong. Please try again.'
}

export async function downloadAuthenticatedFile(path: string, filename: string) {
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include' })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data?.message ?? 'Could not download the file.')
  }
  const blob = await response.blob()
  downloadBlobFile(blob, filename)
}

export async function downloadPublicFile(path: string, filename: string) {
  const response = await fetch(`${API_BASE}${path}`)
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data?.message ?? 'Could not download the file.')
  }
  downloadBlobFile(await response.blob(), filename)
}

export function downloadBlobFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Resolve a server-relative URL (e.g. /uploads/logo.png) to a full API URL */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (path.startsWith('http://') || path.startsWith('https://')) return path
  return `${API_BASE}${path}`
}

/**
 * Build a full URL for a public API path.
 *
 * Public marketplace pages are rendered by the same bundle that serves the
 * workspace, and the API base is a build-time variable. A bare `fetch('/api/...')`
 * ignores it, which works in production only because Nginx proxies `/api` on the
 * same origin — and breaks entirely against a separate API host or in local dev.
 * Public reads use this so they always reach the configured base.
 */
export function publicApiUrl(path: string): string {
  return `${API_BASE}${path}`
}

export function formatMoney(value: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-KE', { style: 'currency', currency }).format(value)
  } catch {
    return `${currency} ${value.toFixed(2)}`
  }
}
