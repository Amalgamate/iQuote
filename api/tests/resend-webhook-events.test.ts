import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { createHmac } from 'node:crypto'
import { app, prisma } from '../src/index.js'

// ---------------------------------------------------------------------------
// Provider webhook delivery events
//
// The provider posts delivery events (sent, delivered, bounced, suppressed)
// to /api/webhooks/resend. Two things used to stop every one of them:
//
//   1. The CSRF guard answered 403 "Missing Origin header", because the
//      provider sends no browser Origin.
//   2. The raw body was never captured, because the generic express.json()
//      parser consumed the request stream before the path-specific parser
//      that stores `rawBody` for signature verification.
//
// The net effect was that the app learned nothing about the fate of any
// email. A message the provider accepted but never delivered stayed marked
// "Sent" while the customer received nothing.
//
// These tests drive the real endpoint with a properly signed request and
// assert the delivery record changes.
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)
// Resend issues signing secrets as `whsec_<base64>`. The base64 part is the raw
// HMAC key, so the test secret mirrors that shape rather than an arbitrary string.
const SECRET_KEY = Buffer.from('resend-webhook-test-key-0123456789ab').toString('base64')
const SECRET = `whsec_${SECRET_KEY}`
const SUFFIX = `webhook-${Date.now()}`

let previousSecret: string | undefined

function sign(msgId: string, timestamp: string, body: string) {
  const signed = `${msgId}.${timestamp}.${body}`
  return createHmac('sha256', Buffer.from(SECRET_KEY, 'base64')).update(signed).digest('base64')
}

