/**
 * "My requests" — the customer's own list of what they sent to shops.
 *
 * A parent who sent a booklist from a shop's form has no iQuote account, so
 * there is nothing to sign in to. On the installed app (especially iOS, where
 * the home-screen app has its own storage and does not share cookies or local
 * storage with the browser tab) the only thing they carry with them is their
 * phone number. So this page proves the number with a one-time code on
 * WhatsApp and then shows only the requests that number sent.
 *
 * The proof is the token the API returns after a correct code. It lives in
 * `localStorage` (not a cookie) for twelve hours so a reopened app can skip the
 * code, and it is sent as `Authorization: Bearer` so it cannot be mixed up with
 * a workspace session. When it expires, the page asks for a code again.
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import './Marketplace.css'
import { ShopFormHeader, ShopFormActionBar, ShopPoweredBy, ShopLogoTile } from './ShopFormChrome'
import { forgetShop, readRememberedShop } from './shopMemory'
import { publicApiUrl } from './api'

type RequestStatus = 'RECEIVED' | 'PREPARING' | 'QUOTED' | 'CLOSED'

type CustomerRequest = {
  id: string
  reference: string
  kind: 'BOOKLIST' | 'SCOPE'
  label: string
  shopName: string
  shopLogoUrl: string | null
  summary: string
  location: string
  status: RequestStatus
  statusLabel: string
  createdAt: string
  quoteId: string | null
  quoteToken: string | null
}

type StoredLookup = { token: string; expiresAt: string; phone: string; savedAt: number }

const LOOKUP_STORAGE_KEY = 'iquote:request-lookup'

function readStoredLookup(): StoredLookup | null {
  try {
    const raw = window.localStorage.getItem(LOOKUP_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredLookup>
    if (typeof parsed.token !== 'string' || !parsed.token) return null
    if (typeof parsed.expiresAt !== 'string' || new Date(parsed.expiresAt).getTime() <= Date.now()) return null
    return {
      token: parsed.token,
      expiresAt: parsed.expiresAt,
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
    }
  } catch {
    return null
  }
}

function storeLookup(value: StoredLookup) {
  try {
    window.localStorage.setItem(LOOKUP_STORAGE_KEY, JSON.stringify(value))
  } catch {
    /* Storage blocked: the list still shows, the code is asked again next time. */
  }
}

function clearLookup() {
  try {
    window.localStorage.removeItem(LOOKUP_STORAGE_KEY)
  } catch {
    /* Nothing to do. */
  }
}

const ICON_PATHS: Record<string, string> = {
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
}

function Icon({ path, size = 16 }: { path: keyof typeof ICON_PATHS | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[path] ?? '' }}
    />
  )
}

function formatDate(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
}

function prettyPhone(phone: string) {
  return phone ? `+${phone}` : ''
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text().catch(() => '')
  if (!text) return {}
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return {}
  }
}

type Step = 'phone' | 'code' | 'list'

