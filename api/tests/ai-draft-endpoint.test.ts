import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import bcrypt from 'bcryptjs'

// ---------------------------------------------------------------------------
// HTTP integration tests for POST /api/quotes/ai-draft — Phase 1.2
//
// Proves that (a) a Growth workspace with a mocked Ollama response receives a
// validated draft, and (b) a Starter workspace is hard-blocked with 403.
// Requires a real DATABASE_URL — skips cleanly when absent.
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)
const PREFIX = 'TEST-AIDRAFT-'

function authCookie(res: request.Response): string {
  const cookies = res.headers['set-cookie']
  if (!cookies) return ''
  const session = Array.isArray(cookies) ? cookies[0] : cookies
  return session.split(';')[0]
}

async function login(email: string, password: string) {
  return request(app)
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:5174')
    .send({ email, password })
}

describe(
  'POST /api/quotes/ai-draft',
  { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' },
  () => {
    let growthCookie: string
    let starterCookie: string

    beforeAll(async () => {
      // --- clean up any leftovers ---
      await prisma.aiDraftLog.deleteMany({ where: { organisation: { name: { startsWith: PREFIX } } } })
      await prisma.session.deleteMany()
      await prisma.organisation.deleteMany({ where: { name: { startsWith: PREFIX } } })
      await prisma.user.deleteMany({ where: { email: { contains: 'aidraft-test' } } })

      // --- Growth workspace ---
      const growthPassword = 'GrowthPass1!'
      const growthUser = await prisma.user.create({
        data: {
          name: `${PREFIX}Growth User`,
          email: 'aidraft-test-growth@test.com',
          passwordHash: await bcrypt.hash(growthPassword, 10),
          emailVerifiedAt: new Date(),
          role: 'USER',
        },
      })
      const growthOrg = await prisma.organisation.create({
        data: {
          name: `${PREFIX}Growth Corp`,
          subdomain: 'aidraft-test-growth',
          email: 'growth@aidraft-test.com',
          country: 'Kenya',
          currency: 'KES',
          quotePrefix: 'AG',
          defaultTaxRate: 16,
          ownerId: growthUser.id,
          activeUsers: { connect: { id: growthUser.id } },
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
      await prisma.user.update({ where: { id: growthUser.id }, data: { activeOrganisationId: growthOrg.id } })
      const growthLogin = await login('aidraft-test-growth@test.com', growthPassword)
      expect(growthLogin.status).toBe(200)
      growthCookie = authCookie(growthLogin)

      // --- Starter workspace ---
      const starterPassword = 'StarterPass1!'
      const starterUser = await prisma.user.create({
        data: {
          name: `${PREFIX}Starter User`,
          email: 'aidraft-test-starter@test.com',
          passwordHash: await bcrypt.hash(starterPassword, 10),
          emailVerifiedAt: new Date(),
          role: 'USER',
        },
      })
      const starterOrg = await prisma.organisation.create({
        data: {
          name: `${PREFIX}Starter Corp`,
          subdomain: 'aidraft-test-starter',
          email: 'starter@aidraft-test.com',
          country: 'Kenya',
          currency: 'KES',
          quotePrefix: 'AS',
          defaultTaxRate: 16,
          ownerId: starterUser.id,
          activeUsers: { connect: { id: starterUser.id } },
          subscription: {
            create: {
              plan: 'STARTER',
              status: 'ACTIVE',
              trialEndsAt: new Date(Date.now() - 14 * 86400000),
              simulated: true,
            },
          },
        },
      })
      await prisma.user.update({ where: { id: starterUser.id }, data: { activeOrganisationId: starterOrg.id } })
      const starterLogin = await login('aidraft-test-starter@test.com', starterPassword)
      expect(starterLogin.status).toBe(200)
      starterCookie = authCookie(starterLogin)
    })

    afterAll(async () => {
      await prisma.aiDraftLog.deleteMany({ where: { organisation: { name: { startsWith: PREFIX } } } })
      await prisma.session.deleteMany()
      await prisma.organisation.deleteMany({ where: { name: { startsWith: PREFIX } } })
      await prisma.user.deleteMany({ where: { email: { contains: 'aidraft-test' } } })
      await prisma.$disconnect()
    })

    afterEach(() => vi.unstubAllGlobals())

    it('Growth user with mocked Ollama receives a validated draft', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
          new Response(
            JSON.stringify({
              message: {
                tool_calls: [
                  {
                    function: {
                      name: 'propose_quote',
                      arguments: {
                        lines: [
                          {
                            description: 'Office cleaning',
                            quantity: 2,
                            unit: 'visit',
                            priceSource: 'unknown',
                          },
                        ],
                      },
                    },
                  },
                ],
              },
              prompt_eval_count: 10,
              eval_count: 5,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      )

      const res = await request(app)
        .post('/api/quotes/ai-draft')
        .set('Cookie', growthCookie)
        .set('Origin', 'http://localhost:5174')
        .send({ text: 'Clean 2 office rooms' })

      expect(res.status).toBe(200)
      expect(res.body.ok).toBe(true)
      expect(Array.isArray(res.body.lines)).toBe(true)
      expect(res.body.lines[0]).toMatchObject({ description: 'Office cleaning', needsPrice: true })
    })

    it('Starter user is blocked with 403 PLAN_FEATURE_UNAVAILABLE', async () => {
      const res = await request(app)
        .post('/api/quotes/ai-draft')
        .set('Cookie', starterCookie)
        .set('Origin', 'http://localhost:5174')
        .send({ text: 'Clean 2 office rooms' })

      expect(res.status).toBe(403)
      expect(res.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
    })
  },
)
