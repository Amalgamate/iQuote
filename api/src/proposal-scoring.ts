// Proposal comparison: ranking competing supplier quotations against a buyer's
// RFQ, and (optionally) having the model explain the ranking in plain language.
//
// The rule this file exists to enforce: the model never decides who wins.
//
// A 1.5B model on CPU cannot be trusted to add up money, compare ten quotations
// across five criteria, and produce a defensible ranking. What it can do well is
// read a set of already-computed facts and write two sentences a buyer
// understands. So the scoring, the ordering and the recommendation are pure
// arithmetic here — deterministic, unit-tested, and explainable line by line —
// and the model only receives the finished result to narrate.
//
// Nothing in this file writes to the database or awards anything. An award is
// always a human action on POST /api/marketplace/rfqs/:id/award.

export type RfqCriterion = {
  /** Stable key used in scores, e.g. "price", "delivery", "warranty". */
  key: string
  /** Buyer-facing label. */
  label: string
  /** Relative importance. Weights are normalised, so 3/2/1 and 30/20/10 behave the same. */
  weight: number
  /** How a proposal's value for this criterion becomes a 0–100 score. */
  direction: 'LOWER_BETTER' | 'HIGHER_BETTER' | 'CLOSER_TO_TARGET'
  /** Required when direction is CLOSER_TO_TARGET. */
  target?: number
  /** Optional hard floor. A proposal below this is flagged non-compliant. */
  minimum?: number
  /** Optional hard ceiling. A proposal above this is flagged non-compliant. */
  maximum?: number
}

/**
 * The default rubric. Deliberately conservative: price and delivery dominate,
 * because those are the two things a Kenyan SME actually argues about, and the
 * softer criteria are only tie-breakers unless the buyer re-weights them.
 */
export const DEFAULT_RFQ_CRITERIA: RfqCriterion[] = [
  { key: 'price', label: 'Price', weight: 45, direction: 'LOWER_BETTER' },
  { key: 'delivery', label: 'Delivery speed', weight: 20, direction: 'LOWER_BETTER' },
  { key: 'coverage', label: 'Completeness of offer', weight: 15, direction: 'HIGHER_BETTER' },
  { key: 'responsiveness', label: 'Responsiveness', weight: 10, direction: 'LOWER_BETTER' },
  { key: 'revisions', label: 'Willingness to negotiate', weight: 10, direction: 'HIGHER_BETTER' },
]

export type ScorableProposal = {
  proposalId: string
  supplierOrgId: string
  supplierDisplayName: string | null
  currency: string
  total: number
  /** Days the supplier quoted, when the RFQ has a deadline and the timeline parsed. */
  deliveryDays: number | null
  /** 1-based revision count. More revisions usually means a more accommodating supplier. */
  revisionCount: number
  /** Hours between the invitation going out and the proposal arriving. */
  responseHours: number | null
  /** How many of the RFQ's line items this proposal priced. */
  lineItemsPriced: number
  /** How many line items the RFQ asked for. */
  lineItemsRequested: number
  submittedAt: Date
}

export type CriterionScore = {
  key: string
  label: string
  weight: number
  /** 0–100 after normalisation, or null when the data was missing. */
  score: number | null
  /** What the score was computed from, for the buyer to see. */
  basis: string
}

export type ScoredProposal = {
  proposalId: string
  supplierOrgId: string
  supplierDisplayName: string | null
  /** 0–100 weighted total. Higher is better. */
  total: number
  rank: number
  currency: string
  totalValue: number
  criteria: CriterionScore[]
  /** Criteria the proposal failed outright — a floor, a ceiling, or a missing required value. */
  disqualifications: string[]
  /** True when a disqualification exists. Still ranked, but never recommended. */
  nonCompliant: boolean
  strengths: string[]
  weaknesses: string[]
}

export type ComparisonResult = {
  /** Ranked best-first. */
  proposals: ScoredProposal[]
  /** The proposal the arithmetic recommends, or null when nothing is compliant. */
  recommendedProposalId: string | null
  /** True when no compliant proposal exists — the buyer must choose by hand. */
  noRecommendation: boolean
  /** Money between the cheapest and the most expensive compliant offer. */
  spread: { lowest: number; highest: number; currency: string; difference: number; percent: number } | null
  /** Set when proposals use different currencies, which makes direct comparison unsafe. */
  currencyWarning: string | null
  /** Human-readable explanation of how the ranking was produced. */
  method: string
}

