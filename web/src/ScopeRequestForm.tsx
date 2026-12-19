import { useState, useEffect, useRef, useMemo, type FormEvent, type DragEvent } from 'react'
import './Marketplace.css'
import MarketplaceTopNav from './MarketplaceTopNav'
import PublicFooter from './PublicFooter'
import ShopInstallGate from './ShopInstallGate'
import { isInstalledApp } from './shopMemory'
import { publicApiUrl } from './api'

// One public request form for every industry scope.
//
// The form is generated from the scope registry on the server, so a plumber and
// a bookshop get a genuinely different form — different fields, different
// wording, different example — without a separate component for each. Every
// scope is capped at three required fields plus the request body, which is what
// makes these forms finishable on a phone in about a minute.

type FieldKind = 'text' | 'tel' | 'date' | 'number'

interface ScopeField {
  key: string
  label: string
  placeholder: string
  kind: FieldKind
  required: boolean
  hint?: string
  icon: string
}

interface ScopeSummary {
  slug: string
  requestSlug: string
  label: string
  requestNoun: string
  promise: string
  submitVerb: string
  fields: ScopeField[]
  detailLabel: string
  detailPlaceholder: string
  detailHint: string
  detailRequired: boolean
  lineNoun: string
  heroIcon: string
}

interface BusinessSummary {
  orgId: string
  name: string
  logoUrl: string | null
}

interface ConfigResponse {
  scope: ScopeSummary
  business: BusinessSummary | null
  attachmentReadable: boolean
}

interface EnquiryResponse {
  reference?: string
  message?: string
}

const SUPPORTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024

const ICON_PATHS: Record<string, string> = {
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  bulb: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  paperclip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.8 2.8 0 0 1-4-4z"/><path d="M3 3l6 6"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.8 2.8 0 0 1-4-4z"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  bricks: '<rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><rect x="3" y="13" width="8" height="7" rx="1"/><rect x="13" y="13" width="8" height="7" rx="1"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><line x1="12" y1="13" x2="12" y2="21"/>',
  pill: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/>',
  plate: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
  car: '<path d="M5 17h14"/><path d="M6 17V9l2-4h8l2 4v8"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
  needle: '<path d="M18 3l3 3-9 9-4 1 1-4z"/><path d="M6 18l-3 3"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
}

export function Icon({ path, size = 16 }: { path: string; size?: number }) {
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
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[path] ?? ICON_PATHS.list }}
    />
  )
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const FIELD_ICON_CLASS: Record<string, string> = {
  user: 'field-icon-green',
  phone: 'field-icon-blue',
  pin: 'field-icon-amber',
  calendar: 'field-icon-purple',
  tag: 'field-icon-teal',
  briefcase: 'field-icon-blue',
  clock: 'field-icon-amber',
}

/** Counts visible lines in the detail box, for the live "N items" chip. */
function countDetailLines(text: string) {
  return text.split('\n').map((line) => line.trim()).filter(Boolean).length
}

