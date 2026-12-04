/**
 * Deterministic line-item extraction for marketplace sourcing.
 *
 * A 1.5B model on CPU cannot be trusted to decide what the buyer's items are.
 * Measured against the live gateway, the same prompt returned four different
 * shapes on four runs: a correct tool call, a prose bullet list, an echo of the
 * system prompt, and a call that put the *category* in the item field. Any
 * design that depends on the model for extraction therefore fails at random.
 *
 * Buyer text, by contrast, is highly regular: a pasted booklist is one item per
 * line, sometimes with a leading quantity. That is parseable exactly. The AI is
 * still used for title, category, questions and supplier matching, but it never
 * decides what the line items are.
 */

export type DraftLineItem = { description: string; quantity: string; unit: string; specification: string }

/** Lines that are prose, headings, or totals rather than a requestable item. */
const NOISE_PATTERNS: RegExp[] = [
  /^(?:please|kindly|hi|hello|dear|thanks|thank you|regards|sincerely)\b/i,
  /^(?:i|we)\s+(?:need|want|would like|require|am looking|are looking)\b/i,
  /^(?:total|subtotal|grand total|vat|tax|balance|amount)\b/i,
  /^(?:note|notes|remarks?|comment|comments?|delivery|payment|terms?|conditions?)\s*[:.-]/i,
  /^(?:quotation|quote|invoice|purchase order|rfq|request for)\b/i,
  // A heading that introduces the list rather than naming an item:
  // "Books needed for Form 1:", "Items required:", "Shopping list:".
  /^(?:items?|list|shopping list|requirements?|order|goods|products?|supplies)\b[^:]{0,40}[:]\s*$/i,
  /^(?:books?|goods?|items?|products?|supplies|stationery|equipment)\b[^:]{0,40}\b(?:needed|required|requested|wanted|ordered)\b[^:]{0,40}[:]?\s*$/i,
  /^[-=_*~#]{3,}$/,
]

/** Strip a leading quantity from an item line, keeping the rest as the name. */
const LEADING_QUANTITY = /^\s*(\d{1,6})\s*(?:x|×)?\s*(?:pcs?\.?|pieces?|units?|copies|copy|sets?|boxes?|box|packs?|packets?|reams?|dozens?|dz|bags?|sacks?|cartons?|rolls?|sheets?|pairs?|bottles?|tins?|canisters?|kg|kgs|litres?|liters?|tonnes?|tons?)?\s*(?=\S)/i

/** A trailing quantity in brackets, e.g. "Exercise book (20)". */
const TRAILING_BRACKET_QUANTITY = /\s*[\(\[]\s*(\d{1,6})\s*(?:x|pcs?\.?|pieces?|units?|copies)?\s*[\)\]]\s*$/i

/** A trailing "- 20 pcs", ", qty 20", or "x 20" style quantity. */
const TRAILING_QUANTITY = /(?:[,;]|\s[x×]\s*|\s-\s|\s–\s)\s*(?:qty|quantity)?\s*[:=]?\s*(\d{1,6})\s*(?:pcs?\.?|pieces?|units?|copies|sets?|boxes?|packs?|reams?)?\s*$/i

function cleanLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function isNoise(line: string): boolean {
  const compact = line.replace(/^[\s\-*•\u2022\d.)]+/, '').trim()
  if (!compact) return true
  if (compact.length < 2) return true
  // A line of only digits or punctuation carries no item.
  if (/^[\d\s.,:;\/\\|()\-–—_+*#%&@!?'"`~^]+$/.test(compact)) return true
  return NOISE_PATTERNS.some((pattern) => pattern.test(compact))
}

/** Remove a wrapping bullet, number, or table cell decoration. */
function stripDecoration(line: string): string {
  let value = line.trim()
  // Markdown bullets, dashes, and numbered lists.
  value = value.replace(/^[-*•\u2022\u00b7]\s*/, '')
  value = value.replace(/^\d{1,3}[.)]\s+/, '')
  // Leading table pipes or CSV-ish separators.
  value = value.replace(/^\|+/, '').replace(/\|+$/, '')
  return cleanLine(value)
}

/**
 * Split a buyer's pasted text into candidate item lines.
 *
 * Handles the shapes that actually arrive: one item per line, numbered lists,
 * markdown bullets, comma-separated runs, and tab/semicolon-separated columns.
 */
export function splitBuyerLines(text: string): string[] {
  const rawLines = text.split(/\r?\n/)
  const lines: string[] = []
  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    // A single line that is a long comma-separated run is still a list of items
    // when it has no sentence punctuation.
    if (!/[.!?]\s/.test(trimmed) && /[,;]\s/.test(trimmed) && trimmed.split(/[,;]/).length > 2) {
      for (const part of trimmed.split(/[,;]/)) {
        const value = stripDecoration(part)
        if (value) lines.push(value)
      }
      continue
    }
    const value = stripDecoration(trimmed)
    if (value) lines.push(value)
  }
  return lines
}