/** Bounds on what a caller may send, so one bad rubric cannot make scores meaningless. */
export const MAX_CRITERIA = 8
const MIN_WEIGHT = 0.01
const MAX_WEIGHT = 100

export function normaliseCriteria(input: unknown): RfqCriterion[] {
  if (!Array.isArray(input) || input.length === 0) return DEFAULT_RFQ_CRITERIA
  const allowedKeys = new Set(DEFAULT_RFQ_CRITERIA.map((item) => item.key))
  const seen = new Set<string>()
  const criteria: RfqCriterion[] = []
  for (const entry of input.slice(0, MAX_CRITERIA)) {
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Record<string, unknown>
    const key = typeof raw.key === 'string' ? raw.key.trim() : ''
    // Only the known criteria may be scored. A caller cannot invent a criterion
    // the engine has no data for and have it silently contribute a zero.
    if (!allowedKeys.has(key) || seen.has(key)) continue
    const weight = Number(raw.weight)
    if (!Number.isFinite(weight) || weight < MIN_WEIGHT || weight > MAX_WEIGHT) continue
    seen.add(key)
    const direction = raw.direction === 'HIGHER_BETTER' || raw.direction === 'CLOSER_TO_TARGET' || raw.direction === 'LOWER_BETTER'
      ? raw.direction
      : DEFAULT_RFQ_CRITERIA.find((item) => item.key === key)?.direction ?? 'LOWER_BETTER'
    const base = DEFAULT_RFQ_CRITERIA.find((item) => item.key === key)
    const criterion: RfqCriterion = {
      key,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 60) : base?.label ?? key,
      weight,
      direction,
    }
    for (const bound of ['target', 'minimum', 'maximum'] as const) {
      const value = Number(raw[bound])
      if (Number.isFinite(value)) criterion[bound] = value
    }
    criteria.push(criterion)
  }
  return criteria.length ? criteria : DEFAULT_RFQ_CRITERIA
}

/**
 * Score one criterion 0–100 across the field.
 *
 * Relative normalisation rather than an absolute scale: the cheapest offer scores
 * 100 and the dearest 0, whatever the amounts. That is how a buyer actually
 * reasons ("this one is 12% cheaper than the rest") and it keeps the rubric
 * independent of category — a KES 40,000 stationery order and a KES 4,000,000
 * fit-out are scored on the same 0–100 basis.
 *
 * When every proposal is identical on a criterion, all of them score 100 rather
 * than 0: nobody should be penalised for a tie.
 */
function scoreField(
  values: Array<number | null>,
  direction: RfqCriterion['direction'],
  target?: number,
): Array<number | null> {
  const present = values.filter((value): value is number => value !== null && Number.isFinite(value))
  if (!present.length) return values.map(() => null)
  const best = direction === 'HIGHER_BETTER' ? Math.max(...present) : Math.min(...present)
  const worst = direction === 'HIGHER_BETTER' ? Math.min(...present) : Math.max(...present)

  if (direction === 'CLOSER_TO_TARGET') {
    const anchor = Number.isFinite(target) ? Number(target) : best
    const deviations = present.map((value) => Math.abs(value - anchor))
    const maxDeviation = Math.max(...deviations)
    return values.map((value) => {
      if (value === null || !Number.isFinite(value)) return null
      if (maxDeviation === 0) return 100
      return round1(100 - (Math.abs(value - anchor) / maxDeviation) * 100)
    })
  }

  if (best === worst) return values.map((value) => (value === null ? null : 100))
  return values.map((value) => {
    if (value === null || !Number.isFinite(value)) return null
    return round1(((value - worst) / (best - worst)) * 100)
  })
}

function round1(value: number): number {
  // `|| 0` collapses -0 to 0: the worst offer scoring "-0" is the same fact as
  // scoring 0, and it leaks into JSON as a negative.
  return Math.round(value * 10) / 10 || 0
}

function formatValue(criterion: RfqCriterion, value: number | null, currency: string): string {
  if (value === null || !Number.isFinite(value)) return 'not stated'
  switch (criterion.key) {
    case 'price':
      return `${currency} ${value.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`
    case 'delivery':
      return `${value} day${value === 1 ? '' : 's'}`
    case 'responsiveness':
      return value < 1 ? 'under an hour' : `${round1(value)} hours`
    case 'coverage':
      return `${round1(value)}%`
    case 'revisions':
      return `${value} version${value === 1 ? '' : 's'}`
    default:
      return String(value)
  }
}

