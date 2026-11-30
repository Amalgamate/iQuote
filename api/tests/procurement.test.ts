import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

type Tenant = { organisationId: string; userId: string; cookie: string }

async function createSessionCookie(userId: string): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: {
      userId,
      token: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
    },
  })
  return `iquote_session=${token}`
}

describe('Phase 3: Institutional Procurement', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let tenantA!: Tenant
  let tenantB!: Tenant

  const createTenant = async (label: string): Promise<Tenant> => {
    const user = await prisma.user.create({
      data: {
        name: `Test Proc ${label}`,
        email: `test-proc-${label}-${testId}@example.test`,
        passwordHash: 'unused-proc-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
        teamRole: 'OWNER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-PROC-${label}-${testId}`,
        ownerId: user.id,
        currency: 'KES',
        subscription: {
          create: {
            plan: 'GROWTH',
            status: 'ACTIVE',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    return { organisationId: organisation.id, userId: user.id, cookie: await createSessionCookie(user.id) }
  }

  beforeAll(async () => {
    tenantA = await createTenant('OrgA')
    tenantB = await createTenant('OrgB')
  })

  afterAll(async () => {
    if (organisationIds.length) {
      await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    }
    if (userIds.length) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
    await prisma.$disconnect()
  })

  let profileId!: string
  let budgetId!: string
  let requisitionId!: string

  // Test 1: POST /api/institution/profile creates profile
  it('POST /api/institution/profile creates profile', async () => {
    const response = await request(app)
      .post('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({
        institutionType: 'Government',
        registrationNo: 'GOV-12345',
        department: 'ICT',
        annualBudget: 5000000,
        currency: 'KES',
        approvalLevels: 2,
      })
    expect(response.status).toBe(201)
    expect(response.body.profile).toBeDefined()
    expect(response.body.profile.institutionType).toBe('Government')
    expect(response.body.profile.approvalLevels).toBe(2)
    profileId = response.body.profile.id
  })

  // Create budget for subsequent tests
  it('POST /api/institution/budgets creates budget', async () => {
    const response = await request(app)
      .post('/api/institution/budgets')
      .set('Cookie', tenantA.cookie)
      .send({
        name: 'ICT FY2026',
        totalAmount: 1000000,
        currency: 'KES',
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
      })
    expect(response.status).toBe(201)
    expect(response.body.budget).toBeDefined()
    expect(response.body.budget.name).toBe('ICT FY2026')
    expect(response.body.budget.remaining).toBeCloseTo(1000000)
    budgetId = response.body.budget.id
  })

  // Test 2: POST /api/institution/requisitions → level-1 approval auto-created
  it('POST /api/institution/requisitions creates requisition with level-1 approval', async () => {
    const response = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'Office Computers',
        description: 'Purchase of 10 desktop computers',
        budgetId,
        estimatedAmount: 150000,
        currency: 'KES',
        priority: 'HIGH',
        lineItems: [
          { description: 'Desktop Computer', quantity: 10, unit: 'unit' },
        ],
      })
    expect(response.status).toBe(201)
    expect(response.body.requisition).toBeDefined()
    expect(response.body.requisition.status).toBe('DRAFT')
    expect(response.body.requisition.approvals).toHaveLength(1)
    expect(response.body.requisition.approvals[0].level).toBe(1)
    expect(response.body.requisition.approvals[0].status).toBe('PENDING')
    requisitionId = response.body.requisition.id
  })

  // Test 3: submit → PENDING_APPROVAL
  it('POST /api/institution/requisitions/:id/submit transitions to PENDING_APPROVAL', async () => {
    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/submit`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(response.status).toBe(200)
    expect(response.body.requisition.status).toBe('PENDING_APPROVAL')
  })

  // Test 4: approve level 1 of 2 → still PENDING_APPROVAL, level 2 created
  it('approve level 1 of 2 keeps PENDING_APPROVAL and creates level-2 approval', async () => {
    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/approve`)
      .set('Cookie', tenantA.cookie)
      .send({ comments: 'Looks good for level 1' })
    expect(response.status).toBe(200)
    // With 2 approval levels, after level 1 it should not be fully approved
    expect(response.body.approved).toBe(false)
    expect(response.body.nextLevel).toBe(2)
    // Status should still be PENDING_APPROVAL
    const detailResponse = await request(app)
      .get(`/api/institution/requisitions/${requisitionId}`)
      .set('Cookie', tenantA.cookie)
    expect(detailResponse.body.requisition.status).toBe('PENDING_APPROVAL')
    const approvals = detailResponse.body.requisition.approvals as Array<{ level: number; status: string }>
    expect(approvals.some((a) => a.level === 2 && a.status === 'PENDING')).toBe(true)
  })

  // Test 5: approve level 2 → APPROVED
  it('approve level 2 (final) transitions to APPROVED', async () => {
    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/approve`)
      .set('Cookie', tenantA.cookie)
      .send({ comments: 'Final approval granted' })
    expect(response.status).toBe(200)
    expect(response.body.approved).toBe(true)
    expect(response.body.requisition.status).toBe('APPROVED')
  })

  // Test 6: reject → REJECTED (create a fresh requisition to test rejection)
  it('reject transitions requisition to REJECTED', async () => {
    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'Office Chairs',
        lineItems: [{ description: 'Office Chair', quantity: 5, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const reqIdForReject = createResp.body.requisition.id

    // Submit it first
    const submitResp = await request(app)
      .post(`/api/institution/requisitions/${reqIdForReject}/submit`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(submitResp.status).toBe(200)

    // Then reject
    const rejectResp = await request(app)
      .post(`/api/institution/requisitions/${reqIdForReject}/reject`)
      .set('Cookie', tenantA.cookie)
      .send({ comments: 'Budget not available this quarter' })
    expect(rejectResp.status).toBe(200)
    expect(rejectResp.body.requisition.status).toBe('REJECTED')
  })

  // Test 7: convert-to-rfq → RFQ created, rfqId linked, budget spentAmount updated
  it('convert-to-rfq creates RFQ, links rfqId, and updates budget spentAmount', async () => {
    const convertResp = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/convert-to-rfq`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(convertResp.status).toBe(200)
    expect(convertResp.body.rfqId).toBeDefined()

    // Verify rfqId is linked
    const detailResp = await request(app)
      .get(`/api/institution/requisitions/${requisitionId}`)
      .set('Cookie', tenantA.cookie)
    expect(detailResp.body.requisition.rfqId).toBe(convertResp.body.rfqId)
    expect(detailResp.body.requisition.status).toBe('ORDERED')

    // Verify budget spentAmount was updated
    const budgetResp = await request(app)
      .get(`/api/institution/budgets/${budgetId}`)
      .set('Cookie', tenantA.cookie)
    expect(budgetResp.body.budget.spentAmount).toBeCloseTo(150000)
  })

  // Test 8: Org B cannot read Org A's requisitions
  it('Org B cannot read Org A requisitions', async () => {
    // First, tenantB needs a profile to call the endpoint
    await request(app)
      .post('/api/institution/profile')
      .set('Cookie', tenantB.cookie)
      .send({ institutionType: 'NGO', approvalLevels: 1 })

    // tenantB should get empty list (tenant-scoped), not tenantA's data
    const listResp = await request(app)
      .get('/api/institution/requisitions')
      .set('Cookie', tenantB.cookie)
    expect(listResp.status).toBe(200)
    const orgBRequisitions = (listResp.body.requisitions as Array<{ id: string }>) ?? []
    expect(orgBRequisitions.some((r) => r.id === requisitionId)).toBe(false)

    // Direct fetch attempt returns 404
    const directResp = await request(app)
      .get(`/api/institution/requisitions/${requisitionId}`)
      .set('Cookie', tenantB.cookie)
    expect(directResp.status).toBe(404)
  })
})
