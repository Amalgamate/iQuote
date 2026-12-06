// AI narration for proposal comparison.
//
// The scoring in proposal-scoring.ts is deterministic and already finished by the
// time this file runs. The model's only job is to read the computed ranking and
// write a short brief a buyer can act on. It cannot change a score, cannot
// reorder the list, and cannot name a winner the arithmetic did not choose —
// every sentence it returns is checked against the computed facts before it is
// shown, and anything that contradicts them is dropped.
//
// Why the model is used at all: a table of scores tells a buyer *what*, not
// *why it matters for them*. That translation — "the cheapest offer prices only
// 60% of the list, so the apparent saving is smaller than it looks" — is exactly
// what a small language model is good at, and exactly what it cannot be trusted
// to compute.

import { callOllamaTool } from './ollama-client.js'
import type { ComparisonResult, ScoredProposal } from './proposal-scoring.js'
import { recommendationReason } from './proposal-scoring.js'

export type ComparisonNarrative = {
  /** Two or three sentences summarising the field. Always safe to show. */
  summary: string
  /** One sentence per proposal, keyed by proposalId. */
  perProposal: Record<string, string>
  /** Things the buyer should verify before awarding. */
  cautions: string[]
  /** True when the model's output was rejected and the deterministic text is being used. */
  fallback: boolean
}

const NARRATIVE_TOOL = {
  name: 'explain_proposal_comparison',
  description: 'Explain an already-computed supplier proposal ranking to the buyer in plain language. Do not change, recompute, or dispute any score.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Two or three sentences. Name the top-ranked supplier and why the ranking came out that way. Do not state any number that is not in the input.' },
      perProposal: {
        type: 'array',
        maxItems: 20,
        items: {
          type: 'object',
          properties: {
            proposalId: { type: 'string' },
            note: { type: 'string', description: 'One sentence about this proposal: what stands out, favourable or not. No numbers that are not in the input.' },
          },
          required: ['proposalId', 'note'],
        },
      },
      cautions: { type: 'array', maxItems: 4, items: { type: 'string' } },
    },
    required: ['summary', 'perProposal', 'cautions'],
  },
} as const

function cleanText(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : ''
}

function money(value: number, currency: string): string {
  return `${currency} ${value.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`
}

/** Everything the model is allowed to see. No supplier contact details, no buyer identity. */
function buildFacts(result: ComparisonResult, rfqTitle: string): Record<string, unknown> {
  return {
    request: rfqTitle,
    recommendedSupplier: result.proposals.find((proposal) => proposal.proposalId === result.recommendedProposalId)?.supplierDisplayName ?? null,
    recommendationBasis: recommendationReason(result),
    priceSpread: result.spread
      ? {
          lowest: money(result.spread.lowest, result.spread.currency),
          highest: money(result.spread.highest, result.spread.currency),
          difference: money(result.spread.difference, result.spread.currency),
          percent: `${result.spread.percent}%`,
        }
      : null,
    currencyWarning: result.currencyWarning,
    proposals: result.proposals.map((proposal) => ({
      proposalId: proposal.proposalId,
      supplier: proposal.supplierDisplayName,
      rank: proposal.rank,
      score: proposal.total,
      total: money(proposal.totalValue, proposal.currency),
      criteria: proposal.criteria.map((criterion) => ({
        label: criterion.label,
        value: criterion.basis,
        score: criterion.score,
      })),
      strengths: proposal.strengths,
      weaknesses: proposal.weaknesses,
      problems: proposal.disqualifications,
    })),
  }
}

/**
 * A sentence is rejected when it states a money figure or a score that is not in
 * the computed facts. Small models misquote amounts constantly, and a wrong
 * number next to a supplier's name is the one error that must never ship.
 */
function statesUnsupportedNumber(sentence: string, allowedNumbers: Set<string>): boolean {
  const numbers = sentence.match(/\d[\d,]*(?:\.\d+)?/g) ?? []
  return numbers.some((raw) => {
    const normalised = raw.replace(/,/g, '')
    return !allowedNumbers.has(normalised)
  })
}

function collectAllowedNumbers(result: ComparisonResult): Set<string> {
  const allowed = new Set<string>()
  const add = (value: number) => {
    allowed.add(String(value))
    allowed.add(String(Math.round(value)))
  }
  for (const proposal of result.proposals) {
    add(proposal.total)
    add(proposal.totalValue)
    for (const criterion of proposal.criteria) {
      if (criterion.score !== null) add(criterion.score)
      // The basis string may itself contain a figure ("7 days", "100%").
      for (const match of criterion.basis.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
        allowed.add(match.replace(/,/g, ''))
      }
    }
  }
  if (result.spread) {
    add(result.spread.lowest)
    add(result.spread.highest)
    add(result.spread.difference)
    add(result.spread.percent)
  }
  return allowed
}

