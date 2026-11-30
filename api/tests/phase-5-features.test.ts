import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)
type Tenant = { userId: string; organisationId: string; cookie: string }

async function createSessionCookie(userId: string) {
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

describe('Phase 5 ecosystem features', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let phase5TablesReady = false
  let buyer!: Tenant
  let supplier!: Tenant
  let other!: Tenant
  let starter!: Tenant
  let productId = ''
  let serviceId = ''

  const createTenant = async (label: string, plan = 'STARTER'): Promise<Tenant> => {
    const user = await prisma.user.create({
      data: {
        name: `Test Phase 5 ${label}`,
        email: `test-phase5-${label}-${testId}@example.test`,
        passwordHash: 'unused-phase5-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-Phase5-${label}-${testId}`,
        ownerId: user.id,
        currency: 'KES',
        subscription: {
          create: {
            plan,
            status: 'ACTIVE',
            trialEndsAt: new Date(Date.now() + 30 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationIds.push(organisation.id)
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    return { userId: user.id, organisationId: organisation.id, cookie: await createSessionCookie(user.id) }
  }

  beforeAll(async () => {
    const tables = await prisma.$queryRaw<Array<Record<string, string | null>>>`
      SELECT
        to_regclass('"PriceList"')::text AS "priceList",
        to_regclass('"ProductVariant"')::text AS "productVariant",
        to_regclass('"ApiKey"')::text AS "apiKey",
        to_regclass('"PushSubscription"')::text AS "pushSubscription",
        to_regclass('"RestockingSchedule"')::text AS "restockingSchedule"
    `
    phase5TablesReady = Object.values(tables[0] ?? {}).every(Boolean)
    if (!phase5TablesReady) return
    buyer = await createTenant('Buyer', 'GROWTH')
    supplier = await createTenant('Supplier')
    other = await createTenant('Other')
    starter = await createTenant('Starter')
    await prisma.marketplaceProfile.create({
      data: {
        organisationId: supplier.organisationId,
        role: 'SUPPLIER',
        verificationStatus: 'VERIFIED',
        displayName: `TEST supplier ${testId}`,
        serviceCategories: ['office supplies'],
        coverageAreas: ['Nairobi'],
        verifiedAt: new Date(),
      },
    })
    const product = await prisma.serviceItem.create({
      data: { organisationId: buyer.organisationId, name: `TEST product ${testId}`, category: 'Office', kind: 'PRODUCT', unit: 'pack', defaultPrice: 10 },
    })
    productId = product.id
    const service = await prisma.serviceItem.create({
      data: { organisationId: buyer.organisationId, name: `TEST service ${testId}`, category: 'General', kind: 'SERVICE', unit: 'job', defaultPrice: 10 },
    })
    serviceId = service.id
  })

  beforeEach((context) => {
    if (!phase5TablesReady) context.skip('Phase 5 migrations are not deployed to the configured test database.')
  })

  afterAll(async () => {
    if (organisationIds.length) await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    if (userIds.length) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
    await prisma.$disconnect()
  })

  it('creates, updates, lists, and deletes product variants within their owning workspace', async () => {
    const create = await request(app)
      .post(`/api/service-items/${productId}/variants`)
      .set('Cookie', buyer.cookie)
      .send({ name: 'Large pack', sku: `SKU-${testId}`, defaultPrice: 25, attributes: { size: 'large', packSize: 12 } })
    expect(create.status).toBe(201)
    const variantId = create.body.variant.id as string

    const list = await request(app).get(`/api/service-items/${productId}/variants`).set('Cookie', buyer.cookie)
    expect(list.status).toBe(200)
    expect(list.body.variants).toHaveLength(1)
    expect(list.body.variants[0].attributes).toEqual({ size: 'large', packSize: 12 })

    const update = await request(app)
      .put(`/api/service-items/${productId}/variants/${variantId}`)
      .set('Cookie', buyer.cookie)
      .send({ defaultPrice: 30 })
    expect(update.status).toBe(200)
    expect(update.body.variant.defaultPrice).toBe(30)

    const hidden = await request(app).get(`/api/service-items/${productId}/variants`).set('Cookie', other.cookie)
    expect(hidden.status).toBe(404)
    const serviceVariant = await request(app).get(`/api/service-items/${serviceId}/variants`).set('Cookie', buyer.cookie)
    expect(serviceVariant.status).toBe(400)

    const remove = await request(app)
      .delete(`/api/service-items/${productId}/variants/${variantId}`)
      .set('Cookie', buyer.cookie)
    expect(remove.status).toBe(200)
  })

  it('upserts push subscriptions for one user and prevents endpoint takeover', async () => {
    const endpoint = `https://push.example.test/${testId}`
    const body = { endpoint, p256dh: 'public-key', auth: 'auth-key' }
    const created = await request(app).post('/api/notifications/push/subscribe').set('Cookie', buyer.cookie).send(body)
    expect(created.status).toBe(200)
    const updated = await request(app).post('/api/notifications/push/subscribe').set('Cookie', buyer.cookie).send({ ...body, p256dh: 'rotated-key' })
    expect(updated.status).toBe(200)
    expect(await prisma.pushSubscription.count({ where: { endpoint, userId: buyer.userId } })).toBe(1)

    const takeover = await request(app).post('/api/notifications/push/subscribe').set('Cookie', other.cookie).send(body)
    expect(takeover.status).toBe(409)
    const removed = await request(app).delete('/api/notifications/push/unsubscribe').set('Cookie', buyer.cookie).send({ endpoint })
    expect(removed.status).toBe(200)
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0)
  })

  it('creates scoped developer keys and revokes them', async () => {
    const created = await request(app)
      .post('/api/developer/keys')
      .set('Cookie', buyer.cookie)
      .send({ name: `TEST key ${testId}`, scopes: ['quotes:read'] })
    expect(created.status).toBe(201)
    const key = created.body.apiKey.key as string
    const keyId = created.body.apiKey.id as string
    expect(key).toMatch(/^iq_live_[a-f0-9]{64}$/)

    const list = await request(app).get('/api/v1/quotes').set('Authorization', `Bearer ${key}`)
    expect(list.status).toBe(200)
    expect(Array.isArray(list.body.quotes)).toBe(true)
    const missingScope = await request(app).get('/api/v1/products').set('Authorization', `Bearer ${key}`)
    expect(missingScope.status).toBe(403)

    const starterKey = await request(app)
      .post('/api/developer/keys')
      .set('Cookie', starter.cookie)
      .send({ name: `TEST blocked key ${testId}`, scopes: ['quotes:read'] })
    expect(starterKey.status).toBe(403)

    const revoked = await request(app).delete(`/api/developer/keys/${keyId}`).set('Cookie', buyer.cookie)
    expect(revoked.status).toBe(200)
    const denied = await request(app).get('/api/v1/quotes').set('Authorization', `Bearer ${key}`)
    expect(denied.status).toBe(401)
  })

  it('creates and runs a verified-supplier restocking schedule, and enforces the plan gate', async () => {
    const create = await request(app)
      .post('/api/restocking')
      .set('Cookie', buyer.cookie)
      .send({
        name: `TEST restock ${testId}`,
        supplierOrgId: supplier.organisationId,
        frequency: 'WEEKLY',
        nextRunAt: new Date(Date.now() + 86400000).toISOString(),
        lineItems: [{ description: 'Packing material', quantity: 3, unit: 'box', unitPrice: 20 }],
      })
    expect(create.status).toBe(201)
    const scheduleId = create.body.schedule.id as string
    expect((await request(app).get('/api/restocking').set('Cookie', other.cookie)).body.schedules).toHaveLength(0)
    expect((await request(app).post(`/api/restocking/${scheduleId}/run-now`).set('Cookie', other.cookie)).status).toBe(404)

    const run = await request(app).post(`/api/restocking/${scheduleId}/run-now`).set('Cookie', buyer.cookie)
    expect(run.status).toBe(200)
    expect(run.body.type).toBe('PURCHASE_ORDER')
    expect(await prisma.purchaseOrder.count({ where: { organisationId: buyer.organisationId, supplierOrgId: supplier.organisationId } })).toBe(1)

    const pause = await request(app).post(`/api/restocking/${scheduleId}/pause`).set('Cookie', buyer.cookie)
    expect(pause.status).toBe(200)
    expect((await request(app).get('/api/restocking').set('Cookie', buyer.cookie)).body.schedules.find((item: { id: string }) => item.id === scheduleId).active).toBe(false)
    const resume = await request(app).post(`/api/restocking/${scheduleId}/resume`).set('Cookie', buyer.cookie)
    expect(resume.status).toBe(200)

    const blocked = await request(app)
      .post('/api/restocking')
      .set('Cookie', starter.cookie)
      .send({
        name: `TEST blocked ${testId}`,
        frequency: 'WEEKLY',
        nextRunAt: new Date(Date.now() + 86400000).toISOString(),
        lineItems: [{ description: 'Item', quantity: 1, unit: 'unit', unitPrice: 1 }],
      })
    expect(blocked.status).toBe(403)
  })

  it('checks price-list minimums against pre-discount line prices', async () => {
    const customer = await prisma.customer.create({
      data: { organisationId: buyer.organisationId, ownerId: buyer.userId, name: `TEST customer ${testId}` },
    })
    const list = await request(app)
      .post('/api/price-lists')
      .set('Cookie', buyer.cookie)
      .send({ name: `TEST list ${testId}`, discountType: 'PERCENT', discountValue: 50, minOrderValue: 1000, currency: 'KES' })
    expect(list.status).toBe(201)

    const quote = await request(app)
      .post('/api/quotes')
      .set('Cookie', buyer.cookie)
      .send({
        customerId: customer.id,
        priceListId: list.body.priceList.id,
        lines: [{ description: 'Bulk purchase', quantity: 1, unit: 'unit', unitPrice: 500, baseUnitPrice: 1000, taxRate: null }],
      })
    expect(quote.status).toBe(201)
    expect(quote.body.quote.subtotal).toBe(500)
    expect(quote.body.quote.lines[0].unitPrice).toBe(500)
    await prisma.quote.update({ where: { id: quote.body.quote.id }, data: { status: 'APPROVED' } })
    expect((await request(app).delete(`/api/price-lists/${list.body.priceList.id}`).set('Cookie', buyer.cookie)).status).toBe(409)

    const fixedList = await request(app)
      .post('/api/price-lists')
      .set('Cookie', buyer.cookie)
      .send({ name: `TEST fixed list ${testId}`, discountType: 'FIXED', discountValue: 15, currency: 'KES' })
    expect(fixedList.status).toBe(201)
    const fixedQuote = await request(app)
      .post('/api/quotes')
      .set('Cookie', buyer.cookie)
      .send({
        customerId: customer.id,
        priceListId: fixedList.body.priceList.id,
        lines: [{ description: 'Fixed discount', quantity: 1, unit: 'unit', unitPrice: 100, taxRate: null }],
      })
    expect(fixedQuote.status).toBe(201)
    expect(fixedQuote.body.quote.lines[0].unitPrice).toBe(85)
  })
})
