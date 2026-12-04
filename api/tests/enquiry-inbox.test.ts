import { describe, expect, it } from 'vitest'
import {
  ENQUIRY_CHANNEL,
  enquiryDraftExternalId,
  enquiryDraftMessage,
  enquiryExternalKey,
  enquiryRequestExternalId,
  enquiryRequestMessage,
  parseEnquiryExternalKey,
  type EnquiryConversationRow,
} from '../src/enquiry-inbox.js'

function bookshopRow(overrides: Partial<EnquiryConversationRow> = {}): EnquiryConversationRow {
  return {
    id: 'enq_1',
    kind: 'BOOKSHOP',
    reference: 'BQ-20261204-7C2A',
    requester: 'Rico mwangi Kariuki',
    phone: '0712345678',
    headline: 'Booklist request for St. Marys',
    detail: null,
    location: 'Nairobi',
    extra: null,
    attachmentUrl: null,
    source: 'DIRECT',
    status: 'NEW',
    createdAt: new Date('2026-12-04T10:00:00Z'),
    schoolName: 'St. Marys',
    grade: 'Form 2',
    instructions: 'Please deliver before term starts.',
    aiStatus: 'READY',
    aiDraft: { reply: 'Hello, here is your booklist quote.' },
    ...overrides,
  }
}

describe('enquiry external keys', () => {
  it('gives each kind a distinct, namespaced key', () => {
    const bookshop = enquiryExternalKey('BOOKSHOP', 'abc')
    const scope = enquiryExternalKey('SCOPE', 'abc')
    expect(bookshop).not.toBe(scope)
    expect(bookshop).toContain('abc')
    expect(scope).toContain('abc')
  })

  it('round-trips a key back to its kind and enquiry id', () => {
    for (const kind of ['BOOKSHOP', 'SCOPE'] as const) {
      const key = enquiryExternalKey(kind, 'enq_42')
      expect(parseEnquiryExternalKey(key)).toEqual({ kind, enquiryId: 'enq_42' })
    }
  })

  it('returns null for a key that is not an enquiry', () => {
    expect(parseEnquiryExternalKey('quote_123')).toBeNull()
    expect(parseEnquiryExternalKey('0712345678')).toBeNull()
    expect(parseEnquiryExternalKey('')).toBeNull()
  })

  it('does not confuse the WhatsApp phone key with an enquiry key', () => {
    expect(parseEnquiryExternalKey('0712345678')).toBeNull()
  })
})

describe('the enquiry request message', () => {
  it('leads with the headline and includes what the customer wrote', () => {
    const message = enquiryRequestMessage(bookshopRow())
    expect(message).toContain('Booklist request for St. Marys')
    expect(message).toContain('Please deliver before term starts.')
    expect(message).toContain('Location: Nairobi')
  })

  it('includes the customer\'s list for a scope request', () => {
    const message = enquiryRequestMessage(bookshopRow({
      kind: 'SCOPE',
      detail: '200 bags cement 50kg',
      headline: 'Hardware order request',
      extra: 'Deliver to site',
    }))
    expect(message).toContain('Hardware order request')
    expect(message).toContain('200 bags cement 50kg')
    expect(message).toContain('Deliver to site')
  })

  it('flags an attachment when one was sent', () => {
    const message = enquiryRequestMessage(bookshopRow({ attachmentUrl: 'booklist.jpg' }))
    expect(message).toContain('Attachment: yes')
  })

  it('never exceeds the message column limit', () => {
    const message = enquiryRequestMessage(bookshopRow({ detail: 'x'.repeat(9000) }))
    expect(message.length).toBeLessThanOrEqual(4000)
  })
})

describe('the AI-drafted reply', () => {
  it('is offered when the draft carries a reply', () => {
    const draft = enquiryDraftMessage(bookshopRow())
    expect(draft).not.toBeNull()
    expect(draft?.content).toBe('Hello, here is your booklist quote.')
  })

  it('is not offered when there is no draft', () => {
    expect(enquiryDraftMessage(bookshopRow({ aiDraft: null }))).toBeNull()
  })

  it('is not offered when the draft has an empty reply', () => {
    expect(enquiryDraftMessage(bookshopRow({ aiDraft: { reply: '   ' } }))).toBeNull()
  })

  it('is not offered when the draft is not the expected shape', () => {
    expect(enquiryDraftMessage(bookshopRow({ aiDraft: 'not an object' as never }))).toBeNull()
  })
})

describe('synthetic message ids', () => {
  it('are stable for the same enquiry so a re-sync never duplicates them', () => {
    const row = bookshopRow()
    expect(enquiryRequestExternalId(row)).toBe(enquiryRequestExternalId(row))
    expect(enquiryDraftExternalId(row)).toBe(enquiryDraftExternalId(row))
  })

  it('differ between the request and the draft', () => {
    const row = bookshopRow()
    expect(enquiryRequestExternalId(row)).not.toBe(enquiryDraftExternalId(row))
  })

  it('differ between two different enquiries', () => {
    expect(enquiryRequestExternalId(bookshopRow({ id: 'a' }))).not.toBe(enquiryRequestExternalId(bookshopRow({ id: 'b' })))
  })

  it('are recognisable as an enquiry draft so a sent reply is not re-added', () => {
    expect(enquiryDraftExternalId(bookshopRow()).startsWith('enquiry-draft-')).toBe(true)
  })
})

describe('the channel name', () => {
  it('is ENQUIRY', () => {
    expect(ENQUIRY_CHANNEL).toBe('ENQUIRY')
  })
})
