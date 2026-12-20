import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import { publicScopeCatalogue } from '../src/scope-marketing.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

type Tenant = { userId: string; organisationId: string; cookie: string }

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

describe('Marketplace profile registration', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let buyer!: Tenant
  let supplier!: Tenant
  let otherTenant!: Tenant
  let adminCookie!: string
  let supplierProfileId!: string

  const createTenant = async (label: string): Promise<Tenant> => {
    const email = `test-marketplace-${label}-${testId}@example.test`
    const user = await prisma.user.create({
      data: {
        name: `Test Marketplace ${label}`,
        email,
        passwordHash: 'unused-marketplace-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-Marketplace-${label}-${testId}`,
        ownerId: user.id,
        currency: 'KES',
        subscription: {
          create: {
            plan: 'STARTER',
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    return { userId: user.id, organisationId: organisation.id, cookie: await createSessionCookie(user.id) }
  }

  // Supplier categories are validated against the active industry packs, so the
  // fixture takes real pack names from the database instead of invented slugs.
  let supplierCategoryNames: string[] = []

  beforeAll(async () => {
    buyer = await createTenant('Buyer')
    supplier = await createTenant('Supplier')
    otherTenant = await createTenant('Other')

    const packs = await prisma.industryPack.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' }, select: { slug: true, name: true } })
    supplierCategoryNames = publicScopeCatalogue(packs)
      .filter((scope) => scope.audience === 'supplier')
      .map((scope) => scope.name)
      .slice(0, 2)
    if (supplierCategoryNames.length < 2) throw new Error('This database has fewer than two active supplier industry packs.')

    const admin = await prisma.user.create({
      data: {
        name: 'Marketplace Test Admin',
        email: `test-marketplace-admin-${testId}@example.test`,
        passwordHash: 'unused-marketplace-test-hash',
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
    if (supplierProfileId) {
      await prisma.superadminAuditEvent.deleteMany({ where: { targetId: supplierProfileId, targetType: 'MARKETPLACE_PROFILE' } })
    }
    if (organisationIds.length) {
      await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    }
    if (userIds.length) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
    await prisma.$disconnect()
  })

  const profileBody = (role: 'BUYER' | 'SUPPLIER' | 'BOTH') => ({
    role,
    displayName: `TEST-${role} Marketplace`,
    description: 'Marketplace profile integration test',
    serviceCategories: supplierCategoryNames,
    coverageAreas: ['Nairobi'],
    contactEmail: 'marketplace@example.test',
    contactPhone: '+254700000000',
    website: 'https://example.test',
  })

  it('returns null when the organisation has no marketplace profile', async () => {
    const response = await request(app)
      .get('/api/marketplace/profile')
      .set('Cookie', buyer.cookie)
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(200)
    expect(response.body.profile).toBeNull()
  })

  it('creates a BUYER profile as VERIFIED', async () => {
    const response = await request(app)
      .post('/api/marketplace/profile')
      .set('Cookie', buyer.cookie)
      .set('Origin', 'http://localhost:5173')
      .send(profileBody('BUYER'))

    expect(response.status).toBe(201)
    expect(response.body.profile.role).toBe('BUYER')
    expect(response.body.profile.verificationStatus).toBe('VERIFIED')
    expect(response.body.profile.organisationId).toBe(buyer.organisationId)
  })

  it('creates a SUPPLIER profile as UNVERIFIED', async () => {
    const response = await request(app)
      .post('/api/marketplace/profile')
      .set('Cookie', supplier.cookie)
      .set('Origin', 'http://localhost:5173')
      .send(profileBody('SUPPLIER'))

    expect(response.status).toBe(201)
    expect(response.body.profile.verificationStatus).toBe('UNVERIFIED')
    supplierProfileId = response.body.profile.id
  })

  it('keeps marketplace profile reads and updates within the active organisation', async () => {
    const read = await request(app)
      .get('/api/marketplace/profile')
      .set('Cookie', otherTenant.cookie)
      .set('Origin', 'http://localhost:5173')
    expect(read.status).toBe(200)
    expect(read.body.profile).toBeNull()

    const update = await request(app)
      .put('/api/marketplace/profile')
      .set('Cookie', otherTenant.cookie)
      .set('Origin', 'http://localhost:5173')
      .send(profileBody('BOTH'))
    expect(update.status).toBe(404)

    const supplierRead = await request(app)
      .get('/api/marketplace/profile')
      .set('Cookie', supplier.cookie)
      .set('Origin', 'http://localhost:5173')
    expect(supplierRead.body.profile.id).toBe(supplierProfileId)
  })

  it('superadmin verification records the admin and enrolls the profile in the pilot cohort', async () => {
    const response = await request(app)
      .post(`/api/superadmin/marketplace/profiles/${supplierProfileId}/verify`)
      .set('Cookie', adminCookie)
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(200)
    expect(response.body.profile.verificationStatus).toBe('VERIFIED')
    expect(response.body.profile.verifiedAt).toBeTruthy()
    expect(response.body.profile.verifiedBy).toBe(`test-marketplace-admin-${testId}@example.test`)
    expect(response.body.profile.pilotCohort).toBe(true)
  })

  it('does not allow profile updates to alter admin-controlled verification status', async () => {
    const response = await request(app)
      .put('/api/marketplace/profile')
      .set('Cookie', supplier.cookie)
      .set('Origin', 'http://localhost:5173')
      .send({ ...profileBody('SUPPLIER'), verificationStatus: 'REJECTED' })

    expect(response.status).toBe(200)
    expect(response.body.profile.verificationStatus).toBe('VERIFIED')
    expect(response.body.profile.pilotCohort).toBe(true)
  })

  it('returns a booklist enquiry QR for a verified supplier', async () => {
    const response = await request(app)
      .get('/api/marketplace/profile/booklist-enquiry-qr')
      .set('Cookie', supplier.cookie)
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(200)
    expect(new URL(response.body.formUrl).pathname).toMatch(/^\/api\/s\/[A-Za-z0-9_-]{8}$/)
    expect(response.body.svg).toContain('<svg')
    expect(response.body.displayName).toBeTruthy()

    const repeated = await request(app)
      .get('/api/marketplace/profile/booklist-enquiry-qr')
      .set('Cookie', supplier.cookie)
      .set('Origin', 'http://localhost:5173')
    expect(repeated.body.formUrl).toBe(response.body.formUrl)

    const redirect = await request(app).get(new URL(response.body.formUrl).pathname)
    expect(redirect.status).toBe(302)
    expect(redirect.headers.location).toContain(`/suppliers/${encodeURIComponent(supplier.organisationId)}/request?utm_source=shop-qr`)
  })

  it('returns a short catalogue QR link that redirects to the verified supplier page', async () => {
    const response = await request(app)
      .get('/api/marketplace/profile/catalogue-qr')
      .set('Cookie', supplier.cookie)
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(200)
    expect(new URL(response.body.catalogueUrl).pathname).toMatch(/^\/api\/s\/[A-Za-z0-9_-]{8}$/)
    expect(response.body.svg).toContain('<svg')

    const redirect = await request(app).get(new URL(response.body.catalogueUrl).pathname)
    expect(redirect.status).toBe(302)
    expect(redirect.headers.location).toContain(`/suppliers/${encodeURIComponent(supplier.organisationId)}?utm_source=shop-qr`)
  })

  it('does not redirect unknown or malformed short-link codes', async () => {
    expect((await request(app).get('/api/s/unknown1')).status).toBe(404)
    expect((await request(app).get('/api/s/short')).status).toBe(404)
  })

  it('rejects a booklist enquiry QR before the supplier profile is verified', async () => {
    // Create a fresh supplier profile and leave it unverified.
    const fresh = await createTenant('UnverifiedSupplier')
    await request(app)
      .post('/api/marketplace/profile')
      .set('Cookie', fresh.cookie)
      .set('Origin', 'http://localhost:5173')
      .send(profileBody('SUPPLIER'))

    const response = await request(app)
      .get('/api/marketplace/profile/booklist-enquiry-qr')
      .set('Cookie', fresh.cookie)
      .set('Origin', 'http://localhost:5173')

    expect(response.status).toBe(409)
    expect(response.body.message).toMatch(/verified/i)

    // Clean up this extra tenant
    await prisma.session.deleteMany({ where: { userId: fresh.userId } })
    await prisma.organisation.delete({ where: { id: fresh.organisationId } })
    await prisma.user.delete({ where: { id: fresh.userId } })
  })
})
