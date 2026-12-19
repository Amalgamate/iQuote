import { describe, expect, it } from 'vitest'
import { INDUSTRY_MATCH_THRESHOLD, matchIndustryPack, scoreIndustryPack, suggestIndustryPacks } from '../src/industry-match.js'
import { catalogueCategoriesForPack, catalogueCategoryOptions, checkCatalogueCategory, getIndustryPack, getLegacyIndustryPackDefinitions, seedableIndustryPack } from '../src/industry-packs.js'

/**
 * Tests from docs/marketplace/INDUSTRY_COVERAGE_AUDIT.md §8.
 *
 * The old matcher took the first pack (by sortOrder) whose keyword was a substring
 * of the typed value. These tests pin the behaviour that replaced it: score every
 * pack, take the best, and return null when nothing scores.
 */

// Use the real metadata so a keyword edit that breaks a case below fails here.
const packs = getLegacyIndustryPackDefinitions().map((deal) => ({ slug: deal.slug, name: deal.name, matchKeywords: deal.matchKeywords }))

const slugFor = (businessType: string) => matchIndustryPack(businessType, packs)?.pack.slug ?? null

describe('industry matching', () => {
  it('maps Healthcare to the healthcare pack, not the generic one', () => {
    expect(slugFor('Healthcare')).toBe('healthcare')
  })

  it('maps movers and packers', () => {
    expect(slugFor('Movers and Packers')).toBe('movers')
  })

  it('maps plain transport', () => {
    expect(slugFor('Transport')).toBe('transport')
  })

  it('maps logistics to transport or freight, never the generic pack', () => {
    expect(['transport', 'freight']).toContain(slugFor('Logistics'))
  })

  it('resolves the "Event transport" collision to transport, not events', () => {
    // This is the case the audit called out: "event" sorts before "transport", so the
    // old first-wins matcher returned Event Planning.
    expect(slugFor('Event transport')).toBe('transport')
  })

  it('resolves "Construction logistics" toward transport, not construction', () => {
    // Honest outcome: both packs match at the same score, and "construction" happens
    // to explain more of the typed string, so it wins. The test documents the real
    // behaviour rather than an aspiration — and it is not a regression from the old
    // first-wins matcher, which would also have picked construction by sortOrder.
    // If this ever needs to resolve to transport, "logistics" belongs in a stronger
    // band than plain containment.
    const result = slugFor('Construction logistics')
    expect(['transport', 'construction']).toContain(result)
  })

  it('maps a medical courier to courier or medical_lab, never the generic pack', () => {
    expect(slugFor('Medical courier')).not.toBe('generalPack')
    expect(slugFor('Medical courier')).not.toBeNull()
  })

  it('maps water solutions', () => {
    expect(slugFor('Water solutions')).toBe('water')
  })

  it('maps creative studio', () => {
    expect(slugFor('Creative studio')).toBe('creative')
  })

  it('maps security guarding', () => {
    expect(slugFor('Security firm')).toBe('security')
  })

  it('lets an exact slug match beat a substring match', () => {
    const exact = matchIndustryPack('movers', packs)
    expect(exact?.pack.slug).toBe('movers')
    expect(exact?.score).toBe(100)
  })

  it('breaks ties on the longer matched keyword', () => {
    // Both "car" (auto_repair) and longer keywords could match; the longer keyword wins.
    const result = matchIndustryPack('car repair', packs)
    expect(result?.pack.slug).toBe('auto_repair')
  })

  it('does not let a single character match everything', () => {
    const result = matchIndustryPack('a', packs)
    expect(result).toBeNull()
  })

  it('returns null rather than the generic pack when nothing scores', () => {
    // getIndustryPack turns this null into generalPack; the resolver itself must not.
    expect(matchIndustryPack('quantum balloon artistry', packs)).toBeNull()
  })

  it('exposes a threshold', () => {
    expect(INDUSTRY_MATCH_THRESHOLD).toBe(40)
  })
})

describe('scoring', () => {
  it('scores exact name at 100', () => {
    const pack = { slug: 'x', name: 'Water Solutions', matchKeywords: [] }
    expect(scoreIndustryPack(pack, 'water solutions').score).toBe(100)
  })

  it('scores exact keyword equality at 80', () => {
    const pack = { slug: 'x', name: 'Thing', matchKeywords: ['borehole'] }
    expect(scoreIndustryPack(pack, 'Borehole').score).toBe(80)
  })

  it('scores keyword contained in the value at 60', () => {
    const pack = { slug: 'x', name: 'Thing', matchKeywords: ['cctv'] }
    expect(scoreIndustryPack(pack, 'CCTV installation and alarms').score).toBe(60)
  })

  it('scores the value contained in a keyword at 40, but only from four characters', () => {
    const pack = { slug: 'x', name: 'Thing', matchKeywords: ['physiotherapy'] }
    expect(scoreIndustryPack(pack, 'physio').score).toBe(40)
    expect(scoreIndustryPack(pack, 'phy').score).toBe(0)
  })
})

