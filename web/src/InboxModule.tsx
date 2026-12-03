import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'

type Channel = 'QUOTE' | 'WHATSAPP' | 'FACEBOOK' | 'INSTAGRAM'
type Contact = { id: string; name: string; company: string | null; phone: string | null; email: string | null } | null
type InboxMessage = { id: string; direction: 'INBOUND' | 'OUTBOUND'; authorName: string; content: string; deliveryStatus: string; createdAt: string }
type Conversation = { id: string; channel: Channel; externalKey: string; subject: string | null; quoteId: string | null; status: string; assignedToId: string | null; unreadCount: number; lastMessageAt: string; contact: Contact; latestMessage: InboxMessage | null }
type Member = { id: string; name: string }
type Payload = { conversations: Conversation[]; counts: Array<{ channel: Channel; total: number; unread: number }>; members: Member[]; channels: Record<Channel, string>; whatsappAssistantEnabled: boolean }
type Props = { user: { id: string; teamRole?: string }; onOpenQuote: (quoteId: string) => void }
const channelNames: Record<Channel, string> = { QUOTE: 'In-app inbox', WHATSAPP: 'WhatsApp', FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram' }
const channelFilters: Array<Channel | 'ALL'> = ['QUOTE', 'WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'ALL']

export default function InboxModule({ user, onOpenQuote }: Props) {
  const [channel, setChannel] = useState<Channel | 'ALL'>('ALL')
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
    if (keepActive && active) {
      const refreshed = result.conversations.find((conversation) => conversation.id === active.id)
      if (refreshed) setActive(refreshed)
      else setActive(null)
    }
    return result
  }, [channel, status, search, active])

  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : 'Could not load inbox.')) }, [load])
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
  const useAiSuggestion = (message: InboxMessage) => { setReply(message.content); setDraftMessageId(message.id) }
  const updateConversation = async (patch: { status?: string; assignedToId?: string | null }) => {
    if (!active) return
    setError('')
    try { await apiRequest(`/api/inbox/${encodeURIComponent(active.id)}`, { method: 'PATCH', body: JSON.stringify(patch) }); const fresh = await apiRequest<Payload>(`/api/inbox?${new URLSearchParams({ channel, status, search })}`); setData(fresh); setActive(fresh.conversations.find((item) => item.id === active.id) ?? null) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update conversation.') }
  }
  const channelState = (key: Channel) => data?.channels[key] ?? (key === 'QUOTE' ? 'CONNECTED' : 'NOT_CONNECTED')
  const openCount = data?.counts.reduce((sum, count) => sum + count.total, 0) ?? 0
  const unreadCount = data?.counts.reduce((sum, count) => sum + count.unread, 0) ?? 0

  return <section className="workspace-content inbox-module">
    <div className="inbox-heading list-toolbar"><div><p className="workspace-eyebrow">Customer conversations</p><h2>Inbox</h2><p>Quote discussions and connected messaging in one place.</p></div><div className="inbox-stats"><strong>{openCount}<small>open conversations</small></strong><strong>{unreadCount}<small>unread</small></strong></div></div>
    {error && <div className="workspace-alert" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')}>×</button></div>}
    <div className="inbox-workspace workspace-panel">
      <aside className="inbox-list-pane"><div className="inbox-list-tools"><input className="input-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search messages or contacts" aria-label="Search inbox" /><select className="input-control" value={status} onChange={(event) => setStatus(event.target.value)}><option value="OPEN">Open</option><option value="SNOOZED">Snoozed</option><option value="CLOSED">Closed</option><option value="ALL">All conversations</option></select></div><nav className="inbox-channel-list" aria-label="Inbox channels">{channelFilters.map((item) => <button type="button" key={item} className={channel === item ? 'active' : ''} onClick={() => setChannel(item)}><span className={`inbox-channel-icon inbox-${item === 'ALL' ? 'all' : item.toLowerCase()}`}>{item === 'WHATSAPP' ? '◉' : item === 'QUOTE' ? '▤' : item === 'ALL' ? '☰' : '◎'}</span><span>{item === 'ALL' ? 'All conversations' : channelNames[item]}</span>{item !== 'ALL' && channelState(item) !== 'CONNECTED' && <i title={channelState(item)} aria-label={channelState(item).replaceAll('_', ' ').toLowerCase()} />}</button>)}</nav><div className="inbox-conversation-list">{data?.conversations.map((conversation) => <button type="button" key={conversation.id} className={`inbox-conversation-item ${active?.id === conversation.id ? 'active' : ''}`} onClick={() => void selectConversation(conversation)}><span className={`inbox-channel-icon inbox-${conversation.channel.toLowerCase()}`}>{conversation.channel === 'WHATSAPP' ? '◉' : conversation.channel === 'QUOTE' ? '▤' : '◎'}</span><span className="inbox-conversation-copy"><span><strong>{conversation.contact?.name ?? conversation.subject ?? conversation.externalKey}</strong><time>{conversation.lastMessageAt ? new Intl.DateTimeFormat('en-KE', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(conversation.lastMessageAt)) : ''}</time></span><small>{conversation.latestMessage?.content ?? 'No messages yet'}</small><em>{channelNames[conversation.channel]}{conversation.status !== 'OPEN' ? ` · ${conversation.status.toLowerCase()}` : ''}</em></span>{conversation.unreadCount > 0 && <b className="inbox-unread-badge">{conversation.unreadCount}</b>}</button>)}{data?.conversations.length === 0 && <div className="inbox-empty-list"><strong>No conversations here yet</strong><p>Quote replies and incoming WhatsApp messages appear here automatically.</p></div>}</div></aside>
      <main className="inbox-thread-pane">{active ? <><header className="inbox-thread-header"><div><span className={`inbox-channel-icon inbox-${active.channel.toLowerCase()}`}>{active.channel === 'WHATSAPP' ? '◉' : '▤'}</span><span><strong>{active.contact?.name ?? active.subject ?? active.externalKey}</strong><small>{active.contact?.company ?? active.contact?.phone ?? active.contact?.email ?? channelNames[active.channel]}</small></span></div><div className="inbox-thread-actions">{active.quoteId && <button className="button button-secondary" type="button" onClick={() => onOpenQuote(active.quoteId!)}>Open quote</button>}{canManage && <><select className="input-control" aria-label="Assign conversation" value={active.assignedToId ?? ''} onChange={(event) => void updateConversation({ assignedToId: event.target.value || null })}><option value="">Unassigned</option>{data?.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><button className="button button-secondary" type="button" onClick={() => void updateConversation({ status: active.status === 'CLOSED' ? 'OPEN' : 'CLOSED' })}>{active.status === 'CLOSED' ? 'Reopen' : 'Close'}</button></>}</div></header><div className="inbox-message-list">{messages.map((message) => <article className={`inbox-message ${message.direction === 'OUTBOUND' ? 'outbound' : 'inbound'} ${message.deliveryStatus === 'DRAFT' ? 'inbox-message-draft' : ''}`} key={message.id}><small>{message.authorName} · {message.deliveryStatus === 'DRAFT' ? 'Needs admin review' : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(message.createdAt))}</small><p>{message.content}</p>{message.deliveryStatus === 'DRAFT' ? canManage ? <button className="quiet-button" type="button" onClick={() => useAiSuggestion(message)}>Edit and send this suggestion</button> : <em>Waiting for a shop admin to reply</em> : <em>{message.deliveryStatus.toLowerCase()}</em>}</article>)}{messages.length === 0 && <div className="inbox-empty-thread">This conversation has no messages yet.</div>}</div>{active.status !== 'CLOSED' && <form className="inbox-reply-form" onSubmit={(event) => void sendReply(event)}>{canManage ? <><textarea className="input-control" rows={3} maxLength={4000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder={active.channel === 'WHATSAPP' ? 'Write a WhatsApp reply…' : active.channel === 'QUOTE' ? 'Write a reply to the quote discussion…' : 'Replies are not available for this channel yet.'} disabled={active.channel === 'FACEBOOK' || active.channel === 'INSTAGRAM'} /><div><small>{draftMessageId ? 'Review or edit the AI suggestion, then send it to the customer.' : active.channel === 'WHATSAPP' ? data?.whatsappAssistantEnabled ? 'AI suggestions wait here for an admin to review and send.' : 'Only a shop owner or admin can send a WhatsApp reply.' : active.channel === 'QUOTE' ? 'Sent replies also appear in the customer quote link.' : 'Connect this social channel to enable replies.'}</small><button className="button button-primary" type="submit" disabled={busy || !reply.trim() || (active.channel !== 'QUOTE' && active.channel !== 'WHATSAPP')}>{busy ? 'Sending…' : 'Send reply'}</button></div></> : <div><small>Only a shop owner or admin can answer customer chats. Assign this conversation to an admin if needed.</small></div>}</form>}</> : <div className="inbox-welcome"><span>✉</span><h3>Your business inbox</h3><p>Select a conversation to read and reply. New quote messages and WhatsApp messages will be grouped with their contact.</p></div>}</main>
      <aside className="inbox-context-pane"><h3>Channels</h3>{(['QUOTE', 'WHATSAPP', 'FACEBOOK', 'INSTAGRAM'] as Channel[]).map((item) => <div className="inbox-channel-status" key={item}><span className={`inbox-channel-icon inbox-${item.toLowerCase()}`}>{item === 'WHATSAPP' ? '◉' : item === 'QUOTE' ? '▤' : '◎'}</span><span><strong>{channelNames[item]}</strong><small>{item === 'QUOTE' ? 'Customer quote links' : item === 'WHATSAPP' && data?.whatsappAssistantEnabled ? 'Connected · AI suggestions on' : channelState(item).replaceAll('_', ' ').toLowerCase()}</small></span><i className={channelState(item) === 'CONNECTED' ? 'connected' : ''} /> </div>)}<div className="inbox-context-note"><strong>Social inbox setup</strong><p>Facebook and Instagram messages are not connected yet. Quote and WhatsApp conversations are live from this workspace’s data.</p><a href="#settings" onClick={(event) => { event.preventDefault(); window.dispatchEvent(new CustomEvent('iquote:navigate', { detail: 'settings' })) }}>WhatsApp settings</a></div>{active && <div className="inbox-contact-card"><h3>Contact</h3><strong>{active.contact?.name ?? 'Unknown contact'}</strong>{active.contact?.company && <span>{active.contact.company}</span>}{active.contact?.email && <a href={`mailto:${active.contact.email}`}>{active.contact.email}</a>}{active.contact?.phone && <a href={`tel:${active.contact.phone}`}>{active.contact.phone}</a>}</div>}</aside>
    </div>
  </section>
}
