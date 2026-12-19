import { useState, useEffect, useRef, type FormEvent, type DragEvent } from 'react'
import './Marketplace.css'
import { ShopFormHeader, ShopFormActionBar, ShopPoweredBy, ShopInstallRow } from './ShopFormChrome'
import ShopInstallGate from './ShopInstallGate'
import ChatbotWidget from './ChatbotWidget'
import { forgetShop, isInstalledApp, readRememberedShop, rememberShop } from './shopMemory'
import { publicApiUrl } from './api'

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
  /** Short context line under the shop name: coverage area, country, type. */
  businessType?: string
  country?: string
  coverageAreas?: string[]
}

const SUPPORTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024

const ICON_PATHS: Record<string, string> = {
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  bulb: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  paperclip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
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
  const shopFromUrl = businessId ?? params.get('shop') ?? ''
  const descFromUrl = params.get('description') ?? ''
  const source = params.get('utm_source') ?? params.get('source') ?? (businessId ? 'marketplace-profile' : 'bookshop-directory')

  const [selectedSupplier, setSelectedSupplier] = useState<SupplierSummary | null>(null)

  const [parentName, setParentName] = useState('')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const bookshopOrgId = shopFromUrl
  const [booklist, setBooklist] = useState(descFromUrl)
  const [attachment, setAttachment] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [referenceCopied, setReferenceCopied] = useState(false)
  // The name of the shop this device was pointing at before it arrived here,
  // set only when that shop was a *different* one. Drives the switch notice.
  const [previousShopName, setPreviousShopName] = useState<string | null>(null)
  const [switchNoticeDismissed, setSwitchNoticeDismissed] = useState(false)
  // The install gate is shown on arrival and only steps aside once the app is
  // installed — or once the parent explicitly chooses to carry on in the
  // browser. Session-scoped on purpose: a fresh visit (a new scan) asks again.
  const [continueInBrowser, setContinueInBrowser] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!shopFromUrl) return
    let cancelled = false
    // The name this device already holds for *this* shop, if any. It is the
    // only fallback available when the lookup fails: the page must still say
    // whose form it is rather than "the bookshop". A name remembered for a
    // different shop is never used — showing the previous shop's name here
    // would be actively misleading.
    const remembered = readRememberedShop()
    const fallbackName = remembered && remembered.orgId === shopFromUrl ? remembered.displayName : ''
    fetch(publicApiUrl(`/api/public/marketplace/suppliers/${encodeURIComponent(shopFromUrl)}`))
      .then((r) => {
        // A 429 or 502 still parses as JSON (`{ message: ... }`), so a bare
        // r.json() would flow on as if it were a supplier. Check the status
        // first so a failed lookup takes the failure path below instead.
        if (!r.ok) throw new Error(`shop lookup failed: ${r.status}`)
        return r.json()
      })
      .then((data: SupplierSummary) => {
        if (cancelled) return
        setSelectedSupplier(data)
        // This is the moment the device learns which shop it belongs to.
        // Recording it here — on arrival, not on submit — means a parent who
        // opens the link, installs the app and never sends a list still gets
        // their shop's icon on the home screen. `rememberShop` is a no-op when
        // storage is blocked, so it cannot fail the form.
        const name = data?.displayName || data?.name
        if (name) {
          // Read *before* writing: this is the only moment where both facts
          // exist. `readRememberedShop` returns null on a first visit, which
          // is what keeps the switch notice off a normal arrival.
          const previous = readRememberedShop()
          if (previous && previous.orgId !== shopFromUrl) {
            setPreviousShopName(previous.displayName || 'another shop')
          }
          rememberShop({ orgId: shopFromUrl, displayName: name })
        }
      })
      .catch(() => {
        if (cancelled) return
        // Lookup failed (rate limit, brief outage, offline). Keep whatever the
        // device already knew about this shop so the header does not fall back
        // to a generic name; the form itself still works and submits.
        if (fallbackName) {
          setSelectedSupplier({
            orgId: shopFromUrl,
            displayName: fallbackName,
            name: fallbackName,
            logoUrl: null,
            description: null,
          })
        }
      })
    return () => { cancelled = true }
  }, [shopFromUrl])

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
    if (!phone.trim()) { setError('Please add a phone number so the shop can reply.'); return }
    if (!location.trim()) { setError('Please add your location.'); return }
    if (!bookshopOrgId) { setError('This link is missing its shop. Ask the shop for their request link or QR code.'); return }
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
      const response = await fetch(publicApiUrl('/api/public/bookshop-enquiry'), {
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

  // The shop's identity, used by both the form header and the confirmation
  // screen. Falls back to a generic name when the supplier lookup failed, so
  // the page still renders if the API is briefly unreachable.
  // Until the lookup lands there is no name to show, so the copy stays in the
  // second person ("your shop") rather than inventing one. Once the profile
  // arrives, the real name replaces it.
  const shopName = selectedSupplier?.displayName || selectedSupplier?.name || 'your shop'
  const shopContext = selectedSupplier
    ? [selectedSupplier.businessType, selectedSupplier.country].filter(Boolean).join(' · ') || undefined
    : undefined
  // What this shop's request form is called. The endpoint and the form are the
  // bookshop's ("a booklist"), but a supplier whose profile is not a bookshop
  // still reaches this route, and the gate should not tell them they are
  // sending a booklist. Anything else gets the generic word.
  const businessType = (selectedSupplier?.businessType ?? '').toLowerCase()
  const isNonBookshop = Boolean(businessType) && !/book|stationer/.test(businessType)
  const requestNoun = isNonBookshop ? 'request' : 'booklist'
  const shop = {
    orgId: bookshopOrgId,
    displayName: shopName,
    logoUrl: selectedSupplier?.logoUrl ?? null,
    context: shopContext,
  }

  // Leaving this shop on purpose. Clears the device's memory first, otherwise
  // the next launch — or the installed app resuming — drops them straight back
  // here and the link looks broken.
  //
  // Lands on the rescan screen rather than the directory: the parent is
  // standing in a shop with a code in front of them, so telling them to point
  // the camera at it beats asking them to find the shop by name in a list.
  const switchShop = () => {
    forgetShop()
    window.location.href = '/marketplace/bookshops/rescan'
  }

  // A parent who has just sent a list is finished, not switching — they get
  // the directory, not the "scan a code" screen. The memory is still cleared,
  // because otherwise the installed app bounces them straight back here.
  const leaveForDirectory = () => {
    forgetShop()
    window.location.href = '/marketplace/bookshops'
  }

  if (referenceNumber) {
    return (
      <div className="enquiry-page enquiry-page--shop">
        <ShopFormHeader shop={shop} />
        <div className="enquiry-confirmation">
          <span className="confirm-icon">✅</span>
          <h2>Sent to {shopName}</h2>
          <p>They'll text your quote to the number you gave.</p>
          <div className="enquiry-ref">
            <span>Reference:</span>
            <strong>{referenceNumber}</strong>
          </div>
          <div className="enquiry-confirm-actions">
            <button className="mp-btn mp-btn-outline" type="button" onClick={() => { void navigator.clipboard.writeText(referenceNumber).then(() => setReferenceCopied(true)) }}>
              {referenceCopied ? 'Reference copied' : 'Copy reference'}
            </button>
            <a className="mp-btn mp-btn-outline" href="/my-requests">
              See my requests
            </a>
            <button className="mp-btn mp-btn-outline" type="button" onClick={leaveForDirectory}>
              Back to shops
            </button>
          </div>
          <p className="enquiry-confirm-hint">
            Installed the app? Use your phone number to see this request and any others in <a href="/my-requests">My requests</a>.
          </p>
          <ShopPoweredBy />
        </div>
      </div>
    )
  }

  // The gate comes before the form: "Add {shop} to your home screen" is the
  // first thing a parent sees when they open the link, and the form is only
  // revealed once the app is installed (or they explicitly choose to continue
  // in the browser).
  //
  // The gate knows whether the app is installed, so it asks twice: once
  // "should I show the install screen?" and, when the answer is no, it
  // renders `null` and lets the form through. The form therefore asks the
  // same question rather than guessing — an installed launch goes straight to
  // the form, and so does a parent who chose to continue in the browser.
  if (!continueInBrowser && !isInstalledApp()) {
    return (
      <ShopInstallGate
        shopName={shopName}
        logoUrl={selectedSupplier?.logoUrl ?? null}
        noun={requestNoun}
        onContinueInBrowser={() => setContinueInBrowser(true)}
      />
    )
  }

  const listItemCount = countListItems(booklist)

  return (
    <div className="enquiry-page enquiry-page--shop">
      <ShopFormHeader shop={shop} />

      {/* A parent who tapped a WhatsApp link to this shop while the device
          still pointed at another one has, in effect, switched shops — and
          the only visible sign of that is this line. Without it the switch is
          silent, and a parent who half-expected the old shop's name has no
          way to tell whether the link worked. Shown once, dismissible, and
          never on a first visit (nothing was remembered to compare against). */}
      {previousShopName && !switchNoticeDismissed && (
        <div className="shop-switched" role="status">
          <span className="shop-switched-text">
            Now showing <strong>{shopName}</strong>
            <span className="shop-switched-was"> · was {previousShopName}</span>
          </span>
          <button
            type="button"
            className="shop-switched-close"
            aria-label="Dismiss"
            onClick={() => setSwitchNoticeDismissed(true)}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}

      <form id="booklist-enquiry-form" className="enquiry-form enquiry-form-quick" onSubmit={handleSubmit} noValidate>
        <div className="quick-form-chips">
          <span className="quick-chip quick-chip-accent">
            <Icon path="clock" />
            ≈ 1 minute
          </span>
          <span className="quick-chip">
            <Icon path="shield" />
            No account needed
          </span>
        </div>

        <div className="form-field">
          <span className="form-field-icon field-icon-green" aria-hidden="true"><Icon path="user" /></span>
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
          <span className="form-field-icon field-icon-blue" aria-hidden="true"><Icon path="phone" /></span>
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
          <small className="field-hint">We'll text your quote here.</small>
        </div>

        <div className="form-field">
          <span className="form-field-icon field-icon-amber" aria-hidden="true"><Icon path="pin" /></span>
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

        <div className="form-field booklist-field">
          <span className="form-field-icon field-icon-purple" aria-hidden="true"><Icon path="list" /></span>
          <div className="field-label-row">
            <label htmlFor="booklist">{requestNoun === 'booklist' ? 'Your booklist' : `Your ${requestNoun}`} <span className="req-mark">*</span></label>
            <span className="field-aside">{listItemCount > 0 ? `${listItemCount} ${listItemCount === 1 ? 'item' : 'items'}` : 'Paste or type'}</span>
          </div>
          <textarea
            id="booklist"
            className="booklist-textarea"
            value={booklist}
            onChange={(e) => setBooklist(e.target.value)}
            placeholder={'1. Kiswahili Dadisi Gredi 4 — 1 copy\n2. Oxford Primary Maths 4 — 2 copies\n3. Longhorn English Learner\u2019s Book — 1\n\nPaste from WhatsApp, Excel or a school list — one item per line.'}
            rows={8}
          />
        </div>

        <div className="form-field">
          <span className="form-field-icon field-icon-teal" aria-hidden="true"><Icon path="paperclip" /></span>
          <div className="field-label-row">
            {/* The button below says "Add a photo or PDF" — repeating it here
                made the field read the same thing twice. */}
            <label>Attachment <span className="field-optional">optional</span></label>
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
              {/* One button, not two. Both old buttons opened the same picker
                  on a phone: "Take a photo" used `capture="environment"`, which
                  forces the camera, and "Choose a file" opened the gallery — so
                  two controls did nearly the same job. A single input with no
                  `capture` attribute lets Android offer "Camera" or "Files"
                  itself, which is the choice the parent actually wants and is
                  one fewer button to read. */}
              <button type="button" className="attachment-option" onClick={() => fileInputRef.current?.click()}>
                <span className="attachment-option-icon"><Icon path="upload" /></span>
                <span className="attachment-option-copy">
                  <strong>Add a photo or PDF</strong>
                  <small>Take a photo or choose a file · 6 MB</small>
                </span>
              </button>
              <p className="attachment-drop-hint">…or drag a file here</p>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            /* No `capture` attribute on purpose: with it, Android jumps
               straight to the camera and never offers the photo library. */
            accept="application/pdf,image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(event) => { acceptFile(event.target.files?.[0] ?? null); event.target.value = '' }}
          />
        </div>

        {error && <div className="form-error">{error}</div>}

        <ShopPoweredBy onSwitchShop={switchShop} />
      </form>

      {/* The action bar sits outside the <form> so it can be pinned to the
          bottom of the viewport. The button is associated with the form by
          id, which is what actually makes it submit — a submit button that
          lives outside its form needs the `form` attribute. */}
      {/* The assistant lives in the bar rather than floating over the form.
          On a phone the fields run to the edge of the screen, so a floating
          launcher would sit on the booklist textarea — the one field the
          parent is typing into. It is passed as `trailing` so it shares the
          note's line instead of adding a row to the bar. */}
      <ShopFormActionBar
        note={`Only ${shopName} sees this`}
        trailing={<ChatbotWidget audience="visitor" variant="docked" />}
      >
        <ShopInstallRow shopName={shopName} />
        <button
          type="submit"
          form="booklist-enquiry-form"
          className="form-submit-btn"
          disabled={submitting}
        >
          {submitting ? 'Sending…' : <>Send {requestNoun} <Icon path="send" /></>}
        </button>
      </ShopFormActionBar>
    </div>
  )
}
