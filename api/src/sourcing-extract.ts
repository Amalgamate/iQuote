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
 * The greetings both strips below share, so the two can never drift apart.
 *
 * `isSmallTalk` recognises exactly this list when deciding a line is
 * conversation rather than an order. If one side knows a greeting the other
 * does not, the line is neither dropped nor cleaned — "good morning, we need
 * 200 bags cement" survives as an item called "good morning, we need 200 bags
 * cement". Kept as a source string because both regexes need it inline.
 */
const GREETING_WORDS =
  'hi+|hello+|hey+|heya|hiya|howdy|yo|greetings|good\\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|jambo|habari|sasa|mambo|bonjour|salamu'

/**
 * A leading politeness word: "Hi, 50 chairs", "Thanks, 20 desks".
 *
 * A separator must follow the greeting. Without one, "hello there" would
 * become the item "there", which is worse than dropping the line.
 *
 * The separator is any punctuation, optionally followed by more of it and any
 * whitespace: "Good morning! We need 200 bags of cement" separates with "! ",
 * not with ",". Requiring a comma there left the whole greeting in front of the
 * item, which then looked like a product called "Good morning! We need 200 bags
 * of cement". The trailing `\s*` alone would also accept a bare space, so the
 * punctuation class is mandatory and the rest is not.
 */
const LEADING_POLITENESS = new RegExp(
  `^\\s*(?:please|kindly|${GREETING_WORDS}|dear|thanks|thank\\s+you|regards|sincerely)\\b[,!.:;?\\-–—]+\\s*`,
  'i',
)

/**
 * A greeting with no separator before a request: "hey can you quote 50 chairs",
 * "good morning we need 200 bags cement", "Good morning! We need 200 bags of cement".
 *
 * `LEADING_POLITENESS` requires punctuation after the greeting, which is the
 * common case but not the only one. This variant fires only when a request verb
 * follows, so it can never eat the start of an item name.
 *
 * The separator between greeting and request is optional punctuation, so this
 * handles both "hey can you quote…" (no separator) and "Good morning! We need…"
 * (an exclamation mark). Without it, "Good morning! We need 200 bags of cement"
 * failed both rules — `LEADING_POLITENESS` wanted a comma or a colon, and the
 * exclamation mark plus space was not one — and the whole line survived as an
 * item called "Good morning! We need 200 bags of cement".
 */
const LEADING_GREETING_BEFORE_REQUEST = new RegExp(
  `^\\s*(?:${GREETING_WORDS})(?:\\s+(?:there|all|everyone|team|sir|madam|folks|guys))?[\\s,!.:;?\\-–—]*\\s*(?=(?:please\\s+|kindly\\s+)?(?:can\\s+you|could\\s+you|would\\s+you|will\\s+you|i|we|please|kindly|quote|send|give|get)\\b)`,
  'i',
)

/**
 * "can you quote 50 chairs", "could you send me 20 desks" — the question form
 * of a request, which survives the greeting strip above.
 *
 * Only fires when the line actually asks for a quotation: the verb has to be
 * followed by a quote/send/give word, so "Can you supply 20 desks" is cleaned
 * but "Can opener, 20 pcs" is left alone.
 */
const LEADING_REQUEST_QUESTION =
  /^\s*(?:can|could|would|will)\s+you\s+(?:please\s+|kindly\s+)?(?:quote|send|give|get|supply|provide|source|help\s+(?:me\s+)?(?:with|get|source|find))\b\s*(?:me\s+|us\s+)?(?:for\s+|with\s+|a\s+|an\s+|some\s+|the\s+)?/i

/**
 * "Please supply 10 desks", "Kindly provide 20 chairs" — the imperative form of
 * a request.
 *
 * `LEADING_REQUEST_PHRASE` only matches a subject ("I need", "We want"), so the
 * imperative form fell through: "Please supply 10 desks" was dropped as noise
 * and the buyer got "No usable items were found" for a perfectly clear request.
 */
const LEADING_IMPERATIVE_REQUEST =
  /^\s*(?:please\s+|kindly\s+)?(?:supply|provide|source|quote|send|give|get|order|procure|deliver|supply\s+us|provide\s+us)\s+(?:us\s+)?(?:with\s+)?(?:the\s+|a\s+|an\s+|some\s+)?/i

