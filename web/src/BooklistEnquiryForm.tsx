import { useState, useEffect, type FormEvent } from 'react'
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

const GRADES = [
  'Playgroup',
  'PP1',
  'PP2',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Form 1',
  'Form 2',
  'Form 3',
  'Form 4',
]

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
  const [schoolName, setSchoolName] = useState('')
  const [grade, setGrade] = useState('')
  const [location, setLocation] = useState('')
  const [bookshopOrgId, setBookshopOrgId] = useState(preselectedShop)
  const [instructions, setInstructions] = useState(descFromUrl)
  const [attachment, setAttachment] = useState<File | null>(null)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')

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
          // If the preselected shop is in the list, keep selection; otherwise keep whatever was set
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

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)

    const payload: EnquiryPayload = {
      parentName,
      phone,
      schoolName,
      grade,
      location,
      bookshopOrgId,
      instructions,
      source,
    }

    try {
      if (attachment) {
        const supported = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
        if (!supported.includes(attachment.type)) throw new Error('Attach a PDF, PNG, JPEG, or WebP image.')
        if (attachment.size > 6 * 1024 * 1024) throw new Error('Booklist attachments must be no larger than 6 MB.')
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

  return (
    <div className="enquiry-page">
      {/* Nav */}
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

      <form className="enquiry-form" onSubmit={handleSubmit} noValidate>
        <div className="mp-breadcrumb" style={{ marginBottom: 24 }}>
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
              <h1>Send your booklist to {selectedSupplier.displayName || selectedSupplier.name}</h1>
              <p>Fill in the form below and {selectedSupplier.displayName || selectedSupplier.name} will prepare your school booklist quote.</p>
            </div>
          </div>
        )}

        {!selectedSupplier && <>
        <h1>Submit your booklist</h1>
        <p>Fill in the form below and a verified bookshop will prepare your school booklist quote.</p>
        </>}

        <div className="form-field">
          <label htmlFor="parentName">Parent / Guardian name *</label>
          <input
            id="parentName"
            type="text"
            required
            value={parentName}
            onChange={(e) => setParentName(e.target.value)}
            placeholder="e.g. Jane Kamau"
          />
        </div>

        <div className="form-field">
          <label htmlFor="phone">Phone number *</label>
          <input
            id="phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 0712 345 678"
          />
        </div>

        <div className="form-field">
          <label htmlFor="schoolName">School name *</label>
          <input
            id="schoolName"
            type="text"
            required
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            placeholder="e.g. Greenfields Primary School"
          />
        </div>

        <div className="form-field">
          <label htmlFor="grade">Grade / Class *</label>
          <select
            id="grade"
            required
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
          >
            <option value="">Select grade…</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="location">Your location *</label>
          <input
            id="location"
            type="text"
            required
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Westlands, Nairobi"
          />
        </div>

        <div className="form-field">
          <label htmlFor="bookshopOrgId">Bookshop *</label>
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

        <div className="form-field">
          <label htmlFor="instructions">Special instructions (optional)</label>
          <textarea
            id="instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. Prefer second-hand books where available, need delivery to Westlands…"
          />
        </div>

        <div className="form-field">
          <label htmlFor="booklistFile">Attach a booklist or photo (optional)</label>
          <input id="booklistFile" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} />
          <label htmlFor="booklistCamera" className="mp-btn mp-btn-outline" style={{ display: 'inline-flex', marginTop: 8 }}>Use camera to scan a page</label>
          <input id="booklistCamera" type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} />
          {attachment && <p className="field-hint">Attached: {attachment.name} <button type="button" className="link-button" onClick={() => setAttachment(null)}>Remove</button></p>}
          <small>PDF, PNG, JPEG, or WebP · up to 6 MB. The attachment is visible only to the selected bookshop.</small>
        </div>

        <button
          type="submit"
          className="form-submit-btn"
          disabled={submitting}
        >
          {submitting ? 'Submitting…' : 'Submit request'}
        </button>

        {error && <div className="form-error">{error}</div>}
      </form>
    </div>
  )
}