/** Sum of weights is normalised away, so any weight scale produces the same 0–100 total. */
export function scoreProposals(proposals: ScorableProposal[], criteria: RfqCriterion[]): ComparisonResult {
  if (!proposals.length) {
    return {
      proposals: [],
      recommendedProposalId: null,
      noRecommendation: true,
      spread: null,
      currencyWarning: null,
      method: 'No proposals were submitted, so nothing can be compared.',
    }
  }

  const currencies = [...new Set(proposals.map((proposal) => proposal.currency))]
  const currencyWarning = currencies.length > 1
    ? `Proposals are quoted in ${currencies.join(', ')}. Scores use the numeric totals as quoted and do not convert between currencies, so compare within a currency before deciding.`
    : null

  const valuesFor = (criterion: RfqCriterion): Array<number | null> => proposals.map((proposal) => {
    switch (criterion.key) {
      case 'price':
        return Number.isFinite(proposal.total) ? proposal.total : null
      case 'delivery':
        return proposal.deliveryDays
      case 'coverage':
        return proposal.lineItemsRequested > 0
          ? Math.min(100, (proposal.lineItemsPriced / proposal.lineItemsRequested) * 100)
          : null
      case 'responsiveness':
        return proposal.responseHours
      case 'revisions':
        return proposal.revisionCount
      default:
        return null
    }
  })

  const scoresByCriterion = new Map<string, Array<number | null>>()
  for (const criterion of criteria) {
    scoresByCriterion.set(criterion.key, scoreField(valuesFor(criterion), criterion.direction, criterion.target))
  }

  const scored: ScoredProposal[] = proposals.map((proposal, index) => {
    const disqualifications: string[] = []
    const criterionScores: CriterionScore[] = []
    let weightedSum = 0
    let weightUsed = 0

    for (const criterion of criteria) {
      const rawValue = valuesFor(criterion)[index]
      const score = scoresByCriterion.get(criterion.key)?.[index] ?? null

      // Hard bounds are checked on the raw value, not the normalised score: a
      // buyer who says "nothing over KES 300,000" means it literally.
      if (criterion.minimum !== undefined && rawValue !== null && rawValue < criterion.minimum) {
        disqualifications.push(`${criterion.label} of ${formatValue(criterion, rawValue, proposal.currency)} is below the required minimum of ${formatValue(criterion, criterion.minimum, proposal.currency)}.`)
      }
      if (criterion.maximum !== undefined && rawValue !== null && rawValue > criterion.maximum) {
        disqualifications.push(`${criterion.label} of ${formatValue(criterion, rawValue, proposal.currency)} exceeds the maximum of ${formatValue(criterion, criterion.maximum, proposal.currency)}.`)
      }
      if (criterion.key === 'coverage' && rawValue !== null && rawValue < 100) {
        disqualifications.push(`Priced ${Math.round(rawValue)}% of the requested items.`)
      }

      criterionScores.push({
        key: criterion.key,
        label: criterion.label,
        weight: criterion.weight,
        score,
        basis: formatValue(criterion, rawValue, proposal.currency),
      })

      // A missing value contributes nothing rather than zero. Scoring a supplier
      // who did not state delivery at 0 would punish silence as if it were the
      // slowest possible answer; leaving it out is honest and lowers confidence
      // rather than inventing it.
      if (score !== null) {
        weightedSum += score * criterion.weight
        weightUsed += criterion.weight
      }
    }

    const total = weightUsed > 0 ? round1(weightedSum / weightUsed) : 0
    return {
      proposalId: proposal.proposalId,
      supplierOrgId: proposal.supplierOrgId,
      supplierDisplayName: proposal.supplierDisplayName,
      total,
      rank: 0,
      currency: proposal.currency,
      totalValue: proposal.total,
      criteria: criterionScores,
      disqualifications,
      nonCompliant: disqualifications.length > 0,
      strengths: [],
      weaknesses: [],
    }
  })

  scored.sort((left, right) => {
    // Compliant first, then by score, then by price, then by who replied sooner.
    if (left.nonCompliant !== right.nonCompliant) return left.nonCompliant ? 1 : -1
    if (right.total !== left.total) return right.total - left.total
    if (left.totalValue !== right.totalValue) return left.totalValue - right.totalValue
    return left.proposalId.localeCompare(right.proposalId)
  })
  scored.forEach((proposal, index) => {
    proposal.rank = index + 1
  })

  for (const proposal of scored) {
    for (const criterion of proposal.criteria) {
      if (criterion.score === null) continue
      if (criterion.score >= 75) proposal.strengths.push(`${criterion.label}: ${criterion.basis}`)
      if (criterion.score <= 25) proposal.weaknesses.push(`${criterion.label}: ${criterion.basis}`)
    }
    proposal.strengths = proposal.strengths.slice(0, 3)
    proposal.weaknesses = proposal.weaknesses.slice(0, 3)
  }

  const compliant = scored.filter((proposal) => !proposal.nonCompliant)
  const recommended = compliant[0] ?? null

  let spread: ComparisonResult['spread'] = null
  if (compliant.length > 1) {
    const totals = compliant.map((proposal) => proposal.totalValue).filter((value) => Number.isFinite(value))
    if (totals.length > 1) {
      const lowest = Math.min(...totals)
      const highest = Math.max(...totals)
      spread = {
        lowest,
        highest,
        currency: compliant[0].currency,
        difference: highest - lowest,
        percent: lowest > 0 ? round1(((highest - lowest) / lowest) * 100) : 0,
      }
    }
  }

  const weightTotal = criteria.reduce((sum, criterion) => sum + criterion.weight, 0)
  const method = [
    `Each proposal is scored 0–100 on ${criteria.length} criteria, weighted ${criteria
      .map((criterion) => `${criterion.label} ${Math.round((criterion.weight / weightTotal) * 100)}%`)
      .join(', ')}.`,
    'Scores are relative to the field: the best offer on a criterion scores 100 and the worst 0, so a criterion where every supplier is identical does not distort the result.',
    'A missing value is excluded from the weighting rather than scored as zero.',
    'Proposals that fail a hard limit or do not price every requested item are listed but never recommended.',
  ].join(' ')

  return {
    proposals: scored,
    recommendedProposalId: recommended?.proposalId ?? null,
    noRecommendation: compliant.length === 0,
    spread,
    currencyWarning,
    method,
  }
}

