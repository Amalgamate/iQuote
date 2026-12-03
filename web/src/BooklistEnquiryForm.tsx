import { useState, useEffect, useRef, type FormEvent, type DragEvent } from 'react'
import './Marketplace.css'

interface BookshopOption {
  orgId: string
  displayName: string
}

interface EnquiryPayload {
  parentName: string
  phone: string
  schoolName: string
  grade: string
  location: string
  bookshopOrgId: string
  instructions: string
  source: string
  attachment?: { filename: string; mimeType: string; contentBase64: string }
}

interface EnquiryResponse {
  referenceNumber?: string
  reference?: string
  id?: string
}

interface SupplierSummary {
  orgId: string
  displayName: string
  name: string
  logoUrl: string | null
  description: string | null
}

const SUPPORTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function countListItems(text: string) {
  return text.split('\n').filter((line) => line.trim().length > 0).length
}

export default function BooklistEnquiryForm({ businessId }: { businessId?: string }) {
  const params = new URLSearchParams(window.location.search)
  const preselectedShop = businessId ?? params.get('shop') ?? ''
  const descFromUrl = params.get('description') ?? ''
  const source = params.get('utm_source') ?? params.get('source') ?? (businessId ? 'marketplace-profile' : 'bookshop-directory')

  const [bookshops, setBookshops] = useState<BookshopOption[]>([])
  const [bookshopsLoaded, setBookshopsLoaded] = useState(false)
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierSummary | null>(null)

  const [parentName, setParentName] = useState('')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const [bookshopOrgId, setBookshopOrgId] = useState(preselectedShop)
  const [booklist, setBooklist] = useState(descFromUrl)
  const [attachment, setAttachment] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')

  const galleryInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!businessId) return
    let cancelled = false
    fetch(`/api/public/marketplace/suppliers/${encodeURIComponent(businessId)}`)
      .then((r) => r.json())
      .then((data: SupplierSummary) => {
        if (!cancelled) setSelectedSupplier(data)
      })
      .catch(() => { if (!cancelled) setSelectedSupplier(null) })
    return () => { cancelled = true }
  }, [businessId])

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/marketplace/suppliers?category=Bookshop%20%2F%20Stationery&limit=50')
      .then((r) => r.json())
      .then((data: { suppliers?: BookshopOption[] }) => {
        if (!cancelled) {
          const list = (data.suppliers ?? []).map((s) => ({
            orgId: s.orgId,
            displayName: s.displayName,
          }))
          setBookshops(list)
          setBookshopsLoaded(true)
          if (preselectedShop && !bookshopOrgId) {
            setBookshopOrgId(preselectedShop)
          }
        }
      })
      .catch(() => {
        if (!cancelled) setBookshopsLoaded(true)
      })
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError('')

    if (!parentName.trim()) { setError('Please add your name.'); return }
    if (!phone.trim()) { setError('Please add a phone number so the bookshop can reply.'); return }
    if (!location.trim()) { setError('Please add your location.'); return }
    if (!bookshopOrgId) { setError('Please choose a bookshop.'); return }
    if (!booklist.trim() && !attachment) {
      setError('Paste your booklist, or attach a photo or PDF of it.')
      return
    }

    setSubmitting(true)

    const payload: EnquiryPayload = {
      parentName: parentName.trim(),
      phone: phone.trim(),
      schoolName: '',
      grade: '',
      location: location.trim(),
      bookshopOrgId,
      instructions: booklist.trim(),
      source,
    }

    try {
      if (attachment) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this attachment.'))
          reader.onerror = () => reject(new Error('Could not read this attachment.'))
          reader.readAsDataURL(attachment)
        })
        payload.attachment = { filename: attachment.name, mimeType: attachment.type, contentBase64: dataUrl.split(',')[1] ?? '' }
      }
      const response = await fetch('/api/public/bookshop-enquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { message?: string; error?: string }
        throw new Error(data.message ?? data.error ?? `Request failed (${response.status})`)
      }

      const data = (await response.json()) as EnquiryResponse
      const ref = data.referenceNumber ?? data.reference ?? data.id ?? 'BL-' + Date.now()
      setReferenceNumber(ref)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (referenceNumber) {
    const waText = encodeURIComponent('My booklist request reference is: ' + referenceNumber)
    return (
      <div className="enquiry-page">
        <nav className="mp-nav">
          <a href="/" className="mp-nav-brand">
            <span className="mp-nav-brand-mark">iQ</span>
            iQuote Market
          </a>
          <div className="mp-nav-links">
            <a href="/marketplace">Browse</a>
            <a href="/marketplace/bookshops">Bookshops</a>
          </div>
          <a href="/" className="mp-nav-signin">Sign in</a>
        </nav>
        <div className="enquiry-confirmation">
          <span className="confirm-icon">✅</span>
          <h2>Request submitted!</h2>
          <p>Your booklist request has been received. The bookshop will be in touch shortly.</p>
          <div className="enquiry-ref">
            <span>Reference:</span>
            <strong>{referenceNumber}</strong>
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <a
              className="mp-btn mp-btn-whatsapp"
              href={'https://wa.me/?text=' + waText}
              target="_blank"
              rel="noopener noreferrer"
            >
              Share via WhatsApp
            </a>
            <a className="mp-btn mp-btn-outline" href="/marketplace/bookshops">
              Back to Bookshops
            </a>
          </div>
        </div>
      </div>
    )
  }

  const listItemCount = countListItems(booklist)
  const shopName = selectedSupplier?.displayName || selectedSupplier?.name

  return (
    <div className="enquiry-page">
      <nav className="mp-nav">
        <a href="/" className="mp-nav-brand">
          <span className="mp-nav-brand-mark">iQ</span>
          iQuote Market
        </a>
        <div className="mp-nav-links">
          <a href="/marketplace">Browse</a>
          <a href="/marketplace/bookshops">Bookshops</a>
        </div>
        <a href="/" className="mp-nav-signin">Sign in</a>
      </nav>

      <form className="enquiry-form enquiry-form-quick" onSubmit={handleSubmit} noValidate>
        <div className="mp-breadcrumb" style={{ marginBottom: 20 }}>
          <a href="/marketplace">Marketplace</a>
          <span aria-hidden="true">›</span>
          <a href="/marketplace/bookshops">Bookshops</a>
          <span aria-hidden="true">›</span>
          <span>Request</span>
        </div>

        {selectedSupplier && (
          <div className="enquiry-shop-header">
            {selectedSupplier.logoUrl && <img src={selectedSupplier.logoUrl} alt="" className="enquiry-shop-logo" />}
            <div>
              <h1>Send your booklist to {shopName}</h1>
              <p>Fill in the form below and {shopName} will prepare your school booklist quote.</p>
            </div>
          </div>
        )}

        {!selectedSupplier && <>
        <h1>Send your booklist</h1>
        <p>Four quick fields. Paste your list or snap a photo — we'll do the rest.</p>
        </>}

        <div className="quick-form-chips">
          <span className="quick-chip quick-chip-accent">≈ 1 minute</span>
          <span className="quick-chip">No account needed</span>
        </div>

        <div className="form-field">
          <label htmlFor="parentName">Your name <span className="req-mark">*</span></label>
          <input
            id="parentName"
            type="text"
            required
            autoComplete="name"
            value={parentName}
            onChange={(e) => setParentName(e.target.value)}
            placeholder="e.g. Jane Kamau"
          />
        </div>

        <div className="form-field">
          <label htmlFor="phone">Phone number <span className="req-mark">*</span></label>
          <input
            id="phone"
            type="tel"
            required
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 0712 345 678"
          />
          <small className="field-hint">The bookshop replies to this number with your quote.</small>
        </div>

        <div className="form-field">
          <label htmlFor="location">Location <span className="req-mark">*</span></label>
          <input
            id="location"
            type="text"
            required
            autoComplete="address-level2"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Westlands, Nairobi"
          />
        </div>

        <div className="form-field">
          <label htmlFor="bookshopOrgId">Bookshop <span className="req-mark">*</span></label>
          <select
            id="bookshopOrgId"
            required
            value={bookshopOrgId}
            onChange={(e) => setBookshopOrgId(e.target.value)}
            disabled={!bookshopsLoaded || Boolean(preselectedShop)}
          >
            <option value="">
              {bookshopsLoaded ? 'Select a bookshop…' : 'Loading bookshops…'}
            </option>
            {bookshops.map((b) => (
              <option key={b.orgId} value={b.orgId}>{b.displayName}</option>
            ))}
          </select>
        </div>

        <div className="form-field booklist-field">
          <div className="field-label-row">
            <label htmlFor="booklist">Your booklist <span className="req-mark">*</span></label>
            <span className="field-aside">{listItemCount > 0 ? `${listItemCount} ${listItemCount === 1 ? 'item' : 'items'}` : 'Paste or type'}</span>
          </div>
          <textarea
            id="booklist"
            className="booklist-textarea"
            value={booklist}
            onChange={(e) => setBooklist(e.target.value)}
            placeholder={'1. Kiswahili Dadisi Gredi 4 — 1 copy\n2. Oxford Primary Maths 4 — 2 copies\n3. Longhorn English Learner\u2019s Book — 1'}
            rows={9}
          />
          <div className="booklist-tip">
            Tip: copy straight from WhatsApp, Excel or a school list — one item per line.
          </div>
        </div>

        <div className="form-field">
          <div className="field-label-row">
            <label>Photo or PDF <span className="field-optional">optional</span></label>
          </div>

          {attachment ? (
            <div className="attachment-preview">
              <span className="attachment-icon" aria-hidden="true">
                {attachment.type === 'application/pdf' ? '📄' : '🖼'}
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
              <button type="button" className="attachment-option" onClick={() => cameraInputRef.current?.click()}>
                <span className="attachment-option-icon">📷</span>
                <strong>Take a photo</strong>
                <small>Opens your camera</small>
              </button>
              <button type="button" className="attachment-option" onClick={() => galleryInputRef.current?.click()}>
                <span className="attachment-option-icon">🖼</span>
                <strong>From gallery / PC</strong>
                <small>JPG, PNG, PDF · 6 MB</small>
              </button>
              <p className="attachment-drop-hint">…or drag a file here</p>
            </div>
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

        <button
          type="submit"
          className="form-submit-btn"
          disabled={submitting}
        >
          {submitting ? 'Sending…' : 'Send my booklist →'}
        </button>

        <p className="form-privacy-note">Only the bookshop you choose can see your list.</p>

        {error && <div className="form-error">{error}</div>}
      </form>
    </div>
  )
}
