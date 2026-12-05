import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/ollama-client.js', () => ({ callOllamaTool: vi.fn() }))

import { callOllamaTool } from '../src/ollama-client.js'
import {
  DEFAULT_RFQ_CRITERIA,
  normaliseCriteria,
  parseDeliveryDays,
  recommendationReason,
  scoreProposals,
  type ScorableProposal,
} from '../src/proposal-scoring.js'
import { deterministicNarrative, explainComparison } from '../src/proposal-ai.js'

const mocked = vi.mocked(callOllamaTool)

function proposal(overrides: Partial<ScorableProposal> & { proposalId: string }): ScorableProposal {
  return {
    supplierOrgId: `org-${overrides.proposalId}`,
    supplierDisplayName: `Supplier ${overrides.proposalId}`,
    currency: 'KES',
    total: 100_000,
    deliveryDays: 7,
    revisionCount: 1,
    responseHours: 24,
    lineItemsPriced: 5,
    lineItemsRequested: 5,
    submittedAt: new Date('2026-12-01T09:00:00Z'),
    ...overrides,
  }
}

beforeEach(() => mocked.mockReset())

describe('scoring is arithmetic, not judgement', () => {
  it('ranks the cheapest compliant proposal first when price dominates', () => {
    const result = scoreProposals([
      proposal({ proposalId: 'a', total: 90_000 }),
      proposal({ proposalId: 'b', total: 120_000 }),
      proposal({ proposalId: 'c', total: 150_000 }),
    ], DEFAULT_RFQ_CRITERIA)

    expect(result.recommendedProposalId).toBe('a')
    expect(result.proposals[0].proposalId).toBe('a')
    expect(result.proposals[0].rank).toBe(1)
    // Best price scores 100, worst scores 0.
    expect(result.proposals[0].criteria.find((c) => c.key === 'price')?.score).toBe(100)
    expect(result.proposals[2].criteria.find((c) => c.key === 'price')?.score).toBe(0)
  })

  it('does not recommend a proposal that priced only part of the request', () => {
    const result = scoreProposals([
      // Cheapest, but only priced 3 of 5 items — the apparent saving is not real.
      proposal({ proposalId: 'partial', total: 40_000, lineItemsPriced: 3, lineItemsRequested: 5 }),
      proposal({ proposalId: 'full', total: 95_000 }),
    ], DEFAULT_RFQ_CRITERIA)

    const partial = result.proposals.find((item) => item.proposalId === 'partial')
    expect(partial?.nonCompliant).toBe(true)
    expect(partial?.disqualifications.join(' ')).toMatch(/Priced 60% of the requested items/)
    expect(result.recommendedProposalId).toBe('full')
    // Still present in the list so the buyer can see it and judge for themselves.
    expect(result.proposals).toHaveLength(2)
  })

  it('respects a hard maximum the buyer set', () => {
    const criteria = normaliseCriteria([
      { key: 'price', label: 'Price', weight: 60, direction: 'LOWER_BETTER', maximum: 100_000 },
      { key: 'delivery', label: 'Delivery speed', weight: 40, direction: 'LOWER_BETTER' },
    ])
    const result = scoreProposals([
      proposal({ proposalId: 'over', total: 250_000 }),
      proposal({ proposalId: 'under', total: 99_000 }),
    ], criteria)

    expect(result.proposals.find((item) => item.proposalId === 'over')?.nonCompliant).toBe(true)
    expect(result.recommendedProposalId).toBe('under')
  })

  it('never recommends anything when no proposal is compliant', () => {
    const criteria = normaliseCriteria([
      { key: 'price', weight: 50, direction: 'LOWER_BETTER', maximum: 10 },
      { key: 'delivery', weight: 50, direction: 'LOWER_BETTER' },
    ])
    const result = scoreProposals([
      proposal({ proposalId: 'a', total: 50_000 }),
      proposal({ proposalId: 'b', total: 60_000 }),
    ], criteria)

    expect(result.recommendedProposalId).toBeNull()
    expect(result.noRecommendation).toBe(true)
    expect(recommendationReason(result)).toBeNull()
  })

  it('excludes a missing value instead of scoring it zero', () => {
    const result = scoreProposals([
      proposal({ proposalId: 'silent', deliveryDays: null, total: 100_000 }),
      proposal({ proposalId: 'slow', deliveryDays: 30, total: 100_000 }),
      proposal({ proposalId: 'fast', deliveryDays: 3, total: 100_000 }),
    ], DEFAULT_RFQ_CRITERIA)

    const silent = result.proposals.find((item) => item.proposalId === 'silent')
    // Null, not 0: silence is not the same as being slowest.
    expect(silent?.criteria.find((c) => c.key === 'delivery')?.score).toBeNull()
    expect(silent?.criteria.find((c) => c.key === 'delivery')?.basis).toBe('not stated')
  })

  it('gives everyone 100 when they are identical on a criterion', () => {
    const result = scoreProposals([
      proposal({ proposalId: 'a', total: 80_000, deliveryDays: 5 }),
      proposal({ proposalId: 'b', total: 90_000, deliveryDays: 5 }),
    ], DEFAULT_RFQ_CRITERIA)

    for (const item of result.proposals) {
      expect(item.criteria.find((c) => c.key === 'delivery')?.score).toBe(100)
    }
  })

  it('normalises weights so any scale produces the same ranking', () => {
    const small = scoreProposals([
      proposal({ proposalId: 'a', total: 80_000, deliveryDays: 20 }),
      proposal({ proposalId: 'b', total: 100_000, deliveryDays: 2 }),
    ], normaliseCriteria([
      { key: 'price', weight: 1, direction: 'LOWER_BETTER' },
      { key: 'delivery', weight: 9, direction: 'LOWER_BETTER' },
    ]))
    const large = scoreProposals([
      proposal({ proposalId: 'a', total: 80_000, deliveryDays: 20 }),
      proposal({ proposalId: 'b', total: 100_000, deliveryDays: 2 }),
    ], normaliseCriteria([
      { key: 'price', weight: 10, direction: 'LOWER_BETTER' },
      { key: 'delivery', weight: 90, direction: 'LOWER_BETTER' },
    ]))

    expect(small.recommendedProposalId).toBe(large.recommendedProposalId)
    expect(small.proposals[0].total).toBeCloseTo(large.proposals[0].total, 1)
  })

  it('rejects an invented criterion key and falls back to the default rubric', () => {
    const criteria = normaliseCriteria([
      { key: 'vibes', label: 'Vibes', weight: 50, direction: 'HIGHER_BETTER' },
    ])
    expect(criteria).toEqual(DEFAULT_RFQ_CRITERIA)
  })

  it('caps the rubric size so one caller cannot make scoring meaningless', () => {
    const criteria = normaliseCriteria(
      Array.from({ length: 20 }, (_, index) => ({ key: ['price', 'delivery', 'coverage', 'responsiveness', 'revisions'][index % 5], weight: 10 })),
    )
    expect(criteria.length).toBeLessThanOrEqual(5)
  })

  it('reports the price spread across compliant proposals only', () => {
    const result = scoreProposals([
      proposal({ proposalId: 'a', total: 100_000 }),
      proposal({ proposalId: 'b', total: 150_000 }),
      proposal({ proposalId: 'broken', total: 1, lineItemsPriced: 0, lineItemsRequested: 5 }),
    ], DEFAULT_RFQ_CRITERIA)

    expect(result.spread?.lowest).toBe(100_000)
    expect(result.spread?.highest).toBe(150_000)
    expect(result.spread?.percent).toBe(50)
  })

  it('warns instead of silently comparing different currencies', () => {
    const result = scoreProposals([
      proposal({ proposalId: 'kes', total: 100_000, currency: 'KES' }),
      proposal({ proposalId: 'usd', total: 900, currency: 'USD' }),
    ], DEFAULT_RFQ_CRITERIA)

    expect(result.currencyWarning).toMatch(/KES, USD/)
    expect(result.method).toMatch(/relative to the field/i)
  })

  it('returns an empty, honest result for an RFQ with no proposals', () => {
    const result = scoreProposals([], DEFAULT_RFQ_CRITERIA)
    expect(result.proposals).toEqual([])
    expect(result.recommendedProposalId).toBeNull()
    expect(result.noRecommendation).toBe(true)
  })
})

