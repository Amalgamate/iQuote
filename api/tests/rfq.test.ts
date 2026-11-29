import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

type Tenant = { organisationId: string; cookie: string }
type ProfileOptions = {
  verificationStatus?: string
  pilotCohort?: boolean
  serviceCategories?: string[]
  coverageAreas?: string[]
  contactEmail?: string
}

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
