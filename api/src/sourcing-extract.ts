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
  /^(?:total|subtotal|grand total|vat|tax|balance|amount)\b/i,
  /^(?:note|notes|remarks?|comment|comments?|delivery|payment|terms?|conditions?)\s*[:.-]/i,
  // A document header such as "Quotation:" or "Request for quotation". The
  // word must be the whole line: "Please quote for tables and chairs" is a
  // request for two items, not a header.
  /^(?:quotation|quote|invoice|purchase order|rfq|request for quotation)\s*[:.-]?\s*$/i,
  // A heading that introduces the list rather than naming an item:
  // "Books needed for Form 1:", "Items required:", "Shopping list:".
  /^(?:items?|list|shopping list|requirements?|order|goods|products?|supplies)\b[^:]{0,40}[:]\s*$/i,
  /^(?:books?|goods?|items?|products?|supplies|stationery|equipment)\b[^:]{0,40}\b(?:needed|required|requested|wanted|ordered)\b[^:]{0,40}[:]?\s*$/i,
  // A document title that names the list rather than an item in it:
  // "Grade 7 Booklist - Mombasa Road Academy", "Form 1 Stationery List".
  // The dash is the giveaway: a document title pairs a label with the
  // organisation it belongs to, and an item never carries one.
  /^(?:grade\s+\d+\s+)?(?:booklist|book\s+list|stationery\s+list|supply\s+list|shopping\s+list|requirement\s+list|equipment\s+list|order\s+list|requisition)\b\s*[-–—:]\s*\S.{0,80}$/i,
  /^(?:grade\s+\d+|form\s+\d+|year\s+\d+|class\s+\d+)\b\s*[-–—]\s*\S.{0,80}$/i,
  // The same title without a dash: "Grade 7 Booklist for Mombasa Road
  // Academy", "Term 2 Stationery Requirements". A title names a period and a
  // document, so it is never a thing a supplier can quote.
  /^(?:grade\s+\d+|term\s+\d+|form\s+\d+|year\s+\d+|class\s+\d+)\b(?:\s+[a-z]+)?\s+(?:booklist|book\s+list|stationery\s+list|supply\s+list|shopping\s+list|requirements?|requirement\s+list|equipment\s+list|order\s+list|requisition)\b(?:\s+(?:for|of)\s+\S.{0,80})?$/i,
  /^[-=_*~#]{3,}$/,
]

/**
 * A leading request phrase: "I need 50 office chairs", "We would like 20 desks".
 *
 * This used to be a noise pattern, which threw the whole line away — so the
 * single most natural way to ask for something ("I need 50 office chairs and 20
 * desktop computers") produced zero line items and the buyer got "No usable
 * items were found". The phrase is now stripped from the front and the rest of
 * the line is parsed as items.
 */
const LEADING_REQUEST_PHRASE = /^\s*(?:please\s+|kindly\s+)?(?:i|we)\s+(?:need|want|would like|require|am looking for|are looking for)(?:\s+to\s+(?:order|buy|purchase|procure|get|source))?\s+(?:the\s+|a\s+|an\s+|some\s+)?/i

/**
 * "We need to order 12 laptops" — a request phrase whose verb is an infinitive.
 *
 * The pattern above cannot cover this: it must require something after the verb
 * so that "we need to order" does not leave "to order" in front of the item.
 * When the line reads that way, this is the whole prefix to remove.
 */
const LEADING_REQUEST_INFINITIVE = /^\s*(?:please\s+|kindly\s+)?(?:i|we)\s+(?:need|want|would like|require|intend)\s+to\s+(?:order|buy|purchase|procure|get|source|request|have)\s+(?:the\s+|a\s+|an\s+|some\s+)?/i

/**
 * A list-introducing phrase with no items of its own: "the following for our
 * school:", "these items:", "the list below".
 *
 * Without this, "Hi, I need the following for our school:" leaves the item
 * "following" behind, because the request-phrase strip removes only "the".
 *
 * The line must not carry a quantity — "Item number 3" is a real item, while
 * "the following items" is framing.
 */
const LEADING_LIST_INTRO = /^\s*(?:the\s+)?(?:following|below|above|items?|things?|products?|supplies|goods|list|itinerary)\b\s*(?:items?|things?|products?|supplies|goods)?\s*(?:below|above)?\s*(?:for|to|at|in|on)?\s*[^:]{0,40}[:\-–—]?\s*$/i

/**
 * A leading politeness word: "Hi, 50 chairs", "Thanks, 20 desks".
 *
 * A separator must follow the greeting. Without one, "hello there" would
 * become the item "there", which is worse than dropping the line.
 */
