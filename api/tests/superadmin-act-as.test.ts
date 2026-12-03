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

describe('Superadmin act-as-business', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let adminCookie!: string
  let plainUserCookie!: string
  let adminId!: string
  let organisationId!: string

  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: {
        name: 'Act As Test Owner',
        email: `test-act-as-owner-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(owner.id)

    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-ActAs-${testId}`,
        ownerId: owner.id,
        currency: 'KES',
        subscription: {
          create: {
            plan: 'GROWTH',
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationId = organisation.id
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: owner.id }, data: { activeOrganisationId: organisation.id } })
    plainUserCookie = await createSessionCookie(owner.id)

    const admin = await prisma.user.create({
      data: {
        name: 'Act As Test Admin',
        email: `test-act-as-admin-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'SUPERADMIN',
        mfaEnabled: true,
        mfaEnabledAt: new Date(Date.now() - 60_000),
      },
    })
    adminId = admin.id
    userIds.push(admin.id)
    adminCookie = await createSessionCookie(admin.id, new Date())
  })

  afterAll(async () => {
    await prisma.billingPayment.deleteMany({ where: { organisationId } })
    await prisma.superadminAuditEvent.deleteMany({ where: { OR: [{ targetId: organisationId }, { actorId: adminId }] } })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it('starts with no acting workspace', async () => {
    const res = await request(app).get('/api/superadmin/act-as').set('Cookie', adminCookie).expect(200)
    expect(res.body.organisation).toBeNull()
  })

  it('rejects a non-superadmin', async () => {
    await request(app)
      .post('/api/superadmin/act-as')
      .set('Cookie', plainUserCookie)
      .send({ organisationId })
      .expect(403)
  })

  it('rejects an unknown workspace', async () => {
    const res = await request(app)
      .post('/api/superadmin/act-as')
      .set('Cookie', adminCookie)
      .send({ organisationId: 'does-not-exist' })
      .expect(404)
    expect(res.body.message).toMatch(/not found/i)
  })

  it('opens a workspace and reports it from /api/auth/me', async () => {
    await request(app)
      .post('/api/superadmin/act-as')
      .set('Cookie', adminCookie)
      .send({ organisationId, reason: 'Customer reports quotes not sending' })
      .expect(200)

    const stored = await prisma.user.findUnique({ where: { id: adminId }, select: { activeOrganisationId: true } })
    expect(stored?.activeOrganisationId).toBe(organisationId)

    const me = await request(app).get('/api/auth/me').set('Cookie', adminCookie).expect(200)
    expect(me.body.user.role).toBe('SUPERADMIN')
    expect(me.body.user.teamRole).toBe('OWNER')
    expect(me.body.actingOrganisation.id).toBe(organisationId)

    const audit = await prisma.superadminAuditEvent.findFirst({
      where: { actorId: adminId, action: 'WORKSPACE_ACT_AS_STARTED', targetId: organisationId },
    })
    expect(audit).not.toBeNull()

    // The workspace endpoints must now resolve to the target business.
    const business = await request(app).get('/api/business/me').set('Cookie', adminCookie).expect(200)
    expect(business.body.organisation.id).toBe(organisationId)
  })

  it('returns to the platform dashboard', async () => {
    await request(app).delete('/api/superadmin/act-as').set('Cookie', adminCookie).expect(200)

    const stored = await prisma.user.findUnique({ where: { id: adminId }, select: { activeOrganisationId: true } })
    expect(stored?.activeOrganisationId).toBeNull()

    const me = await request(app).get('/api/auth/me').set('Cookie', adminCookie).expect(200)
    expect(me.body.actingOrganisation).toBeUndefined()

    const audit = await prisma.superadminAuditEvent.findFirst({
      where: { actorId: adminId, action: 'WORKSPACE_ACT_AS_ENDED' },
    })
    expect(audit).not.toBeNull()
  })

  it('does not treat an owned business as an act-as session', async () => {
    // A superadmin may legitimately own a business. That must not silently drop them into it.
    await prisma.organisation.update({ where: { id: organisationId }, data: { ownerId: adminId } })
    try {
      const me = await request(app).get('/api/auth/me').set('Cookie', adminCookie).expect(200)
      expect(me.body.actingOrganisation).toBeUndefined()
      expect(me.body.user.role).toBe('SUPERADMIN')

      const status = await request(app).get('/api/superadmin/act-as').set('Cookie', adminCookie).expect(200)
      expect(status.body.organisation).toBeNull()
    } finally {
      const owner = await prisma.user.findFirst({ where: { email: `test-act-as-owner-${testId}@example.test` }, select: { id: true } })
      await prisma.organisation.update({ where: { id: organisationId }, data: { ownerId: owner!.id } })
    }
  })
})