export default function ScopeRequestForm({ requestSlug }: { requestSlug: string }) {
  const params = new URLSearchParams(window.location.search)
  const businessFromUrl = params.get('business') ?? params.get('supplier') ?? params.get('shop') ?? ''
  const prefillDetail = params.get('description') ?? params.get('detail') ?? ''
  const source = params.get('utm_source') ?? params.get('source') ?? 'scope-directory'

  const [config, setConfig] = useState<ConfigResponse | null>(null)
  const [configError, setConfigError] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [detail, setDetail] = useState(prefillDetail)
  const [attachment, setAttachment] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [reference, setReference] = useState('')
  const [referenceCopied, setReferenceCopied] = useState(false)
  // Same rule as the shop form: the install gate comes before anything else,
  // and only steps aside once the app is installed or the customer explicitly
  // chooses to carry on in the browser.
  const [continueInBrowser, setContinueInBrowser] = useState(false)

  const galleryInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    const query = businessFromUrl ? `?business=${encodeURIComponent(businessFromUrl)}` : ''
    fetch(publicApiUrl(`/api/public/scope-request/${encodeURIComponent(requestSlug)}${query}`))
      .then(async (response) => {
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { message?: string }
          throw new Error(data.message ?? 'This request form is not available.')
        }
        return response.json() as Promise<ConfigResponse>
      })
      .then((data) => { if (!cancelled) setConfig(data) })
      .catch((err: unknown) => { if (!cancelled) setConfigError(err instanceof Error ? err.message : 'This request form is not available.') })
    return () => { cancelled = true }
  }, [requestSlug, businessFromUrl])

  const scope = config?.scope ?? null
  const business = config?.business ?? null
  const businessId = businessFromUrl || business?.orgId || ''

  const detailCount = useMemo(() => countDetailLines(detail), [detail])

  const acceptFile = (file: File | null) => {
    setError('')
    if (!file) return
    if (!SUPPORTED_TYPES.includes(file.type)) {
      setError('Attach a PDF, PNG, JPEG, or WebP image.')
      return
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError('Attachments must be 6 MB or smaller.')
      return
    }
    setAttachment(file)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    acceptFile(event.dataTransfer.files?.[0] ?? null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (!scope) return

    for (const field of scope.fields) {
      if (field.required && !(values[field.key] ?? '').trim()) {
        setError(`Please add your ${field.label.toLowerCase()}.`)
        return
      }
    }
    if (!businessId) {
      setError('This link is missing its business. Ask them for their request link or QR code.')
      return
    }
    if (scope.detailRequired && !detail.trim() && !attachment) {
      setError(`Please add your ${scope.requestNoun}, or attach a photo or PDF of it.`)
      return
    }

    setSubmitting(true)
    try {
      const payload: Record<string, unknown> = {
        scope: scope.slug,
        organisationId: businessId,
        detail: detail.trim(),
        source,
        ...values,
      }
      if (attachment) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this attachment.'))
          reader.onerror = () => reject(new Error('Could not read this attachment.'))
          reader.readAsDataURL(attachment)
        })
        payload.attachment = { filename: attachment.name, mimeType: attachment.type, contentBase64: dataUrl.split(',')[1] ?? '' }
      }

      const response = await fetch(publicApiUrl('/api/public/scope-enquiry'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { message?: string; error?: string }
        throw new Error(data.message ?? data.error ?? `Request failed (${response.status})`)
      }
      const data = (await response.json()) as EnquiryResponse
      setReference(data.reference ?? '—')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (configError) {
    return (
      <div className="enquiry-page">
        <MarketplaceTopNav />
        <div className="enquiry-confirmation">
          <span className="confirm-icon">📋</span>
          <h2>Request form unavailable</h2>
          <p>{configError}</p>
          <a className="mp-btn mp-btn-outline" href="/marketplace">Back to the marketplace</a>
        </div>
        <PublicFooter market />
      </div>
    )
  }

  if (!config || !scope) {
    return (
      <div className="enquiry-page">
        <MarketplaceTopNav />
        <div className="loading-state">Loading the request form…</div>
      </div>
    )
  }

  if (reference) {
    return (
      <div className="enquiry-page">
        <MarketplaceTopNav />
        <div className="enquiry-confirmation">
          <span className="confirm-icon">✅</span>
          <h2>Request submitted!</h2>
          <p>Your {scope.requestNoun} has been received. {business?.name ?? 'The business'} will be in touch shortly.</p>
          <div className="enquiry-ref">
            <span>Reference:</span>
            <strong>{reference}</strong>
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="mp-btn mp-btn-outline" type="button" onClick={() => { void navigator.clipboard.writeText(reference).then(() => setReferenceCopied(true)) }}>{referenceCopied ? 'Reference copied' : 'Copy reference'}</button>
            <a className="mp-btn mp-btn-outline" href="/my-requests">See my requests</a>
            <a className="mp-btn mp-btn-outline" href="/marketplace">Back to Marketplace</a>
          </div>
          <p className="enquiry-confirm-hint">
            Use your phone number to see this request and any others in <a href="/my-requests">My requests</a>.
          </p>
        </div>
        <PublicFooter market />
      </div>
    )
  }

  // The gate is only for a named business: without one there is no shop to
  // install an app *for*.
  if (business && !continueInBrowser && !isInstalledApp()) {
    return (
      <ShopInstallGate
        shopName={business.name}
        logoUrl={business.logoUrl}
        noun={scope.requestNoun}
        onContinueInBrowser={() => setContinueInBrowser(true)}
      />
    )
  }

  const businessName = business?.name
  const heroIcon = scope.heroIcon

  return (
    <div className="enquiry-page">
      <MarketplaceTopNav />

      <form className="enquiry-form enquiry-form-quick" onSubmit={handleSubmit} noValidate>
        <div className="mp-breadcrumb" style={{ marginBottom: 20 }}>
          <a href="/marketplace">Marketplace</a>
          <span aria-hidden="true">›</span>
          <span>{scope.label}</span>
          <span aria-hidden="true">›</span>
          <span>Request</span>
        </div>

        {business ? (
          <div className="enquiry-shop-header">
            {business.logoUrl && <img src={business.logoUrl} alt="" className="enquiry-shop-logo" />}
            <div>
              <h1>Send your {scope.requestNoun} to {business.name}</h1>
              <p>{scope.promise}</p>
            </div>
          </div>
        ) : (
          <>
            <h1>{scope.label}: send your {scope.requestNoun}</h1>
            <p>{scope.promise}</p>
          </>
        )}

        <div className="enquiry-hero">
          <span className="enquiry-hero-icon"><Icon path={heroIcon} size={22} /></span>
          <span className="enquiry-hero-copy">
            <strong>{scope.promise.split('.')[0]}</strong>
            <span>We price it and send it straight back to you.</span>
          </span>
        </div>

        <div className="quick-form-chips">
          <span className="quick-chip quick-chip-accent"><Icon path="clock" />≈ 1 minute</span>
          <span className="quick-chip"><Icon path="shield" />No account needed</span>
        </div>

        {scope.fields.map((field) => (
          <div className="form-field" key={field.key}>
            <span className={`form-field-icon ${FIELD_ICON_CLASS[field.icon] ?? 'field-icon-green'}`} aria-hidden="true">
              <Icon path={field.icon} />
            </span>
            <label htmlFor={field.key}>
              {field.label} {field.required ? <span className="req-mark">*</span> : <span className="field-optional">optional</span>}
            </label>
            <input
              id={field.key}
              type={field.kind}
              required={field.required}
              inputMode={field.kind === 'tel' ? 'tel' : field.kind === 'number' ? 'numeric' : undefined}
              autoComplete={field.kind === 'tel' ? 'tel' : field.key === 'contactName' ? 'name' : 'off'}
              value={values[field.key] ?? ''}
              onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
              placeholder={field.placeholder || undefined}
            />
            {field.hint && <small className="field-hint">{field.hint}</small>}
          </div>
        ))}

        <div className="form-field booklist-field">
          <span className="form-field-icon field-icon-purple" aria-hidden="true"><Icon path="list" /></span>
          <div className="field-label-row">
            <label htmlFor="detail">
              {scope.detailLabel} {scope.detailRequired ? <span className="req-mark">*</span> : <span className="field-optional">optional</span>}
            </label>
            <span className="field-aside">{detailCount > 0 ? `${detailCount} ${detailCount === 1 ? 'line' : 'lines'}` : 'Paste or type'}</span>
          </div>
          <textarea
            id="detail"
            className="booklist-textarea"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder={scope.detailPlaceholder}
            rows={9}
          />
          <div className="booklist-tip">
            <Icon path="bulb" />
            <span>{scope.detailHint}</span>
          </div>
        </div>

        <div className="form-field">
          <span className="form-field-icon field-icon-teal" aria-hidden="true"><Icon path="paperclip" /></span>
          <div className="field-label-row">
            <label>Photo or PDF <span className="field-optional">optional</span></label>
          </div>

          {attachment ? (
            <div className="attachment-preview">
              <span className="attachment-icon" aria-hidden="true">
                <Icon path={attachment.type === 'application/pdf' ? 'file' : 'image'} />
              </span>
              <span className="attachment-copy">
                <strong>{attachment.name}</strong>
                <small>{formatBytes(attachment.size)}</small>
              </span>
              <button type="button" className="attachment-remove" onClick={() => setAttachment(null)} aria-label="Remove attachment">✕</button>
            </div>
          ) : (
            <div
              className={`attachment-dropzone${dragging ? ' dragging' : ''}`}
              onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <button type="button" className="attachment-option attachment-camera" onClick={() => cameraInputRef.current?.click()}>
                <span className="attachment-option-icon"><Icon path="camera" /></span>
                <strong>Take a photo</strong>
                <small>Opens your camera</small>
              </button>
              <button type="button" className="attachment-option" onClick={() => galleryInputRef.current?.click()}>
                <span className="attachment-option-icon"><Icon path="upload" /></span>
                <strong>From gallery / PC</strong>
                <small>JPG, PNG, PDF · 6 MB</small>
              </button>
              <p className="attachment-drop-hint">…or drag a file here</p>
            </div>
          )}

          {!config.attachmentReadable && (
            <small className="field-hint">
              PDFs and spreadsheets are read automatically. Photos need the document-reading service, so typing the list is the safest option.
            </small>
          )}

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(event) => { acceptFile(event.target.files?.[0] ?? null); event.target.value = '' }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(event) => { acceptFile(event.target.files?.[0] ?? null); event.target.value = '' }}
          />
        </div>

        <button type="submit" className="form-submit-btn" disabled={submitting}>
          {submitting ? 'Sending…' : <>{scope.submitVerb} <Icon path="send" /></>}
        </button>

        <p className="form-privacy-note">
          <Icon path="lock" size={12} />
          {businessName ? `Only ${businessName} can see this.` : 'Only the business you send this to can see it.'}
        </p>

        {error && <div className="form-error">{error}</div>}
      </form>

      <PublicFooter market />
    </div>
  )
}