const LEADING_POLITENESS = /^\s*(?:please|kindly|hi|hello|dear|thanks|thank you|regards|sincerely)\b[,\-–—:]\s*/i

/**
 * "Please quote for tables and chairs", "Quote for 20 desks" — the verb form of
 * a document header. The header rule below only matches a line that is *just*
 * a header, so this pattern has to remove the verb to reach the items.
 */
const LEADING_QUOTE_VERB = /^\s*(?:please\s+)?(?:quote|quotation|rfq|request)\s+(?:for|on|of)\s+(?:the\s+|these\s+|our\s+|a\s+|an\s+)?/i

/**
 * "Request for quotation: 200 exercise books", "RFQ - 30 desks" — a header and
 * the items on the same line.
 *
 * The header-only rule in NOISE_PATTERNS requires the line to end after the
 * header, so it leaves this shape intact and "quotation: 200 exercise books"
 * becomes the item name. Strip the header and keep what follows.
 */
const LEADING_QUOTE_HEADER = /^\s*(?:request\s+for\s+)?(?:quotation|quote|rfq|purchase order|order)\s*[:.\-–—]\s*/i

/** Strip a leading quantity from an item line, keeping the rest as the name. */
const LEADING_QUANTITY = /^\s*(\d{1,6})\s*(?:x|×)?\s*(?:pcs?\.?|pieces?|units?|copies|copy|sets?|boxes?|box|packs?|packets?|reams?|dozens?|dz|bags?|sacks?|cartons?|rolls?|sheets?|pairs?|bottles?|tins?|canisters?|kg|kgs|litres?|liters?|tonnes?|tons?)?\s*(?=\S)/i

/**
 * A connector between the quantity and the noun: "100 bags *of* cement".
 * The quantity regex consumes "100 bags" and leaves "of cement" behind.
 */
const QUANTITY_CONNECTOR = /^\s*of\s+(?=\S)/i

/**
 * A trailing purpose clause that is not part of the item name:
 * "desktop computers for our new office", "desks for the head office".
 * The clause is context for the whole request, not a property of one item.
 *
 * The clause must not carry a specification. "Lunch for 150 delegates on
 * 12 March" is one item whose description happens to end in "for …" — the
 * headcount and the date are what the buyer needs quoted, so stripping them
 * would drop the very detail that makes the line quoteable. A purpose clause
 * names a destination or an occasion; a specification carries a number, a
 * size, a date or a grade.
 */
const TRAILING_PURPOSE = /\s+(?:for|to|at|in|on|for use in|for the)\s+[^\d]{2,60}$/i

/** A trailing quantity in brackets, e.g. "Exercise book (20)". */
const TRAILING_BRACKET_QUANTITY = /\s*[\(\[]\s*(\d{1,6})\s*(?:x|pcs?\.?|pieces?|units?|copies)?\s*[\)\]]\s*$/i

/** A trailing "- 20 pcs", ", qty 20", or "x 20" style quantity. */
const TRAILING_QUANTITY = /(?:[,;]|\s[x×]\s*|\s-\s|\s–\s)\s*(?:qty|quantity)?\s*[:=]?\s*(\d{1,6})\s*(?:pcs?\.?|pieces?|units?|copies|sets?|boxes?|packs?|reams?)?\s*$/i

function cleanLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/**
 * Strip a leading request phrase or politeness word from a line.
 *
 * Returns the remainder, which may be empty when the line was pure framing
 * ("I need some things" with nothing after it) — the caller then drops it.
 */
function stripLeadingFiller(line: string): string {
  let value = line.trim()

  // "Request for quotation: 200 exercise books" — a header carrying items.
  const quoteHeader = value.match(LEADING_QUOTE_HEADER)
  if (quoteHeader) {
    value = value.slice(quoteHeader[0].length).trim()
    if (!value) return ''
  }

  // "Please quote for 20 desks" — remove the verb before anything else.
  const quoteVerb = value.match(LEADING_QUOTE_VERB)
  if (quoteVerb) {
    value = value.slice(quoteVerb[0].length).trim()
    if (!value) return ''
  }

  // "We would like to order 12 laptops" — the infinitive form has to go as a
  // whole, or "to order" survives in front of the item.
  const infinitive = value.match(LEADING_REQUEST_INFINITIVE)
  if (infinitive) {
    value = value.slice(infinitive[0].length).trim()
    if (!value) return ''
  }

  const request = value.match(LEADING_REQUEST_PHRASE)
  if (request) {
    value = value.slice(request[0].length).trim()
    // "I need the following items:" leaves a trailing colon behind.
    value = value.replace(/^[:\-–—\s]+/, '').trim()
    if (!value) return ''
  }

  // "the following for our school:" introduces the list but names no item.
  // A line carrying a quantity is a real item ("Item number 3"), not framing.
  //
  // This has to run *after* the request phrase is removed: in "I need the
  // following for our new office:" the pattern above only takes "I need the",
  // leaving "following for our new office:" — which the check below catches.
  if (!/\d/.test(value) && LEADING_LIST_INTRO.test(value)) return ''

  // A bare "following:" / "below:" tail is the same framing with the request
  // phrase already stripped off the front.
  if (!/\d/.test(value) && /^(?:following|below|above|these|the ones)\b[^:]{0,40}[:.]?\s*$/i.test(value)) return ''

  const politeness = value.match(LEADING_POLITENESS)
  if (politeness) {
    const remainder = value.slice(politeness[0].length).trim()
    // Only drop the greeting when something real follows it.
    if (remainder) value = remainder
  }
  return value
}

