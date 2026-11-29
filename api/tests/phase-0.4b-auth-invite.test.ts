import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import bcrypt from 'bcryptjs'

// ---------------------------------------------------------------------------
// Phase 0.4b FEAT-001 — membership fallback, switch-org, accept-invite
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

describe(
  'Phase 0.4b FEAT-001 — memberships, switch-org, accept-invite',
  { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' },
  () => {
    let ownerCookie: string
    let ownerUserId: string
    let ownerOrgId: string
    let memberUserId: string
    let memberCookie: string
    let otherOrgId: string
    let validToken: string
    let revokedToken: string
    let acceptedToken: string
    let expiredToken: string

    beforeAll(async () => {
      // Clean up any leftover data from previous runs
      await prisma.teamInvitation.deleteMany({ where: { email: { contains: 'p04b-test' } } })
      await prisma.organisationMembership.deleteMany({
        where: { user: { email: { contains: 'p04b-test' } } },
      })
      await prisma.session.deleteMany()
      await prisma.organisation.deleteMany({ where: { name: { startsWith: 'P04B-TEST-' } } })
      await prisma.user.deleteMany({ where: { email: { contains: 'p04b-test' } } })

      // Create owner user + org
      const ownerPassword = 'TestOwner123!'
      const ownerHash = await bcrypt.hash(ownerPassword, 10)
      const ownerUser = await prisma.user.create({
        data: {
          name: 'P04B Owner',
          email: 'p04b-test-owner@test.com',
          passwordHash: ownerHash,
          emailVerifiedAt: new Date(),
          role: 'USER',
        },
      })
      const ownerOrg = await prisma.organisation.create({
        data: {
          name: 'P04B-TEST-OwnerOrg',
          subdomain: 'p04b-test-owner',
          email: 'owner@p04b-test.com',
          country: 'Kenya',
          currency: 'KES',
          quotePrefix: 'P4O',
          defaultTaxRate: 16,
          ownerId: ownerUser.id,
          activeUsers: { connect: { id: ownerUser.id } },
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
      await prisma.user.update({
        where: { id: ownerUser.id },
        data: { activeOrganisationId: ownerOrg.id },
      })
      // Create OrganisationMembership for owner
      await prisma.organisationMembership.create({
        data: {
          userId: ownerUser.id,
          organisationId: ownerOrg.id,
          role: 'OWNER',
        },
      })

      ownerUserId = ownerUser.id
      ownerOrgId = ownerOrg.id

      // Create a second org to test 403 on switch-org
      const otherUser = await prisma.user.create({
        data: {
          name: 'P04B Other',
          email: 'p04b-test-other@test.com',
          passwordHash: ownerHash,
          emailVerifiedAt: new Date(),
          role: 'USER',
        },
      })
      const otherOrg = await prisma.organisation.create({
        data: {
          name: 'P04B-TEST-OtherOrg',
          subdomain: 'p04b-test-other',
          email: 'other@p04b-test.com',
          country: 'Kenya',
          currency: 'KES',
          quotePrefix: 'P4X',
          defaultTaxRate: 16,
          ownerId: otherUser.id,
          activeUsers: { connect: { id: otherUser.id } },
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
      await prisma.user.update({
        where: { id: otherUser.id },
        data: { activeOrganisationId: otherOrg.id },
      })
      otherOrgId = otherOrg.id

      // Create member user (no org of their own, only a membership)
      const memberPassword = 'TestMember123!'
      const memberHash = await bcrypt.hash(memberPassword, 10)
      const memberUser = await prisma.user.create({
        data: {
          name: 'P04B Member',
          email: 'p04b-test-member@test.com',
          passwordHash: memberHash,
          emailVerifiedAt: new Date(),
          role: 'USER',
          activeOrganisationId: ownerOrg.id,
        },
      })
      await prisma.organisationMembership.create({
        data: {
          userId: memberUser.id,
          organisationId: ownerOrg.id,
          role: 'MEMBER',
        },
      })
      memberUserId = memberUser.id

      // Set up invitations for accept-invite tests
      const baseInvite = {
        organisationId: ownerOrgId,
        email: 'p04b-test-invitee@test.com',
        role: 'MEMBER' as const,
        invitedBy: ownerUserId,
      }

      // Valid invitation
      const validInv = await prisma.teamInvitation.create({
        data: {
          ...baseInvite,
          email: 'p04b-test-invitee-valid@test.com',
          token: 'p04b-valid-token-abc',
          expiresAt: new Date(Date.now() + 7 * 86400000),
        },
      })
      validToken = validInv.token

      // Revoked invitation
      const revokedInv = await prisma.teamInvitation.create({
        data: {
          ...baseInvite,
          email: 'p04b-test-invitee-revoked@test.com',
          token: 'p04b-revoked-token-abc',
          expiresAt: new Date(Date.now() + 7 * 86400000),
          revokedAt: new Date(),
        },
      })
      revokedToken = revokedInv.token

      // Accepted invitation
      const acceptedInv = await prisma.teamInvitation.create({
        data: {
          ...baseInvite,
          email: 'p04b-test-invitee-accepted@test.com',
          token: 'p04b-accepted-token-abc',
          expiresAt: new Date(Date.now() + 7 * 86400000),
          acceptedAt: new Date(),
        },
      })
      acceptedToken = acceptedInv.token

      // Expired invitation
      const expiredInv = await prisma.teamInvitation.create({
        data: {
          ...baseInvite,
          email: 'p04b-test-invitee-expired@test.com',
          token: 'p04b-expired-token-abc',
          expiresAt: new Date(Date.now() - 86400000),
        },
      })
      expiredToken = expiredInv.token

      // Log in owner and member
      const loginOwner = await login('p04b-test-owner@test.com', ownerPassword)
      expect(loginOwner.status).toBe(200)
      ownerCookie = authCookie(loginOwner)

      const loginMember = await login('p04b-test-member@test.com', memberPassword)
      expect(loginMember.status).toBe(200)
      memberCookie = authCookie(loginMember)
    })

    afterAll(async () => {
      await prisma.teamInvitation.deleteMany({ where: { email: { contains: 'p04b-test' } } })
      await prisma.organisationMembership.deleteMany({
        where: { user: { email: { contains: 'p04b-test' } } },
      })
      await prisma.session.deleteMany()
      await prisma.organisation.deleteMany({ where: { name: { startsWith: 'P04B-TEST-' } } })
      await prisma.user.deleteMany({ where: { email: { contains: 'p04b-test' } } })
      await prisma.$disconnect()
    })

    // -----------------------------------------------------------------------
    // GET /api/auth/memberships
    // -----------------------------------------------------------------------
    describe('GET /api/auth/memberships', () => {
      it('returns 401 without auth cookie', async () => {
        const res = await request(app)
          .get('/api/auth/memberships')
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(401)
      })

      it('returns membership array for authenticated user', async () => {
        const res = await request(app)
          .get('/api/auth/memberships')
          .set('Cookie', ownerCookie)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(200)
        expect(Array.isArray(res.body)).toBe(true)
        expect(res.body.length).toBeGreaterThanOrEqual(1)
        const membership = res.body.find((m: { organisationId: string }) => m.organisationId === ownerOrgId)
        expect(membership).toBeDefined()
        expect(membership.role).toBe('OWNER')
        expect(membership.organisation).toBeDefined()
        expect(membership.organisation.id).toBe(ownerOrgId)
      })
    })

    // -----------------------------------------------------------------------
    // POST /api/auth/switch-org
    // -----------------------------------------------------------------------
    describe('POST /api/auth/switch-org', () => {
      it('returns 401 without auth cookie', async () => {
        const res = await request(app)
          .post('/api/auth/switch-org')
          .set('Origin', 'http://localhost:5174')
          .send({ organisationId: ownerOrgId })
        expect(res.status).toBe(401)
      })

      it('returns 400 when organisationId is missing', async () => {
        const res = await request(app)
          .post('/api/auth/switch-org')
          .set('Cookie', ownerCookie)
          .set('Origin', 'http://localhost:5174')
          .send({})
        expect(res.status).toBe(400)
      })

      it('returns 403 when user is not a member of the target org', async () => {
        const res = await request(app)
          .post('/api/auth/switch-org')
          .set('Cookie', ownerCookie)
          .set('Origin', 'http://localhost:5174')
          .send({ organisationId: otherOrgId })
        expect(res.status).toBe(403)
      })

      it('returns 200 and updates activeOrganisationId on success', async () => {
        const res = await request(app)
          .post('/api/auth/switch-org')
          .set('Cookie', memberCookie)
          .set('Origin', 'http://localhost:5174')
          .send({ organisationId: ownerOrgId })
        expect(res.status).toBe(200)
        expect(res.body.ok).toBe(true)
        expect(res.body.organisationId).toBe(ownerOrgId)
        const updated = await prisma.user.findUnique({
          where: { id: memberUserId },
          select: { activeOrganisationId: true },
        })
        expect(updated?.activeOrganisationId).toBe(ownerOrgId)
      })
    })

    // -----------------------------------------------------------------------
    // GET /api/team/accept-invite
    // -----------------------------------------------------------------------
    describe('GET /api/team/accept-invite', () => {
      it('returns 400 when token is missing', async () => {
        const res = await request(app)
          .get('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(400)
      })

      it('returns 404 for unknown token', async () => {
        const res = await request(app)
          .get('/api/team/accept-invite?token=totally-unknown-token')
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(404)
      })

      it('returns 410 for revoked invitation', async () => {
        const res = await request(app)
          .get(`/api/team/accept-invite?token=${revokedToken}`)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(410)
      })

      it('returns 409 for already-accepted invitation', async () => {
        const res = await request(app)
          .get(`/api/team/accept-invite?token=${acceptedToken}`)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(409)
      })

      it('returns 410 for expired invitation', async () => {
        const res = await request(app)
          .get(`/api/team/accept-invite?token=${expiredToken}`)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(410)
      })

      it('returns 200 with invitation details for valid token', async () => {
        const res = await request(app)
          .get(`/api/team/accept-invite?token=${validToken}`)
          .set('Origin', 'http://localhost:5174')
        expect(res.status).toBe(200)
        expect(res.body.email).toBe('p04b-test-invitee-valid@test.com')
        expect(res.body.role).toBe('MEMBER')
        expect(res.body.organisation).toBeDefined()
        expect(res.body.organisation.id).toBe(ownerOrgId)
        expect(res.body.expiresAt).toBeDefined()
      })
    })

    // -----------------------------------------------------------------------
    // POST /api/team/accept-invite
    // -----------------------------------------------------------------------
    describe('POST /api/team/accept-invite', () => {
      it('returns 404 for unknown token', async () => {
        const res = await request(app)
          .post('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
          .send({ token: 'totally-unknown-token', name: 'Test', password: 'Password1!' })
        expect(res.status).toBe(404)
      })

      it('returns 400 when name is missing (new user path)', async () => {
        const res = await request(app)
          .post('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
          .send({ token: validToken, password: 'Password1!' })
        expect(res.status).toBe(400)
      })

      it('returns 400 when password is too short (new user path)', async () => {
        const res = await request(app)
          .post('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
          .send({ token: validToken, name: 'New User', password: 'short' })
        expect(res.status).toBe(400)
      })

      it('creates new user + membership + marks acceptedAt (new user path)', async () => {
        const res = await request(app)
          .post('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
          .send({ token: validToken, name: 'New Invitee', password: 'NewPass123!' })
        expect(res.status).toBe(200)
        expect(res.body.ok).toBe(true)

        // Verify user was created
        const newUser = await prisma.user.findUnique({
          where: { email: 'p04b-test-invitee-valid@test.com' },
          select: { id: true, activeOrganisationId: true },
        })
        expect(newUser).not.toBeNull()
        expect(newUser?.activeOrganisationId).toBe(ownerOrgId)

        // Verify membership was created
        const membership = await prisma.organisationMembership.findUnique({
          where: { userId_organisationId: { userId: newUser!.id, organisationId: ownerOrgId } },
        })
        expect(membership).not.toBeNull()
        expect(membership?.role).toBe('MEMBER')

        // Verify invitation was marked accepted
        const inv = await prisma.teamInvitation.findUnique({ where: { token: validToken } })
        expect(inv?.acceptedAt).not.toBeNull()
      })

      it('returns 409 when invitation is already accepted', async () => {
        // validToken was just accepted in the previous test
        const res = await request(app)
          .post('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
          .send({ token: validToken, name: 'Duplicate', password: 'Password1!' })
        expect(res.status).toBe(409)
      })

      it('adds membership for existing user without duplicate account (existing user path)', async () => {
        // Create a fresh invitation for the existing member user's email
        const existingInvite = await prisma.teamInvitation.create({
          data: {
            organisationId: ownerOrgId,
            email: 'p04b-test-owner@test.com', // owner already exists
            role: 'ADMIN',
            token: 'p04b-existing-user-token',
            invitedBy: ownerUserId,
            expiresAt: new Date(Date.now() + 7 * 86400000),
          },
        })

        const res = await request(app)
          .post('/api/team/accept-invite')
          .set('Origin', 'http://localhost:5174')
          .send({ token: existingInvite.token })
        expect(res.status).toBe(200)
        expect(res.body.ok).toBe(true)

        // Confirm no duplicate user was created
        const users = await prisma.user.findMany({ where: { email: 'p04b-test-owner@test.com' } })
        expect(users.length).toBe(1)

        // Confirm invitation was marked accepted
        const inv = await prisma.teamInvitation.findUnique({ where: { token: existingInvite.token } })
        expect(inv?.acceptedAt).not.toBeNull()
      })
    })
  },
)
