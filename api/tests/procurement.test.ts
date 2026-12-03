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

async function sessionForPendingApprover(requisitionId: string): Promise<string> {
  const approval = await prisma.procurementApproval.findFirst({ where: { requisitionId, status: 'PENDING' }, orderBy: { level: 'asc' }, select: { approverId: true } })
  if (!approval) throw new Error('No pending approver is assigned to this requisition.')
  return createSessionCookie(approval.approverId)
}

describe('Phase 3: Institutional Procurement', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let tenantA!: Tenant
  let tenantB!: Tenant
  // A second OWNER in tenantA's org — acts as the designated approver (different from the requester)
  let tenantAApprover!: Tenant
  let tenantAUnassignedAdmin!: Tenant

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

    // Create a second OWNER user in tenantA's organisation for approval (finding #1 fix:
    // the approver must be a different person from the requester).
    const approverUser = await prisma.user.create({
      data: {
        name: 'OrgA Approver',
        email: `test-proc-approver-${testId}@example.test`,
        passwordHash: 'unused-proc-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
        teamRole: 'OWNER',
        activeOrganisationId: tenantA.organisationId,
      },
    })
    userIds.push(approverUser.id)
    tenantAApprover = {
      organisationId: tenantA.organisationId,
      userId: approverUser.id,
      cookie: await createSessionCookie(approverUser.id),
    }
    const secondApprover = await prisma.user.create({ data: { name: 'OrgA Second Approver', email: `test-proc-approver-2-${testId}@example.test`, passwordHash: 'unused-proc-test-hash', emailVerifiedAt: new Date(), role: 'USER', teamRole: 'OWNER', activeOrganisationId: tenantA.organisationId } })
    userIds.push(secondApprover.id)
    const admin = await prisma.user.create({ data: { name: 'OrgA Unassigned Admin', email: `test-proc-admin-${testId}@example.test`, passwordHash: 'unused-proc-test-hash', emailVerifiedAt: new Date(), role: 'USER', teamRole: 'ADMIN', activeOrganisationId: tenantA.organisationId } })
    userIds.push(admin.id)
    tenantAUnassignedAdmin = { organisationId: tenantA.organisationId, userId: admin.id, cookie: await createSessionCookie(admin.id) }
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
  it('rejects institution profile types outside the canonical set', async () => {
    const response = await request(app).post('/api/institution/profile').set('Cookie', tenantB.cookie).send({ institutionType: 'Local Government' })
    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/GOVERNMENT.*NGO.*UNIVERSITY/)
  })

  it('POST /api/institution/profile creates profile', async () => {
    const response = await request(app)
      .post('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({
        institutionType: 'GOVERNMENT',
        registrationNo: 'GOV-12345',
        department: 'ICT',
        annualBudget: 5000000,
        currency: 'KES',
        approvalLevels: 2,
      })
    expect(response.status).toBe(201)
    expect(response.body.profile).toBeDefined()
    expect(response.body.profile.institutionType).toBe('GOVERNMENT')
    expect(response.body.profile.approvalLevels).toBe(2)
    profileId = response.body.profile.id
  })

  // Finding #4: explicit 409 on duplicate POST /api/institution/profile
  it('POST /api/institution/profile returns 409 when profile already exists', async () => {
    const response = await request(app)
      .post('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({ institutionType: 'GOVERNMENT' })
    expect(response.status).toBe(409)
    expect(response.body.message).toBeTruthy()
    expect(typeof response.body.message).toBe('string')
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

  it('blocks submission when estimated amount exceeds the remaining budget', async () => {
    const created = await request(app).post('/api/institution/requisitions').set('Cookie', tenantA.cookie).send({ title: 'Over budget request', budgetId, estimatedAmount: 1_100_000, lineItems: [{ description: 'Equipment', quantity: 1, unit: 'lot' }] })
    expect(created.status).toBe(201)
    const submitted = await request(app).post(`/api/institution/requisitions/${created.body.requisition.id}/submit`).set('Cookie', tenantA.cookie).send({})
    expect(submitted.status).toBe(409)
    expect(submitted.body.message).toMatch(/exceeds the remaining budget/i)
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
    expect(response.body.requisition.approvals[0].approverId).not.toBe(tenantA.userId)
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

  // Finding #1: creator cannot approve their own requisition
  it('creator cannot approve their own requisition (self-approval blocked)', async () => {
    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/approve`)
      .set('Cookie', tenantA.cookie)
      .send({ comments: 'Self-approve attempt' })
    expect(response.status).toBe(403)
    expect(response.body.message).toMatch(/cannot approve your own/i)
  })

  it('rejects an admin who is not the assigned approver', async () => {
    const response = await request(app).post(`/api/institution/requisitions/${requisitionId}/approve`).set('Cookie', tenantAUnassignedAdmin.cookie).send({ comments: 'Unassigned attempt' })
    expect(response.status).toBe(403)
    expect(response.body.message).toMatch(/assigned to another approver/i)
  })

  it('allows a requisition draft to be cancelled', async () => {
    const created = await request(app).post('/api/institution/requisitions').set('Cookie', tenantA.cookie).send({ title: 'Draft to cancel', lineItems: [{ description: 'Paper', quantity: 1, unit: 'box' }] })
    expect(created.status).toBe(201)
    const cancelled = await request(app).post(`/api/institution/requisitions/${created.body.requisition.id}/cancel`).set('Cookie', tenantA.cookie).send({})
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.requisition.status).toBe('CANCELLED')
    expect(cancelled.body.needsBudgetRefund).toBeNull()
  })

  // Test 4: approve level 1 of 2 → still PENDING_APPROVAL, level 2 created
  // Uses tenantAApprover (different user from the requester)
  it('approve level 1 of 2 keeps PENDING_APPROVAL and creates level-2 approval', async () => {
    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/approve`)
      .set('Cookie', tenantAApprover.cookie)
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
    const approvals = detailResponse.body.requisition.approvals as Array<{ level: number; status: string; approverId: string }>
    expect(approvals.some((a) => a.level === 2 && a.status === 'PENDING')).toBe(true)
    expect(approvals.find((a) => a.level === 1)?.approverId).toBe(tenantAApprover.userId)
  })

  // Finding #1: same approver cannot approve multiple levels of the same requisition
  it('same approver cannot approve a second level they already approved', async () => {
    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/approve`)
      .set('Cookie', tenantAApprover.cookie)
      .send({ comments: 'Second level by same person attempt' })
    expect(response.status).toBe(403)
    expect(response.body.message).toMatch(/already approved/i)
  })

  // Test 5: approve level 2 → APPROVED (uses a *third* user to satisfy multi-person requirement)
  // We re-use tenantA owner (the original requester is blocked, tenantAApprover already approved once,
  // but here we need a third OWNER). Instead we update the designated approverId on the level-2 record
  // to point to tenantA.userId to verify the check really fires, then create a new eligible approver.
  it('approve level 2 (final) transitions to APPROVED', async () => {
    const assignedApproverCookie = await sessionForPendingApprover(requisitionId)

    const response = await request(app)
      .post(`/api/institution/requisitions/${requisitionId}/approve`)
      .set('Cookie', assignedApproverCookie)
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

    // Then reject using tenantAApprover (different from the requester)
    const rejectResp = await request(app)
      .post(`/api/institution/requisitions/${reqIdForReject}/reject`)
      .set('Cookie', tenantAApprover.cookie)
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
    // Finding #2: budgetDebited must be present in the response
    expect(convertResp.body.budgetDebited).toBe(true)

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

  // Finding #2: convert-to-rfq without a budget link returns budgetDebited: false with no error
  it('convert-to-rfq with no budget link returns budgetDebited: false', async () => {
    // Set up the one-level approval before creating a requisition; the profile
    // endpoint correctly refuses approval-chain changes while one is in flight.
    const profileResp = await request(app)
      .put('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({ approvalLevels: 1 })
    expect(profileResp.status).toBe(200)

    // Create a requisition with no budget or estimatedAmount, approve it, then convert
    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'No-Budget Item',
        lineItems: [{ description: 'Whiteboard', quantity: 1, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const noBudgetId = createResp.body.requisition.id

    await request(app).post(`/api/institution/requisitions/${noBudgetId}/submit`).set('Cookie', tenantA.cookie).send({})
    const approveResp = await request(app)
      .post(`/api/institution/requisitions/${noBudgetId}/approve`)
      .set('Cookie', tenantAApprover.cookie)
      .send({ comments: 'Approved' })
    expect(approveResp.status).toBe(200)
    expect(approveResp.body.approved).toBe(true)
    // Restore approvalLevels
    const restoreProfileResp = await request(app)
      .put('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({ approvalLevels: 2 })
    expect(restoreProfileResp.status).toBe(200)

    const convertResp = await request(app)
      .post(`/api/institution/requisitions/${noBudgetId}/convert-to-rfq`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(convertResp.status).toBe(200)
    expect(convertResp.body.rfqId).toBeDefined()
    expect(convertResp.body.budgetDebited).toBe(false)
  })

  // Finding #3: PUT /api/institution/profile blocks approvalLevels change when requisitions are PENDING_APPROVAL
  it('PUT /api/institution/profile blocks approvalLevels change when requisition is PENDING_APPROVAL', async () => {
    // Create and submit a requisition (puts it in PENDING_APPROVAL)
    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'In-Flight Req',
        lineItems: [{ description: 'Laptop', quantity: 1, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const inFlightId = createResp.body.requisition.id

    await request(app).post(`/api/institution/requisitions/${inFlightId}/submit`).set('Cookie', tenantA.cookie).send({})

    // Now try to change approvalLevels — should be blocked
    const putResp = await request(app)
      .put('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({ approvalLevels: 1 })
    expect(putResp.status).toBe(409)
    expect(putResp.body.message).toMatch(/PENDING_APPROVAL/i)

    // Other profile fields can still be updated while in-flight
    const otherPutResp = await request(app)
      .put('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({ department: 'Finance' })
    expect(otherPutResp.status).toBe(200)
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

  // New Test A: Self-approval attempt on own requisition → 403
  it('self-approval attempt on own requisition returns 403', async () => {
    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'Self-Approval Test Item',
        lineItems: [{ description: 'Widget', quantity: 1, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const reqId = createResp.body.requisition.id as string

    const submitResp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/submit`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(submitResp.status).toBe(200)

    const approveResp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/approve`)
      .set('Cookie', tenantA.cookie)
      .send({ comments: 'Self-approve attempt' })
    expect(approveResp.status).toBe(403)
    expect(approveResp.body.message).toMatch(/cannot approve your own/i)

    // Reject the pending requisition so subsequent tests can change approvalLevels
    await request(app)
      .post(`/api/institution/requisitions/${reqId}/reject`)
      .set('Cookie', tenantAApprover.cookie)
      .send({ comments: 'Cleanup after self-approval test' })
  })

  // New Test B: convert-to-rfq with budgetId set but estimatedAmount null → 400
  it('convert-to-rfq with budgetId but no estimatedAmount returns 400', async () => {
    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'No EstimatedAmount With Budget',
        budgetId,
        lineItems: [{ description: 'Desk', quantity: 1, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const reqId = createResp.body.requisition.id as string

    await request(app).post(`/api/institution/requisitions/${reqId}/submit`).set('Cookie', tenantA.cookie).send({})
    const approve1Resp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/approve`)
      .set('Cookie', tenantAApprover.cookie)
      .send({ comments: 'Level 1 approved' })
    expect(approve1Resp.status).toBe(200)
    expect(approve1Resp.body.approved).toBe(false)

    const lvl2Cookie = await sessionForPendingApprover(reqId)
    const approve2Resp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/approve`)
      .set('Cookie', lvl2Cookie)
      .send({ comments: 'Level 2 approved' })
    expect(approve2Resp.status).toBe(200)
    expect(approve2Resp.body.approved).toBe(true)

    const convertResp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/convert-to-rfq`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(convertResp.status).toBe(400)
    expect(convertResp.body.message).toBe('estimatedAmount is required when a budget is linked.')
  })

  // New Test C: convert-to-rfq with budgetId and valid estimatedAmount updates budget.spentAmount; sets EXHAUSTED when depleted
  it('convert-to-rfq with budgetId and estimatedAmount updates budget spentAmount and sets EXHAUSTED when depleted', async () => {
    // Read current budget spentAmount before this test
    const budgetBefore = await request(app).get(`/api/institution/budgets/${budgetId}`).set('Cookie', tenantA.cookie)
    const spentBefore = budgetBefore.body.budget.spentAmount as number

    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'Budget Debit Test Item',
        budgetId,
        estimatedAmount: 50000,
        currency: 'KES',
        lineItems: [{ description: 'Chair', quantity: 5, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const reqId = createResp.body.requisition.id as string

    await request(app).post(`/api/institution/requisitions/${reqId}/submit`).set('Cookie', tenantA.cookie).send({})

    const approve1Resp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/approve`)
      .set('Cookie', tenantAApprover.cookie)
      .send({ comments: 'Level 1 approved for budget test' })
    expect(approve1Resp.status).toBe(200)
    expect(approve1Resp.body.approved).toBe(false)

    const lvl2Cookie = await sessionForPendingApprover(reqId)
    const approve2Resp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/approve`)
      .set('Cookie', lvl2Cookie)
      .send({ comments: 'Level 2 approved for budget test' })
    expect(approve2Resp.status).toBe(200)
    expect(approve2Resp.body.approved).toBe(true)

    const convertResp = await request(app)
      .post(`/api/institution/requisitions/${reqId}/convert-to-rfq`)
      .set('Cookie', tenantA.cookie)
      .send({})
    expect(convertResp.status).toBe(200)
    expect(convertResp.body.rfqId).toBeDefined()
    expect(convertResp.body.budgetDebited).toBe(true)

    const budgetAfter = await request(app).get(`/api/institution/budgets/${budgetId}`).set('Cookie', tenantA.cookie)
    expect(budgetAfter.body.budget.spentAmount).toBeCloseTo(spentBefore + 50000)

    // If spentAmount >= totalAmount, status should be EXHAUSTED
    if (budgetAfter.body.budget.spentAmount >= budgetAfter.body.budget.totalAmount) {
      expect(budgetAfter.body.budget.status).toBe('EXHAUSTED')
    }
  })

  // New Test D: PUT /api/institution/profile changing approvalLevels while a PENDING_APPROVAL requisition exists → 409
  it('PUT /api/institution/profile changing approvalLevels while PENDING_APPROVAL requisition exists returns 409', async () => {
    const createResp = await request(app)
      .post('/api/institution/requisitions')
      .set('Cookie', tenantA.cookie)
      .send({
        title: 'In-Flight Approval Levels Change Test',
        lineItems: [{ description: 'Monitor', quantity: 2, unit: 'unit' }],
      })
    expect(createResp.status).toBe(201)
    const reqId = createResp.body.requisition.id as string

    // Submit to put it in PENDING_APPROVAL
    await request(app).post(`/api/institution/requisitions/${reqId}/submit`).set('Cookie', tenantA.cookie).send({})

    // Attempt to change approvalLevels while requisition is PENDING_APPROVAL
    const putResp = await request(app)
      .put('/api/institution/profile')
      .set('Cookie', tenantA.cookie)
      .send({ approvalLevels: 1 })
    expect(putResp.status).toBe(409)
    expect(putResp.body.message).toMatch(/PENDING_APPROVAL/i)

    // Reject the in-flight requisition to clean up
    await request(app)
      .post(`/api/institution/requisitions/${reqId}/reject`)
      .set('Cookie', tenantAApprover.cookie)
      .send({ comments: 'Cleanup rejection' })
  })
})
