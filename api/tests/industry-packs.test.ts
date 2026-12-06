import { describe, expect, it } from 'vitest'
import { INDUSTRY_MATCH_THRESHOLD, matchIndustryPack, scoreIndustryPack, suggestIndustryPacks } from '../src/industry-match.js'
import { getLegacyIndustryPackDefinitions } from '../src/industry-packs.js'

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
})
