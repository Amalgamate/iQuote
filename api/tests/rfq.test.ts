import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import { startOfMonthEAT } from '../src/plans.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

type Tenant = { organisationId: string; cookie: string }
type ProfileOptions = {
  verificationStatus?: string
  pilotCohort?: boolean
  serviceCategories?: string[]
  coverageAreas?: string[]
  contactEmail?: string
}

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

describe('Marketplace RFQ creation and management', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let buyerA!: Tenant
  let buyerB!: Tenant
  let supplier!: Tenant
  let supplierA!: Tenant
  let supplierB!: Tenant
  let nonPilotSupplier!: Tenant
  let unverifiedPilotSupplier!: Tenant
  let wrongCategorySupplier!: Tenant
  let wrongAreaSupplier!: Tenant
  let rfqId!: string

  const createTenant = async (
    label: string,
    role: 'BUYER' | 'SUPPLIER' | 'BOTH',
    options: ProfileOptions = {},
  ): Promise<Tenant> => {
    const user = await prisma.user.create({
      data: {
        name: `Test RFQ ${label}`,
        email: `test-rfq-${label}-${testId}@example.test`,
        passwordHash: 'unused-rfq-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-RFQ-${label}-${testId}`,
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
    await prisma.marketplaceProfile.create({
      data: {
        organisationId: organisation.id,
        role,
        verificationStatus: options.verificationStatus ?? (role === 'BUYER' ? 'VERIFIED' : 'UNVERIFIED'),
        pilotCohort: options.pilotCohort ?? false,
        serviceCategories: options.serviceCategories ?? [],
        coverageAreas: options.coverageAreas ?? [],
        contactEmail: options.contactEmail,
      },
    })
    return { organisationId: organisation.id, cookie: await createSessionCookie(user.id) }
  }

  beforeAll(async () => {
    buyerA = await createTenant('BuyerA', 'BUYER', { contactEmail: `private-buyer-${testId}@example.test` })
    buyerB = await createTenant('BuyerB', 'BUYER')
    supplier = await createTenant('Supplier', 'SUPPLIER')
    supplierA = await createTenant('SupplierA', 'SUPPLIER', {
      verificationStatus: 'VERIFIED',
      pilotCohort: true,
      serviceCategories: ['PRINTING'],
      coverageAreas: ['Nairobi'],
    })
    supplierB = await createTenant('SupplierB', 'BOTH', {
      verificationStatus: 'VERIFIED',
      pilotCohort: true,
      serviceCategories: ['printing'],
      coverageAreas: ['NAIROBI'],
    })
    nonPilotSupplier = await createTenant('NonPilotSupplier', 'SUPPLIER', {
      verificationStatus: 'VERIFIED',
      serviceCategories: ['printing'],
      coverageAreas: ['Nairobi'],
    })
    unverifiedPilotSupplier = await createTenant('UnverifiedPilotSupplier', 'SUPPLIER', {
      verificationStatus: 'UNVERIFIED',
      pilotCohort: true,
      serviceCategories: ['printing'],
      coverageAreas: ['Nairobi'],
    })
    wrongCategorySupplier = await createTenant('WrongCategorySupplier', 'SUPPLIER', {
      verificationStatus: 'VERIFIED',
      pilotCohort: true,
      serviceCategories: ['branding'],
      coverageAreas: ['Nairobi'],
    })
    wrongAreaSupplier = await createTenant('WrongAreaSupplier', 'SUPPLIER', {
      verificationStatus: 'VERIFIED',
      pilotCohort: true,
      serviceCategories: ['printing'],
      coverageAreas: ['Mombasa'],
    })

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

  const rfqBody = (overrides: Record<string, unknown> = {}) => ({
    title: 'Print event materials',
    description: 'Produce branded materials for a company event.',
    category: 'printing',
    location: 'Nairobi',
    currency: 'KES',
    budgetAmount: '25000.00',
    budgetVisible: true,
    deadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    lineItems: [
      { description: 'A3 posters', quantity: '25', unit: 'copies', specification: 'Full colour, 170gsm' },
    ],
    ...overrides,
  })

  const createOpenRfq = async (buyer: Tenant = buyerA, overrides: Record<string, unknown> = {}) => {
    const draft = await request(app)
      .post('/api/marketplace/rfqs')
      .set('Cookie', buyer.cookie)
      .send(rfqBody(overrides))
    expect(draft.status).toBe(201)
    const published = await request(app)
      .post(`/api/marketplace/rfqs/${draft.body.rfq.id}/publish`)
      .set('Cookie', buyer.cookie)
    expect(published.status).toBe(200)
    return draft.body.rfq.id as string
  }

  it('creates an RFQ with ordered line items as a draft', async () => {
    const response = await request(app)
      .post('/api/marketplace/rfqs')
      .set('Cookie', buyerA.cookie)
      .send(rfqBody())

    expect(response.status).toBe(201)
    expect(response.body.rfq.status).toBe('DRAFT')
    expect(response.body.rfq.organisationId).toBe(buyerA.organisationId)
    expect(response.body.rfq.lineItems).toHaveLength(1)
    expect(response.body.rfq.lineItems[0]).toMatchObject({
      description: 'A3 posters',
      quantity: '25',
      sortPosition: 0,
    })
    rfqId = response.body.rfq.id
  })

  it('lists only RFQs owned by the active organisation', async () => {
    const foreign = await request(app)
      .post('/api/marketplace/rfqs')
      .set('Cookie', buyerB.cookie)
      .send(rfqBody({ title: 'Private request for Buyer B' }))
    expect(foreign.status).toBe(201)

    const response = await request(app)
      .get('/api/marketplace/rfqs')
      .set('Cookie', buyerA.cookie)

    expect(response.status).toBe(200)
    expect(response.body.rfqs.map((rfq: { id: string }) => rfq.id)).toContain(rfqId)
    expect(response.body.rfqs.map((rfq: { id: string }) => rfq.id)).not.toContain(foreign.body.rfq.id)
  })

  it('requires a buyer profile to create RFQs', async () => {
    const response = await request(app)
      .post('/api/marketplace/rfqs')
      .set('Cookie', supplier.cookie)
      .send(rfqBody())

    expect(response.status).toBe(403)
  })

  it('validates required fields and line items before publishing', async () => {
    const draft = await request(app)
      .post('/api/marketplace/rfqs')
      .set('Cookie', buyerA.cookie)
      .send(rfqBody({ title: '', category: '', lineItems: [] }))
    expect(draft.status).toBe(201)

    const response = await request(app)
      .post(`/api/marketplace/rfqs/${draft.body.rfq.id}/publish`)
      .set('Cookie', buyerA.cookie)

    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/title, category, and at least one line item/i)
  })

  it('does not expose another organisation’s RFQ, including invitation details', async () => {
    const response = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId}`)
      .set('Cookie', buyerB.cookie)

    expect(response.status).toBe(404)

    const ownRfq = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId}`)
      .set('Cookie', buyerA.cookie)
    expect(ownRfq.status).toBe(200)
    expect(ownRfq.body.rfq.invitationCount).toBe(0)
    expect(ownRfq.body.rfq.invitations).toBeUndefined()
  })

  it('allows draft edits, then enforces the published lifecycle', async () => {
    const edited = await request(app)
      .put(`/api/marketplace/rfqs/${rfqId}`)
      .set('Cookie', buyerA.cookie)
      .send(rfqBody({
        title: 'Updated print request',
        lineItems: [
          { description: 'Updated posters', quantity: '40', unit: 'copies', specification: 'Matte finish' },
          { description: 'Flyers', quantity: '100', unit: 'copies' },
        ],
      }))
    expect(edited.status).toBe(200)
    expect(edited.body.rfq.title).toBe('Updated print request')
    expect(edited.body.rfq.lineItems).toHaveLength(2)

    const published = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/publish`)
      .set('Cookie', buyerA.cookie)
    expect(published.status).toBe(200)
    expect(published.body.rfq.status).toBe('OPEN')

    const publishAgain = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/publish`)
      .set('Cookie', buyerA.cookie)
    const editOpen = await request(app)
      .put(`/api/marketplace/rfqs/${rfqId}`)
      .set('Cookie', buyerA.cookie)
      .send(rfqBody())
    const deleteOpen = await request(app)
      .delete(`/api/marketplace/rfqs/${rfqId}`)
      .set('Cookie', buyerA.cookie)

    expect(publishAgain.status).toBe(409)
    expect(editOpen.status).toBe(409)
    expect(deleteOpen.status).toBe(409)

    const closed = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/close`)
      .set('Cookie', buyerA.cookie)
    expect(closed.status).toBe(200)
    expect(closed.body.rfq.status).toBe('CLOSED')
  })

  it('matches only verified pilot suppliers by case-insensitive category and coverage, then excludes invited suppliers', async () => {
    const openRfqId = await createOpenRfq()
    const response = await request(app)
      .get(`/api/marketplace/rfqs/${openRfqId}/matches`)
      .set('Cookie', buyerA.cookie)

    expect(response.status).toBe(200)
    const matches = response.body.matches as Array<Record<string, unknown>>
    const matchedOrgIds = matches.map((match) => match.supplierOrgId)
    expect(matchedOrgIds).toContain(supplierA.organisationId)
    expect(matchedOrgIds).toContain(supplierB.organisationId)
    expect(matchedOrgIds).not.toContain(nonPilotSupplier.organisationId)
    expect(matchedOrgIds).not.toContain(unverifiedPilotSupplier.organisationId)
    expect(matchedOrgIds).not.toContain(wrongCategorySupplier.organisationId)
    expect(matchedOrgIds).not.toContain(wrongAreaSupplier.organisationId)
    expect(matches[0]).not.toHaveProperty('contactEmail')
    expect(matches[0]).not.toHaveProperty('contactPhone')

    const duplicateInvite = await request(app)
      .post(`/api/marketplace/rfqs/${openRfqId}/invite`)
      .set('Cookie', buyerA.cookie)
      .send({ supplierOrgIds: [supplierA.organisationId, ` ${supplierA.organisationId} `] })
    expect(duplicateInvite.status).toBe(400)

    const unverifiedInvite = await request(app)
      .post(`/api/marketplace/rfqs/${openRfqId}/invite`)
      .set('Cookie', buyerA.cookie)
      .send({ supplierOrgIds: [supplier.organisationId] })
    expect(unverifiedInvite.status).toBe(400)

    const invited = await request(app)
      .post(`/api/marketplace/rfqs/${openRfqId}/invite`)
      .set('Cookie', buyerA.cookie)
      .send({ supplierOrgIds: [supplierA.organisationId] })
    expect(invited.status).toBe(201)
    const refreshedMatches = await request(app)
      .get(`/api/marketplace/rfqs/${openRfqId}/matches`)
      .set('Cookie', buyerA.cookie)
    expect(refreshedMatches.body.matches.map((match: { supplierOrgId: string }) => match.supplierOrgId))
      .not.toContain(supplierA.organisationId)

    const foreignMatches = await request(app)
      .get(`/api/marketplace/rfqs/${await createOpenRfq(buyerB)}/matches`)
      .set('Cookie', buyerA.cookie)
    expect(foreignMatches.status).toBe(404)
  })

  it('keeps supplier invitation lists and details isolated and applies responses without exposing buyer or invitee data', async () => {
    const openRfqId = await createOpenRfq(buyerA, { budgetVisible: false })
    const created = await request(app)
      .post(`/api/marketplace/rfqs/${openRfqId}/invite`)
      .set('Cookie', buyerA.cookie)
      .send({ supplierOrgIds: [supplierA.organisationId, supplierB.organisationId] })
    expect(created.status).toBe(201)
    expect(created.body.invited).toBe(2)
    expect(created.body.invitations).toHaveLength(2)

    const supplierAList = await request(app)
      .get('/api/marketplace/invitations')
      .set('Cookie', supplierA.cookie)
    const supplierBList = await request(app)
      .get('/api/marketplace/invitations')
      .set('Cookie', supplierB.cookie)
    const invitationA = created.body.invitations.find((invitation: { supplierOrgId: string }) => invitation.supplierOrgId === supplierA.organisationId)
    const invitationB = created.body.invitations.find((invitation: { supplierOrgId: string }) => invitation.supplierOrgId === supplierB.organisationId)
    expect(supplierAList.status).toBe(200)
    expect(supplierBList.status).toBe(200)
    expect(supplierAList.body.invitations.map((invitation: { id: string }) => invitation.id)).toContain(invitationA.id)
    expect(supplierAList.body.invitations.map((invitation: { id: string }) => invitation.id)).not.toContain(invitationB.id)
    expect(supplierBList.body.invitations.map((invitation: { id: string }) => invitation.id)).toContain(invitationB.id)
    expect(supplierAList.body.invitations.find((invitation: { id: string }) => invitation.id === invitationA.id).proposal).toBeNull()
    expect(supplierAList.body.invitations[0].rfq.lineItemCount).toBe(1)
    expect(supplierAList.body.invitations[0].rfq).not.toHaveProperty('organisation')

    const detailA = await request(app)
      .get(`/api/marketplace/invitations/${invitationA.id}`)
      .set('Cookie', supplierA.cookie)
    expect(detailA.status).toBe(200)
    expect(detailA.body.invitation.rfq.lineItems).toHaveLength(1)
    expect(detailA.body.invitation.rfq.budgetAmount).toBeNull()
    expect(JSON.stringify(detailA.body)).not.toContain(supplierB.organisationId)
    expect(JSON.stringify(detailA.body)).not.toContain(`private-buyer-${testId}@example.test`)

    const crossSupplierDetail = await request(app)
      .get(`/api/marketplace/invitations/${invitationA.id}`)
      .set('Cookie', supplierB.cookie)
    expect(crossSupplierDetail.status).toBe(404)

    const accepted = await request(app)
      .post(`/api/marketplace/invitations/${invitationA.id}/accept`)
      .set('Cookie', supplierA.cookie)
    expect(accepted.status).toBe(200)
    expect(accepted.body.invitation).toMatchObject({ status: 'ACCEPTED', respondedAt: expect.any(String) })

    const declined = await request(app)
      .post(`/api/marketplace/invitations/${invitationB.id}/decline`)
      .set('Cookie', supplierB.cookie)
      .send({ reason: 'Capacity is full this month.' })
    expect(declined.status).toBe(200)
    expect(declined.body.invitation).toMatchObject({
      status: 'DECLINED',
      declineReason: 'Capacity is full this month.',
      respondedAt: expect.any(String),
    })
  })

  it('enforces a maximum of ten invitations per RFQ', async () => {
    const openRfqId = await createOpenRfq()
    const eligibleSuppliers = [supplierA, supplierB]
    for (let index = 0; index < 19; index += 1) {
      eligibleSuppliers.push(await createTenant(`LimitSupplier${index}`, 'SUPPLIER', {
        verificationStatus: 'VERIFIED',
        pilotCohort: true,
        serviceCategories: ['printing'],
        coverageAreas: ['Nairobi'],
      }))
    }
    const matches = await request(app)
      .get(`/api/marketplace/rfqs/${openRfqId}/matches`)
      .set('Cookie', buyerA.cookie)
    expect(matches.status).toBe(200)
    expect(matches.body.matches).toHaveLength(20)

    const firstTen = await request(app)
      .post(`/api/marketplace/rfqs/${openRfqId}/invite`)
      .set('Cookie', buyerA.cookie)
      .send({ supplierOrgIds: eligibleSuppliers.slice(0, 10).map((supplierTenant) => supplierTenant.organisationId) })
    expect(firstTen.status).toBe(201)
    expect(firstTen.body.invited).toBe(10)

    const eleventh = await request(app)
      .post(`/api/marketplace/rfqs/${openRfqId}/invite`)
      .set('Cookie', buyerA.cookie)
      .send({ supplierOrgIds: [eligibleSuppliers[10].organisationId] })
    expect(eleventh.status).toBe(409)
    expect(eleventh.body.message).toMatch(/no more than 10 invitations/i)
  })
})

describe('Marketplace proposals, awards, and purchase orders', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId2 = randomUUID()
  const userIds2: string[] = []
  const organisationIds2: string[] = []
  const disputeIds: string[] = []
  const attachmentStorageKeys: string[] = []
  let buyerP!: Tenant
  let buyerQ!: Tenant
  let supplierP!: Tenant
  let supplierQ!: Tenant
  let adminCookie!: string

  const createTenant2 = async (
    label: string,
    role: 'BUYER' | 'SUPPLIER' | 'BOTH',
    options: { contactEmail?: string } = {},
  ): Promise<Tenant> => {
    const user = await prisma.user.create({
      data: {
        name: `Test Proposal ${label}`,
        email: `test-proposal-${label}-${testId2}@example.test`,
        passwordHash: 'unused-proposal-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds2.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-PROPOSAL-${label}-${testId2}`,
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
    organisationIds2.push(organisation.id)
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    if (role === 'SUPPLIER' || role === 'BOTH') {
      await prisma.supplierSubscription.create({
        data: { organisationId: organisation.id, plan: 'ENTERPRISE', status: 'ACTIVE' },
      })
    }
    await prisma.marketplaceProfile.create({
      data: {
        organisationId: organisation.id,
        role,
        verificationStatus: role === 'BUYER' ? 'VERIFIED' : 'VERIFIED',
        pilotCohort: role !== 'BUYER',
        serviceCategories: role !== 'BUYER' ? ['printing'] : [],
        coverageAreas: role !== 'BUYER' ? ['Nairobi'] : [],
        contactEmail: options.contactEmail,
        contactPhone: options.contactEmail ? '+254700000001' : undefined,
      },
    })
    return { organisationId: organisation.id, cookie: await createSessionCookie(user.id) }
  }

  const rfqBody2 = () => ({
    title: 'Proposal test print job',
    description: 'Test print request for proposal tests.',
    category: 'printing',
    location: 'Nairobi',
    currency: 'KES',
    budgetAmount: '10000.00',
    budgetVisible: true,
    deadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    lineItems: [
      { description: 'A4 flyers', quantity: '50', unit: 'copies', specification: null },
    ],
  })

  const proposalBody = () => ({
    currency: 'KES',
    lineItems: [{ description: 'A4 flyers', quantity: 50, unit: 'copies', unitPrice: 20, taxRate: 16 }],
    notes: 'Ready to deliver within 3 days.',
    timeline: '3 business days',
  })

  const createOpenRfq = async (buyer: Tenant = buyerP) => {
    const draft = await request(app).post('/api/marketplace/rfqs').set('Cookie', buyer.cookie).send(rfqBody2())
    expect(draft.status).toBe(201)
    const rfqId = draft.body.rfq.id as string
    const published = await request(app).post(`/api/marketplace/rfqs/${rfqId}/publish`).set('Cookie', buyer.cookie)
    expect(published.status).toBe(200)
    return rfqId
  }

  const inviteOneSupplier = async (rfqId: string, buyer: Tenant, supplier: Tenant) => {
    const response = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/invite`)
      .set('Cookie', buyer.cookie)
      .send({ supplierOrgIds: [supplier.organisationId] })
    expect(response.status).toBe(201)
    return response.body.invitations[0].id as string
  }

  const setupOpenRfqWithInvitations = async (buyer: Tenant, suppliers: Tenant[]) => {
    const draft = await request(app)
      .post('/api/marketplace/rfqs')
      .set('Cookie', buyer.cookie)
      .send(rfqBody2())
    expect(draft.status).toBe(201)
    const rfqId = draft.body.rfq.id as string

    const published = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/publish`)
      .set('Cookie', buyer.cookie)
    expect(published.status).toBe(200)

    const invited = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/invite`)
      .set('Cookie', buyer.cookie)
      .send({ supplierOrgIds: suppliers.map((s) => s.organisationId) })
    expect(invited.status).toBe(201)

    const invitationIds: Record<string, string> = {}
    for (const invitation of invited.body.invitations as Array<{ id: string; supplierOrgId: string }>) {
      const supplier = suppliers.find((s) => s.organisationId === invitation.supplierOrgId)
      if (supplier) invitationIds[supplier.organisationId] = invitation.id
    }

    for (const supplier of suppliers) {
      const accepted = await request(app)
        .post(`/api/marketplace/invitations/${invitationIds[supplier.organisationId]}/accept`)
        .set('Cookie', supplier.cookie)
      expect(accepted.status).toBe(200)
    }

    return { rfqId, invitationIds }
  }

  beforeAll(async () => {
    buyerP = await createTenant2('BuyerP', 'BUYER')
    buyerQ = await createTenant2('BuyerQ', 'BUYER')
    supplierP = await createTenant2('SupplierP', 'SUPPLIER', {
      contactEmail: `supplier-p-${testId2}@example.test`,
    })
    supplierQ = await createTenant2('SupplierQ', 'SUPPLIER', {
      contactEmail: `supplier-q-${testId2}@example.test`,
    })
    const admin = await prisma.user.create({
      data: {
        name: 'RFQ Test Admin',
        email: `test-rfq-admin-${testId2}@example.test`,
        passwordHash: 'unused-rfq-test-hash',
        emailVerifiedAt: new Date(),
        role: 'SUPERADMIN',
        mfaEnabled: true,
        mfaEnabledAt: new Date(Date.now() - 60_000),
      },
    })
    userIds2.push(admin.id)
    adminCookie = await createSessionCookie(admin.id, new Date())
  })

  afterAll(async () => {
    if (disputeIds.length) {
      await prisma.superadminAuditEvent.deleteMany({ where: { targetType: 'MARKETPLACE_DISPUTE', targetId: { in: disputeIds } } })
    }
    const uploadsDir = process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads')
    await Promise.all(attachmentStorageKeys.map((key) => unlink(join(uploadsDir, 'marketplace-private', key)).catch(() => undefined)))
    if (organisationIds2.length) {
      await prisma.organisation.deleteMany({ where: { id: { in: organisationIds2 } } })
    }
    if (userIds2.length) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds2 } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds2 } } })
    }
  })

  it("Test 1 - supplier B cannot see supplier A's proposal", async () => {
    const { rfqId, invitationIds } = await setupOpenRfqWithInvitations(buyerP, [supplierP, supplierQ])

    // supplierP submits a proposal
    const submitResponse = await request(app)
      .post(`/api/marketplace/invitations/${invitationIds[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
      .send(proposalBody())
    expect(submitResponse.status).toBe(201)
    const applications = await request(app)
      .get('/api/marketplace/supplier/applications')
      .set('Cookie', supplierP.cookie)
      .query({ status: 'SUBMITTED' })
    expect(applications.status).toBe(200)
    expect(applications.body).toMatchObject({ totalCount: 1, page: 1, hasMore: false })
    expect(applications.body.applications[0]).toMatchObject({
      status: 'SUBMITTED',
      rfq: { id: rfqId },
    })
    expect(applications.body.applications[0]).not.toHaveProperty('lineItems')

    const otherSupplierApplications = await request(app)
      .get('/api/marketplace/supplier/applications')
      .set('Cookie', supplierQ.cookie)
    expect(otherSupplierApplications.status).toBe(200)
    expect(otherSupplierApplications.body.totalCount).toBe(0)

    const updatedInvitationList = await request(app)
      .get('/api/marketplace/invitations')
      .set('Cookie', supplierP.cookie)
    expect(updatedInvitationList.body.invitations.find((invitation: { id: string }) => invitation.id === invitationIds[supplierP.organisationId]).proposal.status).toBe('SUBMITTED')

    // supplierQ tries to access supplierP's invitation proposal — 404
    const crossAccess = await request(app)
      .get(`/api/marketplace/invitations/${invitationIds[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierQ.cookie)
    expect(crossAccess.status).toBe(404)

    // supplierQ checks their own invitation — no proposal yet, also 404
    const ownNoProposal = await request(app)
      .get(`/api/marketplace/invitations/${invitationIds[supplierQ.organisationId]}/proposal`)
      .set('Cookie', supplierQ.cookie)
    expect(ownNoProposal.status).toBe(404)

    // cleanup: delete test RFQ cascade by deleting org data is handled in afterAll
    await prisma.rFQ.delete({ where: { id: rfqId } })
  })

  it('Test 2 - award flow: proposal statuses update and audit entry is created', async () => {
    const { rfqId, invitationIds } = await setupOpenRfqWithInvitations(buyerP, [supplierP, supplierQ])

    const submitP = await request(app)
      .post(`/api/marketplace/invitations/${invitationIds[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
      .send(proposalBody())
    expect(submitP.status).toBe(201)
    const proposalPId = submitP.body.proposal.id as string

    const submitQ = await request(app)
      .post(`/api/marketplace/invitations/${invitationIds[supplierQ.organisationId]}/proposal`)
      .set('Cookie', supplierQ.cookie)
      .send(proposalBody())
    expect(submitQ.status).toBe(201)

    // Buyer awards supplierP's proposal only
    const awardResponse = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/award`)
      .set('Cookie', buyerP.cookie)
      .send({ awards: [{ proposalId: proposalPId }] })
    expect(awardResponse.status).toBe(200)
    expect(awardResponse.body.awarded[0].contactEmail).toEqual(expect.any(String))
    expect(awardResponse.body.awarded[0].contactEmail).not.toBeNull()

    // supplierP's proposal is AWARDED
    const proposalPStatus = await request(app)
      .get(`/api/marketplace/invitations/${invitationIds[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
    expect(proposalPStatus.status).toBe(200)
    expect(proposalPStatus.body.proposal.status).toBe('AWARDED')

    // supplierQ's proposal is REJECTED
    const proposalQStatus = await request(app)
      .get(`/api/marketplace/invitations/${invitationIds[supplierQ.organisationId]}/proposal`)
      .set('Cookie', supplierQ.cookie)
    expect(proposalQStatus.status).toBe(200)
    expect(proposalQStatus.body.proposal.status).toBe('REJECTED')

    // RFQ is AWARDED
    const rfqStatus = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId}`)
      .set('Cookie', buyerP.cookie)
    expect(rfqStatus.status).toBe(200)
    expect(rfqStatus.body.rfq.status).toBe('AWARDED')

    // Audit entry exists
    const audit = await prisma.marketplaceAudit.findFirst({ where: { rfqId, event: 'RFQ_AWARDED' } })
    expect(audit).not.toBeNull()

    // keep rfqId for Test 3
    return rfqId
  })

  it('Test 3 - PO number format and sequence', async () => {
    // First RFQ: award → generate PO
    const { rfqId: rfqId1, invitationIds: invIds1 } = await setupOpenRfqWithInvitations(buyerP, [supplierP])

    await request(app)
      .post(`/api/marketplace/invitations/${invIds1[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
      .send(proposalBody())

    const proposals1 = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId1}/proposals`)
      .set('Cookie', buyerP.cookie)
    const proposalId1 = (proposals1.body.proposals as Array<{ id: string }>)[0].id

    await request(app)
      .post(`/api/marketplace/rfqs/${rfqId1}/award`)
      .set('Cookie', buyerP.cookie)
      .send({ awards: [{ proposalId: proposalId1 }] })

    const po1Response = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId1}/purchase-orders`)
      .set('Cookie', buyerP.cookie)
    expect(po1Response.status).toBe(201)
    const firstPurchaseOrder = (po1Response.body.purchaseOrders as Array<{
      poNumber: string
      deliveries: Array<{ status: string }>
    }>)[0]
    const po1Number = firstPurchaseOrder.poNumber
    expect(po1Number).toMatch(/^PO-\d{4}-\d{4}$/)
    expect(firstPurchaseOrder.deliveries).toMatchObject([{ status: 'PENDING' }])

    // Second RFQ: separate cycle, then generate PO, number must be incremented
    const { rfqId: rfqId2, invitationIds: invIds2 } = await setupOpenRfqWithInvitations(buyerP, [supplierP])

    await request(app)
      .post(`/api/marketplace/invitations/${invIds2[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
      .send(proposalBody())

    const proposals2 = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId2}/proposals`)
      .set('Cookie', buyerP.cookie)
    const proposalId2 = (proposals2.body.proposals as Array<{ id: string }>)[0].id

    await request(app)
      .post(`/api/marketplace/rfqs/${rfqId2}/award`)
      .set('Cookie', buyerP.cookie)
      .send({ awards: [{ proposalId: proposalId2 }] })

    const po2Response = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId2}/purchase-orders`)
      .set('Cookie', buyerP.cookie)
    expect(po2Response.status).toBe(201)
    const po2Number = (po2Response.body.purchaseOrders as Array<{ poNumber: string }>)[0].poNumber
    expect(po2Number).toMatch(/^PO-\d{4}-\d{4}$/)

    // The sequence part of po2 must be greater than po1
    const seq1 = parseInt(po1Number.split('-')[2], 10)
    const seq2 = parseInt(po2Number.split('-')[2], 10)
    expect(seq2).toBeGreaterThan(seq1)

    await prisma.rFQ.deleteMany({ where: { id: { in: [rfqId1, rfqId2] } } })
  })

  it("Test 4 - buyer cannot see another buyer's POs", async () => {
    // Set up an RFQ awarded by buyerP to generate a PO
    const { rfqId, invitationIds } = await setupOpenRfqWithInvitations(buyerP, [supplierP])

    await request(app)
      .post(`/api/marketplace/invitations/${invitationIds[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
      .send(proposalBody())

    const proposals = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId}/proposals`)
      .set('Cookie', buyerP.cookie)
    const proposalId = (proposals.body.proposals as Array<{ id: string }>)[0].id

    await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/award`)
      .set('Cookie', buyerP.cookie)
      .send({ awards: [{ proposalId }] })

    const poResponse = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/purchase-orders`)
      .set('Cookie', buyerP.cookie)
    expect(poResponse.status).toBe(201)
    const buyerAPoId = (poResponse.body.purchaseOrders as Array<{ id: string }>)[0].id

    // buyerQ lists their own POs — must not contain buyerP's PO
    const buyerQList = await request(app)
      .get('/api/purchase-orders')
      .set('Cookie', buyerQ.cookie)
    expect(buyerQList.status).toBe(200)
    const listedIds = (buyerQList.body.purchaseOrders as Array<{ id: string }>).map((po) => po.id)
    expect(listedIds).not.toContain(buyerAPoId)

    // buyerQ directly accesses buyerP's PO — 404
    const crossAccess = await request(app)
      .get(`/api/purchase-orders/${buyerAPoId}`)
      .set('Cookie', buyerQ.cookie)
    expect(crossAccess.status).toBe(404)

    await prisma.rFQ.delete({ where: { id: rfqId } })
  })

  it('tracks supplier dispatch and buyer delivery confirmation with tenant isolation', async () => {
    const po = await prisma.purchaseOrder.create({
      data: {
        organisationId: buyerP.organisationId,
        supplierOrgId: supplierP.organisationId,
        poNumber: `PO-${testId2.slice(0, 8)}-DELIVERY`,
        status: 'ISSUED',
        lineItems: [{ description: 'A4 flyers', quantity: '50', unit: 'copies', unitPrice: '20.00', taxRate: '0', amount: '1000.00' }],
        currency: 'KES',
        subtotal: '1000.00',
        taxTotal: '0.00',
        total: '1000.00',
        deliveries: { create: {} },
      },
      include: { deliveries: true },
    })
    const deliveryId = po.deliveries[0].id

    const acceptedPo = await request(app)
      .post(`/api/purchase-orders/${po.id}/acknowledge`)
      .set('Cookie', supplierP.cookie)
    expect(acceptedPo.status).toBe(200)
    expect(acceptedPo.body.purchaseOrder.status).toBe('ACCEPTED')
    expect(acceptedPo.body.purchaseOrder.acknowledgedAt).toBeTruthy()
    const fulfilledPo = await request(app)
      .post(`/api/purchase-orders/${po.id}/fulfil`)
      .set('Cookie', supplierP.cookie)
    expect(fulfilledPo.status).toBe(200)
    expect(fulfilledPo.body.purchaseOrder.status).toBe('FULFILLED')

    const supplierList = await request(app)
      .get('/api/purchase-orders')
      .set('Cookie', supplierP.cookie)
    expect(supplierList.status).toBe(200)
    expect(supplierList.body.viewerOrganisationId).toBe(supplierP.organisationId)
    expect(supplierList.body.purchaseOrders.map((item: { id: string }) => item.id)).toContain(po.id)

    const otherSupplierList = await request(app)
      .get('/api/purchase-orders')
      .set('Cookie', supplierQ.cookie)
    expect(otherSupplierList.status).toBe(200)
    expect(otherSupplierList.body.purchaseOrders.map((item: { id: string }) => item.id)).not.toContain(po.id)

    const otherSupplierDispatch = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/dispatch`)
      .set('Cookie', supplierQ.cookie)
    expect(otherSupplierDispatch.status).toBe(404)

    const dispatch = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/dispatch`)
      .set('Cookie', supplierP.cookie)
      .send({ trackingRef: 'TRACK-001', deliveryNotes: 'First shipment' })
    expect(dispatch.status).toBe(200)
    expect(dispatch.body.purchaseOrder.deliveries[0]).toMatchObject({
      status: 'DISPATCHED',
      trackingRef: 'TRACK-001',
      deliveryNotes: 'First shipment',
    })
    expect(dispatch.body.purchaseOrder.deliveries[0].dispatchedAt).toBeTruthy()

    const wrongBuyer = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/confirm`)
      .set('Cookie', buyerQ.cookie)
      .send({ status: 'PARTIAL' })
    expect(wrongBuyer.status).toBe(404)

    const partial = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/confirm`)
      .set('Cookie', buyerP.cookie)
      .send({ status: 'PARTIAL' })
    expect(partial.status).toBe(200)
    expect(partial.body.purchaseOrder.deliveries[0]).toMatchObject({
      status: 'PARTIAL',
      confirmedBy: expect.any(String),
    })
    expect(partial.body.purchaseOrder.deliveries[0].confirmedAt).toBeTruthy()
    expect(partial.body.purchaseOrder.deliveries[0].deliveredAt).toBeTruthy()
    expect(await prisma.invoice.findUnique({ where: { sourcePurchaseOrderId: po.id } })).toBeNull()

    const secondDelivery = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries`)
      .set('Cookie', supplierP.cookie)
      .send({})
    expect(secondDelivery.status).toBe(201)
    const secondPendingDelivery = secondDelivery.body.purchaseOrder.deliveries.find(
      (item: { status: string }) => item.status === 'PENDING',
    )
    expect(secondPendingDelivery).toBeDefined()
    const secondDeliveryId = secondPendingDelivery.id

    const duplicatePending = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries`)
      .set('Cookie', supplierP.cookie)
      .send({})
    expect(duplicatePending.status).toBe(409)

    const secondDispatch = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${secondDeliveryId}/dispatch`)
      .set('Cookie', supplierP.cookie)
    expect(secondDispatch.status).toBe(200)
    const delivered = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${secondDeliveryId}/confirm`)
      .set('Cookie', buyerP.cookie)
      .send({ status: 'DELIVERED' })
    expect(delivered.status).toBe(200)
    expect(delivered.body.purchaseOrder.deliveries.find(
      (item: { id: string }) => item.id === secondDeliveryId,
    ).status).toBe('DELIVERED')
    expect(delivered.body.invoiceDraftCreated).toBe(true)
    expect(delivered.body.purchaseOrder.status).toBe('ACKNOWLEDGED')
    expect(delivered.body.purchaseOrder.receivedAt).toBeTruthy()
    expect(delivered.body.purchaseOrder.invoice).toBeUndefined()
    const supplierInvoice = await prisma.invoice.findUnique({ where: { sourcePurchaseOrderId: po.id } })
    expect(supplierInvoice).toMatchObject({
      organisationId: supplierP.organisationId,
      status: 'DRAFT',
      sourcePurchaseOrderId: po.id,
    })
  })

  it('keeps delivery evidence and dispute conversations private to PO participants and superadmins', async () => {
    const po = await prisma.purchaseOrder.create({
      data: {
        organisationId: buyerP.organisationId,
        supplierOrgId: supplierP.organisationId,
        poNumber: `PO-${testId2.slice(0, 8)}-EVIDENCE`,
        status: 'FULFILLED',
        lineItems: [{ description: 'Custom folders', quantity: '20', unit: 'pieces', unitPrice: '50.00', taxRate: '0', amount: '1000.00' }],
        currency: 'KES',
        subtotal: '1000.00',
        taxTotal: '0.00',
        total: '1000.00',
        deliveries: { create: {} },
      },
      include: { deliveries: true },
    })
    const deliveryId = po.deliveries[0].id
    const pdf = Buffer.from('%PDF-1.4\n', 'ascii').toString('base64')
    const deliveryEvidence = await request(app)
      .post(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/attachments`)
      .set('Cookie', supplierP.cookie)
      .send({ filename: 'packing-slip.pdf', mimeType: 'application/pdf', contentBase64: pdf })
    expect(deliveryEvidence.status).toBe(201)
    expect(deliveryEvidence.body.attachment).toMatchObject({
      originalFilename: 'packing-slip.pdf',
      mimeType: 'application/pdf',
      uploaderName: expect.any(String),
    })
    expect(deliveryEvidence.body.attachment).not.toHaveProperty('storageKey')
    const storedDeliveryEvidence = await prisma.pODeliveryAttachment.findUniqueOrThrow({ where: { id: deliveryEvidence.body.attachment.id } })
    attachmentStorageKeys.push(storedDeliveryEvidence.storageKey)

    const buyerDownload = await request(app)
      .get(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/attachments/${storedDeliveryEvidence.id}`)
      .set('Cookie', buyerP.cookie)
    expect(buyerDownload.status).toBe(200)
    expect(buyerDownload.body.toString('ascii')).toBe('%PDF-1.4\n')

    const unrelatedDownload = await request(app)
      .get(`/api/purchase-orders/${po.id}/deliveries/${deliveryId}/attachments/${storedDeliveryEvidence.id}`)
      .set('Cookie', supplierQ.cookie)
    expect(unrelatedDownload.status).toBe(404)
    const publicUploadPath = await request(app).get(`/uploads/marketplace-private/${storedDeliveryEvidence.storageKey}`)
    expect(publicUploadPath.status).toBe(404)

    const created = await request(app)
      .post(`/api/purchase-orders/${po.id}/disputes`)
      .set('Cookie', buyerP.cookie)
      .send({ type: 'ITEMS_INCORRECT', description: 'The delivered folders do not match the approved sample.' })
    expect(created.status).toBe(201)
    const disputeId = created.body.dispute.id as string
    disputeIds.push(disputeId)
    const supplierDispute = await request(app)
      .post(`/api/purchase-orders/${po.id}/disputes`)
      .set('Cookie', supplierP.cookie)
      .send({ type: 'OTHER', description: 'We need to document the agreed replacement delivery date.' })
    expect(supplierDispute.status).toBe(201)
    disputeIds.push(supplierDispute.body.dispute.id as string)
    expect(supplierDispute.body.dispute.raisedByOrganisationId).toBe(supplierP.organisationId)

    const supplierDetail = await request(app)
      .get(`/api/marketplace/disputes/${disputeId}`)
      .set('Cookie', supplierP.cookie)
    expect(supplierDetail.status).toBe(200)
    expect(supplierDetail.body.dispute).toMatchObject({
      id: disputeId,
      purchaseOrder: { id: po.id, poNumber: po.poNumber },
      status: 'OPEN',
    })
    expect(supplierDetail.body.dispute.purchaseOrder).not.toHaveProperty('invoice')

    const unrelatedDetail = await request(app)
      .get(`/api/marketplace/disputes/${disputeId}`)
      .set('Cookie', buyerQ.cookie)
    expect(unrelatedDetail.status).toBe(404)

    const message = await request(app)
      .post(`/api/marketplace/disputes/${disputeId}/messages`)
      .set('Cookie', supplierP.cookie)
      .send({ body: 'We will replace the affected folders and confirm the revised delivery date.' })
    expect(message.status).toBe(201)
    expect(message.body.dispute.messages).toHaveLength(1)
    expect(message.body.dispute.messages[0]).toMatchObject({
      authorRole: 'SUPPLIER',
      body: 'We will replace the affected folders and confirm the revised delivery date.',
    })

    const disputeEvidence = await request(app)
      .post(`/api/marketplace/disputes/${disputeId}/attachments`)
      .set('Cookie', buyerP.cookie)
      .send({ filename: 'approved-sample.pdf', mimeType: 'application/pdf', contentBase64: pdf })
    expect(disputeEvidence.status).toBe(201)
    const storedDisputeEvidence = await prisma.marketplaceDisputeAttachment.findUniqueOrThrow({ where: { id: disputeEvidence.body.attachment.id } })
    attachmentStorageKeys.push(storedDisputeEvidence.storageKey)

    const adminQueue = await request(app)
      .get('/api/superadmin/marketplace/disputes?status=OPEN')
      .set('Cookie', adminCookie)
    expect(adminQueue.status).toBe(200)
    expect(adminQueue.body.disputes.map((item: { id: string }) => item.id)).toContain(disputeId)

    const updated = await request(app)
      .post(`/api/superadmin/marketplace/disputes/${disputeId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'UNDER_REVIEW' })
    expect(updated.status).toBe(200)
    expect(updated.body.dispute.status).toBe('UNDER_REVIEW')
    expect(await prisma.superadminAuditEvent.findFirst({
      where: { targetType: 'MARKETPLACE_DISPUTE', targetId: disputeId, action: 'MARKETPLACE_DISPUTE_STATUS_UPDATED' },
    })).not.toBeNull()

    const adminMessage = await request(app)
      .post(`/api/marketplace/disputes/${disputeId}/messages`)
      .set('Cookie', adminCookie)
      .send({ body: 'We are reviewing the delivery evidence and will update this case.' })
    expect(adminMessage.status).toBe(201)
    expect(adminMessage.body.dispute.messages.at(-1)).toMatchObject({ authorRole: 'SUPERADMIN' })
    expect(await prisma.superadminAuditEvent.findFirst({
      where: { targetType: 'MARKETPLACE_DISPUTE', targetId: disputeId, action: 'MARKETPLACE_DISPUTE_MESSAGE_POSTED' },
    })).not.toBeNull()

    const resolved = await request(app)
      .post(`/api/superadmin/marketplace/disputes/${disputeId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'RESOLVED' })
    expect(resolved.status).toBe(200)
    expect(resolved.body.dispute.resolvedAt).toBeTruthy()
    const reopened = await request(app)
      .post(`/api/superadmin/marketplace/disputes/${disputeId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'ESCALATED' })
    expect(reopened.status).toBe(409)
    const messageAfterResolution = await request(app)
      .post(`/api/marketplace/disputes/${disputeId}/messages`)
      .set('Cookie', supplierP.cookie)
      .send({ body: 'This update should not be accepted after resolution.' })
    expect(messageAfterResolution.status).toBe(409)

    const adminEvidence = await request(app)
      .get(`/api/marketplace/disputes/${disputeId}/attachments/${storedDisputeEvidence.id}`)
      .set('Cookie', adminCookie)
    expect(adminEvidence.status).toBe(200)
    expect(adminEvidence.body.toString('ascii')).toBe('%PDF-1.4\n')
  })

  it('enforces supplier monthly allowances and lets PRO suppliers accept beyond the free allowance', async () => {
    const rfqId = await createOpenRfq()
    const invitationId = await inviteOneSupplier(rfqId, buyerP, supplierP)
    await prisma.supplierSubscription.update({
      where: { organisationId: supplierP.organisationId },
      data: { plan: 'FREE', status: 'ACTIVE', invitationsUsedThisMonth: 5, invitationsMonthStart: startOfMonthEAT(), currentPeriodEnd: null },
    })
    await prisma.leadCredit.upsert({
      where: { organisationId: supplierP.organisationId },
      create: { organisationId: supplierP.organisationId, balance: 0 },
      update: { balance: 0 },
    })

    const blocked = await request(app)
      .post(`/api/marketplace/invitations/${invitationId}/accept`)
      .set('Cookie', supplierP.cookie)
    expect(blocked.status).toBe(402)
    expect(blocked.body.code).toBe('SUPPLIER_INVITATION_LIMIT')

    await prisma.supplierSubscription.update({
      where: { organisationId: supplierP.organisationId },
      data: { plan: 'PRO', invitationsUsedThisMonth: 49, currentPeriodEnd: new Date(Date.now() + 30 * 86400000) },
    })
    const accepted = await request(app)
      .post(`/api/marketplace/invitations/${invitationId}/accept`)
      .set('Cookie', supplierP.cookie)
    expect(accepted.status).toBe(200)
    const updated = await prisma.supplierSubscription.findUniqueOrThrow({ where: { organisationId: supplierP.organisationId } })
    expect(updated.invitationsUsedThisMonth).toBe(50)
  })

  it('deducts a lead credit after the free allowance and refunds it when the buyer closes before proposals', async () => {
    const rfqId = await createOpenRfq()
    const invitationId = await inviteOneSupplier(rfqId, buyerP, supplierP)
    await prisma.supplierSubscription.update({
      where: { organisationId: supplierP.organisationId },
      data: { plan: 'FREE', status: 'ACTIVE', invitationsUsedThisMonth: 5, invitationsMonthStart: startOfMonthEAT(), currentPeriodEnd: null },
    })
    await prisma.leadCredit.upsert({
      where: { organisationId: supplierP.organisationId },
      create: { organisationId: supplierP.organisationId, balance: 3 },
      update: { balance: 3 },
    })

    const accepted = await request(app)
      .post(`/api/marketplace/invitations/${invitationId}/accept`)
      .set('Cookie', supplierP.cookie)
    expect(accepted.status).toBe(200)
    expect((await prisma.leadCredit.findUniqueOrThrow({ where: { organisationId: supplierP.organisationId } })).balance).toBe(2)
    expect(await prisma.leadCreditTransaction.findFirst({ where: { invitationId, type: 'DEDUCTION', amount: -1 } })).toBeTruthy()

    const closed = await request(app).post(`/api/marketplace/rfqs/${rfqId}/close`).set('Cookie', buyerP.cookie)
    expect(closed.status).toBe(200)
    expect((await prisma.leadCredit.findUniqueOrThrow({ where: { organisationId: supplierP.organisationId } })).balance).toBe(3)
    expect(await prisma.leadCreditTransaction.findFirst({ where: { invitationId, type: 'REFUND', amount: 1 } })).toBeTruthy()
  })

  it('ranks featured suppliers first and applies an enterprise supplier-pool boost', async () => {
    await prisma.featuredListing.create({
      data: {
        organisationId: supplierQ.organisationId,
        category: 'PRINTING',
        priority: 20,
        startDate: new Date(Date.now() - 86400000),
        endDate: new Date(Date.now() + 86400000),
        grantedBy: 'test-superadmin',
      },
    })
    const rfqId = await createOpenRfq()
    const matches = await request(app).get(`/api/marketplace/rfqs/${rfqId}/matches`).set('Cookie', buyerP.cookie)
    expect(matches.status).toBe(200)
    expect(matches.body.matches[0]).toMatchObject({ supplierOrgId: supplierQ.organisationId, featured: true })

    const now = new Date()
    await prisma.enterpriseAccount.upsert({
      where: { organisationId: buyerP.organisationId },
      create: {
        organisationId: buyerP.organisationId,
        accountManager: 'Test Manager',
        accountManagerEmail: 'manager@example.test',
        contractStart: new Date(now.getTime() - 86400000),
        contractEnd: new Date(now.getTime() + 30 * 86400000),
        monthlyRFQLimit: 0,
        dedicatedSupplierPool: [supplierP.organisationId],
        priorityMatching: true,
        createdBy: 'test-superadmin',
      },
      update: { dedicatedSupplierPool: [supplierP.organisationId], priorityMatching: true, status: 'ACTIVE' },
    })
    await prisma.rFQ.update({ where: { id: rfqId }, data: { priorityMatching: true } })
    const pooledMatches = await request(app).get(`/api/marketplace/rfqs/${rfqId}/matches`).set('Cookie', buyerP.cookie)
    expect(pooledMatches.body.matches[0].supplierOrgId).toBe(supplierP.organisationId)
  })

  it('enforces the enterprise monthly RFQ limit', async () => {
    const limitBuyer = await createTenant2('LimitBuyer', 'BUYER')
    const now = new Date()
    await prisma.enterpriseAccount.upsert({
      where: { organisationId: limitBuyer.organisationId },
      create: {
        organisationId: limitBuyer.organisationId,
        accountManager: 'Test Manager',
        accountManagerEmail: 'manager@example.test',
        contractStart: new Date(now.getTime() - 86400000),
        contractEnd: new Date(now.getTime() + 30 * 86400000),
        monthlyRFQLimit: 1,
        dedicatedSupplierPool: [],
        createdBy: 'test-superadmin',
      },
      update: { monthlyRFQLimit: 1, contractStart: new Date(now.getTime() - 86400000), contractEnd: new Date(now.getTime() + 30 * 86400000), status: 'ACTIVE' },
    })
    const first = await request(app).post('/api/marketplace/rfqs').set('Cookie', limitBuyer.cookie).send(rfqBody2())
    expect(first.status).toBe(201)
    const second = await request(app).post('/api/marketplace/rfqs').set('Cookie', limitBuyer.cookie).send(rfqBody2())
    expect(second.status).toBe(403)
    expect(second.body.code).toBe('PLAN_LIMIT_REACHED')
    const enterprise = await request(app).get('/api/marketplace/enterprise').set('Cookie', limitBuyer.cookie)
    expect(enterprise.body.rfqsRemaining).toBe(0)
  })

  it('calculates buyer platform fees when issuing a PO and hides them from suppliers', async () => {
    const { rfqId, invitationIds } = await setupOpenRfqWithInvitations(buyerP, [supplierP])
    await prisma.platformConfig.upsert({
      where: { key: 'transaction_fee_percent' },
      create: { key: 'transaction_fee_percent', value: '0.0150' },
      update: { value: '0.0150' },
    })
    const proposal = await request(app)
      .post(`/api/marketplace/invitations/${invitationIds[supplierP.organisationId]}/proposal`)
      .set('Cookie', supplierP.cookie)
      .send({ currency: 'KES', lineItems: [{ description: 'Bulk printing', quantity: 1, unit: 'job', unitPrice: 100000, taxRate: 0 }] })
    expect(proposal.status).toBe(201)
    const awarded = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/award`)
      .set('Cookie', buyerP.cookie)
      .send({ awards: [{ proposalId: proposal.body.proposal.id }] })
    expect(awarded.status).toBe(200)
    const issued = await request(app)
      .post(`/api/marketplace/rfqs/${rfqId}/purchase-orders`)
      .set('Cookie', buyerP.cookie)
    expect(issued.status).toBe(201)
    const po = issued.body.purchaseOrders[0]
    expect(po.platformFee).toMatchObject({ status: 'PENDING', currency: 'KES' })
    expect(Number(po.platformFee.feeAmount)).toBe(1500)

    const buyerFee = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId}/purchase-orders/${po.id}/fee`)
      .set('Cookie', buyerP.cookie)
    expect(buyerFee.status).toBe(200)
    expect(buyerFee.body.fee.feeAmount).toBe(1500)
    const supplierFee = await request(app)
      .get(`/api/marketplace/rfqs/${rfqId}/purchase-orders/${po.id}/fee`)
      .set('Cookie', supplierP.cookie)
    expect(supplierFee.status).toBe(403)
    await prisma.platformConfig.update({ where: { key: 'transaction_fee_percent' }, data: { value: '0.0000' } })
  })
})
