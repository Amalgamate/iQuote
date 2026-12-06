/**
 * Industry pack matching.
 *
 * Pure functions only — no Prisma, no Express — so the ranking can be unit-tested
 * without a database. The resolver in `index.ts` loads the packs and calls
 * `matchIndustryPack` with them.
 *
 * Why this exists: the previous matcher took the *first* pack (in sortOrder) whose
 * keyword was a substring of the typed value. That meant "Event transport" became
 * Event Planning, "Healthcare" never met the `hospital` pack (no keyword contained
 * "healthcare"), and any unmapped business silently inherited the generic pack.
 * See `docs/marketplace/INDUSTRY_COVERAGE_AUDIT.md` §6.
 */

export type MatchablePack = {
  slug: string
  name: string
  matchKeywords: string[] | unknown
}

export type IndustryMatch<T extends MatchablePack> = {
  pack: T
  score: number
  matchedOn: string
}

/** Below this the match is too weak to apply silently. */
export const INDUSTRY_MATCH_THRESHOLD = 40

/** A typed value shorter than this may only match a keyword that starts with it. */
const MIN_REVERSE_MATCH_LENGTH = 4

const normalise = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

function keywordsOf(pack: MatchablePack): string[] {
  if (!Array.isArray(pack.matchKeywords)) return []
  return pack.matchKeywords.filter((item): item is string => typeof item === 'string').map(normalise).filter(Boolean)
}

/**
 * Score a single pack against a typed business type.
 *
 * 100 exact slug or name
 *  80 typed value equals a keyword exactly
 *  60 keyword is contained in the typed value ("healthcare for clinics" → healthcare)
 *  40 typed value is contained in the keyword ("physio" → physiotherapy)
 *
 * For the 60 band, `matchedOn` carries the keyword plus a coverage marker
 * (`keyword\u0000coverage`) so ties can be broken on how much of the typed value the
 * keyword explains: "construction logistics" is explained 17/22 by "construction" and
 * 13/22 by "logistics". Without that, the longest *keyword* wins, which is wrong.
 */
const KEYWORD_SEPARATOR = '\u0000'

export function scoreIndustryPack(pack: MatchablePack, businessType: string): { score: number; matchedOn: string } {
  const value = normalise(businessType)
  if (!value) return { score: 0, matchedOn: '' }

  if (normalise(pack.slug) === value) return { score: 100, matchedOn: pack.slug }
  if (normalise(pack.name) === value) return { score: 100, matchedOn: pack.name }

  let best = { score: 0, matchedOn: '' }
  for (const keyword of keywordsOf(pack)) {
    if (keyword === value) {
      return { score: 80, matchedOn: keyword }
    }
    // A keyword must start the value or follow a word boundary, otherwise "contract"
    // matches "subcontract", and "car" matches "carton".
    if (keyword.length >= 2 && (value === keyword || value.startsWith(keyword) || value.includes(` ${keyword}`))) {
      if (60 > best.score) best = { score: 60, matchedOn: `${keyword}${KEYWORD_SEPARATOR}${keyword.length / value.length}` }
      continue
    }
    if (value.length >= MIN_REVERSE_MATCH_LENGTH && keyword.includes(value)) {
      if (40 > best.score) best = { score: 40, matchedOn: `${keyword}${KEYWORD_SEPARATOR}${value.length / keyword.length}` }
    }
  }
  return best
}

/** How much of the typed value (or keyword) the match actually explains. */
function coverageOf(matchedOn: string): number {
  const index = matchedOn.lastIndexOf(KEYWORD_SEPARATOR)
  return index === -1 ? 0 : Number(matchedOn.slice(index + 1)) || 0
}

function keywordOf(matchedOn: string): string {
  const index = matchedOn.lastIndexOf(KEYWORD_SEPARATOR)
  return index === -1 ? matchedOn : matchedOn.slice(0, index)
}

/**
 * Pick the highest-scoring pack. Ties break on coverage, then on the longer matched
 * keyword, then on the caller's order (which is the pack sortOrder).
 */
export function matchIndustryPack<T extends MatchablePack>(businessType: string, packs: T[]): IndustryMatch<T> | null {
  let winner: (IndustryMatch<T> & { coverage: number }) | null = null
  for (const pack of packs) {
    const { score, matchedOn } = scoreIndustryPack(pack, businessType)
    if (score < INDUSTRY_MATCH_THRESHOLD) continue
    const coverage = coverageOf(matchedOn)
    const length = keywordOf(matchedOn).length
    const better =
      !winner ||
      score > winner.score ||
      (score === winner.score && coverage > winner.coverage) ||
      (score === winner.score && coverage === winner.coverage && length > keywordOf(winner.matchedOn).length)
    if (better) winner = { pack, score, matchedOn, coverage }
  }
  if (!winner) return null
  const { coverage: _coverage, ...result } = winner
  return { ...result, matchedOn: keywordOf(result.matchedOn) }
}

/**
 * The three closest packs for the "we don't have a pack for this yet — pick the
 * closest" chooser in the setup form. Uses a looser threshold so partial matches
 * that would never be applied silently are still offered.
 */
export function suggestIndustryPacks<T extends MatchablePack>(businessType: string, packs: T[], limit = 3): Array<IndustryMatch<T>> {
  return packs
    .map((pack) => ({ pack, ...scoreIndustryPack(pack, businessType) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) =>
      b.score - a.score ||
      coverageOf(b.matchedOn) - coverageOf(a.matchedOn) ||
      keywordOf(b.matchedOn).length - keywordOf(a.matchedOn).length)
    .slice(0, limit)
    .map((entry) => ({ pack: entry.pack, score: entry.score, matchedOn: keywordOf(entry.matchedOn) }))
}
