import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'
import { catalogueCategoriesForPack, getIndustryPack } from '../src/industry-packs.js'

/**
 * Endpoint-level coverage for the catalogue-category guardrail (see the
 * "catalogue category guardrail" unit tests in industry-packs.test.ts for the
 * pure rule). Tenant type is written straight into the database, which is the
 * same state the guardrail has to cope with for workspaces that were created
 * before the rule or before a business-type change.
 */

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

describe('catalogue category guardrail (API endpoints)', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let cleaning!: Tenant
  /** A typed business that happens to run on the generic pack: "Planning" is its own category. */
  let generic!: Tenant
  /** A typed business whose own categories share no name with its legacy category ("General"). */
  let creative!: Tenant
  let untyped!: Tenant
  let legacyItemId = ''

  /** Request with the session cookie. Only the first tenant (a Cleaner) can create the items,
   * so unique item names need the run id only there; the other tenants are cleaned up by
   * organisation in afterAll. */
  const call = (tenant: Tenant) => ({
    get: (url: string) => request(app).get(url).set('Cookie', tenant.cookie),
    post: (url: string, body: object) => request(app).post(url).set('Cookie', tenant.cookie).send(body),
    put: (url: string, body: object) => request(app).put(url).set('Cookie', tenant.cookie).send(body),
  })

  const createTenant = async (label: string, businessType: string | null, subdomain: string): Promise<Tenant> => {
    const user = await prisma.user.create({
      data: {
        name: `Test Category ${label}`,
        email: `test-category-${label}-${testId}@example.test`,
        passwordHash: 'unused-category-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-Category-${label}-${testId}`,
        subdomain,
        ownerId: user.id,
        businessType,
        currency: 'KES',
        subscription: {
          create: {
            plan: 'GROWTH',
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

  const categoryNames = (body: { categories?: Array<{ name: string }> }) => (body.categories ?? []).map((category) => category.name)
  const businessCategoryNames = (body: { catalogueCategories?: Array<{ name: string }> }) => (body.catalogueCategories ?? []).map((category) => category.name)

  beforeAll(async () => {
    cleaning = await createTenant('cleaning', 'Cleaning services', `tc-clean-${testId}`)
    generic = await createTenant('generic', 'IT & Software', `tc-generic-${testId}`)
    creative = await createTenant('creative', 'Creative studio', `tc-creative-${testId}`)
    untyped = await createTenant('untyped', null, `tc-untyped-${testId}`)

    // Two items that predate the guardrail: a "General" item on a Creative studio and a
    // "Textbooks" item left behind on that same studio after a business-type change.
    const legacy = await prisma.serviceItem.create({
      data: { organisationId: creative.organisationId, name: `Legacy general ${testId}`, category: 'General', kind: 'SERVICE', unit: 'job', defaultPrice: 100 },
    })
    legacyItemId = legacy.id
    await prisma.serviceItem.create({
      data: { organisationId: creative.organisationId, name: `Stale textbooks ${testId}`, category: 'Textbooks', kind: 'PRODUCT', unit: 'each', defaultPrice: 50 },
    })
  })

  afterAll(async () => {
    if (!organisationIds.length) return
    // Ordered deletes — no cascade deletes on personal or shared tables.
    const where = { organisationId: { in: organisationIds } }
    await prisma.serviceItem.deleteMany({ where })
    await prisma.quoteTemplate.deleteMany({ where })
    await prisma.subscription.deleteMany({ where })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  describe('GET category lists agree', () => {
    it('returns the same categories for a typed business and includes categories it already uses', async () => {
      const packCategories = catalogueCategoriesForPack(await getIndustryPack('Creative studio'))
      const packNames = packCategories.map((option) => option.name)
      expect(packNames).toContain('Planning')
      expect(packNames).toContain('Deliverables')

      const business = await call(creative).get('/api/business/me')
      expect(business.status).toBe(200)
      const businessNames = (business.body as { catalogueCategories: Array<{ name: string }> }).catalogueCategories.map((option) => option.name)
      expect(businessNames).toEqual(expect.arrayContaining(packNames))
      // Legacy category this business already uses travels on both endpoints.
      expect(businessNames).toContain('General')

      const items = await call(creative).get('/api/service-items')
      expect(items.status).toBe(200)
      expect(categoryNames(items.body)).toEqual(businessNames)
      // A stale category from another pack stays listed so its item can be recognised,
      // but is flagged stale: the form tells the user to pick one of the business's own
      // categories, and every save under it is refused (see PUT tests below).
      const itemsCategories = (items.body as { categories?: Array<{ name: string; stale?: true }> }).categories ?? []
      expect(itemsCategories.find((category) => category.name === 'Textbooks')?.stale).toBe(true)
      expect(itemsCategories.find((category) => category.name === 'General')?.stale).toBeUndefined()
    })

    it('gives a business with no business type the generic categories on both endpoints, not a refusal list', async () => {
      const business = await call(untyped).get('/api/business/me')
      expect(business.status).toBe(200)
      const businessNames = businessCategoryNames(business.body)
      expect(businessNames).toEqual(expect.arrayContaining(['Planning', 'Services', 'Deliverables', 'Materials & expenses']))

      const items = await call(untyped).get('/api/service-items')
      expect(items.status).toBe(200)
      expect(categoryNames(items.body)).toEqual(businessNames)
    })

    it('agrees for a typed business that runs on the generic pack', async () => {
      const business = await call(generic).get('/api/business/me')
      expect(business.status).toBe(200)
      const items = await call(generic).get('/api/service-items')
      expect(items.status).toBe(200)
      expect(businessCategoryNames(business.body)).toEqual(['Planning', 'Services', 'Deliverables', 'Materials & expenses'])
      expect(categoryNames(items.body)).toEqual(businessCategoryNames(business.body))
    })
  })

  describe('POST /api/service-items', () => {
    it('accepts a category from the business own pack and saves the pack spelling', async () => {
      const response = await call(cleaning).post('/api/service-items', { name: `Deep clean ${testId}`, category: '  cleaning   SERVICES ', kind: 'SERVICE', defaultPrice: 2500 })
      expect(response.status).toBe(201)
      expect(response.body.item.category).toBe('Cleaning services')
    })

    it('refuses a category that belongs to another industry pack', async () => {
      const response = await call(cleaning).post('/api/service-items', { name: `Textbook import ${testId}`, category: 'Textbooks', kind: 'PRODUCT', defaultPrice: 100 })
      expect(response.status).toBe(400)
      expect(response.body.message).toContain('does not belong to your business type')
      expect(await prisma.serviceItem.count({ where: { name: `Textbook import ${testId}` } })).toBe(0)
    })

    it('refuses the right category for the wrong kind', async () => {
      const response = await call(cleaning).post('/api/service-items', { name: `Cleaning product ${testId}`, category: 'Cleaning services', kind: 'PRODUCT', defaultPrice: 100 })
      expect(response.status).toBe(400)
      expect(response.body.message).toContain('category for services, not products')
    })

    it('refuses an empty category and the old "General" default', async () => {
      const empty = await call(cleaning).post('/api/service-items', { name: `No category ${testId}`, category: '', kind: 'SERVICE', defaultPrice: 100 })
      expect(empty.status).toBe(400)
      expect(empty.body.message).toContain('Choose a category')
      const general = await call(cleaning).post('/api/service-items', { name: `General ${testId}`, category: 'General', kind: 'SERVICE', defaultPrice: 100 })
      expect(general.status).toBe(400)
      expect(general.body.message).toContain('does not belong to your business type')
    })

    it('refuses the generic pack categories for a typed business that never used them', async () => {
      const response = await call(cleaning).post('/api/service-items', { name: `Planning ${testId}`, category: 'Planning', kind: 'SERVICE', defaultPrice: 100 })
      expect(response.status).toBe(400)
    })

    it('asks a business with no business type to choose one before saving a catalogue item', async () => {
      const response = await call(untyped).post('/api/service-items', { name: `Untyped planning ${testId}`, category: 'Planning', kind: 'SERVICE', defaultPrice: 100 })
      expect(response.status).toBe(400)
      expect(response.body.message).toMatch(/choose your business type/i)
      expect(response.body.message).not.toContain('does not belong')
    })

    it('lets a typed business use the generic categories its own pack defines, but not another pack generic category', async () => {
      const own = await call(generic).post('/api/service-items', { name: `Generic planning ${testId}`, category: 'planning', kind: 'SERVICE', defaultPrice: 100 })
      expect(own.status).toBe(201)
      expect(own.body.item.category).toBe('Planning')
      // "Professional time" belongs to the professional-services pack, not the generic one.
      const other = await call(generic).post('/api/service-items', { name: `Professional time ${testId}`, category: 'Professional time', kind: 'SERVICE', defaultPrice: 100 })
      expect(other.status).toBe(400)
    })

    it('ends the "choose your business type" refusal once a business type is chosen', async () => {
      await prisma.organisation.update({ where: { id: untyped.organisationId }, data: { businessType: 'Bookshop' } })
      try {
        const response = await call(untyped).post('/api/service-items', { name: `After type ${testId}`, category: 'Textbooks', kind: 'PRODUCT', defaultPrice: 100 })
        expect(response.status).toBe(201)
        expect(response.body.item.category).toBe('Textbooks')
      } finally {
        await prisma.serviceItem.deleteMany({ where: { organisationId: untyped.organisationId, name: `After type ${testId}` } })
        await prisma.organisation.update({ where: { id: untyped.organisationId }, data: { businessType: null } })
      }
    })
  })

  describe('PUT /api/service-items/:id', () => {
    it('keeps a legacy "General" item editable: the category already in use is accepted', async () => {
      const response = await call(creative)
        .put(`/api/service-items/${legacyItemId}`, { name: `Legacy general ${testId}`, category: 'General', kind: 'SERVICE', unit: 'job', defaultPrice: 150 })
      expect(response.status).toBe(200)
      expect(response.body.item.category).toBe('General')
    })

    it('refuses a category from another pack even when a stale item still uses it', async () => {
      const stale = await prisma.serviceItem.findFirst({ where: { organisationId: creative.organisationId, category: 'Textbooks' } })
      expect(stale).not.toBeNull()
      const response = await call(creative)
        .put(`/api/service-items/${stale!.id}`, { name: `Stale textbooks ${testId}`, category: 'Textbooks', kind: 'PRODUCT', unit: 'each', defaultPrice: 50 })
      expect(response.status).toBe(400)
      expect(response.body.message).toContain('does not belong to your business type')
    })

    it('normalises an accepted category to the pack spelling', async () => {
      const response = await call(creative)
        .put(`/api/service-items/${legacyItemId}`, { name: `Legacy general ${testId}`, category: 'planning', kind: 'SERVICE', unit: 'job', defaultPrice: 150 })
      expect(response.status).toBe(200)
      expect(response.body.item.category).toBe('Planning')
    })
  })

  describe('CSV import (/api/data-transfer/catalogue)', () => {
    const baseRow = { kind: 'SERVICE', unit: 'job', default_price: '300', tax_rate: '', cost_price: '', subcategory: '', description: '', sku: '', isbn: '', barcode: '', supplier_name: '', supplier_sku: '', track_stock: '', reorder_level: '' }

    it('marks rows with a foreign category as ERROR in the preview', async () => {
      const preview = await call(cleaning).post('/api/data-transfer/catalogue/preview', {
        records: [{ ...baseRow, name: `CSV textbook ${testId}`, category: 'Textbooks', kind: 'PRODUCT' }],
      })
      expect(preview.status).toBe(200)
      expect(preview.body.results[0].action).toBe('ERROR')
      expect(preview.body.results[0].errors.join(' ')).toContain('does not belong to your business type')
    })

    it('saves the pack spelling and a re-import of the same rows matches the created item (no duplicate)', async () => {
      const csvRows = [
        { ...baseRow, name: `CSV carpet clean ${testId}`, category: 'cleaning services' },
        { ...baseRow, name: `CSV floor polish ${testId}`, category: 'add-ons' },
      ]
      const first = await call(cleaning).post('/api/data-transfer/catalogue/preview', { records: csvRows })
      expect(first.status).toBe(200)
      expect(first.body.results.map((row: { action: string }) => row.action)).toEqual(['CREATE', 'CREATE'])

      const applied = await call(cleaning).post('/api/data-transfer/catalogue/apply', { records: csvRows, fileName: 'catalogue.csv' })
      expect(applied.status).toBe(200)
      expect(applied.body.created).toBe(2)
      expect(applied.body.errors).toEqual([])

      const stored = await prisma.serviceItem.findMany({ where: { organisationId: cleaning.organisationId, name: { in: csvRows.map((row) => row.name) } } })
      expect(stored.map((item) => item.category).sort()).toEqual(['Add-ons', 'Cleaning services'])

      // Re-importing the same file (any casing) matches the stored rows instead of creating new ones.
      const again = await call(cleaning).post('/api/data-transfer/catalogue/preview', { records: [{ ...csvRows[0], category: 'CLEANING SERVICES' }, { ...csvRows[1], category: 'Add-Ons' }] })
      expect(again.status).toBe(200)
      expect(again.body.results.map((row: { action: string }) => row.action)).toEqual(['SKIP', 'SKIP'])
      expect(again.body.results[0].match).toBe(csvRows[0].name)
    })
  })
})
