import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'
import './SourcingFlow.css'

type SourcingLine = { description: string; quantity: string; unit: string; specification: string }
type SourceSupplier = {
  supplierOrgId: string
  displayName: string
  description: string | null
  serviceCategories: string[]
  coverageAreas: string[]
  emailEnabled: boolean
  whatsAppEnabled: boolean
  reason: string
}
type SourceRequest = { title: string; description: string; category: string; location: string; lineItems: SourcingLine[]; questions: string[]; assumptions: string[] }
type Preview = { request: SourceRequest; suppliers: SourceSupplier[]; tokensUsed: number | null }

const PENDING_KEY = 'iquote_pending_sourcing_request'

function readPending(): Preview | null {
  try {
    const value = sessionStorage.getItem(PENDING_KEY)
    return value ? JSON.parse(value) as Preview : null
  } catch { return null }
}

export default function SourcingFlow({ signedIn }: { signedIn: boolean }) {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(() => readPending())
  const [selected, setSelected] = useState<string[]>([])
  const [emailTargets, setEmailTargets] = useState<string[]>([])
  const [whatsAppTargets, setWhatsAppTargets] = useState<string[]>([])
  const [message, setMessage] = useState('Please review the attached requirements and send your best quotation through iQuote.')
  const [busy, setBusy] = useState(false)
  const [refreshingMatches, setRefreshingMatches] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<{ rfqId: string; emailSent: number; emailSkipped: number; whatsAppSent: number; whatsAppFailed: number; reference?: string; guest?: boolean } | null>(null)
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')

  useEffect(() => {
    if (preview) sessionStorage.setItem(PENDING_KEY, JSON.stringify(preview))
  }, [preview])

  const updateRequest = (field: keyof SourceRequest, value: string) => {
    setPreview((current) => current ? { ...current, request: { ...current.request, [field]: value } } : current)
  }

  const updateLine = (index: number, field: keyof SourcingLine, value: string) => {
    setPreview((current) => current ? { ...current, request: { ...current.request, lineItems: current.request.lineItems.map((line, lineIndex) => lineIndex === index ? { ...line, [field]: value } : line) } } : current)
  }

  /**
   * Remove a line from the request.
   *
   * The extractor is deliberately conservative, but a buyer may want to drop a
   * row the extractor read as an item and they did not mean to include.
   */
  const removeLine = (index: number) => {
    setPreview((current) => current ? { ...current, request: { ...current.request, lineItems: current.request.lineItems.filter((_, lineIndex) => lineIndex !== index) } } : current)
  }

  const refreshMatches = async () => {
    if (!preview) return
    setRefreshingMatches(true); setError('')
    try {
      const requestText = [
        `Request: ${preview.request.title}`,
        `Category: ${preview.request.category}`,
        `Delivery location: ${preview.request.location}`,
        preview.request.description,
        'Items:',
        ...preview.request.lineItems.map((line) => `- ${line.description}; quantity ${line.quantity || 'not specified'} ${line.unit}; specification ${line.specification || 'not specified'}`),
      ].filter(Boolean).join('\n')
      const body = new FormData()
      body.append('text', requestText)
      const response = await apiRequest<Preview>('/api/public/marketplace/source-preview', { method: 'POST', body })
      setPreview(response); setSelected([]); setEmailTargets([]); setWhatsAppTargets([])
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not refresh supplier matches.')
    } finally { setRefreshingMatches(false) }
  }

  const prepare = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!text.trim() && !file) return
    setBusy(true); setError(''); setSent(null)
    try {
      const body = new FormData()
      if (text.trim()) body.append('text', text.trim())
      if (file) body.append('document', file)
      const response = await apiRequest<Preview>('/api/public/marketplace/source-preview', { method: 'POST', body })
      setPreview(response)
      setSelected([]); setEmailTargets([]); setWhatsAppTargets([])
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not prepare this sourcing request.')
    } finally { setBusy(false) }
  }

  const toggle = (list: string[], setter: (value: string[]) => void, id: string) => setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])

  const sendRequest = async () => {
    if (!preview || !selected.length) return
    setBusy(true); setError('')
    try {
      let profile = await apiRequest<{ profile: { role: string } | null }>('/api/marketplace/profile')
      if (!profile.profile) {
        await apiRequest('/api/marketplace/profile', { method: 'POST', body: JSON.stringify({ role: 'BUYER', serviceCategories: [], coverageAreas: [] }) })
        profile = await apiRequest<{ profile: { role: string } | null }>('/api/marketplace/profile')
      }
      if (!profile.profile || !['BUYER', 'BOTH'].includes(profile.profile.role)) {
        throw new Error('Your marketplace profile is set up as a supplier only. Change it to Both in Marketplace settings to source from other iQuote suppliers.')
      }
      if (whatsAppTargets.length) {
        const connection = await apiRequest<{ status: string }>('/api/settings/whatsapp')
        if (connection.status !== 'CONNECTED') throw new Error('Connect your business WhatsApp in Settings before sending supplier invitations with Baileys.')
      }
      const business = await apiRequest<{ organisation: { currency?: string } | null }>('/api/business/me')
      const created = await apiRequest<{ rfq: { id: string } }>('/api/marketplace/rfqs', {
        method: 'POST', body: JSON.stringify({
          title: preview.request.title,
          description: [preview.request.description, message.trim()].filter(Boolean).join('\n\n'),
          category: preview.request.category,
          location: preview.request.location,
          currency: business.organisation?.currency || 'KES',
          lineItems: preview.request.lineItems.map((line) => ({ ...line, specification: line.specification || '' })),
        }),
      })
      await apiRequest(`/api/marketplace/rfqs/${encodeURIComponent(created.rfq.id)}/publish`, { method: 'POST' })
      const invitation = await apiRequest<{ invited: number; emailSent: number; emailSkipped: number; whatsAppSent: number; whatsAppFailed: number }>(
        `/api/marketplace/rfqs/${encodeURIComponent(created.rfq.id)}/invite`, {
          method: 'POST', body: JSON.stringify({ supplierOrgIds: selected, emailSupplierOrgIds: emailTargets, whatsAppSupplierOrgIds: whatsAppTargets, message: message.trim() }),
        },
      )
      setSent({ rfqId: created.rfq.id, emailSent: invitation.emailSent, emailSkipped: invitation.emailSkipped, whatsAppSent: invitation.whatsAppSent, whatsAppFailed: invitation.whatsAppFailed })
      sessionStorage.removeItem(PENDING_KEY)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not send this request.')
    } finally { setBusy(false) }
  }

  const sendGuestRequest = async () => {
    if (!preview) return
    // The WhatsApp number is what a supplier quotes to, so it is required. An
    // email on its own was accepted before, and the request then went out with
    // no way for a supplier to reply to the buyer directly.
    if (!guestPhone.trim()) {
      setError('Please add your WhatsApp number so suppliers can send you quotes.')
      return
    }
    setBusy(true); setError('')
    try {
      // No supplier can be selected when the category is ambiguous. The request
      // is still worth sending — the guest cannot invite later, so blocking here
      // would discard work the assistant has already read correctly.
      const response = await apiRequest<{ rfqId: string; reference: string; invited: number; emailSent: number; emailSkipped: number; message?: string }>('/api/public/marketplace/guest-rfqs', {
        method: 'POST',
        body: JSON.stringify({
          // The name field was removed from the form. The column stays on the
          // record so an existing row keeps its shape; nothing is written.
          email: guestEmail.trim(),
          phone: guestPhone.trim(),
          title: preview.request.title,
          description: [preview.request.description, message.trim()].filter(Boolean).join('\n\n'),
          category: preview.request.category,
          location: preview.request.location,
          currency: 'KES',
          lineItems: preview.request.lineItems.map((line) => ({ ...line, specification: line.specification || '' })),
          supplierOrgIds: selected,
          emailSupplierOrgIds: emailTargets,
          message: message.trim(),
        }),
      })
      setSent({ rfqId: response.rfqId, emailSent: response.emailSent, emailSkipped: response.emailSkipped, whatsAppSent: 0, whatsAppFailed: 0, reference: response.reference, guest: true })
      sessionStorage.removeItem(PENDING_KEY)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not send this request.')
    } finally { setBusy(false) }
  }

  return <main className="source-flow">
    <header className="source-flow-header"><a href="/marketplace" className="source-back">← iQuote marketplace</a><p className="workspace-eyebrow">AI SOURCING ASSISTANT</p><h1>Get quotes from iQuote suppliers</h1><p>Share a list, review what iQuote understood, then choose verified suppliers on the marketplace.</p></header>

    {!preview && <form className="source-input-card" onSubmit={(event) => void prepare(event)}>
      <label htmlFor="source-request-text">What do you need?</label>
      <textarea id="source-request-text" value={text} onChange={(event) => setText(event.target.value)} rows={6} placeholder={'Paste your list or describe the job.\n\nExample: 25mm PPR pipe, 6 lengths; 25mm elbows, 20; stop valves, 4. Deliver to Westlands, Nairobi.'} />
      <div className="source-upload-row"><label className="source-file-button">{file ? file.name : 'Add a document or photo'}<input type="file" accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label><span>PDF, Excel, CSV, or clear photo · up to 10 MB</span></div>
      {error && <p className="source-error" role="alert">{error}</p>}
      <button className="button button-primary source-submit" type="submit" disabled={busy || (!text.trim() && !file)}>{busy ? 'Reading your request…' : 'Find iQuote suppliers →'}</button>
      <small>iQuote reads the list and checks suppliers in its verified marketplace. No outside supplier search.</small>
    </form>}

    {preview && !sent && <section className="source-review">
      <div className="source-review-heading"><div><p className="workspace-eyebrow">REVIEW BEFORE SENDING</p><h2>Your sourcing request</h2><p>Correct anything iQuote misread. Prices and stock are confirmed by suppliers.</p></div><button type="button" className="quiet-button" onClick={() => { setPreview(null); setError(''); sessionStorage.removeItem(PENDING_KEY) }}>Start over</button></div>
      <div className="source-request-fields">
        <label>Request title<input value={preview.request.title} onChange={(event) => updateRequest('title', event.target.value)} /></label>
        <label>Supplier category<input list="source-supplier-categories" value={preview.request.category} onChange={(event) => updateRequest('category', event.target.value)} placeholder="Search supplier categories" /><datalist id="source-supplier-categories">{[...new Set([preview.request.category, ...preview.suppliers.flatMap((supplier) => supplier.serviceCategories)].filter(Boolean))].map((category) => <option key={category} value={category} />)}</datalist></label>
        <label>Location<input value={preview.request.location} onChange={(event) => updateRequest('location', event.target.value)} placeholder="Town, area, or project site" /></label>
        <label className="source-wide">Notes for suppliers<textarea rows={3} value={preview.request.description} onChange={(event) => updateRequest('description', event.target.value)} /></label>
      </div>
      {preview.request.questions.length > 0 && <div className="source-ai-note"><strong>Details that may affect quotations</strong><ul>{preview.request.questions.map((question) => <li key={question}>{question}</li>)}</ul><p>You can send now and let suppliers clarify, or add the answers in your notes.</p></div>}
      {preview.request.assumptions.length > 0 && <div className="source-assumptions"><strong>Check these assumptions</strong><ul>{preview.request.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul></div>}
      <div className="source-lines-heading"><h3>Items to source</h3><span>{preview.request.lineItems.length} lines</span></div>
      <div className="source-lines">{preview.request.lineItems.map((line, index) => <div className="source-line" key={`${index}-${line.description}`}>
        <label>Item<input value={line.description} onChange={(event) => updateLine(index, 'description', event.target.value)} /></label>
        <label>Qty<input inputMode="decimal" value={line.quantity} placeholder="Ask supplier" onChange={(event) => updateLine(index, 'quantity', event.target.value)} /></label>
        <label>Unit<input value={line.unit} onChange={(event) => updateLine(index, 'unit', event.target.value)} /></label>
        <label className="source-wide">Specification<input value={line.specification} onChange={(event) => updateLine(index, 'specification', event.target.value)} placeholder="Size, material, brand, or standard" /></label>
        <button type="button" className="source-line-remove" onClick={() => removeLine(index)} aria-label={`Remove ${line.description || `item ${index + 1}`}`} title="Remove this item">×</button>
      </div>)}</div>
      {preview.request.lineItems.some((line) => !line.quantity) && <p className="source-error">Add a quantity for every item before sending. iQuote will not guess quantities for you.</p>}

      <div className="source-suppliers-heading"><div><h3>Suggested verified suppliers</h3><p>Suggestions use only iQuote supplier profiles and coverage. No prices or availability are implied.</p></div><span>{preview.suppliers.length} found</span></div>
      <button type="button" className="quiet-button" disabled={refreshingMatches} onClick={() => void refreshMatches()}>{refreshingMatches ? 'Refreshing…' : 'Refresh matches for these details'}</button>
      {preview.suppliers.length ? <div className="source-supplier-list">{preview.suppliers.map((supplier) => <article className="source-supplier" key={supplier.supplierOrgId}>
        <label className="source-supplier-select"><input type="checkbox" checked={selected.includes(supplier.supplierOrgId)} onChange={() => toggle(selected, setSelected, supplier.supplierOrgId)} /><span><strong>{supplier.displayName}</strong><small>{supplier.serviceCategories.join(' · ')}{supplier.coverageAreas.length ? ` · ${supplier.coverageAreas.join(', ')}` : ''}</small></span></label>
        <p>{supplier.reason}</p>{supplier.description && <small className="source-supplier-description">{supplier.description}</small>}
        {selected.includes(supplier.supplierOrgId) && <div className="source-contact-choices"><span>Invite by:</span>
          {supplier.emailEnabled && <label><input type="checkbox" checked={emailTargets.includes(supplier.supplierOrgId)} onChange={() => toggle(emailTargets, setEmailTargets, supplier.supplierOrgId)} /> Email</label>}
          {supplier.whatsAppEnabled && <label><input type="checkbox" checked={whatsAppTargets.includes(supplier.supplierOrgId)} onChange={() => toggle(whatsAppTargets, setWhatsAppTargets, supplier.supplierOrgId)} /> WhatsApp via Baileys</label>}
          {!supplier.emailEnabled && !supplier.whatsAppEnabled && <small>In-app invitation</small>}
        </div>}
      </article>)}</div> : <div className="source-no-matches"><strong>No verified iQuote suppliers match this request yet.</strong><p>Try adding a nearby delivery area or choosing a broader category. iQuote will not suggest businesses from outside the platform.</p></div>}

      <label className="source-message-field">Message to selected suppliers<textarea rows={3} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1500} /></label>
      {!signedIn && (
        <div className="source-guest-contact">
          <p className="source-signin-note">No account needed. Add your WhatsApp number and verified suppliers will send quotes directly to you. Email is optional.</p>
          <div className="source-guest-fields">
            <label>WhatsApp<input type="tel" required value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} placeholder="+254 712 345 678" /></label>
            <label>Email (optional)<input type="email" value={guestEmail} onChange={(event) => setGuestEmail(event.target.value)} placeholder="you@example.com" /></label>
          </div>
        </div>
      )}
      {error && <p className="source-error" role="alert">{error}</p>}
      {signedIn
        ? <button className="button button-primary source-submit" type="button" disabled={busy || !selected.length || !preview.suppliers.length || preview.request.lineItems.some((line) => !line.quantity || !line.description.trim()) || !preview.request.category.trim()} onClick={() => void sendRequest()}>{busy ? 'Sending to suppliers…' : `Send RFQ to ${selected.length || 'selected'} supplier${selected.length === 1 ? '' : 's'} →`}</button>
        : <button className="button button-primary source-submit" type="button" disabled={busy || preview.request.lineItems.some((line) => !line.quantity || !line.description.trim()) || !preview.request.category.trim() || !guestPhone.trim()} onClick={() => void sendGuestRequest()}>{busy ? 'Sending your request…' : selected.length ? `Get quotes from ${selected.length} supplier${selected.length === 1 ? '' : 's'} →` : 'Send this request →'}</button>}
      <small>Invitations and supplier replies are tracked in iQuote. Email is used only when the supplier opted in.</small>
    </section>}

    {sent && <section className="source-sent-card"><div className="source-sent-check">✓</div><p className="workspace-eyebrow">REQUEST SENT</p><h2>{sent.guest ? 'Your request is live' : 'Your RFQ is live in iQuote'}</h2>{sent.reference && <p className="source-muted">Reference: <strong>{sent.reference}</strong></p>}<p>{sent.emailSent} supplier email{sent.emailSent === 1 ? '' : 's'} sent.{sent.guest ? ' Quotes will be forwarded to your email or WhatsApp.' : ' Suppliers can also respond inside the iQuote marketplace.'}</p>{sent.emailSkipped > 0 && <p className="source-muted">{sent.emailSkipped} selected supplier{sent.emailSkipped === 1 ? '' : 's'} will receive the in-app invitation only because email delivery was unavailable or not enabled.</p>}
      {sent.whatsAppSent > 0 && <p className="source-muted">{sent.whatsAppSent} supplier WhatsApp invitation{sent.whatsAppSent === 1 ? '' : 's'} sent from your connected Baileys number.</p>}{sent.whatsAppFailed > 0 && <p className="source-error">{sent.whatsAppFailed} WhatsApp invitation{sent.whatsAppFailed === 1 ? '' : 's'} could not be sent. Check your Baileys connection in Settings.</p>}
      <a className="button button-primary source-submit" href={sent.guest ? '/marketplace' : '/'}>{sent.guest ? 'Back to marketplace →' : 'Open iQuote workspace →'}</a>
    </section>}
  </main>
}