/** Parse "7 days", "2 weeks", "by 12 March" into a day count where possible. */
export function parseDeliveryDays(timeline: string | null | undefined, referenceDate: Date = new Date()): number | null {
  if (!timeline) return null
  const text = timeline.toLocaleLowerCase()
  const dayMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:-|to)?\s*(?:working\s+)?day/)
  if (dayMatch) return Math.max(0, Math.round(Number(dayMatch[1])))
  const weekMatch = text.match(/(\d+(?:\.\d+)?)\s*week/)
  if (weekMatch) return Math.max(0, Math.round(Number(weekMatch[1]) * 7))
  const monthMatch = text.match(/(\d+(?:\.\d+)?)\s*month/)
  if (monthMatch) return Math.max(0, Math.round(Number(monthMatch[1]) * 30))
  const hourMatch = text.match(/(\d+)\s*hour/)
  if (hourMatch) return Math.max(0, Math.round(Number(hourMatch[1]) / 24))
  if (/\b(immediate|same day|today|next day|overnight)\b/.test(text)) return 1
  // "by 12 March" / "before 12 March" — resolve against the reference date when
  // the month name is unambiguous and still ahead of us.
  const named = text.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/)
  if (named) {
    const monthIndex = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(named[2])
    const day = Number(named[1])
    if (monthIndex >= 0 && day >= 1 && day <= 31) {
      const target = new Date(referenceDate.getFullYear(), monthIndex, day)
      if (target.getTime() < referenceDate.getTime()) target.setFullYear(target.getFullYear() + 1)
      return Math.max(0, Math.round((target.getTime() - referenceDate.getTime()) / 86_400_000))
    }
  }
  return null
}

/**
 * A recommendation is a suggestion, never an award. The wording is fixed here
 * rather than left to the model, because "best value" is a claim that must match
 * the arithmetic exactly.
 */
export function recommendationReason(result: ComparisonResult): string | null {
  const recommended = result.proposals.find((proposal) => proposal.proposalId === result.recommendedProposalId)
  if (!recommended) return null
  const price = recommended.criteria.find((criterion) => criterion.key === 'price')
  const cheapest = result.proposals
    .filter((proposal) => !proposal.nonCompliant)
    .every((proposal) => proposal.totalValue >= recommended.totalValue)
  const parts = [`${recommended.supplierDisplayName ?? 'This supplier'} scores highest overall at ${recommended.total}/100`]
  if (cheapest && price) parts.push(`and is the lowest compliant price at ${price.basis}`)
  if (recommended.strengths.length) parts.push(`strongest on ${recommended.strengths.map((item) => item.split(':')[0].toLowerCase()).join(', ')}`)
  return `${parts.join(', ')}.`
}