/**
 * Split a single sentence that packs several items together.
 *
 * "50 office chairs and 20 desktop computers" is two items, not one. The join
 * is only split when the second half starts with its own quantity, which keeps
 * a single item whose name contains "and" ("tables and chairs") in one piece.
 */
function splitOnQuantityAnd(text: string): string[] {
  const parts: string[] = []
  // " and " followed by a number, e.g. "chairs and 20 desktops".
  const pattern = /\s+and\s+(?=\d)/gi
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    const head = text.slice(lastIndex, match.index).trim()
    if (head) parts.push(head)
    lastIndex = match.index + match[0].length
  }
  const tail = text.slice(lastIndex).trim()
  if (tail) parts.push(tail)
  return parts.length > 1 ? parts : [text]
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

    // Strip framing ("I need", "Hi,") before deciding how to split the line.
    // "We need 100 bags of cement, 50 rolls of paint" only looks like a
    // comma-separated list once the "We need" prefix is gone.
    const unfilled = stripLeadingFiller(trimmed)
    if (!unfilled) continue

    // A single line that is a long comma-separated run is still a list of items
    // when it has no sentence punctuation.
    if (!/[.!?]\s/.test(unfilled) && /[,;]\s/.test(unfilled) && unfilled.split(/[,;]/).length > 2) {
      for (const part of unfilled.split(/[,;]/)) {
        const value = stripDecoration(part)
        if (value) lines.push(value)
      }
      continue
    }

    // A two-part comma run is only a list when each part carries its own
    // quantity: "100 bags of cement, 50 rolls of paint" is two items, but
    // "office chairs, desktop computers" is one line with no quantities and
    // must stay whole.
    if (!/[.!?]\s/.test(unfilled)) {
      const commaParts = unfilled.split(/[,;]/).map((part) => part.trim()).filter(Boolean)
      if (commaParts.length === 2 && commaParts.every((part) => /^\s*\d{1,6}\s*(?:x|×)?\s*\S/.test(part))) {
        for (const part of commaParts) {
          const value = stripDecoration(part)
          if (value) lines.push(value)
        }
        continue
      }
    }
    const value = stripDecoration(unfilled)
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
  for (const rawLine of splitBuyerLines(text)) {
    // A line may be "I need 50 chairs and 20 desks": drop the framing, then
    // split the remaining sentence wherever a new quantity starts.
    const unfilled = stripLeadingFiller(rawLine)
    if (!unfilled) continue

    for (const candidate of splitOnQuantityAnd(unfilled)) {
      if (isNoise(candidate)) continue
      let description = candidate
      let quantity = ''

      const leading = description.match(LEADING_QUANTITY)
      if (leading) {
        const rest = description.slice(leading[0].length).trim()
        // Only treat the number as a quantity when a real name follows it.
        if (rest.length >= 2) {
          quantity = String(Number(leading[1]))
          description = rest.replace(QUANTITY_CONNECTOR, '').trim()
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

      // Strip a trailing purpose clause ("for our new office"), but only when a
      // meaningful name is left. "Chairs for the office" keeps "chairs";
      // "Deliver to the office" would keep nothing and is left alone.
      const purpose = description.match(TRAILING_PURPOSE)
      if (purpose) {
        const withoutPurpose = description.slice(0, purpose.index).trim()
        if (withoutPurpose.length >= 3) description = withoutPurpose
      }

      if (description.length < 2) continue
      if (description.length > 500) description = description.slice(0, 500).trim()

      items.push({ description, quantity, unit: 'unit', specification: '' })
      if (items.length >= maxItems) break
    }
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
