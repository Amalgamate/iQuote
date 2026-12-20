import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'
import type { InboxChannel, InboxConversationChannel, InboxOpenTarget } from './InboxNavigation'

type Channel = InboxConversationChannel
type Contact = { id: string; name: string; company: string | null; phone: string | null; email: string | null } | null
type InboxMessage = { id: string; direction: 'INBOUND' | 'OUTBOUND'; authorName: string; content: string; deliveryStatus: string; createdAt: string }

/** The request details behind an ENQUIRY conversation. */
type EnquiryPayload = {
  kind: 'BOOKSHOP' | 'SCOPE'
  reference: string
  requester: string
  phone: string
  schoolName?: string
  grade?: string
  location?: string
  instructions?: string | null
  detail?: string | null
  extra?: string | null
  scope?: string
  eventDate?: string | null
  attachmentUrl?: string | null
  source: string
  status: string
  aiStatus?: string
  aiDraft?: { lines?: Array<{ description: string; quantity: number; unitPrice: number; needsPrice: boolean }>; reply?: string; needsPricingCount?: number; noCatalogueMatch?: boolean } | null
  aiDraftError?: string | null
  aiDraftedAt?: string | null
  createdAt: string
}
type Conversation = { id: string; channel: Channel; externalKey: string; subject: string | null; quoteId: string | null; status: string; assignedToId: string | null; unreadCount: number; lastMessageAt: string; contact: Contact; latestMessage: InboxMessage | null; enquiry: EnquiryPayload | null }
type Member = { id: string; name: string }
type Payload = { conversations: Conversation[]; counts: Array<{ channel: Channel; total: number; unread: number }>; members: Member[]; channels: Record<string, string>; whatsappAssistantEnabled: boolean }
type Props = {
  user: { id: string; teamRole?: string }
  onOpenQuote: (quoteId: string) => void
  channel: InboxChannel
  openTarget?: InboxOpenTarget | null
  onTargetHandled?: () => void
  onOpenChannelSettings?: () => void
  onChannelStatusesChange?: (statuses: Record<string, string>) => void
}

