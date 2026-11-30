import { afterAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { getIndustryPack } from '../src/industry-packs.js'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

const verticals = [
  { slug: 'agriculture', name: 'Agriculture / Agrovets', lookup: 'agrovet' },
  { slug: 'office_supplies', name: 'Office / Institutional Supplies', lookup: 'office supplies' },
  { slug: 'medical_lab', name: 'Medical / Laboratory Equipment', lookup: 'laboratory' },
  { slug: 'industrial', name: 'Industrial / Manufacturing', lookup: 'manufacturing' },
  { slug: 'education_tvet', name: 'Education / TVET', lookup: 'tvet' },
  { slug: 'professional_services', name: 'Professional Services', lookup: 'legal' },
]

describe('Phase 5 industry packs', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('publishes the six verticals with at least ten unpriced items and a template each', async () => {
    const response = await request(app).get('/api/public/industry-types')
    expect(response.status).toBe(200)
    const types = response.body.types as Array<{ slug: string; name: string }>

    for (const vertical of verticals) {
      expect(types).toContainEqual({ slug: vertical.slug, name: vertical.name })

      const pack = await prisma.industryPack.findUnique({
        where: { slug: vertical.slug },
        include: { items: true, templates: true },
      })
      expect(pack).not.toBeNull()
      expect(pack?.active).toBe(true)
      expect(pack?.items.length).toBeGreaterThanOrEqual(10)
      expect(pack?.templates.length).toBeGreaterThanOrEqual(1)
      expect(pack?.items.every((item) => Number(item.defaultPrice) === 0)).toBe(true)
    }
  })

  it.each(verticals)('resolves the $slug pack for workspace setup', async ({ lookup, slug }) => {
    const pack = await getIndustryPack(lookup)
    expect(pack.services.length).toBeGreaterThanOrEqual(10)
    expect(pack.templates.length).toBeGreaterThanOrEqual(1)

    const record = await prisma.industryPack.findUnique({ where: { slug }, select: { id: true } })
    expect(record).not.toBeNull()
  })
})
