export type InboxChannel = 'ALL' | 'ENQUIRY' | 'QUOTE' | 'WHATSAPP' | 'FACEBOOK' | 'INSTAGRAM'
export type InboxConversationChannel = Exclude<InboxChannel, 'ALL'>
export type InboxPage = 'inbox' | 'inbox-requests' | 'inbox-in-app' | 'inbox-whatsapp' | 'inbox-facebook' | 'inbox-instagram'

export type InboxOpenTarget =
  | { kind: 'quote'; quoteId: string }
  | { kind: 'enquiry'; enquiryId: string }
  | { kind: 'message'; channel: InboxConversationChannel; externalKey: string }

export const INBOX_NAV_ITEMS: Array<{ key: InboxPage; channel: InboxChannel; label: string; glyph: string }> = [
  { key: 'inbox', channel: 'ALL', label: 'All conversations', glyph: '☰' },
  { key: 'inbox-requests', channel: 'ENQUIRY', label: 'Requests', glyph: '✦' },
  { key: 'inbox-in-app', channel: 'QUOTE', label: 'In-app inbox', glyph: '▤' },
  { key: 'inbox-whatsapp', channel: 'WHATSAPP', label: 'WhatsApp', glyph: '◉' },
  { key: 'inbox-facebook', channel: 'FACEBOOK', label: 'Facebook', glyph: 'f' },
  { key: 'inbox-instagram', channel: 'INSTAGRAM', label: 'Instagram', glyph: '◎' },
]

export function isInboxPage(page: string): page is InboxPage {
  return INBOX_NAV_ITEMS.some((item) => item.key === page)
}

export function inboxChannelForPage(page: InboxPage): InboxChannel {
  return INBOX_NAV_ITEMS.find((item) => item.key === page)?.channel ?? 'ALL'
}

export function inboxPageForChannel(channel: InboxChannel): InboxPage {
  return INBOX_NAV_ITEMS.find((item) => item.channel === channel)?.key ?? 'inbox'
}

export function inboxChannelForTarget(target: InboxOpenTarget): InboxConversationChannel {
  if (target.kind === 'quote') return 'QUOTE'
  if (target.kind === 'enquiry') return 'ENQUIRY'
  return target.channel
}
