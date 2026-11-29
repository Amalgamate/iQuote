import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

type Tenant = { organisationId: string; cookie: string }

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
  let rfqId!: string

  const createTenant = async (label: string, role: 'BUYER' | 'SUPPLIER'): Promise<Tenant> => {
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
        verificationStatus: role === 'BUYER' ? 'VERIFIED' : 'UNVERIFIED',
      },
    })
    return { organisationId: organisation.id, cookie: await createSessionCookie(user.id) }
  }

  beforeAll(async () => {
    buyerA = await createTenant('BuyerA', 'BUYER')
    buyerB = await createTenant('BuyerB', 'BUYER')
    supplier = await createTenant('Supplier', 'SUPPLIER')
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
})
