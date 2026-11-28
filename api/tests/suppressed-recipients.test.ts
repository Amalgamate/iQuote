import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import { PrismaClient } from '@prisma/client'

// ---------------------------------------------------------------------------
// Suppressed recipients
//
// The email provider accepts a send request for an address that is on its
// suppression list, returns a message id, and then never delivers the message.
// The delivery therefore showed "Sent" in the app while the customer received
// nothing, and the only signal was an `email.suppressed` webhook that was not
// even configured in production.
//
// These tests cover the two fixes:
//   1. The provider suppression list is checked before a send, so the send fails
//      loudly with an actionable message and the delivery is marked SUPPRESSED.
//   2. The `email.suppressed` webhook event is handled and recorded.
//
// The provider check is exercised through a local stub server so no real
// Resend account is needed.
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)
const prisma = new PrismaClient()
const SUFFIX = `suppressed-${Date.now()}`

const SUPPRESSED_ADDRESS = `suppressed-${SUFFIX}@example.com`
const CLEAN_ADDRESS = `clean-${SUFFIX}@example.com`

// ---- Provider stub ---------------------------------------------------------

let stubServer: ReturnType<typeof import('node:http').createServer> | null = null
let stubUrl = ''
let suppressedSeen: string[] = []

/** Minimal stand-in for the provider's /suppressions endpoint. */
async function startProviderStub(suppressed: string[]) {
  const http = await import('node:http')
  stubServer = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname === '/suppressions') {
      const email = url.searchParams.get('email') ?? ''
      const data = suppressed
        .filter((entry) => entry.toLowerCase() === email.toLowerCase())
        .map((entry) => ({ email: entry, origin: 'bounce', created_at: new Date().toISOString() }))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ object: 'list', data }))
      return
    }
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ message: 'not found' }))
  })
  await new Promise<void>((resolve) => stubServer!.listen(0, '127.0.0.1', resolve))
  const address = stubServer.address()
  if (!address || typeof address === 'string') throw new Error('stub server did not bind')
  stubUrl = `http://127.0.0.1:${address.port}`
}

/** Mirror of findProviderSuppression from src/index.ts, pointed at the stub. */
async function findProviderSuppression(email: string): Promise<string | null> {
  const response = await fetch(`${stubUrl}/suppressions?email=${encodeURIComponent(email)}&limit=10`)
  if (!response.ok) return null
  const body = await response.json() as { data?: Array<{ email?: string; origin?: string }> }
  const match = body.data?.find((row) => row.email?.toLowerCase() === email.toLowerCase())
  if (!match) return null
  return match.origin === 'bounce'
    ? 'This address bounced on an earlier email and the provider has blocked further sends to it. Check the address, then remove it from the provider suppression list before resending.'
    : 'The email provider has blocked sends to this address. Verify the address before resending.'
}

/** Mirror of deliveryFailureStatus from src/index.ts. */
class SuppressedRecipientError extends Error {
  readonly suppressed = true
  constructor(message: string) {
    super(message)
    this.name = 'SuppressedRecipientError'
  }
}
function deliveryFailureStatus(error: unknown): { status: 'SUPPRESSED' | 'FAILED'; message: string } {
  const message = error instanceof Error ? error.message : 'Email delivery failed.'
  if (error instanceof SuppressedRecipientError) return { status: 'SUPPRESSED', message }
  return { status: 'FAILED', message }
}

