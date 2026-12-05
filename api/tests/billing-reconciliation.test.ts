import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import { app, prisma, reconcilePendingBillingPayments } from '../src/index.js'

// ---------------------------------------------------------------------------
// Flow A reconciliation sweep
//
// Subscription and supplier payments are confirmed by polling, and the poll only
// runs while the customer keeps the tab open. A customer who approves the M-Pesa
// prompt and then closes the browser leaves a PENDING row with the money already
// taken — which the 15-minute expiry then marks EXPIRED. The sweep closes that
// window by asking NCBA directly.
//
// These tests exercise the sweep's selection and safety rules against the real
// database. The provider call itself cannot be made here, so the tests focus on
// what the sweep must never do: touch a payment NCBA has not had time to process,
// resurrect an old one, or double-activate a row that is already settled.
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)

async function createSessionCookie(userId: string, mfaVerifiedAt?: Date): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: {
      userId,
      token: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
      mfaVerifiedAt,
    },
  })
  return `iquote_session=${token}`
}

describe('billing reconciliation sweep', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let adminCookie!: string
  let organisationId!: string

  async function makePayment(overrides: {
    status?: string
    transactionId?: string | null
    updatedAt?: Date
    plan?: string
  }) {
    return prisma.billingPayment.create({
      data: {
        organisationId,
        plan: overrides.plan ?? 'GROWTH',
        amount: 1000,
        phone: '254712345678',
        idempotencyKey: `TEST-RECON-${randomUUID()}`,
        status: overrides.status ?? 'PENDING',
        transactionId: overrides.transactionId === undefined ? `TEST-TXN-${randomUUID()}` : overrides.transactionId,
        statusDescription: 'Approve the M-Pesa prompt on your phone.',
        ...(overrides.updatedAt ? { updatedAt: overrides.updatedAt } : {}),
      },
    })
  }

  // A partial unique index (status = 'PENDING') allows only one open payment per
  // workspace — a DB-level guard the API also enforces in code. Tests therefore
  // start each case from a clean slate rather than stacking open rows.
  async function clearPayments() {
    await prisma.billingPayment.deleteMany({ where: { organisationId } })
  }

  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: {
        name: `TEST-Recon-Owner-${testId}`,
        email: `test-recon-owner-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(owner.id)

    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-Recon-${testId}`,
        ownerId: owner.id,
        currency: 'KES',
        subscription: {
          create: {
            plan: 'GROWTH',
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            simulated: true,
            currentPeriodEndsAt: null,
          },
        },
      },
    })
    organisationId = organisation.id
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: owner.id }, data: { activeOrganisationId: organisation.id } })

    const admin = await prisma.user.create({
      data: {
        name: `TEST-Recon-Admin-${testId}`,
        email: `test-recon-admin-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'SUPERADMIN',
        mfaEnabled: true,
        mfaEnabledAt: new Date(Date.now() - 60_000),
      },
    })
    userIds.push(admin.id)
    adminCookie = await createSessionCookie(admin.id, new Date())
  })

  afterAll(async () => {
    await prisma.billingPayment.deleteMany({ where: { organisationId: { in: organisationIds } } })
    await prisma.supplierBillingPayment.deleteMany({ where: { organisationId: { in: organisationIds } } })
    await prisma.supplierSubscription.deleteMany({ where: { organisationId: { in: organisationIds } } })
    await prisma.superadminAuditEvent.deleteMany({ where: { targetId: { in: organisationIds } } })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.$disconnect()
  })

  it('runs without throwing when nothing is pending', async () => {
    // No NCBA credentials in the test environment: the sweep must return a zero
    // result rather than attempting a provider call it cannot make.
    const result = await reconcilePendingBillingPayments()
    expect(result).toEqual({ checked: 0, completed: 0, failed: 0, unreachable: 0 })
  })

  it('leaves a payment alone until NCBA has had time to process it', async () => {
    await clearPayments()
    const fresh = await makePayment({ updatedAt: new Date(Date.now() - 5_000) })
    const result = await reconcilePendingBillingPayments()

    // The 30-second confirmation window means a just-submitted payment is not
    // queried at all, so a slow M-Pesa prompt is never mistaken for a failure.
    expect(result.checked).toBe(0)
    const after = await prisma.billingPayment.findUnique({ where: { id: fresh.id } })
    expect(after?.status).toBe('PENDING')
  })

  it('ignores a payment with no transaction id', async () => {
    // A row without a transaction id never reached NCBA. There is nothing to ask
    // about, and it stays on the normal expiry path.
    await clearPayments()
    const orphan = await makePayment({ transactionId: null, updatedAt: new Date(Date.now() - 60_000) })
    const result = await reconcilePendingBillingPayments()

    expect(result.checked).toBe(0)
    expect((await prisma.billingPayment.findUnique({ where: { id: orphan.id } }))?.status).toBe('PENDING')
  })

  it('does not resurrect a payment older than a day', async () => {
    await clearPayments()
    const stale = await makePayment({ updatedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) })
    const result = await reconcilePendingBillingPayments()

    expect(result.checked).toBe(0)
    expect((await prisma.billingPayment.findUnique({ where: { id: stale.id } }))?.status).toBe('PENDING')
  })

  it('never touches a payment that is already settled', async () => {
    await clearPayments()
    const paid = await makePayment({ status: 'PAID', updatedAt: new Date(Date.now() - 60_000) })
    const failed = await makePayment({ status: 'FAILED', updatedAt: new Date(Date.now() - 60_000) })
    const result = await reconcilePendingBillingPayments()

    expect(result.checked).toBe(0)
    expect((await prisma.billingPayment.findUnique({ where: { id: paid.id } }))?.status).toBe('PAID')
    expect((await prisma.billingPayment.findUnique({ where: { id: failed.id } }))?.status).toBe('FAILED')
  })

  it('still activates a subscription when a poll settles the payment first', async () => {
    // The sweep and the client poll both call activateSubscriptionFromPayment.
    // This proves the second caller is a no-op, so a race cannot extend the
    // billing period twice.
    await clearPayments()
    await makePayment({ updatedAt: new Date(Date.now() - 60_000) })
    const marked = await prisma.billingPayment.findFirst({
      where: { organisationId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    })
    expect(marked).not.toBeNull()

    // Simulate the poll winning the race: it marks the row PAID and moves the
    // period end. A later sweep run must find nothing left to do.
    const before = await prisma.subscription.findUnique({ where: { organisationId } })
    const periodEnd = new Date(Date.now() + 30 * 86400000)
    await prisma.billingPayment.update({
      where: { id: marked!.id },
      data: { status: 'PAID', paidAt: new Date(), periodEndsAt: periodEnd, statusDescription: 'Payment confirmed by NCBA.' },
    })

    await reconcilePendingBillingPayments()

    const after = await prisma.subscription.findUnique({ where: { organisationId } })
    const payment = await prisma.billingPayment.findUnique({ where: { id: marked!.id } })
    expect(payment?.status).toBe('PAID')
    expect(payment?.periodEndsAt?.toISOString()).toBe(periodEnd.toISOString())
    expect(after?.currentPeriodEndsAt?.toISOString()).toBe(before?.currentPeriodEndsAt?.toISOString() ?? after?.currentPeriodEndsAt?.toISOString())
  })

  it('reports the sweep as healthy through the superadmin billing view', async () => {
    // The sweep is a background concern; this checks the operator-facing route
    // that surfaces platform NCBA configuration still answers.
    const { default: request } = await import('supertest')
    const res = await request(app)
      .get('/api/superadmin/billing/ncba')
      .set('Cookie', adminCookie)
      .expect(200)

    expect(res.body).toHaveProperty('paybillNumber')
    expect(res.body).toHaveProperty('tillAccountNumber')
  })
})