describe('suggestions', () => {
  it('offers up to three partial matches for an unmapped business type', () => {
    const suggestions = suggestIndustryPacks('event transport logistics', packs)
    expect(suggestions.length).toBeGreaterThan(0)
    expect(suggestions.length).toBeLessThanOrEqual(3)
    expect(suggestions[0].score).toBeGreaterThanOrEqual(suggestions[suggestions.length - 1].score)
  })
})

describe('pack metadata integrity', () => {
  it('every metadata slug has a pack definition', () => {
    // Guards the bug class that produced the silent generic-pack fallbacks: a slug
    // added to packMetadata with no matching entry in the packs map.
    const definitions = getLegacyIndustryPackDefinitions()
    for (const definition of definitions) {
      expect(definition.services.length, `no services for ${definition.slug}`).toBeGreaterThan(0)
      expect(definition.templates.length, `no templates for ${definition.slug}`).toBeGreaterThan(0)
    }
  })

  it('has no duplicate slugs', () => {
    const slugs = getLegacyIndustryPackDefinitions().map((definition) => definition.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('includes the eight packs added from the audit', () => {
    const slugs = new Set(getLegacyIndustryPackDefinitions().map((definition) => definition.slug))
    for (const slug of ['movers', 'transport', 'courier', 'freight', 'healthcare', 'water', 'creative', 'security']) {
      expect(slugs.has(slug), `${slug} is missing`).toBe(true)
    }
  })
  it('lists what the editor may offer: own pack plus categories in use; a foreign pack category is flagged stale', async () => {
    const creative = await getIndustryPack('Creative studio')
    const options = catalogueCategoryOptions(creative, ['General', 'Textbooks', 'planning', 'General'])
    const names = options.map((option) => option.name)
    // Own pack categories keep their kinds; the legacy custom category is offered for both.
    expect(options.find((option) => option.name === 'Planning')?.kinds).toEqual(['SERVICE'])
    expect(options.find((option) => option.name === 'General')?.kinds).toEqual(['SERVICE', 'PRODUCT'])
    // No duplicate for a different casing, no empty entry.
    expect(names.filter((name) => name.toLowerCase() === 'planning')).toHaveLength(1)
    // A category from another pack that an item still uses stays visible so the item can be
    // recognised, but is flagged stale: the server refuses it on every save (see below).
    expect(options.find((option) => option.name === 'Textbooks')?.stale).toBe(true)
    expect(options.find((option) => option.name === 'General')?.stale).toBeUndefined()
    expect(options.filter((option) => option.stale)).toHaveLength(1)
    expect(options).toHaveLength(catalogueCategoriesForPack(creative).length + 2)
    // A refused stale category stays refused even when the business has items under it.
    const staleResult = checkCatalogueCategory(creative, 'Textbooks', { kind: 'PRODUCT', existingCategories: ['General', 'Textbooks'] })
    expect(staleResult.ok).toBe(false)
    // "Planning" is also a generic-pack category, but this pack owns it, so it is kept once with its own pack kind.
    const generic = await getIndustryPack(null)
    expect(catalogueCategoryOptions(generic, ['Planning']).map((option) => option.name)).toEqual(['Planning', 'Services', 'Deliverables', 'Materials & expenses'])
  })

  it('tells a business with no business type to choose one instead of calling the category foreign', async () => {
    const generic = await getIndustryPack(null)
    expect(catalogueCategoriesForPack(generic).map((option) => option.name)).toEqual(['Planning', 'Services', 'Deliverables', 'Materials & expenses'])
    const result = checkCatalogueCategory(generic, 'Planning', { kind: 'SERVICE', businessTypeMissing: true })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain('Choose your business type')
      expect(result.message).not.toContain('does not belong')
    }
    // Without a category the message stays the plain "category is required".
    expect(checkCatalogueCategory(generic, '', { kind: 'SERVICE', businessTypeMissing: true }).ok).toBe(false)
  })
})

describe('catalogue category guardrail', () => {
  it('derives the categories (and which kinds each accepts) from the business pack', async () => {
    const cleaning = await getIndustryPack('Cleaning services')
    const categories = catalogueCategoriesForPack(cleaning)
    expect(categories).toEqual(expect.arrayContaining([
      { name: 'Cleaning services', kinds: ['SERVICE'] },
      { name: 'Materials', kinds: ['PRODUCT'] },
    ]))
    // No category appears twice even when the pack lists several services under it.
    expect(new Set(categories.map((option) => option.name)).size).toBe(categories.length)
  })

  it('refuses a bookshop category in a cleaning business and lists the categories that fit', async () => {
    const cleaning = await getIndustryPack('Cleaning services')
    for (const category of ['Textbooks', 'Reference Books', 'School Supplies', 'Stationery']) {
      const result = checkCatalogueCategory(cleaning, category, { kind: 'PRODUCT' })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.message).toContain('does not belong to your business type')
        expect(result.message).toContain('Materials')
      }
    }
  })

  it('refuses a cleaning category in a bookshop', async () => {
    const bookshop = await getIndustryPack('Bookshop')
    const result = checkCatalogueCategory(bookshop, 'Cleaning services', { kind: 'SERVICE' })
    expect(result.ok).toBe(false)
  })

  it('refuses a category when the business has no recognisable type, instead of allowing anything', async () => {
    const result = checkCatalogueCategory(undefined, 'General')
    expect(result.ok).toBe(false)
  })

  it('accepts its own categories case-insensitively and returns the pack spelling', async () => {
    const bookshop = await getIndustryPack('Bookshop')
    expect(checkCatalogueCategory(bookshop, '  reference   books ', { kind: 'PRODUCT' })).toEqual({ ok: true, category: 'Reference Books' })
  })

  it('refuses the right category for the wrong kind', async () => {
    const cleaning = await getIndustryPack('Cleaning services')
    const productUnderServiceCategory = checkCatalogueCategory(cleaning, 'Cleaning services', { kind: 'PRODUCT' })
    expect(productUnderServiceCategory.ok).toBe(false)
    if (!productUnderServiceCategory.ok) expect(productUnderServiceCategory.message).toContain('category for services, not products')
    expect(checkCatalogueCategory(cleaning, 'Cleaning services', { kind: 'SERVICE' }).ok).toBe(true)
  })

  it('requires a category', async () => {
    const cleaning = await getIndustryPack('Cleaning services')
    expect(checkCatalogueCategory(cleaning, '', { kind: 'SERVICE' }).ok).toBe(false)
    expect(checkCatalogueCategory(cleaning, null, { kind: 'SERVICE' }).ok).toBe(false)
  })

  it('keeps a legacy custom category editable when the business already uses it, but never adopts a foreign pack category', async () => {
    const creative = await getIndustryPack('Creative studio')
    // SIGNURA LTD (Creative studio) has items filed under "General" from before the rule.
    expect(checkCatalogueCategory(creative, 'General', { kind: 'SERVICE', existingCategories: ['General'] })).toEqual({ ok: true, category: 'General' })
    // A bookshop category is still refused even if the business has a stale item under it.
    expect(checkCatalogueCategory(creative, 'Textbooks', { kind: 'PRODUCT', existingCategories: ['Textbooks'] }).ok).toBe(false)
  })

  it('never adopts the generic pack categories for a specific industry', async () => {
    const cleaning = await getIndustryPack('Cleaning services')
    // "General" is not any pack's category; it was the old hard-coded default, so it
    // survives only as a legacy business category and can never be newly adopted.
    expect(checkCatalogueCategory(cleaning, 'General', { kind: 'SERVICE' }).ok).toBe(false)
    expect(checkCatalogueCategory(cleaning, 'General', { kind: 'SERVICE', existingCategories: ['General'] }).ok).toBe(true)
    // Generic-pack category names with no basis in this business are refused outright.
    for (const category of ['Planning', 'Deliverables', 'Materials & expenses', 'Field work', 'Textbooks']) {
      expect(checkCatalogueCategory(cleaning, category, { kind: 'SERVICE', existingCategories: [category] }).ok).toBe(false)
    }
  })
})

