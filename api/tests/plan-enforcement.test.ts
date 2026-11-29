import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import bcrypt from 'bcryptjs'

// ---------------------------------------------------------------------------
// Plan entitlement enforcement tests — Phase 0.2
//
// Proves that Starter-plan ACTIVE (non-TRIALING) workspaces are hard-blocked
// from jobs, reports, and customerMpesa endpoints.
// Requires a real database — skips cleanly when DATABASE_URL is absent.
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)
const PREFIX = 'TEST-PLANTEST-'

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

describe(
  'Plan enforcement gates',
  { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' },
  () => {
    let starterCookie: string
    let growthCookie: string
    let starterInvoiceId: string

    beforeAll(async () => {
      // Clean up any leftover test data in reverse FK order
      await prisma.invoice.deleteMany({ where: { invoiceNumber: { startsWith: PREFIX } } })
      await prisma.customer.deleteMany({ where: { name: { startsWith: PREFIX } } })
      await prisma.session.deleteMany()
      await prisma.organisation.deleteMany({ where: { name: { startsWith: PREFIX } } })
      await prisma.user.deleteMany({ where: { email: { contains: 'plantest' } } })

      // Create Starter-plan ACTIVE (non-TRIALING) workspace
      const passwordStarter = 'StarterPass1!'
      const hashedStarter = await bcrypt.hash(passwordStarter, 10)
      const userStarter = await prisma.user.create({
        data: {
          name: `${PREFIX}Starter User`,
          email: 'plantest-starter@test.com',
          passwordHash: hashedStarter,
          emailVerifiedAt: new Date(),
          role: 'USER',
        },
      })
      const orgStarter = await prisma.organisation.create({
        data: {
          name: `${PREFIX}Starter Corp`,
          subdomain: 'plantest-starter',
          email: 'starter@plantest.com',
          country: 'Kenya',
          currency: 'KES',
          quotePrefix: 'PS',
          defaultTaxRate: 16,
          ownerId: userStarter.id,
          activeUsers: { connect: { id: userStarter.id } },
          subscription: {
            create: {
              plan: 'STARTER',
              status: 'ACTIVE',
              trialEndsAt: new Date(Date.now() - 14 * 86400000), // trial ended in the past
              simulated: true,
            },
          },
        },
      })
      await prisma.user.update({ where: { id: userStarter.id }, data: { activeOrganisationId: orgStarter.id } })

      // Create a customer for the Starter org (needed for invoice creation)
      const customerStarter = await prisma.customer.create({
        data: {
          name: `${PREFIX}Starter Customer`,
          phone: '+254711000001',
          organisationId: orgStarter.id,
          ownerId: userStarter.id,
        },
      })

      // Create an invoice on the Starter org for the M-Pesa test
      const invoice = await prisma.invoice.create({
        data: {
          invoiceNumber: `${PREFIX}INV-001`,
          organisationId: orgStarter.id,
          customerId: customerStarter.id,
          currency: 'KES',
          status: 'SENT',
          subtotal: 1000,
          taxTotal: 160,
          total: 1160,
          balanceDue: 1160,
        },
      })
      starterInvoiceId = invoice.id

      // Log in as Starter user
      const loginStarter = await login('plantest-starter@test.com', passwordStarter)
      expect(loginStarter.status).toBe(200)
      starterCookie = authCookie(loginStarter)

      // Create Growth-plan ACTIVE workspace
      const passwordGrowth = 'GrowthPass1!'
      const hashedGrowth = await bcrypt.hash(passwordGrowth, 10)
      const userGrowth = await prisma.user.create({
        data: {
          name: `${PREFIX}Growth User`,
          email: 'plantest-growth@test.com',
          passwordHash: hashedGrowth,
          emailVerifiedAt: new Date(),
          role: 'USER',
        },
      })
      const orgGrowth = await prisma.organisation.create({
        data: {
          name: `${PREFIX}Growth Corp`,
          subdomain: 'plantest-growth',
          email: 'growth@plantest.com',
          country: 'Kenya',
          currency: 'KES',
          quotePrefix: 'PG',
          defaultTaxRate: 16,
          ownerId: userGrowth.id,
          activeUsers: { connect: { id: userGrowth.id } },
          subscription: {
            create: {
              plan: 'GROWTH',
              status: 'ACTIVE',
              trialEndsAt: new Date(Date.now() - 14 * 86400000),
              simulated: true,
            },
          },
        },
      })
      await prisma.user.update({ where: { id: userGrowth.id }, data: { activeOrganisationId: orgGrowth.id } })

      // Log in as Growth user
      const loginGrowth = await login('plantest-growth@test.com', passwordGrowth)
      expect(loginGrowth.status).toBe(200)
      growthCookie = authCookie(loginGrowth)
    })

    afterAll(async () => {
      // Clean up in reverse FK order
      await prisma.invoice.deleteMany({ where: { invoiceNumber: { startsWith: PREFIX } } })
      await prisma.customer.deleteMany({ where: { name: { startsWith: PREFIX } } })
      await prisma.session.deleteMany()
      await prisma.organisation.deleteMany({ where: { name: { startsWith: PREFIX } } })
      await prisma.user.deleteMany({ where: { email: { contains: 'plantest' } } })
      await prisma.$disconnect()
    })

    describe('Starter plan blocks gated routes', () => {
      it('POST /api/jobs with Starter cookie → 403 PLAN_FEATURE_UNAVAILABLE', async () => {
        const res = await request(app)
          .post('/api/jobs')
          .set('Cookie', starterCookie)
          .set('Origin', 'http://localhost:5174')
          .send({ title: 'Test Job', customerId: 'any', status: 'PLANNED' })
        expect(res.status).toBe(403)
        expect(res.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
      })

      it('GET /api/jobs with Starter cookie → 403 PLAN_FEATURE_UNAVAILABLE', async () => {
        const res = await request(app)
          .get('/api/jobs')
          .set('Cookie', starterCookie)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(403)
        expect(res.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
      })

      it('GET /api/reports with Starter cookie → 403 PLAN_FEATURE_UNAVAILABLE', async () => {
        const res = await request(app)
          .get('/api/reports')
          .set('Cookie', starterCookie)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(403)
        expect(res.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
      })

      it('POST /api/invoices/:id/mpesa/stk with Starter cookie → 403 PLAN_FEATURE_UNAVAILABLE', async () => {
        const res = await request(app)
          .post(`/api/invoices/${starterInvoiceId}/mpesa/stk`)
          .set('Cookie', starterCookie)
          .set('Origin', 'http://localhost:5174')
          .send({ phone: '+254711000001', amount: 100 })
        expect(res.status).toBe(403)
        expect(res.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
      })
    })

    describe('Growth plan allows gated routes', () => {
      it('GET /api/jobs with Growth cookie → 200', async () => {
        const res = await request(app)
          .get('/api/jobs')
          .set('Cookie', growthCookie)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(200)
      })

      it('GET /api/reports with Growth cookie → 200 with rangeStart', async () => {
        const res = await request(app)
          .get('/api/reports')
          .set('Cookie', growthCookie)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(200)
        expect(typeof res.body.rangeStart).toBe('string')
        expect(new Date(res.body.rangeStart).toISOString()).toBe(res.body.rangeStart)
      })

      it('GET /api/reports?range=30d with Growth cookie → 200 with rangeStart ~30 days ago', async () => {
        const before = Date.now()
        const res = await request(app)
          .get('/api/reports?range=30d')
          .set('Cookie', growthCookie)
          .set('Origin', 'http://localhost:5174')
        const after = Date.now()
        expect(res.status).toBe(200)
        expect(typeof res.body.rangeStart).toBe('string')
        const rangeStart = new Date(res.body.rangeStart).getTime()
        const expected30d = 30 * 24 * 60 * 60 * 1000
        // rangeStart should be approximately 30 days before the request time
        expect(before - rangeStart).toBeGreaterThanOrEqual(expected30d - 1000)
        expect(after - rangeStart).toBeLessThanOrEqual(expected30d + 1000)
      })

      it('GET /api/reports with no range param → 200 with rangeStart (default 90d)', async () => {
        const res = await request(app)
          .get('/api/reports')
          .set('Cookie', growthCookie)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(200)
        expect(res.body.rangeStart).toBeTruthy()
        // Default is 90 days — rangeStart should be roughly 90 days ago
        const rangeStart = new Date(res.body.rangeStart).getTime()
        const expected90d = 90 * 24 * 60 * 60 * 1000
        expect(Date.now() - rangeStart).toBeGreaterThan(expected90d - 5000)
      })
    })
  }
)
