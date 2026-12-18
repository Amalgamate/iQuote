import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

/**
 * A quote carries its own payment details and terms and conditions. Both start from the
 * business settings when a quote is drafted, stay editable on the quote, are copied onto a
 * revision, and are served to the public quote page. Quotes saved before the quote had its
 * own payment details keep null there (the reader falls back to the business setting).
 */

const TEST_DB = Boolean(process.env.DATABASE_URL)
const SETTINGS_PAYMENT = 'M-Pesa Paybill 400200 — Account: QUOTES\nBank: KCB 1100 2233 4455'
const SETTINGS_TERMS = 'Payment due within 14 days. Quote valid for 30 days.'

async function createSessionCookie(userId: string) {
  const token = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: {
      userId,
      token: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
    },
  })
  return `iquote_session=${token}`
}

describe('quote terms and payment details (API endpoints)', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let cookie = ''
  let customerId = ''
  let draftId = ''

  const call = () => ({
    get: (url: string) => request(app).get(url).set('Cookie', cookie),
    post: (url: string, body: object = {}) => request(app).post(url).set('Cookie', cookie).send(body),
    put: (url: string, body: object) => request(app).put(url).set('Cookie', cookie).send(body),
  })

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        name: 'Test Quote Details',
        email: `test-quote-details-${testId}@example.test`,
        passwordHash: 'unused-quote-details-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-QuoteDetails-${testId}`,
        subdomain: `tqd-${testId}`,
        ownerId: user.id,
        businessType: 'Cleaning services',
        currency: 'KES',
        paymentInstructions: SETTINGS_PAYMENT,
        terms: SETTINGS_TERMS,
        subscription: {
          create: {
            plan: 'GROWTH',
            status: 'ACTIVE',
            trialEndsAt: new Date(Date.now() + 30 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    cookie = await createSessionCookie(user.id)
    const customer = await prisma.customer.create({ data: { organisationId: organisation.id, ownerId: user.id, name: 'Test Customer', phone: '+254700000001' } })
    customerId = customer.id
  })

  afterAll(async () => {
    if (!organisationIds.length) return
    const where = { organisationId: { in: organisationIds } }
    const quotes = await prisma.quote.findMany({ where, select: { id: true } })
    const quoteIds = quotes.map((quote) => quote.id)
    await prisma.quoteLine.deleteMany({ where: { quoteId: { in: quoteIds } } })
    await prisma.quote.deleteMany({ where: { id: { in: quoteIds } } })
    await prisma.customer.deleteMany({ where })
    await prisma.subscription.deleteMany({ where })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it('copies the settings payment details and terms onto a new quote', async () => {
    const created = await call().post('/api/quotes', {
      customerId,
      notes: '',
      lines: [{ description: 'Deep clean', quantity: 1, unit: 'job', unitPrice: 5000, taxRate: 0 }],
    })
    expect(created.status).toBe(201)
    expect(created.body.quote.terms).toBe(SETTINGS_TERMS)
    expect(created.body.quote.paymentInstructions).toBe(SETTINGS_PAYMENT)
    draftId = created.body.quote.id
  })

  it('lets the quote text be edited on the draft without changing the settings', async () => {
    const edited = await call().put(`/api/quotes/${draftId}`, {
      customerId,
      notes: '',
      terms: 'Edited terms: payment on delivery.',
      paymentInstructions: 'Edited payment: Till 5123456',
      lines: [{ description: 'Deep clean', quantity: 1, unit: 'job', unitPrice: 5000, taxRate: 0 }],
    })
    expect(edited.status).toBe(200)
    expect(edited.body.quote.terms).toBe('Edited terms: payment on delivery.')
    expect(edited.body.quote.paymentInstructions).toBe('Edited payment: Till 5123456')

    const organisation = await prisma.organisation.findUnique({ where: { id: organisationIds[0] } })
    expect(organisation?.terms).toBe(SETTINGS_TERMS)
    expect(organisation?.paymentInstructions).toBe(SETTINGS_PAYMENT)
  })

  it('keeps the stored payment details when an update does not send them', async () => {
    const fetched = await call().get(`/api/quotes/${draftId}`)
    expect(fetched.body.quote.paymentInstructions).toBe('Edited payment: Till 5123456')

    const untouched = await call().put(`/api/quotes/${draftId}`, {
      customerId,
      notes: 'Another note',
      terms: 'Edited terms: payment on delivery.',
      lines: [{ description: 'Deep clean', quantity: 1, unit: 'job', unitPrice: 5000, taxRate: 0 }],
    })
    expect(untouched.status).toBe(200)
    expect(untouched.body.quote.paymentInstructions).toBe('Edited payment: Till 5123456')
  })

  it('accepts an explicit blank so the payment box can be cleared', async () => {
    const cleared = await call().put(`/api/quotes/${draftId}`, {
      customerId,
      notes: '',
      terms: '',
      paymentInstructions: '',
      lines: [{ description: 'Deep clean', quantity: 1, unit: 'job', unitPrice: 5000, taxRate: 0 }],
    })
    expect(cleared.status).toBe(200)
    expect(cleared.body.quote.terms).toBeNull()
    expect(cleared.body.quote.paymentInstructions).toBeNull()

    const restored = await call().put(`/api/quotes/${draftId}`, {
      customerId,
      notes: '',
      terms: 'Edited terms: payment on delivery.',
      paymentInstructions: 'Editable per quote',
      lines: [{ description: 'Deep clean', quantity: 1, unit: 'job', unitPrice: 5000, taxRate: 0 }],
    })
    expect(restored.body.quote.paymentInstructions).toBe('Editable per quote')
  })

  it('copies the quote payment details and terms onto a revision', async () => {
    // A revision is made from a published quote, not a draft: sending needs an email provider,
    // so publish this quote directly the way the send handler leaves it.
    await prisma.quote.update({ where: { id: draftId }, data: { status: 'SENT', publishedVersionId: draftId, publicToken: `tqd-${testId}-draft` } })
    const revised = await call().post(`/api/quotes/${draftId}/revisions`, {})
    expect(revised.status).toBe(201)
    expect(revised.body.quote.terms).toBe('Edited terms: payment on delivery.')
    expect(revised.body.quote.paymentInstructions).toBe('Editable per quote')
    expect(revised.body.quote.id).not.toBe(draftId)
  })

  it('serves the quote payment details on the public quote page', async () => {
    const organisationId = organisationIds[0]
    const published = await prisma.quote.create({
      data: {
        organisationId,
        ownerId: userIds[0],
        customerId,
        documentNumber: `QT-TQD-${testId.slice(0, 8)}`,
        publicToken: `tqd-${testId}`,
        status: 'SENT',
        currency: 'KES',
        notes: null,
        terms: 'Edited terms: payment on delivery.',
        paymentInstructions: 'Edited payment: Till 5123456',
        subtotal: 5000,
        taxTotal: 0,
        total: 5000,
        lines: { create: [{ description: 'Deep clean', quantity: 1, unit: 'job', unitPrice: 5000, taxRate: 0, position: 0 }] },
      },
    })
    expect(published.status).toBe('SENT')
    const publicQuote = await request(app).get(`/api/public/quotes/${published.publicToken}`)
    expect(publicQuote.status).toBe(200)
    expect(publicQuote.body.quote.paymentInstructions).toBe('Edited payment: Till 5123456')
    expect(publicQuote.body.quote.terms).toBe('Edited terms: payment on delivery.')
  })
})
