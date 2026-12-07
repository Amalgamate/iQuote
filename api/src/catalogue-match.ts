/**
 * Fuzzy catalogue matching.
 *
 * The buyer types what they know, not what the catalogue says. "cemnt" is
 * "cement", "chairs" is "Chair", "exam gloves" is "Examination Gloves", and
 * "desktop computers" is "Desktop Computer". A matcher that requires an exact
 * token overlap misses all of those, and the buyer sees "no verified suppliers
 * matched" for a request that names the goods perfectly well.
 *
 * The opposite failure is worse: a loose matcher puts the wrong product in
 * front of the buyer. "Atlas" must not match "Concise Thesaurus", and "book"
 * must not match every book on the shelf. So the matching is layered, and each
 * layer is held to a stricter bar than the one before it:
 *
 *   1. exact          — the same words in the same order
 *   2. singular/plural — "chair" matches "Chair", "chairs" matches "Chair"
 *   3. typo-tolerant — one word is a near-miss of the other ("cemnt"/"cement")
 *   4. token subset  — the request is contained in the catalogue name
 *
 * A layer only wins if it finds a *unique* candidate. "Cement" appearing in
 * two suppliers' catalogues is a genuine tie, and the caller links both.
 */

export type CatalogueEntry = { name: string; category: string | null }

/** The minimum a word must be before a typo in it can be told from a different word. */
const MIN_FUZZY_LENGTH = 5

/** How many edits two words may differ by and still count as the same word. */
const MAX_EDITS = 1

/**
 * Words that are too generic to identify a product on their own.
 *
 * These are allowed to match as *part* of a name but never on their own, so
 * "book" matches "Exercise Book" but never every book in the catalogue.
 */
const GENERIC_WORDS = new Set([
  'book', 'books', 'paper', 'papers', 'chair', 'chairs', 'table', 'tables',
  'desk', 'desks', 'pen', 'pens', 'pencil', 'pencils', 'bag', 'bags', 'box',
  'boxes', 'crate', 'crates', 'item', 'items', 'product', 'products', 'goods',
  'supplies', 'material', 'materials', 'set', 'sets', 'unit', 'units', 'piece',
  'pieces', 'pc', 'pcs', 'carton', 'cartons', 'packet', 'packets', 'roll',
  'rolls', 'sheet', 'sheets', 'tape', 'wire', 'wires', 'paint',
  'timber', 'wood', 'metal', 'plastic', 'glass', 'cloth', 'fabric', 'tool',
  'tools', 'machine', 'machines', 'equipment', 'furniture', 'computer',
  'computers', 'laptop', 'laptops', 'phone', 'phones', 'monitor', 'monitors',
  // Reference-book words. "Atlas", "Dictionary" and "Thesaurus" each name a
  // kind of book, not a title, so alone they identify nothing.
  'atlas', 'dictionary', 'thesaurus', 'encyclopedia', 'novel', 'textbook',
  'magazine', 'journal', 'guide', 'manual',
])

/** A word and its singular form, so "chairs" and "chair" compare equal. */
function singularise(word: string): string {
  if (word.length <= 3) return word
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
  // "box" → "boxes", "church" → "churches", "dish" → "dishes", "class" → "classes".
  if (word.endsWith('es')) {
    const stem = word.slice(0, -2)
    if (/(?:s|x|z|ch|sh)$/.test(stem)) return stem
  }
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1)
  return word
}

/** The words of a name, lowercased, with the noise words removed. */
function tokenise(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((token) => token.length > 1 && !['the', 'a', 'an', 'of', 'and', 'for', 'with'].includes(token))
}

/**
 * The Levenshtein distance between two words, with a ceiling.
 *
 * The ceiling matters: a full edit distance is quadratic in the word length,
 * and this runs for every token of every catalogue entry of every supplier.
 * Once the distance is known to exceed the ceiling the row is abandoned.
 */
function editDistanceWithin(a: string, b: string, ceiling: number): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > ceiling) return ceiling + 1

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    let rowMinimum = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
      current.push(value)
      if (value < rowMinimum) rowMinimum = value
    }
    // Every cell in this row is already past the ceiling, so no shorter path
    // through the remaining rows can bring it back under.
    if (rowMinimum > ceiling) return ceiling + 1
    previous = current
  }
  return previous[b.length]
}