/**
 * A trailing courtesy word left at the end of an item: "20 desks please",
 * "50 chairs thanks". The comma form is already handled by the separator strip.
 */
const TRAILING_COURTESY = /\s*[,;]?\s*(?:please|thanks|thank\s+you|kindly)\s*[.!]*\s*$/i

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

/**
 * The packaging words that may follow a quantity: "200 bags", "30 reams",
 * "5 cartons". They are the unit of the purchase, not part of the count.
 *
 * "units", "pieces", "copies" and "sets" are deliberately excluded: they are
 * generic count words, not packaging. "3 units of pens" would otherwise become
 * "units of pens", which reads badly and tells a supplier nothing.
 */
const PACKAGING_UNITS = 'bags?|sacks?|boxes?|cartons?|crates?|packs?|packets?|reams?|rolls?|sheets?|pairs?|bottles?|tins?|cans?|canisters?|bundles?|pallets?|dozens?'

/**
 * A packaging word sitting between the quantity and the product name.
 *
 * "30 reams of paper" — the word "reams" was previously swallowed by the
 * quantity regex, leaving the item named just "paper". That loses the only
 * signal a supplier needs: paper is sold by the ream, and "30 reams of A4
 * paper" is a different order from "30 sheets of paper".
 */
const LEADING_PACKAGING_UNIT = new RegExp(`^\\s*(${PACKAGING_UNITS})\\b\\s*(of\\s+)?`, 'i')

/**
 * Strip a leading quantity from an item line, keeping the rest as the name.
 *
 * Generic count words ("3 units", "10 pieces", "5 sets") are consumed here
 * because they are part of the count, not packaging — "3 units of pens" must
 * not become the item "units of pens". Real packaging words ("bags", "reams",
 * "cartons") are left in the text for `LEADING_PACKAGING_UNIT` to pick out.
 */