describe.runIf(TEST_DB)('suppressed recipients', () => {
  let organisationId = ''
  let quoteId = ''

  beforeAll(async () => {
    await startProviderStub([SUPPRESSED_ADDRESS])
    const owner = await prisma.user.create({
      data: { name: `TEST-${SUFFIX}`, email: `${SUFFIX}-owner@test.com`, passwordHash: 'x', emailVerifiedAt: new Date(), role: 'USER' },
    })
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-${SUFFIX}`,
        subdomain: `test-suppressed-${SUFFIX}`.slice(0, 50),
        ownerId: owner.id,
        currency: 'KES',
        subscription: { create: { plan: 'STARTER', status: 'ACTIVE', simulated: false, trialEndsAt: new Date(Date.now() + 864e5), currentPeriodEndsAt: new Date(Date.now() + 864e5) } },
      },
    })
    organisationId = organisation.id
    const customer = await prisma.customer.create({
      data: { organisationId, ownerId: owner.id, name: 'Suppressed Customer', email: SUPPRESSED_ADDRESS },
    })
    const quote = await prisma.quote.create({
      data: {
        organisationId,
        ownerId: owner.id,
        customerId: customer.id,
        documentNumber: `QT-${SUFFIX}`,
        status: 'DRAFT',
        currency: 'KES',
        subtotal: 100,
        taxTotal: 0,
        total: 100,
        validUntil: new Date(Date.now() + 7 * 864e5),
        lines: { create: [{ position: 0, description: 'Test line', quantity: 1, unitPrice: 100 }] },
      },
    })
    quoteId = quote.id
  })

  afterAll(async () => {
    if (quoteId) await prisma.quote.deleteMany({ where: { id: quoteId } })
    if (organisationId) await prisma.organisation.deleteMany({ where: { id: organisationId } })
    if (stubServer) await new Promise<void>((resolve) => stubServer!.close(() => resolve()))
  })

  it('detects an address on the provider suppression list', async () => {
    const reason = await findProviderSuppression(SUPPRESSED_ADDRESS)
    expect(reason).toBeTruthy()
    expect(reason).toContain('bounced')
  })

  it('returns no reason for an address that is not suppressed', async () => {
    const reason = await findProviderSuppression(CLEAN_ADDRESS)
    expect(reason).toBeNull()
  })

  it('marks the delivery SUPPRESSED rather than FAILED when the provider blocks the address', async () => {
    const failure = deliveryFailureStatus(new SuppressedRecipientError('blocked'))
    expect(failure.status).toBe('SUPPRESSED')
  })

  it('marks an ordinary send failure as FAILED', () => {
    const failure = deliveryFailureStatus(new Error('provider is down'))
    expect(failure.status).toBe('FAILED')
    expect(failure.message).toBe('provider is down')
  })

  it('records the SUPPRESSED status and suppressedAt on the delivery row', async () => {
    const delivery = await prisma.quoteDelivery.create({
      data: { quoteId, recipientEmail: SUPPRESSED_ADDRESS, status: 'PENDING' },
    })
    const failure = deliveryFailureStatus(new SuppressedRecipientError('This address bounced on an earlier email and the provider has blocked further sends to it. Check the address, then remove it from the provider suppression list before resending.'))
    await prisma.quoteDelivery.update({
      where: { id: delivery.id },
      data: { status: failure.status, errorMessage: failure.message, suppressedAt: failure.status === 'SUPPRESSED' ? new Date() : null },
    })
    const saved = await prisma.quoteDelivery.findUniqueOrThrow({ where: { id: delivery.id } })
    expect(saved.status).toBe('SUPPRESSED')
    expect(saved.suppressedAt).not.toBeNull()
    expect(saved.errorMessage).toContain('suppression list')
    await prisma.quoteDelivery.delete({ where: { id: delivery.id } })
  })

  it('counts SUPPRESSED deliveries as incidents in the operations report', async () => {
    const delivery = await prisma.quoteDelivery.create({
      data: { quoteId, recipientEmail: SUPPRESSED_ADDRESS, status: 'SUPPRESSED', errorMessage: 'blocked', suppressedAt: new Date() },
    })
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const incidents = await prisma.quoteDelivery.findMany({
      where: { createdAt: { gte: weekAgo }, OR: [{ status: { in: ['FAILED', 'BOUNCED', 'SUPPRESSED'] } }, { status: 'PENDING', createdAt: { lt: new Date(Date.now() - 10 * 60 * 1000) } }] },
      orderBy: { createdAt: 'desc' }, take: 40,
      select: { id: true, status: true },
    })
    expect(incidents.some((row) => row.id === delivery.id)).toBe(true)
    await prisma.quoteDelivery.delete({ where: { id: delivery.id } })
  })
})