describe.runIf(TEST_DB)('provider webhook', () => {
  let organisationId = ''
  let quoteId = ''
  let deliveryId = ''

  beforeAll(async () => {
    previousSecret = process.env.RESEND_WEBHOOK_SECRET
    process.env.RESEND_WEBHOOK_SECRET = SECRET

    const owner = await prisma.user.create({
      data: { name: `TEST-${SUFFIX}`, email: `${SUFFIX}-owner@test.com`, passwordHash: 'x', emailVerifiedAt: new Date(), role: 'USER' },
    })
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-${SUFFIX}`,
        subdomain: `test-webhook-${SUFFIX}`.slice(0, 50),
        ownerId: owner.id,
        currency: 'KES',
        subscription: { create: { plan: 'STARTER', status: 'ACTIVE', simulated: false, trialEndsAt: new Date(Date.now() + 864e5), currentPeriodEndsAt: new Date(Date.now() + 864e5) } },
      },
    })
    organisationId = organisation.id
    const customer = await prisma.customer.create({
      data: { organisationId, ownerId: owner.id, name: 'Webhook Customer', email: `webhook-${SUFFIX}@example.com` },
    })
    const quote = await prisma.quote.create({
      data: {
        organisationId,
        ownerId: owner.id,
        customerId: customer.id,
        documentNumber: `QT-${SUFFIX}`,
        status: 'SENT',
        currency: 'KES',
        subtotal: 100,
        taxTotal: 0,
        total: 100,
        lines: { create: [{ position: 0, description: 'Test line', quantity: 1, unitPrice: 100 }] },
      },
    })
    quoteId = quote.id
    const delivery = await prisma.quoteDelivery.create({
      data: { quoteId, recipientEmail: `webhook-${SUFFIX}@example.com`, status: 'SENT', providerMessageId: `msg-${SUFFIX}` },
    })
    deliveryId = delivery.id
  })

  afterAll(async () => {
    if (previousSecret === undefined) delete process.env.RESEND_WEBHOOK_SECRET
    else process.env.RESEND_WEBHOOK_SECRET = previousSecret
    if (quoteId) await prisma.quote.deleteMany({ where: { id: quoteId } })
    if (organisationId) await prisma.organisation.deleteMany({ where: { id: organisationId } })
  })

  it('accepts a signed delivery event and records it', async () => {
    const msgId = `msg-${SUFFIX}-delivered`
    const timestamp = String(Math.floor(Date.now() / 1000))
    const body = JSON.stringify({ type: 'email.delivered', created_at: new Date().toISOString(), data: { email_id: `msg-${SUFFIX}`, created_at: new Date().toISOString() } })

    const res = await request(app)
      .post('/api/webhooks/resend')
      .set('svix-id', msgId)
      .set('svix-timestamp', timestamp)
      .set('svix-signature', `v1,${sign(msgId, timestamp, body)}`)
      .set('Content-Type', 'application/json')
      .send(body)

    expect(res.status).toBe(200)
    const saved = await prisma.quoteDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
    expect(saved.status).toBe('DELIVERED')
    expect(saved.deliveredAt).not.toBeNull()
  })

  it('records a suppressed event instead of leaving the delivery on SENT', async () => {
    const msgId = `msg-${SUFFIX}-suppressed`
    const timestamp = String(Math.floor(Date.now() / 1000))
    const body = JSON.stringify({ type: 'email.suppressed', created_at: new Date().toISOString(), data: { email_id: `msg-${SUFFIX}`, created_at: new Date().toISOString() } })

    const res = await request(app)
      .post('/api/webhooks/resend')
      .set('svix-id', msgId)
      .set('svix-timestamp', timestamp)
      .set('svix-signature', `v1,${sign(msgId, timestamp, body)}`)
      .set('Content-Type', 'application/json')
      .send(body)

    expect(res.status).toBe(200)
    const saved = await prisma.quoteDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
    expect(saved.status).toBe('SUPPRESSED')
    expect(saved.suppressedAt).not.toBeNull()
    expect(saved.errorMessage).toContain('suppression list')
  })

  it('records a bounced event', async () => {
    const msgId = `msg-${SUFFIX}-bounced`
    const timestamp = String(Math.floor(Date.now() / 1000))
    const body = JSON.stringify({ type: 'email.bounced', created_at: new Date().toISOString(), data: { email_id: `msg-${SUFFIX}`, created_at: new Date().toISOString() } })

    const res = await request(app)
      .post('/api/webhooks/resend')
      .set('svix-id', msgId)
      .set('svix-timestamp', timestamp)
      .set('svix-signature', `v1,${sign(msgId, timestamp, body)}`)
      .set('Content-Type', 'application/json')
      .send(body)

    expect(res.status).toBe(200)
    const saved = await prisma.quoteDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
    expect(saved.status).toBe('BOUNCED')
  })

  it('rejects an unsigned request', async () => {
    const body = JSON.stringify({ type: 'email.delivered', data: { email_id: `msg-${SUFFIX}` } })
    const res = await request(app)
      .post('/api/webhooks/resend')
      .set('svix-id', `msg-${SUFFIX}-unsigned`)
      .set('svix-timestamp', String(Math.floor(Date.now() / 1000)))
      .set('svix-signature', 'v1,totallywrong')
      .set('Content-Type', 'application/json')
      .send(body)

    expect(res.status).toBe(401)
  })

  it('rejects a signature made with the literal secret instead of the decoded key', async () => {
    // This is the exact bug that stopped every event: the secret was used as a
    // literal string rather than base64-decoded into the raw HMAC key, so the
    // computed signature never matched what the provider sent.
    const msgId = `msg-${SUFFIX}-literalsecret`
    const timestamp = String(Math.floor(Date.now() / 1000))
    const body = JSON.stringify({ type: 'email.delivered', data: { email_id: `msg-${SUFFIX}` } })
    const wrongSignature = createHmac('sha256', SECRET).update(`${msgId}.${timestamp}.${body}`).digest('base64')

    const res = await request(app)
      .post('/api/webhooks/resend')
      .set('svix-id', msgId)
      .set('svix-timestamp', timestamp)
      .set('svix-signature', `v1,${wrongSignature}`)
      .set('Content-Type', 'application/json')
      .send(body)

    expect(res.status).toBe(401)
  })

  it('stores the webhook event for auditing', async () => {
    const events = await prisma.webhookEvent.findMany({ where: { source: 'resend' }, orderBy: { receivedAt: 'desc' }, take: 5 })
    expect(events.length).toBeGreaterThan(0)
    expect(events.every((row) => row.processingStatus === 'PROCESSED')).toBe(true)
  })
})
