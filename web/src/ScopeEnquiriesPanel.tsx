import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiRequest } from './api'

// Incoming-request inbox for any industry scope.
//
// Same shape as the bookshop panel it grew out of, but every label comes from
// the scope registry so a plumber sees "jobs" and a pharmacy sees "orders".
// The AI card, copy reply, WhatsApp send and redraft actions are identical
// across scopes because the server returns the same draft contract.

export type ScopeAiStatus = 'NONE' | 'QUEUED' | 'DRAFTING' | 'READY' | 'FAILED'

export type ScopeDraft = {
  lines: Array<{
    description: string
    quantity: number
    unit: string
    unitPrice: number
    taxRate: number | null
    needsPrice: boolean
    catalogueItemId: string | null
    matchedOn: string | null
  }>
  reply: string
  notes: string | null
  validDays: number | null
  assumptions: string[]
  questions: string[]
  warnings: string[]
  needsPricingCount: number
  noCatalogueMatch: boolean
  itemCountRequested: number
  scope?: string
}

export type ScopeEnquiry = {
  id: string
  scope: string
  reference: string
  contactName: string
  phone: string
  location: string
  eventDate: string | null
  detail: string | null
  extra: string | null
  attachmentUrl: string | null
  source: string
  status: 'NEW' | 'REVIEWING' | 'QUOTED' | 'CLOSED'
  aiStatus: ScopeAiStatus
  aiDraft: ScopeDraft | null
  aiDraftError: string | null
  aiDraftedAt: string | null
  createdAt: string
}

export interface ScopeMeta {
  slug: string
  label: string
  requestNoun: string
  lineNoun: string
  requestSlug: string
}

const STATUS_LABELS: Record<ScopeEnquiry['status'], string> = {
  NEW: 'New',
  REVIEWING: 'Reviewing',
  QUOTED: 'Quoted',
  CLOSED: 'Closed',
}

const FILTERS = [
  { key: 'OPEN', label: 'Open' },
  { key: 'NEW', label: 'New' },
  { key: 'REVIEWING', label: 'Reviewing' },
  { key: 'QUOTED', label: 'Quoted' },
  { key: 'CLOSED', label: 'Closed' },
  { key: 'ALL', label: 'All' },
] as const

type FilterKey = (typeof FILTERS)[number]['key']

const ICON_PATHS: Record<string, string> = {
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  reopen: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
  quote: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  whatsapp: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
}

