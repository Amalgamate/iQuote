import { useEffect, useRef, useState, type DragEvent } from 'react'
import { apiRequest } from './api'
import './SourcingFlow.css'

/**
 * Conversation-mode sourcing, at `/marketplace/source?mode=conversation`.
 *
 * Option A from MARKETPLACE_HOMEPAGE_PLAN.md §6.3: stateless turns. Each message
 * re-submits the running transcript to `POST /api/public/marketplace/source-preview`,
 * which already extracts line items deterministically and filters candidate
 * suppliers server-side. No conversation table, no session state, nothing to migrate.
 *
 * What this deliberately does NOT do: let the model decide what was asked for or
 * which suppliers exist. `sourcing-extract.ts` and `prepareSourcingRequest` remain
 * the source of truth — the chat is a view over their output.
 */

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
type SourceRequest = {
  title: string
  description: string
  category: string
  location: string
  lineItems: SourcingLine[]
  questions: string[]
  assumptions: string[]
}
type Preview = { request: SourceRequest; suppliers: SourceSupplier[]; tokensUsed: number | null }

const PENDING_KEY = 'iquote_pending_sourcing_request'

type ChatMessage =
  | { id: string; role: 'user'; text: string; attachment?: string }
  | { id: string; role: 'agent'; kind: 'text'; text: string }
  | { id: string; role: 'agent'; kind: 'preview'; preview: Preview }
  | { id: string; role: 'agent'; kind: 'error'; text: string }

let messageSeq = 0
const nextId = () => `m${++messageSeq}`

function readPending(): Preview | null {
  try {
    const value = sessionStorage.getItem(PENDING_KEY)
    return value ? JSON.parse(value) as Preview : null
  } catch { return null }
}

/** The transcript the preview endpoint sees. Edits are carried in the human's own words. */
function transcriptText(messages: ChatMessage[]): string {
  return messages
    .filter((message): message is Extract<ChatMessage, { role: 'user' }> => message.role === 'user')
    .map((message) => message.text)
    .filter(Boolean)
    .join('\n')
}

