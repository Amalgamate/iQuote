import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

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

describe('Superadmin mark-paid', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let adminCookie!: string
  let organisationId!: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        name: 'Mark Paid Test User',
        email: `test-mark-paid-user-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)

    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-MarkPaid-${testId}`,
        ownerId: user.id,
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
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })

    const admin = await prisma.user.create({
      data: {
        name: 'Mark Paid Test Admin',
        email: `test-mark-paid-admin-${testId}@example.test`,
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
    await prisma.billingPayment.deleteMany({ where: { organisationId } })
    await prisma.superadminAuditEvent.deleteMany({ where: { targetId: organisationId } })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it('records a manual payment and activates the subscription', async () => {
    const res = await request(app)
      .post(`/api/superadmin/workspaces/${organisationId}/mark-paid`)
      .set('Cookie', adminCookie)
      .send({ plan: 'GROWTH', reason: 'KES 1,500 received by bank transfer', extendFrom: 'LATEST', reopen: false })
      .expect(200)

    expect(res.body.subscription.status).toBe('ACTIVE')
    expect(res.body.subscription.plan).toBe('GROWTH')
    expect(res.body.payment.amount).toBeGreaterThanOrEqual(0)
    expect(res.body.workspaceStatus).toBe('ACTIVE')

    const sub = await prisma.subscription.findUnique({ where: { organisationId } })
    expect(sub?.status).toBe('ACTIVE')
    expect(sub?.simulated).toBe(false)
    expect(sub?.currentPeriodEndsAt).toBeInstanceOf(Date)
  })

  it('rejects a missing reason', async () => {
    const res = await request(app)
      .post(`/api/superadmin/workspaces/${organisationId}/mark-paid`)
      .set('Cookie', adminCookie)
      .send({ plan: 'GROWTH', reason: '', extendFrom: 'LATEST', reopen: false })
      .expect(400)

    expect(res.body.message).toMatch(/reason/i)
  })

  it('rejects an invalid plan', async () => {
    const res = await request(app)
      .post(`/api/superadmin/workspaces/${organisationId}/mark-paid`)
      .set('Cookie', adminCookie)
      .send({ plan: 'ENTERPRISE', reason: 'Test payment reason here', extendFrom: 'LATEST', reopen: false })
      .expect(400)

    expect(res.body.message).toMatch(/valid/i)
  })
})
