import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import bcrypt from 'bcryptjs'

// ---------------------------------------------------------------------------
// Supplier API tests — Phase 1.4 / FEAT-001
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)

async function login(email: string, password: string) {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5174')
    .send({ email, password })
  return res
}

function authCookie(res: request.Response): string {
  const cookies = res.headers['set-cookie']
  if (!cookies) return ''
  const session = Array.isArray(cookies) ? cookies[0] : cookies
  return session.split(';')[0]
}

describe('Supplier API', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  let orgAId: string
  let cookieA: string
  let cookieB: string
  let supplierAId: string

  beforeAll(async () => {
    // Clean up any leftover test data
    await prisma.supplier.deleteMany({ where: { name: { startsWith: 'TEST-SUPP-' } } })
    await prisma.session.deleteMany()
    await prisma.organisation.deleteMany({ where: { name: { startsWith: 'TEST-SUPP-' } } })
    await prisma.user.deleteMany({ where: { email: { contains: 'test-supp-' } } })

    // Create Org A
    const passwordA = 'TestPass123!'
    const hashedA = await bcrypt.hash(passwordA, 10)
    const userA = await prisma.user.create({
      data: { name: 'Supplier Test User A', email: 'test-supp-a@test.com', passwordHash: hashedA, emailVerifiedAt: new Date(), role: 'USER' },
    })
    const orgA = await prisma.organisation.create({
      data: {
        name: 'TEST-SUPP-OrgA',
        subdomain: 'test-supp-a',
        email: 'a@test-supp.com',
        country: 'Kenya',
        currency: 'KES',
        quotePrefix: 'SA',
        defaultTaxRate: 16,
        ownerId: userA.id,
        activeUsers: { connect: { id: userA.id } },
        subscription: { create: { plan: 'STARTER', status: 'TRIALING', trialEndsAt: new Date(Date.now() + 14 * 86400000), simulated: true } },
      },
    })
    await prisma.user.update({ where: { id: userA.id }, data: { activeOrganisationId: orgA.id } })
    orgAId = orgA.id

    // Create Org B
    const passwordB = 'TestPass456!'
    const hashedB = await bcrypt.hash(passwordB, 10)
    const userB = await prisma.user.create({
      data: { name: 'Supplier Test User B', email: 'test-supp-b@test.com', passwordHash: hashedB, emailVerifiedAt: new Date(), role: 'USER' },
    })
    const orgB = await prisma.organisation.create({
      data: {
        name: 'TEST-SUPP-OrgB',
        subdomain: 'test-supp-b',
        email: 'b@test-supp.com',
        country: 'Kenya',
        currency: 'KES',
        quotePrefix: 'SB',
        defaultTaxRate: 16,
        ownerId: userB.id,
        activeUsers: { connect: { id: userB.id } },
        subscription: { create: { plan: 'STARTER', status: 'TRIALING', trialEndsAt: new Date(Date.now() + 14 * 86400000), simulated: true } },
      },
    })
    await prisma.user.update({ where: { id: userB.id }, data: { activeOrganisationId: orgB.id } })

    // Create a supplier for Org B to test isolation
    await prisma.supplier.create({
      data: { organisationId: orgB.id, name: 'TEST-SUPP-OrgBSupplier' },
    })

    // Log in both users
    const loginA = await login('test-supp-a@test.com', passwordA)
    expect(loginA.status).toBe(200)
    cookieA = authCookie(loginA)

    const loginB = await login('test-supp-b@test.com', passwordB)
    expect(loginB.status).toBe(200)
    cookieB = authCookie(loginB)
  })

  afterAll(async () => {
    await prisma.supplier.deleteMany({ where: { name: { startsWith: 'TEST-SUPP-' } } })
    await prisma.session.deleteMany()
    await prisma.organisation.deleteMany({ where: { name: { startsWith: 'TEST-SUPP-' } } })
    await prisma.user.deleteMany({ where: { email: { contains: 'test-supp-' } } })
    await prisma.$disconnect()
  })

  it('POST /api/suppliers creates a supplier scoped to the caller org', async () => {
    const res = await request(app)
      .post('/api/suppliers')
      .set('Cookie', cookieA)
      .set('Origin', 'http://localhost:5174')
      .send({ name: 'TEST-SUPP-SupplierA1', contactName: 'Jane Doe', email: 'jane@example.com', phone: '+254700000001' })
    expect(res.status).toBe(201)
    expect(res.body.supplier).toBeDefined()
    expect(res.body.supplier.name).toBe('TEST-SUPP-SupplierA1')
    supplierAId = res.body.supplier.id

    // Confirm org scoping via DB
    const dbSupplier = await prisma.supplier.findUnique({ where: { id: supplierAId } })
    expect(dbSupplier?.organisationId).toBe(orgAId)
  })

  it('GET /api/suppliers returns only the current org suppliers', async () => {
    const res = await request(app)
      .get('/api/suppliers')
      .set('Cookie', cookieA)
      .set('Origin', 'http://localhost:5174')
    expect(res.status).toBe(200)
    expect(res.body.suppliers).toBeDefined()
    const names = (res.body.suppliers as Array<{ name: string }>).map((s) => s.name)
    expect(names).toContain('TEST-SUPP-SupplierA1')
    expect(names).not.toContain('TEST-SUPP-OrgBSupplier')
  })

  it('POST /api/suppliers/:id/archive archives the supplier', async () => {
    const res = await request(app)
      .post(`/api/suppliers/${supplierAId}/archive`)
      .set('Cookie', cookieA)
      .set('Origin', 'http://localhost:5174')
    expect(res.status).toBe(200)
    expect(res.body.supplier).toBeDefined()
    expect(res.body.supplier.archivedAt).not.toBeNull()
  })

  it('GET /api/suppliers/:id returns 404 for Org B trying to read Org A supplier', async () => {
    const res = await request(app)
      .get(`/api/suppliers/${supplierAId}`)
      .set('Cookie', cookieB)
      .set('Origin', 'http://localhost:5174')
    expect(res.status).toBe(404)
  })

  it('POST /api/suppliers with missing name returns 400', async () => {
    const res = await request(app)
      .post('/api/suppliers')
      .set('Cookie', cookieA)
      .set('Origin', 'http://localhost:5174')
      .send({ contactName: 'No Name' })
    expect(res.status).toBe(400)
    expect(res.body.message).toBeDefined()
  })

  it('POST /api/suppliers with duplicate name returns 409', async () => {
    // First create (will succeed even if archived — unique constraint is on name+orgId)
    await request(app)
      .post('/api/suppliers')
      .set('Cookie', cookieA)
      .set('Origin', 'http://localhost:5174')
      .send({ name: 'TEST-SUPP-DupSupplier' })

    // Second create with same name should conflict
    const res = await request(app)
      .post('/api/suppliers')
      .set('Cookie', cookieA)
      .set('Origin', 'http://localhost:5174')
      .send({ name: 'TEST-SUPP-DupSupplier' })
    expect(res.status).toBe(409)
    expect(res.body.message).toMatch(/already exists/i)
  })
})
