import { randomBytes, randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

describe('Public marketplace endpoints', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  const enquiryReferences: string[] = []

  let verifiedOrgId: string
  let unverifiedOrgId: string

  async function createOrgWithProfile(
    label: string,
    role: 'SUPPLIER' | 'BOTH' | 'BUYER',
    verificationStatus: 'VERIFIED' | 'UNVERIFIED',
    serviceCategories: string[] = ['printing'],
    coverageAreas: string[] = ['Nairobi'],
  ) {
    const email = `test-mpe-${label}-${testId}@example.test`
    const user = await prisma.user.create({
      data: {
        name: `Test MPE ${label}`,
        email,
        passwordHash: 'unused-mpe-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-MPE-${label}-${testId}`,
        ownerId: user.id,
        currency: 'KES',
        country: 'Kenya',
        businessType: 'COMPANY',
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

    await prisma.marketplaceProfile.create({
      data: {
        organisationId: organisation.id,
        role,
        verificationStatus,
        displayName: `${label} Display`,
        description: `${label} description`,
        serviceCategories,
        coverageAreas,
        contactEmail: `${label}@example.test`,
        contactPhone: '+254700000001',
        website: 'https://example.test',
        verifiedAt: verificationStatus === 'VERIFIED' ? new Date() : null,
      },
    })

    return { userId: user.id, organisationId: organisation.id }
  }

  beforeAll(async () => {
    const verified = await createOrgWithProfile('Verified', 'SUPPLIER', 'VERIFIED', ['printing', 'branding'], ['Nairobi', 'Mombasa'])
    verifiedOrgId = verified.organisationId

    const unverified = await createOrgWithProfile('Unverified', 'SUPPLIER', 'UNVERIFIED')
    unverifiedOrgId = unverified.organisationId
  })

  afterAll(async () => {
    if (enquiryReferences.length) {
      await prisma.bookshopEnquiry.deleteMany({ where: { reference: { in: enquiryReferences } } })
    }
    // Also clean up any phone-based rate-limit test enquiries
    await prisma.bookshopEnquiry.deleteMany({ where: { bookshopOrgId: verifiedOrgId } })
    if (organisationIds.length) {
      await prisma.marketplaceProfile.deleteMany({ where: { organisationId: { in: organisationIds } } })
      await prisma.notification.deleteMany({ where: { organisationId: { in: organisationIds } } })
      await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    }
    if (userIds.length) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
    await prisma.$disconnect()
  })

  // ---- GET /api/public/marketplace/suppliers ----

  describe('GET /api/public/marketplace/suppliers', () => {
    it('returns empty array when no verified profiles exist for an impossible category', async () => {
      const response = await request(app)
        .get('/api/public/marketplace/suppliers')
        .query({ category: `nonexistent-category-${testId}` })

      expect(response.status).toBe(200)
      expect(response.body).toHaveProperty('suppliers')
      expect(Array.isArray(response.body.suppliers)).toBe(true)
      expect(response.body.suppliers).toHaveLength(0)
      expect(response.body).toHaveProperty('total')
      expect(response.body).toHaveProperty('page')
      expect(response.body).toHaveProperty('pages')
    })

    it('returns profile when VERIFIED SUPPLIER exists', async () => {
      const response = await request(app)
        .get('/api/public/marketplace/suppliers')

      expect(response.status).toBe(200)
      const suppliers = response.body.suppliers as Array<Record<string, unknown>>
      const found = suppliers.find((s) => s.orgId === verifiedOrgId)
      expect(found).toBeTruthy()
    })

    it('filters by category query param', async () => {
      const response = await request(app)
        .get('/api/public/marketplace/suppliers')
        .query({ category: 'branding' })

      expect(response.status).toBe(200)
      const suppliers = response.body.suppliers as Array<Record<string, unknown>>
      const found = suppliers.find((s) => s.orgId === verifiedOrgId)
      expect(found).toBeTruthy()

      const notFound = suppliers.find((s) => s.orgId === unverifiedOrgId)
      expect(notFound).toBeUndefined()
    })

    it('does not include contactEmail or contactPhone in response', async () => {
      const response = await request(app)
        .get('/api/public/marketplace/suppliers')

      expect(response.status).toBe(200)
      const suppliers = response.body.suppliers as Array<Record<string, unknown>>
      for (const supplier of suppliers) {
        expect(supplier).not.toHaveProperty('contactEmail')
        expect(supplier).not.toHaveProperty('contactPhone')
      }
    })

    it('does not return unverified profiles', async () => {
      const response = await request(app)
        .get('/api/public/marketplace/suppliers')

      expect(response.status).toBe(200)
      const suppliers = response.body.suppliers as Array<Record<string, unknown>>
      const unverifiedFound = suppliers.find((s) => s.orgId === unverifiedOrgId)
      expect(unverifiedFound).toBeUndefined()
    })
  })

  // ---- GET /api/public/marketplace/suppliers/:orgId ----

  describe('GET /api/public/marketplace/suppliers/:orgId', () => {
    it('returns 404 for unknown orgId', async () => {
      const response = await request(app)
        .get(`/api/public/marketplace/suppliers/nonexistent-org-${testId}`)

      expect(response.status).toBe(404)
    })

    it('returns 404 for unverified profile', async () => {
      const response = await request(app)
        .get(`/api/public/marketplace/suppliers/${unverifiedOrgId}`)

      expect(response.status).toBe(404)
    })

    it('returns profile + serviceItems for verified supplier', async () => {
      // Create a service item for the verified org
      await prisma.serviceItem.create({
        data: {
          organisationId: verifiedOrgId,
          name: `Test Book ${testId}`,
          category: 'textbooks',
          unit: 'book',
          defaultPrice: 500,
          active: true,
          marketplaceListed: true,
          costPrice: 350,
          gradeLevel: 'Grade 5',
          publisher: 'Test Publisher',
        },
      })

      const response = await request(app)
        .get(`/api/public/marketplace/suppliers/${verifiedOrgId}`)

      expect(response.status).toBe(200)
      expect(response.body.orgId).toBe(verifiedOrgId)
      expect(response.body).toHaveProperty('items')
      expect(Array.isArray(response.body.items)).toBe(true)
      const item = (response.body.items as Array<Record<string, unknown>>).find(
        (i) => i.name === `Test Book ${testId}`,
      )
      expect(item).toBeTruthy()
    })

    it('does not expose service items until the supplier publishes them', async () => {
      await prisma.serviceItem.create({
        data: {
          organisationId: verifiedOrgId,
          name: `Private Test Book ${testId}`,
          category: 'textbooks',
          unit: 'book',
          defaultPrice: 500,
          active: true,
        },
      })

      const response = await request(app)
        .get(`/api/public/marketplace/suppliers/${verifiedOrgId}`)

      expect(response.status).toBe(200)
      expect(response.body.items).not.toContainEqual(expect.objectContaining({ name: `Private Test Book ${testId}` }))
    })

    it('serviceItems do not include costPrice', async () => {
      const response = await request(app)
        .get(`/api/public/marketplace/suppliers/${verifiedOrgId}`)

      expect(response.status).toBe(200)
      const items = response.body.items as Array<Record<string, unknown>>
      for (const item of items) {
        expect(item).not.toHaveProperty('costPrice')
      }
    })

    it('does not include contactEmail or contactPhone in profile response', async () => {
      const response = await request(app)
        .get(`/api/public/marketplace/suppliers/${verifiedOrgId}`)

      expect(response.status).toBe(200)
      expect(response.body).not.toHaveProperty('contactEmail')
      expect(response.body).not.toHaveProperty('contactPhone')
    })
  })

  // ---- POST /api/public/bookshop-enquiry ----

  describe('POST /api/public/bookshop-enquiry', () => {
    const validBody = () => ({
      parentName: `Test Parent ${testId}`,
      phone: `+254700${randomBytes(3).toString('hex').slice(0, 6)}`,
      schoolName: 'Test School',
      grade: 'Grade 3',
      location: 'Nairobi',
      bookshopOrgId: '', // filled per test
    })

    it('returns 400 for missing required fields', async () => {
      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send({})

      expect(response.status).toBe(400)
    })

    it('returns 400 when individual required field is missing', async () => {
      const body = validBody()
      body.bookshopOrgId = verifiedOrgId
      const { parentName: _removed, ...incomplete } = body
      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send(incomplete)

      expect(response.status).toBe(400)
    })

    it('returns 201 without schoolName or grade (shortened form)', async () => {
      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send({
          parentName: `Quick Parent ${testId}`,
          phone: `+254711${randomBytes(3).toString('hex').slice(0, 6)}`,
          location: 'Westlands, Nairobi',
          bookshopOrgId: verifiedOrgId,
          instructions: '1. Kiswahili Dadisi Gredi 4 — 1 copy\n2. Oxford Primary Maths 4 — 2 copies',
        })

      expect(response.status).toBe(201)
      expect(response.body.reference).toMatch(/^BQ-\d{8}-[A-Z0-9]{4}$/)
      enquiryReferences.push(response.body.reference)
    })

    it('still returns 400 when location is missing', async () => {
      const body = { ...validBody(), bookshopOrgId: verifiedOrgId }
      const { location: _removed, ...incomplete } = body
      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send(incomplete)

      expect(response.status).toBe(400)
    })

    it('returns 404 for non-existent bookshopOrgId', async () => {
      const body = { ...validBody(), bookshopOrgId: `nonexistent-${testId}` }
      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send(body)

      expect(response.status).toBe(404)
    })

    it('returns 201 with reference matching BQ-YYYYMMDD-[A-Z0-9]{4} on success', async () => {
      const body = { ...validBody(), bookshopOrgId: verifiedOrgId }
      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send(body)

      expect(response.status).toBe(201)
      expect(response.body).toHaveProperty('reference')
      expect(response.body.reference).toMatch(/^BQ-\d{8}-[A-Z0-9]{4}$/)
      expect(response.body).toHaveProperty('message')
      enquiryReferences.push(response.body.reference)
    })

    it('returns 429 when >10 enquiries from same phone in 24h', async () => {
      const phone = `+2547rate${randomBytes(2).toString('hex')}`
      // Seed 10 existing records for this phone
      const seedRefs: string[] = []
      for (let i = 0; i < 10; i++) {
        const ref = `BQ-SEED-${randomBytes(4).toString('hex').toUpperCase()}`
        seedRefs.push(ref)
        await prisma.bookshopEnquiry.create({
          data: {
            bookshopOrgId: verifiedOrgId,
            reference: ref,
            parentName: 'Seed Parent',
            phone,
            schoolName: 'Seed School',
            grade: 'Grade 1',
            location: 'Nairobi',
          },
        })
      }

      const body = {
        parentName: 'Rate Limit Test',
        phone,
        schoolName: 'Rate School',
        grade: 'Grade 2',
        location: 'Nairobi',
        bookshopOrgId: verifiedOrgId,
      }

      const response = await request(app)
        .post('/api/public/bookshop-enquiry')
        .send(body)

      expect(response.status).toBe(429)

      // Clean up seed records
      await prisma.bookshopEnquiry.deleteMany({ where: { reference: { in: seedRefs } } })
    })
  })
})