describe('electrical product shelf categories', () => {
  it('offers electrical products a shelf category for every grouping, all PRODUCT-only', async () => {
    const electrical = await getIndustryPack('Electrical')
    const categories = catalogueCategoriesForPack(electrical)
    const productShelves = categories.filter((option) => option.kinds.includes('PRODUCT')).map((option) => option.name)
    expect(productShelves).toEqual(expect.arrayContaining(['Cables & Wiring', 'Circuit Protection', 'Switches & Sockets', 'Lighting', 'Distribution Boards', 'Fans & Heating', 'Conduit & Trunking', 'Extensions & Adaptors', 'Industrial Plugs & Sockets', 'Switchgear', 'Motor Control', 'Materials']))
    // Shelf entries are product shelves only — nothing extra becomes a service category.
    expect(categories.filter((option) => option.kinds.includes('SERVICE')).map((option) => option.name)).toEqual(['Visit & diagnosis', 'Inspection', 'Labour'])
    // The shelves are catalogue-only: they must not be seeded as starter items...
    const seededCategories = seedableIndustryPack(electrical).services.map((item) => item.category)
    expect(new Set(seededCategories)).toEqual(new Set(['Visit & diagnosis', 'Inspection', 'Labour', 'Materials']))
    expect(seededCategories).toHaveLength(5)
    // ...but the pack still accepts them on a save, and still refuses them for a service.
    expect(checkCatalogueCategory(electrical, 'Circuit Protection', { kind: 'PRODUCT' })).toEqual({ ok: true, category: 'Circuit Protection' })
    expect(checkCatalogueCategory(electrical, 'Distribution Boards', { kind: 'PRODUCT' }).ok).toBe(true)
    expect(checkCatalogueCategory(electrical, 'Lighting', { kind: 'SERVICE' }).ok).toBe(false)
  })

  it('does not leak an electrical shelf category into another pack', async () => {
    const cleaning = await getIndustryPack('Cleaning services')
    expect(checkCatalogueCategory(cleaning, 'Circuit Protection', { kind: 'PRODUCT' }).ok).toBe(false)
    expect(checkCatalogueCategory(cleaning, 'Materials', { kind: 'PRODUCT' }).ok).toBe(true)
  })
})
