import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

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

describe('Superadmin RFQ & request oversight', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  const rfqIds: string[] = []
  const bookshopEnquiryIds: string[] = []
  const scopeEnquiryIds: string[] = []
  let adminCookie!: string
  let adminId!: string
  let ownerCookie!: string
  let organisationId!: string
  let draftRfqId!: string
  let openRfqId!: string
  let deleteRfqId!: string
  let bookshopId!: string
  let scopeId!: string

  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: {
        name: 'Oversight Test Owner',
        email: `test-oversight-owner-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(owner.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-Oversight-${testId}`,
        ownerId: owner.id,
        currency: 'KES',
        subscription: {
          create: {
            plan: 'GROWTH',
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationId = organisation.id
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: owner.id }, data: { activeOrganisationId: organisation.id } })
    ownerCookie = await createSessionCookie(owner.id)

    const admin = await prisma.user.create({
      data: {
        name: 'Oversight Test Admin',
        email: `test-oversight-admin-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'SUPERADMIN',
        mfaEnabled: true,
        mfaEnabledAt: new Date(Date.now() - 60_000),
      },
    })
    adminId = admin.id
    userIds.push(admin.id)
    adminCookie = await createSessionCookie(admin.id, new Date())

    const draft = await prisma.rFQ.create({
      data: {
        organisationId,
        title: `Oversight draft ${testId}`,
        category: 'Printing',
        status: 'DRAFT',
        lineItems: { create: [{ description: 'Flyers', quantity: 500, unit: 'pieces' }] },
      },
    })
    draftRfqId = draft.id
    rfqIds.push(draft.id)
    const open = await prisma.rFQ.create({
      data: {
        organisationId,
        title: `Oversight open ${testId}`,
        category: 'Printing',
        status: 'OPEN',
        lineItems: { create: [{ description: 'Banners', quantity: 2, unit: 'pieces' }] },
      },
    })
    openRfqId = open.id
    rfqIds.push(open.id)
    const deletable = await prisma.rFQ.create({
      data: {
        organisationId,
        title: `Oversight delete ${testId}`,
        category: 'Printing',
        status: 'DRAFT',
        lineItems: { create: [{ description: 'Stickers', quantity: 100, unit: 'pieces' }] },
      },
    })
    deleteRfqId = deletable.id
    rfqIds.push(deletable.id)

    const bookshop = await prisma.bookshopEnquiry.create({
      data: {
        bookshopOrgId: organisationId,
        reference: `TEST-BS-${testId}`,
        parentName: 'Parent Test',
        phone: '0712345678',
        schoolName: 'Test School',
        grade: 'Grade 4',
        location: 'Nairobi',
        instructions: 'Five exercise books',
        status: 'NEW',
      },
    })
    bookshopId = bookshop.id
    bookshopEnquiryIds.push(bookshop.id)

    const scope = await prisma.scopeEnquiry.create({
      data: {
        organisationId,
        scope: 'printing',
        reference: `TEST-SC-${testId}`,
        contactName: 'Scope Contact',
        phone: '0700111222',
        location: 'Kisumu',
        detail: 'Business cards x2',
        status: 'REVIEWING',
      },
    })
    scopeId = scope.id
    scopeEnquiryIds.push(scope.id)
  })

  afterAll(async () => {
    await prisma.superadminAuditEvent.deleteMany({ where: { actorId: adminId } })
    await prisma.rFQ.deleteMany({ where: { id: { in: rfqIds } } })
    await prisma.bookshopEnquiry.deleteMany({ where: { id: { in: bookshopEnquiryIds } } })
    await prisma.scopeEnquiry.deleteMany({ where: { id: { in: scopeEnquiryIds } } })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it('requires a superadmin for the oversight endpoints', async () => {
    await request(app).get('/api/superadmin/marketplace/rfqs').expect(401)
    await request(app).get('/api/superadmin/marketplace/rfqs').set('Cookie', ownerCookie).expect(403)
    await request(app).get('/api/superadmin/requests').set('Cookie', ownerCookie).expect(403)
    await request(app).post(`/api/superadmin/marketplace/rfqs/${draftRfqId}/status`).set('Cookie', ownerCookie).send({ status: 'OPEN' }).expect(403)
  })

  it('lists RFQs across workspaces with counts and status totals', async () => {
    const res = await request(app).get('/api/superadmin/marketplace/rfqs?limit=100').set('Cookie', adminCookie).expect(200)
    const ids = res.body.rfqs.map((item: { id: string }) => item.id)
    expect(ids).toContain(draftRfqId)
    expect(ids).toContain(openRfqId)
    const draft = res.body.rfqs.find((item: { id: string }) => item.id === draftRfqId)
    expect(draft.organisation.name).toBe(`TEST-Oversight-${testId}`)
    expect(draft.lineItemCount).toBe(1)
    expect(draft.proposalCount).toBe(0)
    expect(res.body.counts.DRAFT).toBeGreaterThanOrEqual(1)
    expect(res.body.counts.OPEN).toBeGreaterThanOrEqual(1)
    expect(typeof res.body.totalCount).toBe('number')
  })

  it('filters RFQs by status and rejects an invalid filter', async () => {
    const res = await request(app).get('/api/superadmin/marketplace/rfqs?status=DRAFT&limit=100').set('Cookie', adminCookie).expect(200)
    expect(res.body.rfqs.every((item: { status: string }) => item.status === 'DRAFT')).toBe(true)
    expect(res.body.rfqs.map((item: { id: string }) => item.id)).toContain(draftRfqId)
    await request(app).get('/api/superadmin/marketplace/rfqs?status=NOPE').set('Cookie', adminCookie).expect(400)
  })

  it('returns one RFQ with line items and invitations', async () => {
    const res = await request(app).get(`/api/superadmin/marketplace/rfqs/${draftRfqId}`).set('Cookie', adminCookie).expect(200)
    expect(res.body.rfq.title).toBe(`Oversight draft ${testId}`)
    expect(res.body.rfq.lineItems).toHaveLength(1)
    expect(Array.isArray(res.body.rfq.invitations)).toBe(true)
    await request(app).get('/api/superadmin/marketplace/rfqs/does-not-exist').set('Cookie', adminCookie).expect(404)
  })

  it('publishes a draft RFQ and closes an open one, with audit entries', async () => {
    const published = await request(app)
      .post(`/api/superadmin/marketplace/rfqs/${draftRfqId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'OPEN' })
      .expect(200)
    expect(published.body.rfq.status).toBe('OPEN')

    const closed = await request(app)
      .post(`/api/superadmin/marketplace/rfqs/${openRfqId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'CLOSED' })
      .expect(200)
    expect(closed.body.rfq.status).toBe('CLOSED')

    // Re-publishing an already open RFQ is refused, as is closing a draft.
    await request(app).post(`/api/superadmin/marketplace/rfqs/${draftRfqId}/status`).set('Cookie', adminCookie).send({ status: 'OPEN' }).expect(409)
    await request(app).post(`/api/superadmin/marketplace/rfqs/${openRfqId}/status`).set('Cookie', adminCookie).send({ status: 'CLOSED' }).expect(409)
    await request(app).post(`/api/superadmin/marketplace/rfqs/${openRfqId}/status`).set('Cookie', adminCookie).send({ status: 'AWARDED' }).expect(400)

    const audits = await prisma.superadminAuditEvent.findMany({ where: { actorId: adminId, action: 'MARKETPLACE_RFQ_STATUS_UPDATED' } })
    expect(audits.map((event) => event.targetId).sort()).toEqual([draftRfqId, openRfqId].sort())
  })

  it('reopens a closed RFQ and refuses to reopen an awarded one', async () => {
    const reopened = await request(app)
      .post(`/api/superadmin/marketplace/rfqs/${openRfqId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'OPEN' })
      .expect(200)
    expect(reopened.body.rfq.status).toBe('OPEN')

    const awarded = await prisma.rFQ.create({
      data: {
        organisationId,
        title: `Oversight awarded ${testId}`,
        category: 'Printing',
        status: 'AWARDED',
        lineItems: { create: [{ description: 'Trophies', quantity: 3, unit: 'pieces' }] },
      },
    })
    rfqIds.push(awarded.id)
    await request(app).post(`/api/superadmin/marketplace/rfqs/${awarded.id}/status`).set('Cookie', adminCookie).send({ status: 'OPEN' }).expect(409)
    await prisma.rFQ.deleteMany({ where: { id: awarded.id } })
    rfqIds.splice(rfqIds.indexOf(awarded.id), 1)
  })

  it('archives and restores an RFQ without changing its status', async () => {
    await request(app).post(`/api/superadmin/marketplace/rfqs/${openRfqId}/archive`).set('Cookie', ownerCookie).expect(403)

    const archived = await request(app)
      .post(`/api/superadmin/marketplace/rfqs/${openRfqId}/archive`)
      .set('Cookie', adminCookie)
      .expect(200)
    expect(archived.body.rfq.archivedAt).toBeTruthy()

    const activeList = await request(app).get('/api/superadmin/marketplace/rfqs?limit=100').set('Cookie', adminCookie).expect(200)
    expect(activeList.body.rfqs.map((item: { id: string }) => item.id)).not.toContain(openRfqId)
    const archivedList = await request(app).get('/api/superadmin/marketplace/rfqs?archived=true&limit=100').set('Cookie', adminCookie).expect(200)
    expect(archivedList.body.rfqs.map((item: { id: string }) => item.id)).toContain(openRfqId)
    expect(archivedList.body.counts.ARCHIVED).toBeGreaterThanOrEqual(1)
    await request(app).post(`/api/superadmin/marketplace/rfqs/${openRfqId}/archive`).set('Cookie', adminCookie).expect(409)

    const restored = await request(app)
      .post(`/api/superadmin/marketplace/rfqs/${openRfqId}/restore`)
      .set('Cookie', adminCookie)
      .expect(200)
    expect(restored.body.rfq.archivedAt).toBeNull()
    const rfq = await prisma.rFQ.findUnique({ where: { id: openRfqId }, select: { status: true, archivedAt: true } })
    expect(rfq).toEqual({ status: 'OPEN', archivedAt: null })
    await request(app).post(`/api/superadmin/marketplace/rfqs/${openRfqId}/restore`).set('Cookie', adminCookie).expect(409)

    const audits = await prisma.superadminAuditEvent.findMany({
      where: { actorId: adminId, targetId: openRfqId, action: { in: ['MARKETPLACE_RFQ_ARCHIVED', 'MARKETPLACE_RFQ_RESTORED'] } },
    })
    expect(audits.map((event) => event.action).sort()).toEqual(['MARKETPLACE_RFQ_ARCHIVED', 'MARKETPLACE_RFQ_RESTORED'])
  })

  it('deletes an RFQ and blocks non-superadmins and missing RFQs', async () => {
    await request(app).delete(`/api/superadmin/marketplace/rfqs/${deleteRfqId}`).set('Cookie', ownerCookie).expect(403)
    await request(app).delete('/api/superadmin/marketplace/rfqs/does-not-exist').set('Cookie', adminCookie).expect(404)

    await request(app).delete(`/api/superadmin/marketplace/rfqs/${deleteRfqId}`).set('Cookie', adminCookie).expect(200)
    const gone = await prisma.rFQ.findUnique({ where: { id: deleteRfqId } })
    expect(gone).toBeNull()
    rfqIds.splice(rfqIds.indexOf(deleteRfqId), 1)

    const audits = await prisma.superadminAuditEvent.findMany({ where: { actorId: adminId, action: 'MARKETPLACE_RFQ_DELETED' } })
    expect(audits.some((event) => event.targetId === deleteRfqId)).toBe(true)
  })

  it('lists bookshop and scope requests together with owner workspace names', async () => {
    const res = await request(app).get('/api/superadmin/requests?limit=100').set('Cookie', adminCookie).expect(200)
    const bookshop = res.body.requests.find((item: { kind: string; id: string }) => item.kind === 'BOOKSHOP' && item.id === bookshopId)
    const scope = res.body.requests.find((item: { kind: string; id: string }) => item.kind === 'SCOPE' && item.id === scopeId)
    expect(bookshop).toBeTruthy()
    expect(scope).toBeTruthy()
    expect(bookshop.organisationName).toBe(`TEST-Oversight-${testId}`)
    expect(bookshop.reference).toBe(`TEST-BS-${testId}`)
    expect(scope.organisationName).toBe(`TEST-Oversight-${testId}`)
    expect(scope.scope).toBe('printing')

    const scoped = await request(app).get('/api/superadmin/requests?kind=SCOPE&status=REVIEWING&limit=100').set('Cookie', adminCookie).expect(200)
    expect(scoped.body.requests.every((item: { kind: string; status: string }) => item.kind === 'SCOPE' && item.status === 'REVIEWING')).toBe(true)
    expect(scoped.body.requests.map((item: { id: string }) => item.id)).toContain(scopeId)
    await request(app).get('/api/superadmin/requests?kind=OTHER').set('Cookie', adminCookie).expect(400)
  })

  it('moves a request status for either kind and writes an audit entry', async () => {
    await request(app)
      .post(`/api/superadmin/requests/bookshop/${bookshopId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'QUOTED' })
      .expect(200)
    expect((await prisma.bookshopEnquiry.findUnique({ where: { id: bookshopId } }))?.status).toBe('QUOTED')

    await request(app)
      .post(`/api/superadmin/requests/scope/${scopeId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'CLOSED' })
      .expect(200)
    expect((await prisma.scopeEnquiry.findUnique({ where: { id: scopeId } }))?.status).toBe('CLOSED')

    await request(app).post(`/api/superadmin/requests/bookshop/${bookshopId}/status`).set('Cookie', adminCookie).send({ status: 'NOPE' }).expect(400)
    await request(app).post(`/api/superadmin/requests/bookshop/does-not-exist/status`).set('Cookie', adminCookie).send({ status: 'CLOSED' }).expect(404)
    await request(app).post(`/api/superadmin/requests/other/${bookshopId}/status`).set('Cookie', adminCookie).send({ status: 'CLOSED' }).expect(400)

    const audits = await prisma.superadminAuditEvent.findMany({ where: { actorId: adminId, action: 'REQUEST_STATUS_UPDATED' } })
    expect(audits.map((event) => event.targetId).sort()).toEqual([bookshopId, scopeId].sort())
  })
})
