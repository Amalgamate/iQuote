import { randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

/**
 * Marketplace search endpoint tests (docs/marketplace/MARKETPLACE_HOMEPAGE_PLAN.md §13.1).
 *
 * Skipped when there is no PostgreSQL, matching the other public endpoint suites.
 * The pure matching/ranking logic is covered without a database in
 * `industry-packs.test.ts`.
 */

const TEST_DB = Boolean(process.env.DATABASE_URL)

describe('Public marketplace search', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let supplierOrgId: string

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        name: `Test Search ${testId}`,
        email: `test-search-${testId}@example.test`,
        passwordHash: 'unused-search-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)

    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-SEARCH-${testId}`,
        ownerId: user.id,
        currency: 'KES',
        country: 'Kenya',
        businessType: 'Kentech Printing Works',
        subscription: { create: { plan: 'STARTER', status: 'TRIALING', trialEndsAt: new Date(Date.now() + 14 * 86400000), simulated: true } },
      },
    })
    organisationIds.push(organisation.id)
    supplierOrgId = organisation.id

    await prisma.marketplaceProfile.create({
      data: {
        organisationId: organisation.id,
        role: 'SUPPLIER',
        displayName: `Kentech Printing ${testId}`,
        description: 'Digital printing and branded merchandise.',
        serviceCategories: ['printing'],
        coverageAreas: ['Nairobi'],
        verificationStatus: 'VERIFIED',
        verifiedAt: new Date(),
        pilotCohort: true,
      },
    })

    await prisma.serviceItem.create({
      data: {
        organisationId: organisation.id,
        name: `Kentech Banner Printing ${testId}`,
        category: 'Large format',
        kind: 'PRODUCT',
        unit: 'piece',
        description: 'PVC banners printed to size.',
        defaultPrice: 3500,
        active: true,
        marketplaceListed: true,
      },
    })
  })

  afterAll(async () => {
    if (organisationIds.length) {
      await prisma.serviceItem.deleteMany({ where: { organisationId: { in: organisationIds } } })
      await prisma.marketplaceProfile.deleteMany({ where: { organisationId: { in: organisationIds } } })
      await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    }
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.$disconnect()
  })

  it('returns empty groups for a query shorter than two characters', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: 'a' })
    expect(response.status).toBe(200)
    expect(response.body.suppliers).toEqual([])
    expect(response.body.categories).toEqual([])
    expect(response.body.products).toEqual([])
  })

  it('matches a supplier by display name', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: `Kentech Printing ${testId}` })
    expect(response.status).toBe(200)
    expect(response.body.suppliers.map((supplier: { orgId: string }) => supplier.orgId)).toContain(supplierOrgId)
  })

  it('matches a supplier by its business type', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: 'Kentech Printing Works' })
    expect(response.body.suppliers.map((supplier: { orgId: string }) => supplier.orgId)).toContain(supplierOrgId)
  })

  it('matches a product by name', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: `Banner Printing ${testId}` })
    expect(response.body.products.map((product: { name: string }) => product.name)).toContain(`Kentech Banner Printing ${testId}`)
  })

  it('suggests an industry pack as a category', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: 'printing' })
    expect(response.body.categories.map((category: { slug: string }) => category.slug)).toContain('printing')
  })

  it('caps the total result count at ten', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: 'printing' })
    const total = response.body.suppliers.length + response.body.categories.length + response.body.products.length
    expect(total).toBeLessThanOrEqual(10)
  })

  it('excludes unverified suppliers', async () => {
    const otherUser = await prisma.user.create({
      data: { name: `Test Search Unverified ${testId}`, email: `test-search-unverified-${testId}@example.test`, passwordHash: 'unused', emailVerifiedAt: new Date(), role: 'USER' },
    })
    userIds.push(otherUser.id)
    const otherOrg = await prisma.organisation.create({
      data: { name: `TEST-SEARCH-UNVERIFIED-${testId}`, ownerId: otherUser.id, currency: 'KES', country: 'Kenya', businessType: 'Kentech Printing Works', subscription: { create: { plan: 'STARTER', status: 'TRIALING', trialEndsAt: new Date(Date.now() + 14 * 86400000), simulated: true } } },
    })
    organisationIds.push(otherOrg.id)
    await prisma.marketplaceProfile.create({
      data: { organisationId: otherOrg.id, role: 'SUPPLIER', displayName: `Kentech Unverified ${testId}`, serviceCategories: ['printing'], verificationStatus: 'UNVERIFIED', pilotCohort: true },
    })

    const response = await request(app).get('/api/public/marketplace/search').query({ q: `Kentech Unverified ${testId}` })
    expect(response.body.suppliers.map((supplier: { orgId: string }) => supplier.orgId)).not.toContain(otherOrg.id)
  })

  it('handles a SQL metacharacter query without erroring', async () => {
    const response = await request(app).get('/api/public/marketplace/search').query({ q: "'; DROP TABLE \"MarketplaceProfile\"; --" })
    expect(response.status).toBe(200)
    expect(Array.isArray(response.body.suppliers)).toBe(true)
  })

  /**
   * The type-ahead offers a supplier because she sells a matching product, so
   * the results page must offer her too.
   *
   * The results page used to search profile fields only, so it answered "banner"
   * with "no suppliers matched" immediately after the search bar had just shown
   * that supplier. The buyer clicked through and lost the result they had just
   * been shown.
   */
  it('shows a product supplier on the results page, not only in the type-ahead', async () => {
    const typeAhead = await request(app).get('/api/public/marketplace/search').query({ q: `Banner Printing ${testId}` })
    const typeAheadSuppliers = typeAhead.body.suppliers.map((supplier: { orgId: string }) => supplier.orgId)
    expect(typeAheadSuppliers).toContain(supplierOrgId)

    const results = await request(app).get('/api/public/marketplace/search-results')
      .query({ group: 'suppliers', q: `Banner Printing ${testId}` })
    expect(results.body.results.map((supplier: { orgId: string }) => supplier.orgId)).toContain(supplierOrgId)
    expect(results.body.total).toBeGreaterThan(0)
  })
})