export default function SourcingConversation({ signedIn }: { signedIn: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [emailTargets, setEmailTargets] = useState<string[]>([])
  const [whatsAppTargets, setWhatsAppTargets] = useState<string[]>([])
  const [sent, setSent] = useState<{ rfqId: string; emailSent: number; whatsAppSent: number; reference?: string; guest?: boolean } | null>(null)
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [guestPhone, setGuestPhone] = useState('')

  const endRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const addAttachment = (candidate: File | null | undefined) => {
    if (!candidate) return
    const extension = candidate.name.toLowerCase().match(/\.[^.]+$/)?.[0] ?? ''
    if (!['.pdf', '.xlsx', '.xls', '.csv', '.png', '.jpg', '.jpeg', '.webp'].includes(extension)) {
      setUploadError('Choose a PDF, Excel, CSV, PNG, JPG, or WebP file.')
      return
    }
    if (candidate.size > 10 * 1024 * 1024) {
      setUploadError('Files must be 10 MB or smaller.')
      return
    }
    setFile(candidate)
    setUploadError('')
  }

  const dropFiles = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragActive(false)
    addAttachment(event.dataTransfer.files[0])
  }

  // Seed from a hero submission, or from the pending request a signed-out visitor
  // left in this browser, so signing in does not lose their work.
  useEffect(() => {
    const pending = readPending()
    const seeded: ChatMessage[] = [
      { id: nextId(), role: 'agent', kind: 'text', text: "Tell me what you need to source. You can paste a list, describe the job in your own words, or attach a document or photo." },
    ]
    if (pending) {
      seeded.push({ id: nextId(), role: 'user', text: `Here is what I need: ${pending.request.title}` })
      seeded.push({ id: nextId(), role: 'agent', kind: 'preview', preview: pending })
    }
    setMessages(seeded)
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  const latestPreview = (): Preview | null => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message.role === 'agent' && message.kind === 'preview') return message.preview
    }
    return null
  }

  const runPreview = async (history: ChatMessage[], attachment: File | null) => {
    const text = transcriptText(history)
    if (!text.trim() && !attachment) return
    setBusy(true)
    try {
      const body = new FormData()
      if (text.trim()) body.append('text', text.trim())
      if (attachment) body.append('document', attachment)
      const response = await apiRequest<Preview>('/api/public/marketplace/source-preview', { method: 'POST', body })
      setSelected([]); setEmailTargets([]); setWhatsAppTargets([])
      setMessages((current) => [
        ...current,
        {
          id: nextId(),
          role: 'agent',
          kind: 'text',
          text: attachment
            ? `I read ${attachment.name}. Here is what I understood — correct anything that looks wrong, or tell me what to change.`
            : `Here is what I understood. Correct anything that looks wrong, or tell me what to change.`,
        },
        { id: nextId(), role: 'agent', kind: 'preview', preview: response },
      ])
    } catch (error) {
      setMessages((current) => [...current, {
        id: nextId(),
        role: 'agent',
        kind: 'error',
        text: error instanceof Error ? error.message : 'I could not read that request. Try describing it again, or use form mode.',
      }])
    } finally {
      setBusy(false)
    }
  }

  const send = () => {
    const text = draft.trim()
    if (!text && !file) return
    const userMessage: ChatMessage = { id: nextId(), role: 'user', text, attachment: file?.name }
    const history = [...messages, userMessage]
    setMessages(history)
    setDraft('')
    const attachment = file
    setFile(null)
    void runPreview(history, attachment)
  }

  const applyEdit = (preview: Preview, patch: Partial<SourceRequest>) => {
    // Editing the structured card is a direct field update. It does not re-run the
    // extractor: the human has stated the value explicitly, so trusting it is both
    // cheaper and more accurate than asking the model to re-read the transcript.
    // A typed follow-up ("make it 50 instead of 25") does go back through the extractor.
    setMessages((current) => current.map((message) =>
      message.role === 'agent' && message.kind === 'preview' && message.preview === preview
        ? { ...message, preview: { ...message.preview, request: { ...message.preview.request, ...patch } } }
        : message,
    ))
  }

  const updateLine = (preview: Preview, index: number, field: keyof SourcingLine, value: string) => {
    const lineItems = preview.request.lineItems.map((line, lineIndex) => (lineIndex === index ? { ...line, [field]: value } : line))
    setMessages((current) => current.map((message) =>
      message.role === 'agent' && message.kind === 'preview' && message.preview === preview
        ? { ...message, preview: { ...message.preview, request: { ...message.preview.request, lineItems } } }
        : message,
    ))
  }

  /**
   * Remove a line from the request.
   *
   * The extractor is deliberately conservative, but it cannot read the buyer's
   * mind about a line that looks like a real item and is not — a title, a
   * note, a row the buyer changed their mind about. Being able to drop a line
   * is the buyer's own correction, and it costs one click.
   */
  const removeLine = (preview: Preview, index: number) => {
    const lineItems = preview.request.lineItems.filter((_, lineIndex) => lineIndex !== index)
    setMessages((current) => current.map((message) =>
      message.role === 'agent' && message.kind === 'preview' && message.preview === preview
        ? { ...message, preview: { ...message.preview, request: { ...message.preview.request, lineItems } } }
        : message,
    ))
  }

  const toggle = (list: string[], setter: (value: string[]) => void, id: string) =>
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])

  const invite = async () => {
    const preview = latestPreview()
    if (!preview) return
    setBusy(true)
    try {
      let profile = await apiRequest<{ profile: { role: string } | null }>('/api/marketplace/profile')
      if (!profile.profile) {
        await apiRequest('/api/marketplace/profile', { method: 'POST', body: JSON.stringify({ role: 'BUYER', serviceCategories: [], coverageAreas: [] }) })
        profile = await apiRequest<{ profile: { role: string } | null }>('/api/marketplace/profile')
      }
      if (!profile.profile || !['BUYER', 'BOTH'].includes(profile.profile.role)) {
        throw new Error('Your marketplace profile is set up as a supplier only. Change it to Both in Marketplace settings to source from other suppliers.')
      }
      const business = await apiRequest<{ organisation: { currency?: string } | null }>('/api/business/me')
      const created = await apiRequest<{ rfq: { id: string } }>('/api/marketplace/rfqs', {
        method: 'POST',
        body: JSON.stringify({
          title: preview.request.title,
          description: preview.request.description,
          category: preview.request.category,
          location: preview.request.location,
          currency: business.organisation?.currency || 'KES',
          lineItems: preview.request.lineItems.map((line) => ({ ...line, specification: line.specification || '' })),
        }),
      })
      await apiRequest(`/api/marketplace/rfqs/${encodeURIComponent(created.rfq.id)}/publish`, { method: 'POST' })
      let invitation = { emailSent: 0, whatsAppSent: 0 }
      if (selected.length > 0) {
        invitation = await apiRequest<{ emailSent: number; whatsAppSent: number }>(
          `/api/marketplace/rfqs/${encodeURIComponent(created.rfq.id)}/invite`,
          { method: 'POST', body: JSON.stringify({ supplierOrgIds: selected, emailSupplierOrgIds: emailTargets, whatsAppSupplierOrgIds: whatsAppTargets, message: 'Please review the attached requirements and send your best quotation through iQuote.' }) },
        )
      }
      sessionStorage.removeItem(PENDING_KEY)
      setSent({ rfqId: created.rfq.id, emailSent: invitation.emailSent, whatsAppSent: invitation.whatsAppSent })
      const sentViaChannels = invitation.emailSent + invitation.whatsAppSent
      setMessages((current) => [...current, {
        id: nextId(),
        role: 'agent',
        kind: 'text',
        text: selected.length
          ? `Done — your request is live and ${selected.length} supplier${selected.length === 1 ? '' : 's'} ${selected.length === 1 ? 'has' : 'have'} been invited. Replies arrive in your inbox.`
          : sentViaChannels
            ? `Done — your request is live. ${sentViaChannels} supplier${sentViaChannels === 1 ? '' : 's'} ${sentViaChannels === 1 ? 'has' : 'have'} been invited. Replies arrive in your inbox.`
            : 'Done — your request is live. No verified suppliers matched your category, so we will review and route it manually. Replies arrive in your inbox.',
      }])
    } catch (error) {
      setMessages((current) => [...current, {
        id: nextId(),
        role: 'agent',
        kind: 'error',
        text: error instanceof Error ? error.message : 'Could not send this request.',
      }])
    } finally {
      setBusy(false)
    }
  }

  const canInvite = (preview: Preview) =>
    signedIn &&
    preview.request.lineItems.every((line) => line.quantity && line.description.trim()) &&
    Boolean(preview.request.category.trim())

  const canGuestInvite = (preview: Preview) =>
    !signedIn &&
    preview.request.lineItems.every((line) => line.quantity && line.description.trim()) &&
    Boolean(preview.request.category.trim()) &&
    (guestEmail.trim() || guestPhone.trim())

  const guestInvite = async () => {
    const preview = latestPreview()
    if (!preview) return
    if (!guestEmail.trim() && !guestPhone.trim()) return
    setBusy(true)
    try {
      const response = await apiRequest<{ rfqId: string; reference: string; invited: number; emailSent: number; emailSkipped: number }>('/api/public/marketplace/guest-rfqs', {
        method: 'POST',
        body: JSON.stringify({
          name: guestName.trim(),
          email: guestEmail.trim(),
          phone: guestPhone.trim(),
          title: preview.request.title,
          description: preview.request.description,
          category: preview.request.category,
          location: preview.request.location,
          currency: 'KES',
          lineItems: preview.request.lineItems.map((line) => ({ ...line, specification: line.specification || '' })),
          supplierOrgIds: selected,
          emailSupplierOrgIds: emailTargets,
          message: 'Please review the attached requirements and send your best quotation through iQuote.',
        }),
      })
      sessionStorage.removeItem(PENDING_KEY)
      setSent({ rfqId: response.rfqId, emailSent: response.emailSent, whatsAppSent: 0, reference: response.reference, guest: true })
      setMessages((current) => [...current, {
        id: nextId(),
        role: 'agent',
        kind: 'text',
        text: selected.length
          ? `Done — your request is live and ${selected.length} supplier${selected.length === 1 ? '' : 's'} ${selected.length === 1 ? 'has' : 'have'} been invited. Quotes will be sent to your email or WhatsApp.`
          : 'Done — your request is live. No verified suppliers matched your category, so we will review and route it manually. Replies will be sent to your email or WhatsApp.',
      }])
    } catch (error) {
      setMessages((current) => [...current, {
        id: nextId(),
        role: 'agent',
        kind: 'error',
        text: error instanceof Error ? error.message : 'Could not send this request.',
      }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="sc-shell">
      <header className="sc-header">
        <a href="/marketplace" className="sc-back">← iQuote Market</a>
        <div className="sc-header-title">
          <span className="sc-avatar" aria-hidden="true">iQ</span>
          <div>
            <p className="sc-header-name">Sourcing assistant</p>
            <p className="sc-header-status">{busy ? 'Reading your request…' : 'Ready'}</p>
          </div>
        </div>
        <a href="/marketplace/source?mode=form" className="sc-header-link">Use form instead</a>
      </header>

      <div className="sc-thread" role="log" aria-live="polite">
        <div className="sc-thread-inner">
          {messages.map((message) => {
            if (message.role === 'user') {
              return (
                <div className="sc-row sc-row--user" key={message.id}>
                  <div className="sc-bubble sc-bubble--user">
                    {message.attachment && <p className="sc-attachment">📎 {message.attachment}</p>}
                    {message.text}
                  </div>
                </div>
              )
            }
            if (message.kind === 'text') {
              return (
                <div className="sc-row sc-row--agent" key={message.id}>
                  <span className="sc-avatar sc-avatar--sm" aria-hidden="true">iQ</span>
                  <div className="sc-bubble sc-bubble--agent">{message.text}</div>
                </div>
              )
            }
            if (message.kind === 'error') {
              return (
                <div className="sc-row sc-row--agent" key={message.id}>
                  <span className="sc-avatar sc-avatar--sm" aria-hidden="true">iQ</span>
                  <div className="sc-bubble sc-bubble--agent sc-bubble--error" role="alert">{message.text}</div>
                </div>
              )
            }

            const preview = message.preview
            const isLatest = preview === latestPreview()
            const categoryOptions = [...new Set([preview.request.category, ...preview.suppliers.flatMap((supplier) => supplier.serviceCategories)].filter(Boolean))]
            return (
              <div className="sc-row sc-row--agent" key={message.id}>
                <span className="sc-avatar sc-avatar--sm" aria-hidden="true">iQ</span>
                <div className="sc-card">
                  <div className="sc-card-head">
                    <div>
                      <p className="sc-card-eyebrow">Sourcing request</p>
                      <h2 className="sc-card-title">{preview.request.title || 'Untitled request'}</h2>
                    </div>
                    <span className="sc-card-count">{preview.request.lineItems.length} item{preview.request.lineItems.length === 1 ? '' : 's'}</span>
                  </div>

                  {preview.request.questions.length > 0 && (
                    <div className="sc-note">
                      <strong>I may need more detail on</strong>
                      <ul>{preview.request.questions.map((question) => <li key={question}>{question}</li>)}</ul>
                    </div>
                  )}

                  <div className="sc-fields">
                    <label>Category
                      <input list={`sc-categories-${message.id}`} value={preview.request.category} disabled={!isLatest} onChange={(event) => applyEdit(preview, { category: event.target.value })} placeholder="Search supplier categories" />
                      <datalist id={`sc-categories-${message.id}`}>{categoryOptions.map((category) => <option key={category} value={category} />)}</datalist>
                    </label>
                    <label>Location
                      <input value={preview.request.location} disabled={!isLatest} onChange={(event) => applyEdit(preview, { location: event.target.value })} placeholder="Town, area, or project site" />
                    </label>
                  </div>

                  <div className="sc-lines">
                    {preview.request.lineItems.map((line, index) => (
                      <div className="sc-line" key={`${message.id}-${index}`}>
                        <input value={line.description} disabled={!isLatest} aria-label={`Item ${index + 1}`} onChange={(event) => updateLine(preview, index, 'description', event.target.value)} />
                        <input value={line.quantity} disabled={!isLatest} aria-label={`Quantity ${index + 1}`} inputMode="decimal" placeholder="Qty" onChange={(event) => updateLine(preview, index, 'quantity', event.target.value)} />
                        <input value={line.unit} disabled={!isLatest} aria-label={`Unit ${index + 1}`} placeholder="unit" onChange={(event) => updateLine(preview, index, 'unit', event.target.value)} />
                        <button
                          type="button"
                          className="sc-line-remove"
                          disabled={!isLatest}
                          onClick={() => removeLine(preview, index)}
                          aria-label={`Remove ${line.description || `item ${index + 1}`}`}
                          title="Remove this item"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  {preview.request.lineItems.some((line) => !line.quantity) && isLatest && (
                    <p className="sc-warn">Add a quantity for every item. iQuote will not guess quantities for you.</p>
                  )}

                  <div className="sc-suppliers">
                    <p className="sc-suppliers-head">{preview.suppliers.length} verified supplier{preview.suppliers.length === 1 ? '' : 's'} matched</p>
                    {preview.suppliers.map((supplier, index) => (
                      <article className="sc-supplier" key={supplier.supplierOrgId}>
                        <label className="sc-supplier-main">
                          <input
                            type="checkbox"
                            checked={selected.includes(supplier.supplierOrgId)}
                            onChange={() => toggle(selected, setSelected, supplier.supplierOrgId)}
                          />
                          <span>
                            <strong>{supplier.displayName}</strong>
                            <small>{supplier.serviceCategories.join(' · ')}{supplier.coverageAreas.length ? ` · ${supplier.coverageAreas.join(', ')}` : ''}</small>
                          </span>
                        </label>
                        <p className="sc-supplier-reason">{supplier.reason}</p>
                        {selected.includes(supplier.supplierOrgId) && (
                          <div className="sc-supplier-channels">
                            <span>Invite by:</span>
                            {supplier.emailEnabled && (
                              <label><input type="checkbox" checked={emailTargets.includes(supplier.supplierOrgId)} onChange={() => toggle(emailTargets, setEmailTargets, supplier.supplierOrgId)} /> Email</label>
                            )}
                            {supplier.whatsAppEnabled && (
                              <label><input type="checkbox" checked={whatsAppTargets.includes(supplier.supplierOrgId)} onChange={() => toggle(whatsAppTargets, setWhatsAppTargets, supplier.supplierOrgId)} /> WhatsApp</label>
                            )}
                            {!supplier.emailEnabled && !supplier.whatsAppEnabled && <small>In-app invitation</small>}
                          </div>
                        )}
                        {index === preview.suppliers.length - 1 && isLatest && (emailTargets.length + whatsAppTargets.length === 0) && selected.length > 0 && (
                          <p className="sc-hint">No outreach channel picked yet — these will be in-app invitations until you tick Email or WhatsApp.</p>
                        )}
                      </article>
                    ))}
                  </div>

                  {isLatest && !sent && (
                    <div className="sc-card-actions">
                      {!signedIn && (
                        <div className="sc-guest-fields">
                          <p className="sc-guest-hint">No account needed. Leave your email or WhatsApp and suppliers will send quotes directly to you.</p>
                          <label>Name (optional)<input value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Your name" /></label>
                          <label>Email<input type="email" value={guestEmail} onChange={(event) => setGuestEmail(event.target.value)} placeholder="you@example.com" /></label>
                          <label>WhatsApp<input type="tel" value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} placeholder="+254 712 345 678" /></label>
                        </div>
                      )}
                      {signedIn ? (
                        <button
                          type="button"
                          className="sc-primary"
                          disabled={busy || !canInvite(preview)}
                          onClick={() => void invite()}
                        >
                          {busy
                            ? 'Sending…'
                            : selected.length
                              ? `Invite ${selected.length} supplier${selected.length === 1 ? '' : 's'} →`
                              : preview.suppliers.length
                                ? 'Select suppliers to invite'
                                : 'Publish request →'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="sc-primary"
                          disabled={busy || !canGuestInvite(preview)}
                          onClick={() => void guestInvite()}
                        >
                          {busy
                            ? 'Sending…'
                            : selected.length
                              ? `Get quotes from ${selected.length} supplier${selected.length === 1 ? '' : 's'} →`
                              : preview.suppliers.length
                                ? 'Send without selecting suppliers →'
                                : 'Send this request →'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {busy && (
            <div className="sc-row sc-row--agent">
              <span className="sc-avatar sc-avatar--sm" aria-hidden="true">iQ</span>
              <div className="sc-typing" aria-label="Assistant is working"><span /><span /><span /></div>
            </div>
          )}

          {sent && (
            <div className="sc-row sc-row--agent">
              <span className="sc-avatar sc-avatar--sm" aria-hidden="true">iQ</span>
              <div className="sc-card sc-card--sent">
                <p className="sc-card-eyebrow">Request sent</p>
                <h2 className="sc-card-title">{sent.guest ? 'Your request is live' : 'Your RFQ is live'}</h2>
                {sent.reference && <p className="sc-sent-copy">Reference: <strong>{sent.reference}</strong></p>}
                <p className="sc-sent-copy">
                  {sent.emailSent} email{sent.emailSent === 1 ? '' : 's'} sent{sent.whatsAppSent > 0 ? `, ${sent.whatsAppSent} WhatsApp invitation${sent.whatsAppSent === 1 ? '' : 's'} sent` : ''}.
                  {sent.guest ? ' Quotes will be sent to your email or WhatsApp.' : ' Replies appear in your iQuote inbox.'}
                </p>
                <a className="sc-primary" href={sent.guest ? '/marketplace' : '/'}>{sent.guest ? 'Back to marketplace →' : 'Open iQuote workspace →'}</a>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      <div className={`sc-composer${dragActive ? ' sc-composer--dragging' : ''}`} onDragEnter={(event) => { event.preventDefault(); setDragActive(true) }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { if (event.currentTarget === event.target || !event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false) }} onDrop={dropFiles}>
        <div className="sc-composer-inner">
          {dragActive && <div className="sc-drop-hint" aria-live="polite">Drop your document or photo to attach it</div>}
          {file && (
            <div className="sc-composer-file">
              <span>📎 {file.name}</span>
              <button type="button" onClick={() => setFile(null)} aria-label="Remove attachment">×</button>
            </div>
          )}
          <div className="sc-composer-row">
            <button type="button" className="sc-composer-tool" onClick={() => fileRef.current?.click()} aria-label="Attach a document">
              <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10 3v10M6 7l4-4 4 4" /><path d="M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1" />
              </svg>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp"
              className="mh-visually-hidden"
              onChange={(event) => { addAttachment(event.target.files?.[0]); event.currentTarget.value = '' }}
            />
            <textarea
              ref={textareaRef}
              className="sc-composer-input"
              rows={1}
              placeholder="Add a detail, change a quantity, or ask a question…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onPaste={(event) => {
                const pastedFile = Array.from(event.clipboardData.items).find((item) => item.kind === 'file')?.getAsFile()
                if (pastedFile) { event.preventDefault(); addAttachment(pastedFile) }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() }
              }}
            />
            <button type="button" className="sc-composer-send" onClick={send} disabled={busy || (!draft.trim() && !file)} aria-label="Send">
              <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19 10H1M13 4l6 6-6 6" />
              </svg>
            </button>
          </div>
          {uploadError && <p className="sc-upload-error" role="alert">{uploadError}</p>}
          <p className="sc-upload-note">Drop a file here or paste a screenshot with Ctrl+V. PDF, Excel, CSV, or photo · up to 10 MB.</p>
          <p className="sc-composer-note">iQuote reads your list and matches verified suppliers. Prices and stock are confirmed by the suppliers themselves.</p>
        </div>
      </div>
    </main>
  )
}