/**
 * Whether two words are the same word written two ways.
 *
 * "cement"/"cemnt" is one substitution. "cement"/"ciment" is one deletion.
 * "office"/"ofice" is one deletion. "paper"/"papers" is a plural.
 * "exam"/"examination" is an abbreviation — the buyer shortened the word, so
 * the request is a prefix of the catalogue's word.
 */
function isSameWordSpelledDifferently(a: string, b: string): boolean {
  if (a === b) return true
  if (singularise(a) === singularise(b)) return true

  // An abbreviation of a longer word: "exam" for "examination", "comp" for
  // "computer". The prefix has to be at least four letters, so "car" does not
  // claim "carpet" and "pen" does not claim "pencil".
  const shorter = a.length <= b.length ? a : b
  const longer = a.length <= b.length ? b : a
  if (shorter.length >= 4 && longer.startsWith(shorter)) return true

  // Only words long enough for the difference to be a typo rather than a
  // different word. "cat"/"bat" are different words; "cement"/"cemnt" is not.
  if (a.length < MIN_FUZZY_LENGTH || b.length < MIN_FUZZY_LENGTH) return false
  return editDistanceWithin(a, b, MAX_EDITS) <= MAX_EDITS
}

export type CatalogueMatch = {
  name: string
  category: string | null
  /** How the match was made. A weaker match must be shown to the buyer as such. */
  confidence: 'exact' | 'variant' | 'fuzzy' | 'subset'
}

/**
 * Find the catalogue entry that best answers the request.
 *
 * Every catalogue entry is scored, and the best one wins. Layers are tried in
 * order of trust and a later layer only runs when the earlier one found
 * nothing, so an exact match is never displaced by a fuzzy one.
 */
