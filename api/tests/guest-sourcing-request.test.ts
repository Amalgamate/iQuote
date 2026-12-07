import { randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

/**
 * `POST /api/public/marketplace/guest-rfqs` — a sourcing request submitted by a
 * visitor with no account.
 *
 * These cover the failure modes that are invisible from the browser: a request
 * that is created and then silently never reaches anyone, and a rejected
 * request that still leaves a row behind.
 */

const TEST_DB = Boolean(process.env.DATABASE_URL)
const GUEST_BUYER_EMAIL = 'guest-buyer@iquote.internal'

describe('Guest sourcing request', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  const rfqIds: string[] = []

  let supplierOrgId: string
  let unlistedOrgId: string

  async function createSupplier(label: string, pilotCohort: boolean) {
    const user = await prisma.user.create({
      data: {
        name: `Guest test ${label}`,
        email: `test-guest-${label}-${testId}@example.test`,
        passwordHash: 'unused-guest-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: { name: `TEST-GUEST-${label}-${testId}`, ownerId: user.id, currency: 'KES', country: 'Kenya' },
    })
    organisationIds.push(organisation.id)
    await prisma.marketplaceProfile.create({
      data: {
        organisationId: organisation.id,
        role: 'SUPPLIER',
        verificationStatus: 'VERIFIED',
        displayName: `${label} Supplier`,
        serviceCategories: ['printing'],
        coverageAreas: ['Nairobi'],
        contactEmail: `supplier-${label}-${testId}@example.test`,
        rfqEmailOptIn: false,
        pilotCohort,
        verifiedAt: new Date(),
      },
    })
    return organisation.id
  }

  beforeAll(async () => {
    supplierOrgId = await createSupplier('Pilot', true)
    unlistedOrgId = await createSupplier('NotPilot', false)
  })

  afterAll(async () => {
    const guestRequests = await prisma.guestSourcingRequest.findMany({
      where: { email: { contains: testId } },
      select: { rfqId: true },
    })
    const ids = [...rfqIds, ...guestRequests.map((row) => row.rfqId).filter((id): id is string => Boolean(id))]
    if (ids.length) {
      await prisma.rFQInvitation.deleteMany({ where: { rfqId: { in: ids } } })
      await prisma.rFQLineItem.deleteMany({ where: { rfqId: { in: ids } } })
      await prisma.guestSourcingRequest.deleteMany({ where: { rfqId: { in: ids } } })
      await prisma.rFQ.deleteMany({ where: { id: { in: ids } } })
    }
    // The guest workspace is shared and long-lived; leave it in place.
    if (organisationIds.length) {
      await prisma.marketplaceProfile.deleteMany({ where: { organisationId: { in: organisationIds } } })
      await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    }
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  const baseBody = (overrides: Record<string, unknown> = {}) => ({
    email: `buyer-${testId}@example.test`,
    // The WhatsApp number is required: it is what a supplier quotes to.
    phone: '+254712345678',
    title: 'Office chairs and desks',
    description: 'For a new office fit-out.',
    category: 'printing',
    location: 'Nairobi',
    currency: 'KES',
    lineItems: [{ description: 'Office chair', quantity: '50', unit: 'unit', specification: '' }],
    supplierOrgIds: [supplierOrgId],
    emailSupplierOrgIds: [],
    ...overrides,
  })

  it('creates an open RFQ owned by the guest workspace and invites the selected supplier', async () => {
    const response = await request(app).post('/api/public/marketplace/guest-rfqs').send(baseBody())
    expect(response.status).toBe(201)
    expect(response.body.invited).toBe(1)
    rfqIds.push(response.body.rfqId)

    const rfq = await prisma.rFQ.findUnique({
      where: { id: response.body.rfqId },
      include: { organisation: { include: { owner: true } }, invitations: true, guestRequest: true, lineItems: true },
    })
    expect(rfq?.status).toBe('OPEN')
    expect(rfq?.organisation.owner.email).toBe(GUEST_BUYER_EMAIL)
    expect(rfq?.invitations).toHaveLength(1)
    expect(rfq?.invitations[0].supplierOrgId).toBe(supplierOrgId)
    expect(rfq?.guestRequest?.email).toBe(`buyer-${testId}@example.test`)
    expect(rfq?.lineItems).toHaveLength(1)
  })

  it('rejects a supplier outside the pilot cohort without creating a request', async () => {
    const before = await prisma.guestSourcingRequest.count({ where: { email: `buyer-${testId}@example.test` } })
    const response = await request(app)
      .post('/api/public/marketplace/guest-rfqs')
      .send(baseBody({ supplierOrgIds: [unlistedOrgId], emailSupplierOrgIds: [] }))
    expect(response.status).toBe(400)

    const after = await prisma.guestSourcingRequest.count({ where: { email: `buyer-${testId}@example.test` } })
    // The regression this guards: the old code created the RFQ first and only
    // then found the supplier invalid, leaving an unquotable request behind.
    expect(after).toBe(before)
  })

  it('trims contact-channel ids before the allow-list check', async () => {
    const response = await request(app)
      .post('/api/public/marketplace/guest-rfqs')
      .send(baseBody({ emailSupplierOrgIds: [`  ${supplierOrgId}  `] }))
    expect(response.status).toBe(201)
    rfqIds.push(response.body.rfqId)
    // The supplier has not opted in to RFQ email, so nothing is sent — but the
    // id must have been accepted rather than silently dropped.
    expect(response.body.emailSkipped).toBe(1)
  })

  /**
   * The WhatsApp number is the one contact that has to be there.
   *
   * A supplier quotes to a number, so a request without one leaves them no
   * way to reply to the buyer. Email is optional on top of it.
   */
  it('rejects a request with no phone', async () => {
    const response = await request(app)
      .post('/api/public/marketplace/guest-rfqs')
      .send(baseBody({ email: `buyer-${testId}@example.test`, phone: '' }))
    expect(response.status).toBe(400)
    expect(response.body.message).toContain('WhatsApp number')
  })

  it('accepts a request with a phone and no email', async () => {
    const response = await request(app)
      .post('/api/public/marketplace/guest-rfqs')
      .send(baseBody({ email: '', supplierOrgIds: [], emailSupplierOrgIds: [] }))
    expect(response.status).toBe(201)
    rfqIds.push(response.body.rfqId)
  })

  it('rejects a phone number that is not one', async () => {
    const response = await request(app)
      .post('/api/public/marketplace/guest-rfqs')
      .send(baseBody({ phone: 'not-a-number', supplierOrgIds: [], emailSupplierOrgIds: [] }))
    expect(response.status).toBe(400)
    expect(response.body.message).toContain('valid WhatsApp number')
  })

  it('accepts a request with no supplier so it can be routed manually', async () => {
    const response = await request(app)
      .post('/api/public/marketplace/guest-rfqs')
      .send(baseBody({ supplierOrgIds: [], emailSupplierOrgIds: [] }))
    expect(response.status).toBe(201)
    expect(response.body.invited).toBe(0)
    rfqIds.push(response.body.rfqId)

    const rfq = await prisma.rFQ.findUnique({ where: { id: response.body.rfqId }, include: { invitations: true } })
    expect(rfq?.status).toBe('OPEN')
    expect(rfq?.invitations).toHaveLength(0)
  })
})