export default function MyRequests() {
  const rememberedShop = readRememberedShop()
  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [requests, setRequests] = useState<CustomerRequest[] | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [verifiedPhone, setVerifiedPhone] = useState('')
  const codeInputRef = useRef<HTMLInputElement>(null)
  const phoneInputRef = useRef<HTMLInputElement>(null)

  // A countdown for the resend button, so the parent can see when a new code
  // is allowed rather than tapping a dead button.
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const loadRequests = useCallback(async (token: string): Promise<'ok' | 'expired' | 'error'> => {
    try {
      const response = await fetch(publicApiUrl('/api/public/request-lookup/requests'), {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await readJson(response)
      if (response.status === 401) return 'expired'
      if (!response.ok) {
        setError(typeof data.message === 'string' ? data.message : 'Could not load your requests. Please try again.')
        return 'error'
      }
      setRequests(Array.isArray(data.requests) ? (data.requests as CustomerRequest[]) : [])
      return 'ok'
    } catch {
      setError('You seem to be offline. Check your connection and try again.')
      return 'error'
    }
  }, [])

  // On arrival: reuse a still-valid token so a reopened app skips the code.
  useEffect(() => {
    let cancelled = false
    const stored = readStoredLookup()
    if (!stored) {
      setCheckingSession(false)
      return
    }
    void loadRequests(stored.token).then((result) => {
      if (cancelled) return
      setCheckingSession(false)
      if (result === 'ok') {
        setVerifiedPhone(stored.phone)
        setStep('list')
      } else if (result === 'expired') {
        clearLookup()
        setPhone(stored.phone ? `0${stored.phone.replace(/^254/, '')}` : '')
        setNotice('Your last visit expired. We will send a fresh code to confirm it is still you.')
      }
    })
    return () => { cancelled = true }
  }, [loadRequests])

  const requestCode = useCallback(async (phoneValue: string, isResend: boolean) => {
    setError('')
    setNotice('')
    if (!phoneValue.trim()) {
      setError('Enter the phone number you used on the request form.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch(publicApiUrl('/api/public/request-lookup/start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneValue.trim() }),
      })
      const data = await readJson(response)
      if (!response.ok) {
        if (response.status === 429 && typeof data.retryAfterSeconds === 'number') setCooldown(Math.ceil(data.retryAfterSeconds))
        throw new Error(typeof data.message === 'string' ? data.message : 'Could not send the code. Please try again.')
      }
      const sentTo = typeof data.phone === 'string' ? data.phone : ''
      if (sentTo) setPhone(sentTo)
      setCode('')
      setCooldown(60)
      setStep('code')
      if (isResend) setNotice(`We sent a new code to ${prettyPhone(sentTo)}.`)
      window.setTimeout(() => codeInputRef.current?.focus(), 50)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }, [])

  const handleSendCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void requestCode(phone, false)
  }

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    const digits = code.replace(/\D/g, '')
    if (digits.length !== 6) {
      setError('Enter the six-digit code sent to your WhatsApp.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch(publicApiUrl('/api/public/request-lookup/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code: digits }),
      })
      const data = await readJson(response)
      if (!response.ok) {
        if (data.code === 'CODE_EXPIRED') setCooldown(0)
        throw new Error(typeof data.message === 'string' ? data.message : 'That code did not work. Please try again.')
      }
      const token = typeof data.token === 'string' ? data.token : ''
      const expiresAt = typeof data.expiresAt === 'string' ? data.expiresAt : new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString()
      const normalizedPhone = typeof data.phone === 'string' ? data.phone : phone.replace(/\D/g, '')
      if (token) storeLookup({ token, expiresAt, phone: normalizedPhone, savedAt: Date.now() })
      setVerifiedPhone(normalizedPhone)
      setRequests(Array.isArray(data.requests) ? (data.requests as CustomerRequest[]) : [])
      setStep('list')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const handleRefresh = async () => {
    const stored = readStoredLookup()
    if (!stored) {
      setStep('phone')
      setError('Enter your phone number again to see your requests.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    const result = await loadRequests(stored.token)
    setBusy(false)
    if (result === 'expired') {
      clearLookup()
      setStep('phone')
      setError('Your session has expired. Enter your phone number again to see your requests.')
    }
  }

  const signOut = () => {
    clearLookup()
    setCode('')
    setRequests(null)
    setVerifiedPhone('')
    setError('')
    setNotice('')
    setStep('phone')
    window.setTimeout(() => phoneInputRef.current?.focus(), 50)
  }

  const shop = rememberedShop
    ? { orgId: rememberedShop.orgId, displayName: rememberedShop.displayName || 'Your shop', logoUrl: null, context: 'Your requests' }
    : { orgId: '', displayName: 'iQuote', logoUrl: null, context: 'Your requests' }
  // No remembered shop → this is the plain marketplace visit; the directory
  // is the honest "back" target and the iQuote brand is the face.
  const backHref = rememberedShop ? `/suppliers/${encodeURIComponent(rememberedShop.orgId)}/request` : '/marketplace/bookshops'

  const switchShop = () => {
    forgetShop()
    window.location.href = '/marketplace/bookshops/rescan'
  }

  const listHeading = requests && requests.length > 0
    ? `${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`
    : 'Your requests'

  return (
    <div className="enquiry-page enquiry-page--shop myreq-page">
      <ShopFormHeader shop={shop} backHref={backHref} />

      {checkingSession ? (
        <div className="myreq-card">
          <p className="myreq-loading">Checking your requests…</p>
        </div>
      ) : step === 'phone' ? (
        <form id="myreq-phone-form" className="enquiry-form enquiry-form-quick myreq-card" onSubmit={handleSendCode} noValidate>
          <div className="quick-form-chips">
            <span className="quick-chip quick-chip-accent"><Icon path="clock" />No account needed</span>
            <span className="quick-chip"><Icon path="lock" />Only your number's requests</span>
          </div>
          <h1 className="myreq-title">See your requests</h1>
          <p className="myreq-lead">Enter the phone number you used when you sent a request. We will text a six-digit code to your WhatsApp to confirm it is you.</p>

          {notice && <div className="myreq-note" role="status">{notice}</div>}

          <div className="form-field">
            <span className="form-field-icon field-icon-blue" aria-hidden="true"><Icon path="phone" /></span>
            <label htmlFor="lookup-phone">Phone number <span className="req-mark">*</span></label>
            <input
              id="lookup-phone"
              ref={phoneInputRef}
              type="tel"
              required
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="e.g. 0712 345 678"
            />
            <small className="field-hint">Use the same number you typed on the request form. Outside Kenya, include the country code.</small>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
          <ShopPoweredBy />
        </form>
      ) : step === 'code' ? (
        <form id="myreq-code-form" className="enquiry-form enquiry-form-quick myreq-card" onSubmit={handleVerify} noValidate>
          <h1 className="myreq-title">Enter your code</h1>
          <p className="myreq-lead">
            We sent a six-digit code on WhatsApp to <strong>{prettyPhone(phone)}</strong>. It expires in 10 minutes.
          </p>

          {notice && <div className="myreq-note" role="status">{notice}</div>}

          <div className="form-field">
            <span className="form-field-icon field-icon-green" aria-hidden="true"><Icon path="shield" /></span>
            <label htmlFor="lookup-code">Six-digit code <span className="req-mark">*</span></label>
            <input
              id="lookup-code"
              ref={codeInputRef}
              type="text"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
              placeholder="123456"
              className="myreq-code-input"
            />
            <small className="field-hint">Check the WhatsApp message from iQuote.</small>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}

          <div className="myreq-links">
            <button
              type="button"
              className="myreq-link"
              disabled={busy || cooldown > 0}
              onClick={() => void requestCode(phone, true)}
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Send a new code'}
            </button>
            <button type="button" className="myreq-link" onClick={() => { setStep('phone'); setError(''); setNotice(''); setCooldown(0) }}>
              Use a different number
            </button>
          </div>
          <ShopPoweredBy />
        </form>
      ) : (
        <section className="myreq-card myreq-card--list" aria-live="polite">
          <div className="myreq-list-head">
            <div>
              <h1 className="myreq-title">{listHeading}</h1>
              <p className="myreq-lead">For <strong>{prettyPhone(verifiedPhone || phone)}</strong>. Shops reply to this number on WhatsApp.</p>
            </div>
            <button type="button" className="myreq-refresh" onClick={() => void handleRefresh()} disabled={busy} aria-label="Refresh requests">
              <Icon path="refresh" />
              <span>{busy ? 'Checking…' : 'Refresh'}</span>
            </button>
          </div>

          {notice && <div className="myreq-note" role="status">{notice}</div>}
          {error && <div className="form-error" role="alert">{error}</div>}

          {requests && requests.length === 0 ? (
            <div className="myreq-empty">
              <span className="myreq-empty-icon" aria-hidden="true"><Icon path="file" size={22} /></span>
              <strong>No requests from this number yet</strong>
              <p>Requests sent in the last 12 months will appear here. If you used a different number on the form, try that one.</p>
            </div>
          ) : (
            <ul className="myreq-list">
              {(requests ?? []).map((item) => (
                <li key={`${item.kind}-${item.id}`} className="myreq-item">
                  <ShopLogoTile shop={{ orgId: '', displayName: item.shopName, logoUrl: item.shopLogoUrl }} size={40} />
                  <div className="myreq-item-body">
                    <div className="myreq-item-top">
                      <strong className="myreq-shop">{item.shopName}</strong>
                      <span className={`myreq-status myreq-status--${item.status.toLowerCase()}`}>{item.statusLabel}</span>
                    </div>
                    <span className="myreq-kind">{item.label}</span>
                    {item.summary && <p className="myreq-summary">{item.summary}</p>}
                    <div className="myreq-meta">
                      <span className="myreq-ref">{item.reference}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                    {item.status === 'QUOTED' && item.quoteToken && (
                      <a className="myreq-quote-link" href={`/quote/${encodeURIComponent(item.quoteToken)}`}>
                        View quote <Icon path="arrow" size={14} />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="myreq-links myreq-links--end">
            <button type="button" className="myreq-link" onClick={signOut}>Not you? Use another number</button>
          </div>
          <ShopPoweredBy onSwitchShop={rememberedShop ? switchShop : undefined} />
        </section>
      )}

      {step === 'phone' && (
        <ShopFormActionBar>
          <button type="submit" form="myreq-phone-form" className="form-submit-btn" disabled={busy}>
            {busy ? 'Sending code…' : <>Send my code <Icon path="send" /></>}
          </button>
        </ShopFormActionBar>
      )}
      {step === 'code' && (
        <ShopFormActionBar>
          <button type="submit" form="myreq-code-form" className="form-submit-btn" disabled={busy}>
            {busy ? 'Checking…' : <>Show my requests <Icon path="check" /></>}
          </button>
        </ShopFormActionBar>
      )}
    </div>
  )
}