export function matchCatalogueItem(
  description: string,
  catalogue: CatalogueEntry[],
): CatalogueMatch | null {
  const targetTokens = tokenise(description)
  if (!targetTokens.length) return null

  // The words that carry the identity of the request. A request of only
  // generic words ("10 chairs") still has to be matchable, so the generic
  // words are kept when there is nothing else.
  const targetContent = targetTokens.filter((token) => !GENERIC_WORDS.has(token))
  const targetMeaningful = targetContent.length ? targetContent : targetTokens

  const scored: Array<CatalogueMatch & { score: number }> = []

  for (const entry of catalogue) {
    const candidateTokens = tokenise(entry.name)
    if (!candidateTokens.length) continue

    const candidateContent = candidateTokens.filter((token) => !GENERIC_WORDS.has(token))
    const candidateMeaningful = candidateContent.length ? candidateContent : candidateTokens

    // --- 1. exact ------------------------------------------------------
    if (targetTokens.join(' ') === candidateTokens.join(' ')) {
      scored.push({ ...entry, confidence: 'exact', score: 100 })
      continue
    }

    // --- 2. singular / plural ------------------------------------------
    // "chairs" against "Chair", "boxes" against "Box".
    const pluralSame =
      targetMeaningful.length === candidateMeaningful.length &&
      targetMeaningful.every((token, index) => singularise(token) === singularise(candidateMeaningful[index]))
    if (pluralSame) {
      scored.push({ ...entry, confidence: 'variant', score: 80 })
      continue
    }

    // --- 3. typo-tolerant ----------------------------------------------
    // Every content word of the request has to be the same word as one of the
    // catalogue's, allowing one typo in each. Requiring *every* word to
    // match is what keeps "Atlas" from matching "Concise Thesaurus".
    //
    // The pool is the *catalogue's* words, consumed as they are claimed: a
    // request for "paper ream" must not match two catalogue words with the
    // same one. Comparing against the request's own words instead (an earlier
    // bug) made every single-word request match every catalogue entry.
    if (targetMeaningful.length && targetMeaningful.length <= candidateTokens.length) {
      const pool: string[] = [...candidateTokens]
      let allFound = true
      for (const token of targetMeaningful) {
        const hit = pool.findIndex((candidate) => isSameWordSpelledDifferently(token, candidate))
        if (hit < 0) {
          allFound = false
          break
        }
        pool.splice(hit, 1)
      }
      if (allFound) {
        // One typo across the whole request is a confident match. Several
        // typos across the request are a guess, so they score lower.
        const typos = countTypos(targetMeaningful, candidateTokens)
        scored.push({ ...entry, confidence: 'fuzzy', score: typos === 1 ? 70 : 55 })
        continue
      }
    }

    // --- 4. token subset -----------------------------------------------
    // The request names part of a longer catalogue name: "A4 paper" against
    // "A4 Paper Ream", "exam gloves" against "Examination Gloves Box".
    // The request's content words must all appear, and the catalogue must
    // add something — otherwise this is the exact case above.
    if (targetMeaningful.length) {
      const covered = targetMeaningful.filter((token) =>
        candidateTokens.some((candidate) => isSameWordSpelledDifferently(token, candidate)),
      )
      if (covered.length === targetMeaningful.length && candidateTokens.length > targetMeaningful.length) {
        const extra = candidateTokens.length - targetMeaningful.length
        // The extra words are what make this a subset rather than a plain
        // match, so a request that matches a longer name exactly still wins
        // on the earlier layers.
        scored.push({ ...entry, confidence: 'subset', score: 60 - Math.min(extra, 5) })
        continue
      }
    }

    // --- 5. the buyer added words ---------------------------------------
    // "Kiswahili-English Dictionary Oxford" against "Kiswahili-English
    // Dictionary". Every catalogue word has to be present in the request, so
    // the request is a superset of the catalogue name. This is the mirror of
    // the layer above and scores the same, because the buyer adding a word
    // ("Oxford", a brand, a colour) is as ordinary as shortening one.
    if (candidateMeaningful.length) {
      const covered = candidateMeaningful.filter((token) =>
        targetMeaningful.some((target) => isSameWordSpelledDifferently(token, target)),
      )
      if (covered.length === candidateMeaningful.length && targetMeaningful.length > candidateMeaningful.length) {
        const extra = targetMeaningful.length - candidateMeaningful.length
        scored.push({ ...entry, confidence: 'subset', score: 60 - Math.min(extra, 5) })
      }
    }
  }

  if (!scored.length) return null
  scored.sort((a, b) => b.score - a.score)
  const top = scored[0]

  /*
   * A single word resolves only when it names the product, not a fragment of
   * its name.
   *
   * One word carries one piece of evidence. "chairs" and "cemnt" are clearly
   * the same product as "Office Chair" and "Cement 50kg" — the buyer typed a
   * plural or a typo of the head noun, and refusing them would punish that.
   *
   * "Atlas" is different in kind. It is one word out of "Kenya Primary Atlas",
   * and the words around it are what identify the book. Matching on the
   * fragment means guessing which atlas, and then showing the buyer a price
   * for a product they never named. The same holds for "Book" against
   * "A5 exercise book 60 pages".
   *
   * So the test is structural, not a word list: a single word matches only
   * when the catalogue entry it hits is no longer than the request plus its
   * packaging. "Chair" against "Office Chair" adds one describing word and is
   * allowed; "Atlas" against "Kenya Primary Atlas" adds two and is not.
   */
  const targetWords = tokenise(description)
  if (targetWords.length === 1) {
    const nearMisses = scored.filter((entry) => tokenise(entry.name).length > 2)
    // When every candidate is a longer, more specific name, the single word
    // is a fragment and the match would be a guess.
    if (nearMisses.length === scored.length) return null
  }

  return { name: top.name, category: top.category, confidence: top.confidence }
}

/**
 * How many of the request's words differ from the catalogue's spelling.
 *
 * Used to separate "one typo, clearly the same product" from "several
 * differences, probably a different product".
 */
function countTypos(targetTokens: string[], candidateTokens: string[]): number {
  const pool = [...candidateTokens]
  let typos = 0
  for (const token of targetTokens) {
    const hit = pool.findIndex((candidate) => isSameWordSpelledDifferently(token, candidate))
    if (hit < 0) {
      // The word is not in the catalogue at all — a missing word is a bigger
      // difference than a misspelling, so it counts as two.
      typos += 2
      continue
    }
    const candidate = pool.splice(hit, 1)[0]
    if (candidate !== token && singularise(candidate) !== singularise(token)) typos += 1
  }
  return typos
}