const channelNames: Record<Channel, string> = { QUOTE: 'In-app inbox', WHATSAPP: 'WhatsApp', FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram', ENQUIRY: 'Requests' }
const channelGlyphs: Record<Channel, string> = { QUOTE: '▤', WHATSAPP: '◉', FACEBOOK: '◎', INSTAGRAM: '◎', ENQUIRY: '✦' }

/** Channel states for the context pane. ENQUIRY is always live — it is our own data. */
const ENQUIRY_STATUS_LABELS: Record<string, string> = { NEW: 'New', REVIEWING: 'Reviewing', QUOTED: 'Quoted', CLOSED: 'Closed' }

export default function InboxModule({ user, onOpenQuote, channel, openTarget = null, onTargetHandled, onOpenChannelSettings, onChannelStatusesChange }: Props) {
  const [status, setStatus] = useState('OPEN')
  const [search, setSearch] = useState('')
  const [data, setData] = useState<Payload | null>(null)
  const [active, setActive] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<InboxMessage[]>([])
  const [reply, setReply] = useState('')
  const [draftMessageId, setDraftMessageId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canManage = user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'

  const load = useCallback(async (keepActive = true) => {
    const params = new URLSearchParams({ channel, status, search })
    const result = await apiRequest<Payload>(`/api/inbox?${params}`)
    setData(result)
    onChannelStatusesChange?.(result.channels)
    if (keepActive && active) {
      const refreshed = result.conversations.find((conversation) => conversation.id === active.id)
      if (refreshed) setActive(refreshed)
      else setActive(null)
    }
    return result
  }, [channel, status, search, active, onChannelStatusesChange])

  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : 'Could not load inbox.')) }, [load])

  // Resolve deep links against the full inbox so notifications and request
  // lists open the exact conversation even when it is outside the current filter.
  useEffect(() => {
    if (!openTarget) return
    let cancelled = false
    const open = async () => {
      const full = await apiRequest<Payload>(`/api/inbox?${new URLSearchParams({ channel: 'ALL', status: 'ALL', search: '' })}`)
      if (cancelled) return
      onChannelStatusesChange?.(full.channels)
      const match = full.conversations.find((conversation) => {
        if (openTarget.kind === 'quote') return conversation.quoteId === openTarget.quoteId
        if (openTarget.kind === 'enquiry') return conversation.channel === 'ENQUIRY' && (conversation.externalKey.endsWith(`:${openTarget.enquiryId}`) || conversation.id === openTarget.enquiryId)
        return conversation.channel === openTarget.channel && conversation.externalKey === openTarget.externalKey
      })
      if (!match) {
        setActive(null)
        setMessages([])
        setReply('')
        setDraftMessageId('')
        setError('That conversation could not be found in the Inbox.')
        onTargetHandled?.()
        return
      }
      setReply('')
      setDraftMessageId('')
      setError('')
      setStatus('ALL')
      setData(full)
      setActive(match)
      try {
        const result = await apiRequest<{ messages: InboxMessage[] }>(`/api/inbox/${encodeURIComponent(match.id)}/messages`)
        if (!cancelled) setMessages(result.messages)
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the conversation.') }
      if (!cancelled) onTargetHandled?.()
    }
    void open().catch((e) => {
      if (cancelled) return
      setActive(null)
      setMessages([])
      setReply('')
      setDraftMessageId('')
      setError(e instanceof Error ? e.message : 'Could not open that conversation.')
      onTargetHandled?.()
    })
    return () => { cancelled = true }
  }, [openTarget, onChannelStatusesChange, onTargetHandled])

  const selectConversation = async (conversation: Conversation) => {
    setActive(conversation); setReply(''); setDraftMessageId(''); setError('')
    try { const result = await apiRequest<{ messages: InboxMessage[] }>(`/api/inbox/${encodeURIComponent(conversation.id)}/messages`); setMessages(result.messages); const refreshed = await apiRequest<Payload>(`/api/inbox?${new URLSearchParams({ channel, status, search })}`); setData(refreshed); setActive(refreshed.conversations.find((item) => item.id === conversation.id) ?? conversation) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load conversation.') }
  }
  const sendReply = async (event: FormEvent) => {
    event.preventDefault()
    if (!active || !reply.trim()) return
    setBusy(true); setError('')
    try { await apiRequest(`/api/inbox/${encodeURIComponent(active.id)}/reply`, { method: 'POST', body: JSON.stringify({ content: reply.trim(), ...(draftMessageId ? { draftMessageId } : {}) }) }); setReply(''); setDraftMessageId(''); const result = await apiRequest<{ messages: InboxMessage[] }>(`/api/inbox/${encodeURIComponent(active.id)}/messages`); setMessages(result.messages); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send reply.') }
    finally { setBusy(false) }
  }
  const applyAiSuggestion = (message: InboxMessage) => { setReply(message.content); setDraftMessageId(message.id) }
  const updateConversation = async (patch: { status?: string; assignedToId?: string | null }) => {
    if (!active) return
    setError('')
    try { await apiRequest(`/api/inbox/${encodeURIComponent(active.id)}`, { method: 'PATCH', body: JSON.stringify(patch) }); const fresh = await apiRequest<Payload>(`/api/inbox?${new URLSearchParams({ channel, status, search })}`); setData(fresh); setActive(fresh.conversations.find((item) => item.id === active.id) ?? null) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update conversation.') }
  }
  /** Move an enquiry along its own lifecycle (New → Reviewing → Quoted → Closed). */
  const updateEnquiryStatus = async (enquiry: EnquiryPayload, next: string) => {
    if (!active) return
    setError('')
    // The enquiry id is embedded in the conversation's external key.
    const enquiryId = active.externalKey.split(':').pop() ?? ''
    const segment = enquiry.kind === 'BOOKSHOP' ? 'bookshop-enquiries' : 'scope-enquiries'
    try {
      await apiRequest(`/api/${segment}/${encodeURIComponent(enquiryId)}`, { method: 'PATCH', body: JSON.stringify({ status: next }) })
      const fresh = await apiRequest<Payload>(`/api/inbox?${new URLSearchParams({ channel, status, search })}`)
      setData(fresh)
      setActive(fresh.conversations.find((item) => item.id === active.id) ?? active)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the request status.') }
  }
  const channelState = (key: Channel) => {
    if (key === 'ENQUIRY') return 'CONNECTED'
    if (key === 'QUOTE') return 'CONNECTED'
    return data?.channels[key] ?? 'NOT_CONNECTED'
  }
  const openCount = data?.counts.reduce((sum, count) => sum + count.total, 0) ?? 0
  const unreadCount = data?.counts.reduce((sum, count) => sum + count.unread, 0) ?? 0
  const enquiry = active?.enquiry ?? null
  const disconnectedChannel = channel !== 'ALL' && channel !== 'QUOTE' && channel !== 'ENQUIRY' && data && channelState(channel) !== 'CONNECTED' ? channel : null

  return <section className="workspace-content inbox-module">
    <div className="inbox-heading list-toolbar"><div><p className="workspace-eyebrow">Customer conversations</p><h2>{channel === 'ALL' ? 'Inbox' : channelNames[channel]}</h2><p>Requests, quote discussions and connected messaging in one place.</p></div><div className="inbox-stats"><strong>{openCount}<small>open conversations</small></strong><strong>{unreadCount}<small>unread</small></strong></div></div>
    {error && <div className="workspace-alert" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')}>×</button></div>}
    {disconnectedChannel && <div className="inbox-channel-status-panel" role="status"><div><strong>{channelNames[disconnectedChannel]} isn’t connected</strong><p>Conversations will appear here after this channel is connected. Check its setup and availability in Settings.</p></div><button className="button button-secondary" type="button" onClick={onOpenChannelSettings}>Open connection settings</button></div>}
    <div className="inbox-workspace workspace-panel">
      <aside className="inbox-list-pane"><div className="inbox-list-tools"><input className="input-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search messages or contacts" aria-label="Search inbox" /><select className="input-control" value={status} onChange={(event) => setStatus(event.target.value)}><option value="OPEN">Open</option><option value="SNOOZED">Snoozed</option><option value="CLOSED">Closed</option><option value="ALL">All conversations</option></select></div><div className="inbox-conversation-list">{data?.conversations.map((conversation) => <button type="button" key={conversation.id} className={`inbox-conversation-item ${active?.id === conversation.id ? 'active' : ''}`} onClick={() => void selectConversation(conversation)}><span className={`inbox-channel-icon inbox-${conversation.channel.toLowerCase()}`}>{channelGlyphs[conversation.channel] ?? '◎'}</span><span className="inbox-conversation-copy"><span><strong>{conversation.channel === 'ENQUIRY' && conversation.enquiry ? (conversation.enquiry.schoolName || conversation.enquiry.requester || conversation.subject) : (conversation.contact?.name ?? conversation.subject ?? conversation.externalKey)}</strong><time>{conversation.lastMessageAt ? new Intl.DateTimeFormat('en-KE', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(conversation.lastMessageAt)) : ''}</time></span><small>{conversation.channel === 'ENQUIRY' && conversation.enquiry ? `${conversation.enquiry.reference} · ${ENQUIRY_STATUS_LABELS[conversation.enquiry.status] ?? conversation.enquiry.status}` : (conversation.latestMessage?.content ?? 'No messages yet')}</small></span>{conversation.unreadCount > 0 && <span className="inbox-unread-badge">{conversation.unreadCount}</span>}</button>)}</div></aside>
      <main className="inbox-thread-pane">{openTarget ? <div className="inbox-thread-pane-empty" role="status"><p>Opening conversation…</p></div> : active ? <><header className="inbox-thread-header"><div><span className={`inbox-channel-icon inbox-${active.channel.toLowerCase()}`}>{channelGlyphs[active.channel] ?? '◎'}</span><span><strong>{active.channel === 'ENQUIRY' && enquiry ? (enquiry.schoolName || enquiry.requester || active.subject) : (active.contact?.name ?? active.subject ?? active.externalKey)}</strong><small>{active.channel === 'ENQUIRY' && enquiry ? `${enquiry.reference} · ${enquiry.phone}` : (active.contact?.company ?? active.contact?.phone ?? active.contact?.email ?? channelNames[active.channel])}</small></span></div><div className="inbox-thread-actions">{active.quoteId && <button className="button button-secondary" type="button" onClick={() => onOpenQuote(active.quoteId!)}>Open quote</button>}{canManage && <><select className="input-control" aria-label="Assign conversation" value={active.assignedToId ?? ''} onChange={(event) => void updateConversation({ assignedToId: event.target.value || null })}><option value="">Unassigned</option>{data?.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><button className="button button-secondary" type="button" onClick={() => void updateConversation({ status: active.status === 'CLOSED' ? 'OPEN' : 'CLOSED' })}>{active.status === 'CLOSED' ? 'Reopen' : 'Close'}</button></>}</div></header>
        {enquiry && <EnquiryRequestCard enquiry={enquiry} onStatus={(next) => void updateEnquiryStatus(enquiry, next)} canManage={canManage} />}
        <div className="inbox-message-list">{messages.map((message) => <article className={`inbox-message ${message.direction === 'OUTBOUND' ? 'outbound' : 'inbound'} ${message.deliveryStatus === 'DRAFT' ? 'inbox-message-draft' : ''}`} key={message.id}><small>{message.authorName} · {message.deliveryStatus === 'DRAFT' ? 'Needs admin review' : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(message.createdAt))}</small><p>{message.content}</p>{message.deliveryStatus === 'DRAFT' ? canManage ? <button className="quiet-button" type="button" onClick={() => applyAiSuggestion(message)}>Edit and send this suggestion</button> : <em>Waiting for a shop admin to reply</em> : <em>{message.deliveryStatus.toLowerCase()}</em>}</article>)}{messages.length === 0 && <p className="inbox-empty-list">No messages in this conversation yet.</p>}</div>
        {active.status !== 'CLOSED' && <form className="inbox-reply-form" onSubmit={sendReply}><textarea className="input-control" value={reply} onChange={(event) => { setReply(event.target.value); setDraftMessageId('') }} placeholder={active.channel === 'ENQUIRY' ? 'Reply to the customer on WhatsApp…' : 'Write a reply…'} aria-label="Reply" /><div><small>{active.channel === 'ENQUIRY' ? 'Your reply is sent to the customer on WhatsApp.' : 'Replies are delivered to the channel this conversation came from.'}</small><button className="button button-primary" type="submit" disabled={busy || !reply.trim()}>{busy ? 'Sending…' : 'Send reply'}</button></div></form>}
      </> : <div className="inbox-thread-pane-empty"><span className="inbox-channel-icon inbox-all">☰</span><p>Pick a conversation to read and reply.</p></div>}</main>
    </div>
  </section>
}
/** The request summary shown above an enquiry thread. */
function EnquiryRequestCard({ enquiry, onStatus, canManage }: { enquiry: EnquiryPayload; onStatus: (next: string) => void; canManage: boolean }) {
  const lines = enquiry.aiDraft?.lines ?? []
  const priced = lines.filter((line) => !line.needsPrice)
  const total = priced.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  const facts: Array<[string, string | null | undefined]> = [
    ['Reference', enquiry.reference],
    ['From', enquiry.requester],
    ['Phone', enquiry.phone],
    ['School', enquiry.schoolName],
    ['Grade', enquiry.grade],
    ['Location', enquiry.location],
    ['Needed for', enquiry.eventDate],
    ['Source', enquiry.source?.toLowerCase().replaceAll('_', ' ')],
  ]
  return <section className="inbox-enquiry-card">
    <div className="inbox-enquiry-head">
      <span className={`status-badge status-${enquiry.status.toLowerCase()}`}>{ENQUIRY_STATUS_LABELS[enquiry.status] ?? enquiry.status}</span>
      <span className="inbox-enquiry-kind">{enquiry.kind === 'BOOKSHOP' ? 'Booklist request' : 'Request'}</span>
      {enquiry.attachmentUrl && <a className="bookshop-enquiry-attachment" href={enquiry.attachmentUrl} target="_blank" rel="noreferrer">Open attached list</a>}
    </div>
    <dl className="inbox-enquiry-facts">
      {facts.filter(([, value]) => Boolean(value)).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {enquiry.detail && <p className="inbox-enquiry-detail">{enquiry.detail}</p>}
    {enquiry.instructions && <p className="inbox-enquiry-detail">{enquiry.instructions}</p>}
    {enquiry.extra && <p className="inbox-enquiry-detail">{enquiry.extra}</p>}
    {enquiry.aiStatus === 'READY' && lines.length > 0 && <div className="inbox-enquiry-draft">
      <span className="bookshop-ai-badge">AI draft ready</span>
      <span className="bookshop-ai-summary">{lines.length} {lines.length === 1 ? 'title' : 'titles'} · {priced.length} priced{priced.length > 0 && <span className="bookshop-ai-total"> ≈ Ksh {total.toLocaleString('en-KE', { maximumFractionDigits: 2 })}</span>}</span>
      <ul className="bookshop-ai-lines">{lines.slice(0, 6).map((line, index) => <li key={index} className={line.needsPrice ? 'needs-price' : ''}><span className="ai-line-title">{line.description}</span><span className="ai-line-meta">×{line.quantity}{line.needsPrice ? <em> price needed</em> : <em> @ {line.unitPrice.toLocaleString('en-KE')}</em>}</span></li>)}</ul>
      {enquiry.aiDraft?.noCatalogueMatch && <p className="bookshop-ai-hint">None of these matched your catalogue, so prices are blank. Add them to your catalogue, then draft again to price them automatically.</p>}
    </div>}
    {enquiry.aiStatus === 'FAILED' && <p className="bookshop-ai-hint">{enquiry.aiDraftError || 'The draft could not be prepared. You can still reply by hand.'}</p>}
    {canManage && <div className="inbox-enquiry-actions">
      {enquiry.status === 'NEW' && <button className="bookshop-action" type="button" onClick={() => onStatus('REVIEWING')}>Mark reviewing</button>}
      {enquiry.status === 'REVIEWING' && <button className="bookshop-action" type="button" onClick={() => onStatus('QUOTED')}>Mark quoted</button>}
      {enquiry.status === 'CLOSED' && <button className="bookshop-action" type="button" onClick={() => onStatus('NEW')}>Reopen</button>}
      {enquiry.status !== 'CLOSED' && <button className="bookshop-action bookshop-action-close" type="button" onClick={() => onStatus('CLOSED')}>Close</button>}
    </div>}
  </section>
}