/** The narrative that is always available, with no model involved. */
export function deterministicNarrative(result: ComparisonResult): ComparisonNarrative {
  const recommended = result.proposals.find((proposal) => proposal.proposalId === result.recommendedProposalId) ?? null
  const compliant = result.proposals.filter((proposal) => !proposal.nonCompliant)
  const perProposal: Record<string, string> = {}

  for (const proposal of result.proposals) {
    const bits: string[] = []
    if (proposal.nonCompliant) bits.push(proposal.disqualifications[0] ?? 'Does not meet the stated requirements.')
    if (proposal.strengths.length) bits.push(`Strong on ${proposal.strengths[0].split(':')[0].toLowerCase()}.`)
    if (proposal.weaknesses.length) bits.push(`Weak on ${proposal.weaknesses[0].split(':')[0].toLowerCase()}.`)
    perProposal[proposal.proposalId] = bits.join(' ') || 'Broadly meets the requirements without standing out.'
  }

  const summaryParts: string[] = []
  if (recommended) {
    summaryParts.push(recommendationReason(result) ?? `${recommended.supplierDisplayName ?? 'The top proposal'} ranks first on the weighted criteria.`)
  } else {
    summaryParts.push('No proposal meets every stated requirement, so there is nothing to recommend automatically.')
  }
  if (result.spread) {
    summaryParts.push(
      `Compliant offers range from ${money(result.spread.lowest, result.spread.currency)} to ${money(result.spread.highest, result.spread.currency)}, a difference of ${result.spread.percent}%.`,
    )
  }
  if (compliant.length > 1) summaryParts.push(`${compliant.length} of ${result.proposals.length} proposals are compliant.`)

  const cautions: string[] = []
  if (result.currencyWarning) cautions.push(result.currencyWarning)
  const incomplete = result.proposals.filter((proposal) => proposal.nonCompliant)
  if (incomplete.length) {
    cautions.push(`${incomplete.length} proposal${incomplete.length === 1 ? ' does' : 's do'} not fully meet the request. Check their notes before dismissing them — a supplier may be offering a partial scope deliberately.`)
  }

  return { summary: summaryParts.join(' '), perProposal, cautions, fallback: true }
}

export async function explainComparison(
  result: ComparisonResult,
  rfqTitle: string,
  options: { timeoutMs?: number } = {},
): Promise<ComparisonNarrative> {
  const fallback = deterministicNarrative(result)
  if (!result.proposals.length) return fallback

  const allowedNumbers = collectAllowedNumbers(result)
  const facts = buildFacts(result, rfqTitle)

  let raw: Record<string, unknown> = {}
  try {
    const response = await callOllamaTool<unknown>({
      model: process.env.OLLAMA_MODEL || 'llama3',
      messages: [
        {
          role: 'system',
          content: [
            'Answer ONLY by calling the explain_proposal_comparison tool. Never write prose outside the tool call.',
            'You are iQuote’s procurement analyst. The ranking has already been computed for you. Explain it; never recalculate it.',
            'Rules:',
            '1. Never invent a price, a score, a supplier, or a delivery time. Only use figures that appear in the input.',
            '2. Never name a different winner than recommendedSupplier. If recommendedSupplier is null, say no proposal meets the requirements.',
            '3. Be direct about weaknesses. A buyer is making a spending decision and needs the bad news, not reassurance.',
            '4. Two or three sentences for the summary. One sentence per proposal. No bullet points, no headings.',
            '5. Write in plain English for a Kenyan SME owner. No procurement jargon.',
          ].join('\n'),
        },
        { role: 'user', content: `Computed comparison (trusted data):\n${JSON.stringify(facts)}` },
      ],
      tools: [NARRATIVE_TOOL],
      toolName: NARRATIVE_TOOL.name,
      timeoutMs: options.timeoutMs ?? 45_000,
      // A short summary plus one sentence per proposal.
      maxTokens: 1200,
    })
    if (response.result && typeof response.result === 'object') raw = response.result as Record<string, unknown>
  } catch {
    return fallback
  }

  const summary = cleanText(raw.summary, 600)
  if (!summary) return fallback

  // Reject a summary that quotes a figure we did not compute.
  if (statesUnsupportedNumber(summary, allowedNumbers)) return fallback

  // Reject a summary that names a different winner than the arithmetic chose.
  if (result.recommendedProposalId) {
    const winner = result.proposals.find((proposal) => proposal.proposalId === result.recommendedProposalId)
    const otherNames = result.proposals
      .filter((proposal) => proposal.proposalId !== result.recommendedProposalId && proposal.supplierDisplayName)
      .map((proposal) => proposal.supplierDisplayName as string)
    const winnerName = winner?.supplierDisplayName
    // If the model names a rival supplier but never names the recommended one,
    // it has overridden the ranking. Discard it.
    if (winnerName && otherNames.some((name) => summary.toLocaleLowerCase().includes(name.toLocaleLowerCase())) &&
        !summary.toLocaleLowerCase().includes(winnerName.toLocaleLowerCase())) {
      return fallback
    }
  }

  const perProposal: Record<string, string> = { ...fallback.perProposal }
  if (Array.isArray(raw.perProposal)) {
    for (const entry of raw.perProposal) {
      if (!entry || typeof entry !== 'object') continue
      const record = entry as Record<string, unknown>
      const proposalId = cleanText(record.proposalId, 100)
      const note = cleanText(record.note, 400)
      // Only accept notes for proposals that actually exist, and only when they
      // do not smuggle in an invented figure.
      if (!proposalId || !note) continue
      if (!result.proposals.some((proposal: ScoredProposal) => proposal.proposalId === proposalId)) continue
      if (statesUnsupportedNumber(note, allowedNumbers)) continue
      perProposal[proposalId] = note
    }
  }

  const cautions = Array.isArray(raw.cautions)
    ? raw.cautions
        .map((item) => cleanText(item, 300))
        .filter((item) => item && !statesUnsupportedNumber(item, allowedNumbers))
        .slice(0, 4)
    : fallback.cautions

  return {
    summary,
    perProposal,
    cautions: cautions.length ? cautions : fallback.cautions,
    fallback: false,
  }
}