/**
 * Turn buyer text into line items without consulting a model.
 *
 * Returns an empty array when the text contains nothing item-shaped, so the
 * caller can still surface a real "tell us more" message rather than inventing
 * a request.
 */
export function extractLineItemsDeterministically(text: string, maxItems = 80): DraftLineItem[] {
  const items: DraftLineItem[] = []
  for (const line of splitBuyerLines(text)) {
    if (isNoise(line)) continue
    let description = line
    let quantity = ''

    const leading = description.match(LEADING_QUANTITY)
    if (leading) {
      const rest = description.slice(leading[0].length).trim()
      // Only treat the number as a quantity when a real name follows it.
      if (rest.length >= 2) {
        quantity = String(Number(leading[1]))
        description = rest
      }
    }

    if (!quantity) {
      const bracket = description.match(TRAILING_BRACKET_QUANTITY)
      if (bracket) {
        quantity = String(Number(bracket[1]))
        description = description.slice(0, bracket.index).trim()
      }
    }

    if (!quantity) {
      const trailing = description.match(TRAILING_QUANTITY)
      if (trailing) {
        quantity = String(Number(trailing[1]))
        description = description.slice(0, trailing.index).trim()
      }
    }

    // Drop a dangling "qty" word left behind by the regexes above.
    description = cleanLine(description.replace(/[,;:\s-]+$/, ''))
    if (description.length < 2) continue
    if (description.length > 500) description = description.slice(0, 500).trim()

    items.push({ description, quantity, unit: 'unit', specification: '' })
    if (items.length >= maxItems) break
  }

  // Keep the first occurrence of each name; a pasted list often repeats a title.
  const seen = new Set<string>()
  return items.filter((item) => {
    const key = item.description.toLocaleLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Match a requested item against a supplier's catalogue by name.
 *
 * Deliberately conservative: a match requires a strong token overlap, so
 * "Kenya Primary Atlas" matches "Kenya Primary Atlas" but "Atlas" alone does not
 * match "Concise Thesaurus". The caller decides what to do with a match.
 */
export function matchCatalogueItem(
  description: string,
  catalogue: Array<{ name: string; category: string | null }>,
): { name: string; category: string | null } | null {
  const target = normaliseName(description)
  if (!target) return null
  const targetTokens = target.split(' ').filter((token) => token.length > 2)
  if (!targetTokens.length) return null

  let best: { name: string; category: string | null; score: number } | null = null
  for (const entry of catalogue) {
    const candidate = normaliseName(entry.name)
    if (!candidate) continue
    if (candidate === target) return entry
    const candidateTokens = candidate.split(' ').filter((token) => token.length > 2)
    if (!candidateTokens.length) continue
    const shared = targetTokens.filter((token) => candidateTokens.includes(token))
    if (!shared.length) continue
    // A single generic word ("Atlas", "Book") must not claim a specific product.
    // When the request is only one word, require that word to be the whole
    // catalogue name, not merely part of it.
    if (targetTokens.length === 1) {
      if (candidateTokens.length !== 1) continue
      if (shared.length !== 1) continue
    } else if (shared.length < 2) {
      continue
    }
    const coverage = shared.length / targetTokens.length
    if (coverage < 0.6) continue
    const score = coverage + (candidate.includes(target) || target.includes(candidate) ? 0.5 : 0)
    if (!best || score > best.score) best = { ...entry, score }
  }
  return best ? { name: best.name, category: best.category } : null
}

function normaliseName(value: string) {
  return value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:the|a|an|of|and|for|with)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