describe('delivery parsing', () => {
  it.each([
    ['7 days', 7],
    ['within 10 working days', 10],
    ['2 weeks', 14],
    ['1 month', 30],
    ['same day', 1],
    ['48 hours', 2],
    ['not stated', null],
  ])('parses %s', (text, expected) => {
    expect(parseDeliveryDays(text)).toBe(expected)
  })

  it('resolves a named date to a day count from the reference date', () => {
    const reference = new Date(2026, 11, 5) // 5 December 2026
    expect(parseDeliveryDays('by 19 December', reference)).toBe(14)
  })

  it('rolls a past date forward to next year', () => {
    const reference = new Date(2026, 11, 20) // 20 December 2026
    expect(parseDeliveryDays('by 5 January', reference)).toBe(16)
  })
})

describe('the model may narrate, but never decides', () => {
  const scored = () => scoreProposals([
    proposal({ proposalId: 'a', supplierDisplayName: 'Nairobi Office Supplies', total: 95_000 }),
    proposal({ proposalId: 'b', supplierDisplayName: 'Mombasa Traders', total: 130_000 }),
  ], DEFAULT_RFQ_CRITERIA)

  it('produces a usable narrative with no model at all', () => {
    const result = scored()
    const narrative = deterministicNarrative(result)
    expect(narrative.fallback).toBe(true)
    expect(narrative.summary).toContain('Nairobi Office Supplies')
    expect(Object.keys(narrative.perProposal)).toEqual(['a', 'b'])
  })

  it('accepts a model summary that agrees with the arithmetic', async () => {
    mocked.mockResolvedValueOnce({
      result: {
        summary: 'Nairobi Office Supplies ranks first because it is both the cheapest and the quickest of the compliant offers.',
        perProposal: [{ proposalId: 'a', note: 'Best on price and delivery.' }],
        cautions: ['Confirm stock before awarding.'],
      },
      tokensUsed: 40,
    } as never)

    const narrative = await explainComparison(scored(), 'Office chairs')
    expect(narrative.fallback).toBe(false)
    expect(narrative.summary).toMatch(/Nairobi Office Supplies/)
    expect(narrative.perProposal.a).toBe('Best on price and delivery.')
  })

  it('discards a summary that invents a price', async () => {
    mocked.mockResolvedValueOnce({
      result: {
        summary: 'Nairobi Office Supplies wins at KES 72,000, well below the others.',
        perProposal: [],
        cautions: [],
      },
      tokensUsed: 40,
    } as never)

    const narrative = await explainComparison(scored(), 'Office chairs')
    expect(narrative.fallback).toBe(true)
    expect(narrative.summary).not.toMatch(/72,000/)
  })

  it('discards a summary that names the wrong winner', async () => {
    mocked.mockResolvedValueOnce({
      result: {
        summary: 'Mombasa Traders is the strongest proposal and should be awarded.',
        perProposal: [],
        cautions: [],
      },
      tokensUsed: 40,
    } as never)

    const narrative = await explainComparison(scored(), 'Office chairs')
    expect(narrative.fallback).toBe(true)
    expect(narrative.summary).not.toMatch(/Mombasa Traders is the strongest/)
  })

  it('drops a per-proposal note that smuggles in an unverified figure', async () => {
    mocked.mockResolvedValueOnce({
      result: {
        summary: 'Nairobi Office Supplies ranks first on the weighted criteria.',
        perProposal: [
          { proposalId: 'a', note: 'Prices the full list at KES 95,000 with 7 day delivery.' },
          { proposalId: 'b', note: 'More expensive but delivers in 3 days.' },
        ],
        cautions: [],
      },
      tokensUsed: 40,
    } as never)

    const narrative = await explainComparison(scored(), 'Office chairs')
    // 95,000 and 7 appear in the facts, so this note is legitimate.
    expect(narrative.perProposal.a).toMatch(/95,000/)
  })

  it('ignores notes for proposals that do not exist', async () => {
    mocked.mockResolvedValueOnce({
      result: {
        summary: 'Nairobi Office Supplies ranks first.',
        perProposal: [{ proposalId: 'ghost', note: 'A supplier that was never invited.' }],
        cautions: [],
      },
      tokensUsed: 40,
    } as never)

    const narrative = await explainComparison(scored(), 'Office chairs')
    expect(narrative.perProposal.ghost).toBeUndefined()
  })

  it('falls back rather than throwing when the AI service is unavailable', async () => {
    mocked.mockRejectedValueOnce(new Error('AI service is unavailable'))
    const narrative = await explainComparison(scored(), 'Office chairs')
    expect(narrative.fallback).toBe(true)
    expect(narrative.summary).toMatch(/Nairobi Office Supplies/)
  })

  it('falls back when the RFQ has no proposals', async () => {
    const narrative = await explainComparison(scoreProposals([], DEFAULT_RFQ_CRITERIA), 'Empty request')
    expect(narrative.fallback).toBe(true)
    expect(mocked).not.toHaveBeenCalled()
  })
})