function Icon({ path, size = 15 }: { path: string; size?: number }) {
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

function plural(word: string, count: number) {
  return count === 1 ? word : `${word}s`
}

export default function ScopeEnquiriesPanel({
  scope,
  onCreateQuote,
  compact = false,
}: {
  scope: ScopeMeta
  onCreateQuote: (enquiry: ScopeEnquiry) => void
  compact?: boolean
}) {
  const [enquiries, setEnquiries] = useState<ScopeEnquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<FilterKey>('OPEN')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [draftingId, setDraftingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sentId, setSentId] = useState<string | null>(null)
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const response = await apiRequest<{ enquiries: ScopeEnquiry[] }>(`/api/scope-enquiries?scope=${encodeURIComponent(scope.slug)}`)
      setEnquiries(response.enquiries)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load requests.')
    } finally { setLoading(false) }
  }, [scope.slug])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!selectedEnquiryId) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedEnquiryId(null) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [selectedEnquiryId])

  const inFlight = enquiries.some((item) => item.aiStatus === 'QUEUED' || item.aiStatus === 'DRAFTING')
  useEffect(() => {
    if (!inFlight) return
    const timer = window.setInterval(() => { void load() }, 6000)
    return () => window.clearInterval(timer)
  }, [inFlight, load])

  const updateStatus = async (item: ScopeEnquiry, status: ScopeEnquiry['status']) => {
    setBusyId(item.id)
    try {
      await apiRequest(`/api/scope-enquiries/${encodeURIComponent(item.id)}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setEnquiries((current) => current.map((row) => row.id === item.id ? { ...row, status } : row))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update request status.')
    } finally { setBusyId(null) }
  }

  const regenerateDraft = async (item: ScopeEnquiry) => {
    setDraftingId(item.id)
    setError('')
    setEnquiries((current) => current.map((row) => row.id === item.id ? { ...row, aiStatus: 'DRAFTING' } : row))
    try {
      const response = await apiRequest<{ aiStatus: ScopeAiStatus; aiDraft: ScopeDraft; aiDraftedAt: string | null }>(
        `/api/scope-enquiries/${encodeURIComponent(item.id)}/ai-draft`,
        { method: 'POST', body: JSON.stringify({}) },
      )
      setEnquiries((current) => current.map((row) => row.id === item.id
        ? { ...row, aiStatus: response.aiStatus, aiDraft: response.aiDraft, aiDraftError: null, aiDraftedAt: response.aiDraftedAt }
        : row))
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Could not draft this quote.'
      setError(message)
      setEnquiries((current) => current.map((row) => row.id === item.id
        ? { ...row, aiStatus: 'FAILED', aiDraftError: message }
        : row))
    } finally { setDraftingId(null) }
  }

  const sendReplyWithBaileys = async (item: { id: string; phone: string }, reply: string) => {
    setBusyId(item.id)
    setError('')
    try {
      await apiRequest('/api/whatsapp/send-message', { method: 'POST', body: JSON.stringify({ phone: item.phone, content: reply }) })
      setSentId(item.id)
      window.setTimeout(() => setSentId((current) => current === item.id ? null : current), 2500)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not send with Baileys.')
    } finally { setBusyId(null) }
  }

  const copyReply = async (item: ScopeEnquiry, reply: string) => {
    try {
      await navigator.clipboard.writeText(reply)
      setCopiedId(item.id)
      window.setTimeout(() => setCopiedId((current) => current === item.id ? null : current), 2000)
    } catch {
      setError('Could not copy. Select the text and copy it manually.')
    }
  }

  const newCount = enquiries.filter((item) => item.status === 'NEW').length
  const openCount = enquiries.filter((item) => item.status !== 'CLOSED').length
  const readyCount = enquiries.filter((item) => item.aiStatus === 'READY' && item.status !== 'CLOSED').length
  const visible = enquiries.filter((item) => filter === 'ALL' ? true : filter === 'OPEN' ? item.status !== 'CLOSED' : item.status === filter)

  const requestNoun = scope.requestNoun
  const lineNoun = scope.lineNoun

  const counts = useMemo(() => ({
    ALL: enquiries.length,
    OPEN: openCount,
    NEW: enquiries.filter((item) => item.status === 'NEW').length,
    REVIEWING: enquiries.filter((item) => item.status === 'REVIEWING').length,
    QUOTED: enquiries.filter((item) => item.status === 'QUOTED').length,
    CLOSED: enquiries.filter((item) => item.status === 'CLOSED').length,
  }), [enquiries, openCount])

  return <section className={`workspace-panel bookshop-enquiries-panel ${compact ? 'bookshop-enquiries-compact' : ''}`}>
    <div className="bookshop-inbox-hero">
      <span className="bookshop-inbox-hero-icon"><Icon path="inbox" size={22} /></span>
      <div className="bookshop-inbox-hero-copy">
        <h2>{scope.label} {plural(requestNoun, 2)} {newCount > 0 && <span className="bookshop-new-pill">{newCount} new</span>}</h2>
        <p>
          {openCount} open · requests from your profile page, QR codes, and shared links
          {readyCount > 0 ? ` · ${readyCount} with an AI draft ready` : ''}
        </p>
      </div>
      <button className="bookshop-refresh-btn" type="button" onClick={() => void load()}>
        <Icon path="refresh" size={13} />
        Refresh
      </button>
    </div>

    {error && <p className="form-error" role="alert">{error}</p>}

    {enquiries.length > 0 && <div className="bookshop-filter-row" role="tablist">
      {FILTERS.map((entry) => (
        <button
          key={entry.key}
          type="button"
          role="tab"
          aria-selected={filter === entry.key}
          className={`bookshop-filter-chip filter-${entry.key.toLowerCase()} ${filter === entry.key ? 'active' : ''}`}
          onClick={() => setFilter(entry.key)}
        >
          {entry.label} <small>{counts[entry.key]}</small>
        </button>
      ))}
    </div>}

    {loading ? <div className="panel-empty"><p>Loading incoming requests…</p></div>
      : enquiries.length === 0 ? <div className="panel-empty bookshop-empty">
          <span className="bookshop-empty-icon"><Icon path="inbox" size={26} /></span>
          <h3>No {plural(requestNoun, 2)} yet</h3>
          <p>Share your request link — anything a customer sends will land here, already drafted.</p>
          <a className="bookshop-action" href={`/request/${scope.requestSlug}`} target="_blank" rel="noreferrer">
            <Icon path="link" size={12} />Open your request form
          </a>
        </div>
      : visible.length === 0 ? <div className="panel-empty"><p>No requests in this view.</p></div>
      : <div className="bookshop-enquiry-list">{visible.some((item) => item.id === selectedEnquiryId) && <div className="bookshop-drawer-backdrop" onClick={() => setSelectedEnquiryId(null)} aria-hidden="true" />}{visible.map((item) => {
        const headline = item.contactName || item.phone
        const subline = [item.location, item.eventDate ? `for ${item.eventDate}` : ''].filter(Boolean).join(' · ')
        const selected = selectedEnquiryId === item.id
        return <article className={`bookshop-enquiry-card status-${item.status.toLowerCase()} ${selected ? 'is-drawer-open' : ''}`} key={item.id} role={selected ? 'dialog' : 'button'} aria-modal={selected || undefined} aria-label={`${headline}, ${STATUS_LABELS[item.status]} request`} tabIndex={0} onClick={() => setSelectedEnquiryId(item.id)} onKeyDown={(event) => { if (!selected && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setSelectedEnquiryId(item.id) } }}>
          <div className="bookshop-enquiry-top">
            <div className="bookshop-enquiry-title">
              <span className={`bookshop-avatar avatar-${item.status.toLowerCase()}`} aria-hidden="true">{headline.slice(0, 1).toUpperCase()}</span>
              <div>
                <strong>{headline}</strong>
                {subline && <span>{subline}</span>}
              </div>
            </div>
            <span className={`status-badge status-${item.status.toLowerCase()}`}>{STATUS_LABELS[item.status]}</span>
            {selected && <button type="button" className="bookshop-drawer-close" aria-label="Close request details" onClick={(event) => { event.stopPropagation(); setSelectedEnquiryId(null) }}>×</button>}
          </div>
          <div className="bookshop-enquiry-meta">
            <span className="meta-pill"><Icon path="clock" size={11} />{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</span>
            {item.location && <span className="meta-pill"><Icon path="pin" size={11} />{item.location}</span>}
            {item.eventDate && <span className="meta-pill"><Icon path="calendar" size={11} />{item.eventDate}</span>}
            <span className="meta-pill meta-ref">{item.reference}</span>
            <span className="meta-pill meta-source">{item.source.toLowerCase().replaceAll('_', ' ').replaceAll('-', ' ')}</span>
          </div>
          {item.detail && <p className="bookshop-enquiry-notes">{item.detail}</p>}
          {item.attachmentUrl && <a className="bookshop-enquiry-attachment" href={item.attachmentUrl} target="_blank" rel="noreferrer"><Icon path="file" size={12} />Open attached file</a>}

          {(() => {
            const draft = item.aiDraft
            const drafting = item.aiStatus === 'QUEUED' || item.aiStatus === 'DRAFTING' || draftingId === item.id
            if (drafting) {
              return <div className="bookshop-ai-card is-busy">
                <span className="bookshop-ai-badge"><Icon path="sparkle" size={11} />AI draft</span>
                <p className="bookshop-ai-status"><span className="bookshop-ai-dot" />Reading the {requestNoun} and pricing each {lineNoun}…</p>
              </div>
            }
            if (item.aiStatus === 'FAILED') {
              return <div className="bookshop-ai-card is-failed">
                <span className="bookshop-ai-badge"><Icon path="sparkle" size={11} />AI draft</span>
                <p className="bookshop-ai-status">{item.aiDraftError || 'The draft could not be prepared. You can still quote by hand.'}</p>
                <button className="bookshop-action" type="button" onClick={() => void regenerateDraft(item)}><Icon path="refresh" size={12} />Try AI again</button>
              </div>
            }
            if (!draft) {
              return <div className="bookshop-ai-card is-idle">
                <span className="bookshop-ai-badge"><Icon path="sparkle" size={11} />AI draft</span>
                <p className="bookshop-ai-status">No draft yet. Let AI read this {requestNoun} and price it from your catalogue.</p>
                <button className="bookshop-action bookshop-action-ai" type="button" onClick={() => void regenerateDraft(item)}><Icon path="sparkle" size={12} />Draft with AI</button>
              </div>
            }
            const priced = draft.lines.filter((line) => !line.needsPrice)
            const total = priced.reduce((sum, line) => sum + line.quantity * line.unitPrice * (1 + (line.taxRate ?? 0) / 100), 0)
            return <div className="bookshop-ai-card is-ready">
              <div className="bookshop-ai-head">
                <span className="bookshop-ai-badge"><Icon path="sparkle" size={11} />AI draft ready</span>
                <span className="bookshop-ai-summary">
                  {draft.lines.length} {plural(lineNoun, draft.lines.length)}
                  {' · '}{priced.length} priced
                  {draft.needsPricingCount > 0 && <strong className="bookshop-ai-warn"> · {draft.needsPricingCount} to price</strong>}
                  {priced.length > 0 && <span className="bookshop-ai-total"> ≈ Ksh {total.toLocaleString('en-KE', { maximumFractionDigits: 2 })}</span>}
                </span>
              </div>

              <ul className="bookshop-ai-lines">
                {draft.lines.slice(0, 6).map((line, index) => <li key={index} className={line.needsPrice ? 'needs-price' : ''}>
                  <span className="ai-line-title">{line.description}</span>
                  <span className="ai-line-meta">
                    ×{line.quantity}
                    {line.needsPrice ? <em> price needed</em> : <em> @ {line.unitPrice.toLocaleString('en-KE')}</em>}
                  </span>
                </li>)}
                {draft.lines.length > 6 && <li className="ai-line-more">+ {draft.lines.length - 6} more</li>}
              </ul>

              {draft.noCatalogueMatch && <p className="bookshop-ai-hint">
                None of these matched your catalogue, so prices are blank. Add them to your catalogue, then draft again to price them automatically.
              </p>}

              <div className="bookshop-ai-reply">
                <span className="ai-reply-label">Suggested reply</span>
                <p>{draft.reply}</p>
                <div className="bookshop-ai-reply-actions">
                  <button className="bookshop-action" type="button" onClick={() => void copyReply(item, draft.reply)}>
                    <Icon path="copy" size={12} />{copiedId === item.id ? 'Copied' : 'Copy'}
                  </button>
                  <button className="bookshop-action bookshop-action-wa" type="button" disabled={busyId === item.id} onClick={() => void sendReplyWithBaileys(item, draft.reply)}>
                    <Icon path="whatsapp" size={12} />{busyId === item.id ? 'Sending…' : sentId === item.id ? 'Sent with Baileys' : 'Send with Baileys'}
                  </button>
                  <button className="bookshop-action" type="button" onClick={() => void regenerateDraft(item)}>
                    <Icon path="refresh" size={12} />Redraft
                  </button>
                </div>
              </div>
            </div>
          })()}

          <div className="bookshop-enquiry-actions">
            <a className="bookshop-action bookshop-action-call" href={`tel:${encodeURIComponent(item.phone)}`}><Icon path="phone" size={12} />{item.phone}</a>
            <button className="bookshop-action bookshop-action-quote" type="button" disabled={busyId === item.id} onClick={() => onCreateQuote(item)}>
              <Icon path="quote" size={12} />{item.aiDraft ? 'Review AI draft' : 'Prepare quote'}
            </button>
            {item.status === 'NEW' && <button className="bookshop-action" type="button" disabled={busyId === item.id} onClick={() => void updateStatus(item, 'REVIEWING')}><Icon path="check" size={12} />Mark reviewing</button>}
            {item.status === 'REVIEWING' && <button className="bookshop-action" type="button" disabled={busyId === item.id} onClick={() => void updateStatus(item, 'QUOTED')}><Icon path="check" size={12} />Mark quoted</button>}
            {item.status === 'CLOSED' && <button className="bookshop-action" type="button" disabled={busyId === item.id} onClick={() => void updateStatus(item, 'NEW')}><Icon path="reopen" size={12} />Reopen</button>}
            {item.status !== 'CLOSED' && <button className="bookshop-action bookshop-action-close" type="button" disabled={busyId === item.id} onClick={() => void updateStatus(item, 'CLOSED')}><Icon path="x" size={12} />Close</button>}
          </div>
        </article>
      })}</div>}
  </section>
}