const LEADING_QUANTITY = /^\s*(\d{1,6})\s*(?:x|×)?\s*(?:pcs?\.?|pieces?|units?|copies|copy|sets?|dozens?|dz)?\s*(?=\S)/i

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

  // "Please supply 10 desks" — the imperative form has no subject, so the
  // pattern above never sees it.
  const imperative = value.match(LEADING_IMPERATIVE_REQUEST)
  if (imperative) {
    value = value.slice(imperative[0].length).trim()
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

  // "hey can you quote 50 chairs" — a greeting with no comma, followed by a
  // request. Safe to strip because the lookahead requires a request verb.
  const greetingBeforeRequest = value.match(LEADING_GREETING_BEFORE_REQUEST)
  if (greetingBeforeRequest) {
    value = value.slice(greetingBeforeRequest[0].length).trim()
    if (!value) return ''
  }

  // "can you quote 50 chairs" — the question form, whether it arrived after a
  // greeting or on its own. Runs last because the greeting has to go first for
  // the pattern to see the verb at the start of the line.
  const requestQuestion = value.match(LEADING_REQUEST_QUESTION)
  if (requestQuestion) {
    const remainder = value.slice(requestQuestion[0].length).trim()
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
  if (isSmallTalk(compact)) return true
  return NOISE_PATTERNS.some((pattern) => pattern.test(compact))
}

/**
 * Openers that are conversation, not a request.
 *
 * The NOISE_PATTERNS list only had the greetings someone thought to write down
 * — "hi", "hello", "dear" — so "hey", "howdy" and "good morning" survived and
 * became line items. The sourcing field then showed a request for one item
 * called "good morning" and asked how many of them the buyer needed.
 *
 * Two things are matched here, both deliberately narrow:
 *
 * 1. A greeting, optionally followed by small talk and a name — the whole line,
 *    with nothing buyable after it. "Hi, I need 50 chairs" is NOT small talk;
 *    it carries a request and must reach the extractor.
 * 2. A line that is only a request phrase with nothing after it ("I need some
 *    things", "please quote"), which is framing with no content.
 */
function isSmallTalk(line: string): boolean {
  const value = line.replace(/[.!?,\s]+$/g, '').trim().toLocaleLowerCase()
  if (!value) return true

  // A greeting on its own, or greeting + a short courtesy tail. Anchored at both
  // ends so anything with a noun after it falls through to the item parser.
  const greeting = /^(?:hi+|hello+|hey+|heya|hiya|howdy|yo|sup|greetings|good\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|hallo|jambo|habari|sasa|mambo|bonjour|salamu)(?:\s+(?:there|all|everyone|team|sir|madam|folks|guys|again|once\s+more))*(?:\s+[a-z]{2,20})?$/
  if (greeting.test(value)) return true

  // Courtesy and filler with no request behind it.
  if (/^(?:thanks|thank\s+you|thank\s+you\s+very\s+much|many\s+thanks|cheers|ok|okay|k|yes|no|yep|nope|sure|great|nice|cool|perfect|alright|fine|noted|got\s+it|test|testing|test\s+test|hello\s+world|help|start|begin)$/.test(value)) return true

  // A request phrase whose object was never supplied: "i need", "we would like
  // some", "please quote for". The extractor strips the phrase and finds
  // nothing left, but only after this check has already passed the line as an
  // item — so the leftover ("some", "things") became the item name.
  if (/^(?:please\s+|kindly\s+)?(?:i|we)\s+(?:need|want|would\s+like|require|am\s+looking\s+for|are\s+looking\s+for)(?:\s+(?:some|a|an|the|few|several|things|items|stuff|something|anything|help))?$/.test(value)) return true

  // A remark about *when* or *where*, with nothing to deliver:
  // "deliver by Friday", "by friday", "on 12 march". The imperative strip
  // removes "please deliver" and leaves "by friday." behind, which then
  // became an item called "by Friday." — a request to buy a weekday.
  if (/^(?:by|on|before|after|within|as\s+of|no\s+later\s+than)\b/.test(value)) return true

  // A bare "some" / "things" / "stuff" left behind once the request phrase was
  // stripped by an earlier pass. Not a thing anyone can quote.
  if (/^(?:some|a|an|the|few|several|things|items|stuff|something|anything|more|others)$/.test(value)) return true

  // Someone talking to the assistant rather than asking for goods. These are
  // questions about the tool, not a shopping list.
  if (/^(?:who\s+are\s+you|what\s+(?:can|do)\s+you\s+do|how\s+does\s+this\s+work|what\s+is\s+this|anyone\s+there|are\s+you\s+there|is\s+anyone\s+there|can\s+you\s+help(?:\s+me)?|help\s+me)$/.test(value)) return true

  return false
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
      let unit = 'unit'

      const leading = description.match(LEADING_QUANTITY)
      if (leading) {
        const rest = description.slice(leading[0].length).trim()
        // Only treat the number as a quantity when a real name follows it.
        if (rest.length >= 2) {
          quantity = String(Number(leading[1]))
          description = rest.replace(QUANTITY_CONNECTOR, '').trim()
        }
      }

      // A packaging word after the quantity is the unit, not part of the count:
      // "30 reams of paper" is thirty reams, not thirty "reams". Keep it — it
      // tells the supplier how the goods are packaged, and dropping it turned
      // the request into the bare word "paper", which matches nothing in a
      // catalogue and cannot be quoted accurately.
      //
      // The word stays in the description too. A supplier's catalogue lists
      // "A4 Paper Ream", not "Paper" — the name has to carry the packaging for
      // the match to be found at all. The description reads "reams of paper",
      // which is what the buyer wrote and what the supplier expects.
      if (quantity) {
        const packaging = description.match(LEADING_PACKAGING_UNIT)
        if (packaging) {
          unit = packaging[1].toLocaleLowerCase()
          // The regex may have taken a leading "of" with the packaging word.
          // Put it back so the name reads the way the buyer wrote it.
          const hadOf = Boolean(packaging[2])
          const rest = description.slice(packaging[0].length).trim()
          if (!rest) description = unit
          else description = hadOf ? `${unit} of ${rest}` : `${unit} ${rest}`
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

      // "Hello, 20 desks please" — the courtesy is addressed to us, not a
      // property of the desks. Only strip when a name survives, so a line that
      // is nothing but "please" keeps the behaviour of the noise filter.
      const courtesy = description.match(TRAILING_COURTESY)
      if (courtesy) {
        const withoutCourtesy = description.slice(0, courtesy.index).trim()
        if (withoutCourtesy.length >= 2) description = withoutCourtesy
      }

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

      items.push({ description, quantity, unit, specification: '' })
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
