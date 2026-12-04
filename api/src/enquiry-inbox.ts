// Enquiries (booklist requests, scope requests) as inbox conversations.
//
// A public request lands as a row in BookshopEnquiry or ScopeEnquiry. Until
// now the owner had to open a separate "requests" page to work it. This module
// projects those rows into the Inbox, so every incoming request is a thread
// the business answers in one place — the same place as WhatsApp and quote
// conversations.
//
// The projection is deliberately one-way and idempotent: the enquiry row is
// the source of truth, the conversation is a view of it. Rebuilding the
// thread from the enquiry on every load keeps the two from drifting, and
// costs nothing at this scale (an org has tens of requests, not thousands).

/** Channel name used for enquiry threads in `InboxConversation`. */
export const ENQUIRY_CHANNEL = 'ENQUIRY'

/** Prefix that distinguishes an enquiry conversation's external key. */
const BOOKSHOP_KEY_PREFIX = 'bookshop:'
const SCOPE_KEY_PREFIX = 'scope:'

export type EnquiryKind = 'BOOKSHOP' | 'SCOPE'

export type EnquiryConversationRow = {
  id: string
  kind: EnquiryKind
  reference: string
  /** Who sent it — parent name, or the contact name for a scope request. */
  requester: string
  phone: string
  /** Short line describing what was asked for. */
  headline: string
  /** The list, brief, or message the customer actually sent. */
  detail: string | null
  location: string
  /** The customer's own words, when the scope collects a free-text field. */
  extra: string | null
  attachmentUrl: string | null
  source: string
  status: string
  createdAt: Date
  /** Bookshop-only extras. */
  schoolName?: string
  grade?: string
  instructions?: string | null
  /** Scope-only extras. */
  scope?: string
  eventDate?: string | null
  aiStatus?: string
  aiDraft?: unknown
  aiDraftError?: string | null
  aiDraftedAt?: Date | null
}

/** The `externalKey` an enquiry conversation is stored under. */
export function enquiryExternalKey(kind: EnquiryKind, enquiryId: string) {
  return `${kind === 'BOOKSHOP' ? BOOKSHOP_KEY_PREFIX : SCOPE_KEY_PREFIX}${enquiryId}`
}

/** Recover the enquiry kind and id from a conversation's external key. */
export function parseEnquiryExternalKey(externalKey: string): { kind: EnquiryKind; enquiryId: string } | null {
  if (externalKey.startsWith(BOOKSHOP_KEY_PREFIX)) return { kind: 'BOOKSHOP', enquiryId: externalKey.slice(BOOKSHOP_KEY_PREFIX.length) }
  if (externalKey.startsWith(SCOPE_KEY_PREFIX)) return { kind: 'SCOPE', enquiryId: externalKey.slice(SCOPE_KEY_PREFIX.length) }
  return null
}

/**
 * The first inbound message of an enquiry thread: the request itself, written
 * the way the customer would see it in their inbox.
 */
export function enquiryRequestMessage(row: EnquiryConversationRow): string {
  const lines: string[] = []
  lines.push(row.headline)
  if (row.detail) lines.push('', row.detail)
  if (row.instructions) lines.push('', row.instructions)
  if (row.extra) lines.push('', row.extra)
  const facts: string[] = []
  if (row.location) facts.push(`Location: ${row.location}`)
  if (row.eventDate) facts.push(`Date needed: ${row.eventDate}`)
  if (row.attachmentUrl) facts.push('Attachment: yes')
  if (facts.length) lines.push('', facts.join('\n'))
  return lines.join('\n').slice(0, 4000)
}

/**
 * The message body for the AI-drafted reply. Kept as an outbound DRAFT so the
 * business still has to press send — the model suggests, the human decides.
 */
export function enquiryDraftMessage(row: EnquiryConversationRow): { content: string; subject: string } | null {
  const draft = row.aiDraft as { reply?: unknown; lines?: unknown } | null | undefined
  const reply = typeof draft?.reply === 'string' ? draft.reply.trim() : ''
  if (!reply) return null
  return { content: reply.slice(0, 4000), subject: `Reply to ${row.reference}` }
}

/** A stable id for the synthetic request message, so re-syncing never duplicates it. */
export function enquiryRequestExternalId(row: EnquiryConversationRow) {
  return `enquiry-request-${row.kind.toLowerCase()}-${row.id}`
}

/** A stable id for the AI-drafted reply message. */
export function enquiryDraftExternalId(row: EnquiryConversationRow) {
  return `enquiry-draft-${row.kind.toLowerCase()}-${row.id}`
}

/** Subject shown for an enquiry thread in the conversation list. */
export function enquirySubject(row: EnquiryConversationRow) {
  return row.reference
}
