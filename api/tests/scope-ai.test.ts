import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildScopeDraftTool,
  draftScopeQuote,
  fallbackReply,
  fallbackScopeDraft,
  matchCatalogueItem,
  parseBrief,
  parseForScope,
  parseItemList,
  parseJobList,
  type ScopeBusinessContext,
  type ScopeCatalogueItem,
} from '../src/scope-ai.js'
import { scopeBySlug } from '../src/scope-forms.js'

const bookshop = scopeBySlug('bookshop')!
const handyman = scopeBySlug('handyman')!
const hardware = scopeBySlug('hardware')!

const context: ScopeBusinessContext = {
  businessName: 'Riverside Books',
  businessType: 'Bookshop',
  currency: 'KES',
  defaultTaxRate: 0,
}

const catalogue: ScopeCatalogueItem[] = [
  { id: 'book-1', name: 'Kiswahili Dadisi Gredi 4', unit: 'copy', defaultPrice: 620, defaultTaxRate: 0, sku: null, isbn: '9780190431234', gradeLevel: 'Grade 4', publisher: 'Oxford' },
  { id: 'book-2', name: 'Oxford Primary Maths 4', unit: 'copy', defaultPrice: 780, defaultTaxRate: 0, sku: 'OXM4', isbn: null, gradeLevel: 'Grade 4', publisher: 'Oxford' },
  { id: 'book-3', name: 'Longhorn English Learner Book 5', unit: 'copy', defaultPrice: 540, defaultTaxRate: 0, sku: null, isbn: null, gradeLevel: 'Grade 5', publisher: 'Longhorn' },
]

const enquiry = (detail: string, extra: Partial<{ attachmentText: string; attachmentNote: string }> = {}) => ({
  reference: 'REQ-1',
  contactName: 'Jane Kamau',
  phone: '0712345678',
  location: 'Nairobi',
  detail,
  ...extra,
})

describe('buildScopeDraftTool', () => {
  it('names the tool and requires lines plus a reply', () => {
    const tool = buildScopeDraftTool(bookshop)
    expect(tool.name).toBe('draft_scope_quote')
    expect(tool.input_schema.required).toEqual(['lines', 'reply'])
  })

  it('offers the same three price sources as the bookshop engine', () => {
    const tool = buildScopeDraftTool(bookshop)
    expect(tool.input_schema.properties.lines.items.properties.priceSource.enum).toEqual(['catalogue', 'user', 'unknown'])
  })

  it('words the schema for the scope it was built for', () => {
    expect(buildScopeDraftTool(bookshop).input_schema.properties.lines.items.properties.unit.description).toContain('copy')
    expect(buildScopeDraftTool(handyman).description).toContain(handyman.requestNoun)
  })
})

describe('parseItemList', () => {
  it('reads numbered lines with a trailing quantity and unit', () => {
    const parsed = parseItemList('1. Oxford Primary Maths 4 - 2 copies\n2. Longhorn English Learner Book 5 - 1 copy')
    expect(parsed).toEqual([
      { description: 'Oxford Primary Maths 4', quantity: 2 },
      { description: 'Longhorn English Learner Book 5', quantity: 1 },
    ])
  })

  it('reads bullets, "2x Title", and "Title (3)"', () => {
    expect(parseItemList('- Cement 50kg | 20')).toEqual([{ description: 'Cement 50kg', quantity: 20 }])
    expect(parseItemList('3x A4 Ream')).toEqual([{ description: 'A4 Ream', quantity: 3 }])
    expect(parseItemList('PVC Pipe 1 inch (4)')).toEqual([{ description: 'PVC Pipe 1 inch', quantity: 4 }])
  })

  it('defaults to one when no quantity is given', () => {
    expect(parseItemList('Kiswahili Dadisi Gredi 4')).toEqual([{ description: 'Kiswahili Dadisi Gredi 4', quantity: 1 }])
  })

  it('splits a single comma-separated line into many entries', () => {
    const parsed = parseItemList('Cement, Sand, Ballast')
    expect(parsed.map((entry) => entry.description)).toEqual(['Cement', 'Sand', 'Ballast'])
  })

  it('ignores a header line and blank lines', () => {
    expect(parseItemList('Booklist:\n\n1. Oxford Primary Maths 4 - 2 copies')).toEqual([
      { description: 'Oxford Primary Maths 4', quantity: 2 },
    ])
  })

  it('never returns a zero or absurd quantity', () => {
    for (const entry of parseItemList('Cement - 0\nSand - 999999')) {
      expect(entry.quantity).toBeGreaterThan(0)
      expect(entry.quantity).toBeLessThanOrEqual(100000)
    }
  })

  it('returns nothing for empty input', () => {
    expect(parseItemList('')).toEqual([])
    expect(parseItemList('   \n  \n')).toEqual([])
  })
})

describe('parseJobList', () => {
  it('reads one job per line', () => {
    expect(parseJobList('Replace shower mixer\nFix leaking kitchen tap - 2')).toEqual([
      { description: 'Replace shower mixer', quantity: 1 },
      { description: 'Fix leaking kitchen tap', quantity: 2 },
    ])
  })
})

describe('parseBrief', () => {
  it('keeps a described job as a single line', () => {
    const parsed = parseBrief('The kitchen tap has been dripping for a week and the bathroom door hinge is loose, so the door will not close.')
    expect(parsed).toHaveLength(1)
    expect(parsed[0].quantity).toBe(1)
    expect(parsed[0].description).toContain('kitchen tap')
  })

  it('treats three or more short lines as a list', () => {
    const parsed = parseBrief('Fix tap\nFit shelves\nReplace hinge')
    expect(parsed).toHaveLength(3)
  })

  it('returns nothing for empty or near-empty input', () => {
    expect(parseBrief('')).toEqual([])
    expect(parseBrief('a')).toEqual([])
  })
})

describe('parseForScope', () => {
  it('routes to the parser the scope declares', () => {
    expect(parseForScope(bookshop, 'Cement - 2')).toEqual([{ description: 'Cement', quantity: 2 }])
    expect(parseForScope(handyman, 'Replace shower mixer')).toEqual([{ description: 'Replace shower mixer', quantity: 1 }])
  })
})

describe('matchCatalogueItem', () => {
  it('matches an exact name', () => {
    const match = matchCatalogueItem(bookshop, 'Kiswahili Dadisi Gredi 4', catalogue)
    expect(match?.item.id).toBe('book-1')
    expect(match?.matchedOn).toBe('name')
  })

  it('ignores case and punctuation', () => {
    expect(matchCatalogueItem(bookshop, 'kiswahili dadisi gredi 4', catalogue)?.item.id).toBe('book-1')
  })

  it('matches on an ISBN the customer wrote', () => {
    const match = matchCatalogueItem(bookshop, '9780190431234', catalogue)
    expect(match?.item.id).toBe('book-1')
    expect(match?.matchedOn).toBe('isbn')
  })

  it('matches on a SKU the customer wrote', () => {
    const match = matchCatalogueItem(bookshop, 'Please supply OXM4 x 2', catalogue)
    expect(match?.item.id).toBe('book-2')
    expect(match?.matchedOn).toBe('sku')
  })

  it('matches a near-miss with a missing word', () => {
    expect(matchCatalogueItem(bookshop, 'Oxford Primary Maths 4 Grade 4', catalogue)?.item.id).toBe('book-2')
  })

  it('refuses to guess between two plausible items', () => {
    // Both "Oxford Primary Maths 4" and "Longhorn English Learner Book 5" are
    // Grade 4/5 books; a bare "Grade 4 book" must not silently pick one.
    expect(matchCatalogueItem(bookshop, 'Grade 4 book', catalogue)).toBeNull()
  })

  it('returns null when nothing is close', () => {
    expect(matchCatalogueItem(bookshop, 'Moran Science Grade 4', catalogue)).toBeNull()
    expect(matchCatalogueItem(bookshop, '', catalogue)).toBeNull()
  })

  it('returns null for an empty catalogue', () => {
    expect(matchCatalogueItem(bookshop, 'Kiswahili Dadisi Gredi 4', [])).toBeNull()
  })
})

describe('fallbackScopeDraft price safety', () => {
  it('prices a matched title from the catalogue', () => {
    const draft = fallbackScopeDraft({ scope: bookshop, enquiry: enquiry('1. Kiswahili Dadisi Gredi 4 - 2 copies'), catalogue, context })
    expect(draft.lines).toHaveLength(1)
    expect(draft.lines[0].unitPrice).toBe(620)
    expect(draft.lines[0].needsPrice).toBe(false)
    expect(draft.lines[0].catalogueItemId).toBe('book-1')
    expect(draft.needsPricingCount).toBe(0)
  })

  it('leaves an unknown title unpriced instead of inventing a number', () => {
    const draft = fallbackScopeDraft({ scope: bookshop, enquiry: enquiry('1. Moran Science Grade 4 - 3 copies'), catalogue, context })
    expect(draft.lines[0].unitPrice).toBe(0)
    expect(draft.lines[0].needsPrice).toBe(true)
    expect(draft.lines[0].catalogueItemId).toBeNull()
    expect(draft.needsPricingCount).toBe(1)
    expect(draft.noCatalogueMatch).toBe(true)
    expect(draft.notes).toMatch(/need a price/)
  })

  it('mixes a known and an unknown title correctly', () => {
    const draft = fallbackScopeDraft({
      scope: bookshop,
      enquiry: enquiry('1. Kiswahili Dadisi Gredi 4 - 2 copies\n2. Moran Science Grade 4 - 1 copy'),
      catalogue,
      context,
    })
    expect(draft.lines).toHaveLength(2)
    expect(draft.lines[0].unitPrice).toBe(620)
    expect(draft.lines[1].unitPrice).toBe(0)
    expect(draft.needsPricingCount).toBe(1)
    expect(draft.noCatalogueMatch).toBe(false)
    expect(draft.itemCountRequested).toBe(2)
  })

  it('reads an attached list when the customer typed nothing', () => {
    const draft = fallbackScopeDraft({
      scope: bookshop,
      enquiry: enquiry('', { attachmentText: '1. Oxford Primary Maths 4 - 2 copies' }),
      catalogue,
      context,
    })
    expect(draft.lines).toHaveLength(1)
    expect(draft.lines[0].unitPrice).toBe(780)
  })

  it('records the scope slug so the panel can label the draft', () => {
    const draft = fallbackScopeDraft({ scope: handyman, enquiry: enquiry('Replace shower mixer'), catalogue: [], context })
    expect(draft.scope).toBe('handyman')
    expect(draft.lines).toHaveLength(1)
    expect(draft.lines[0].needsPrice).toBe(true)
  })

  it('produces no lines for an empty request', () => {
    const draft = fallbackScopeDraft({ scope: bookshop, enquiry: enquiry(''), catalogue, context })
    expect(draft.lines).toEqual([])
    expect(draft.needsPricingCount).toBe(0)
    expect(draft.noCatalogueMatch).toBe(false)
  })

  it('uses the scope default unit when nothing matched', () => {
    const draft = fallbackScopeDraft({ scope: hardware, enquiry: enquiry('Cement - 20'), catalogue: [], context })
    expect(draft.lines[0].unit).toBe(hardware.defaultUnit)
  })
})

describe('draftScopeQuote with a stubbed model', () => {
  // Regression: a 1.5B often omits catalogueItemId (and priceSource) even when
  // the line is obviously a catalogue item. The id used to be re-attached AFTER
  // validateProposal had already zeroed the price, so a correct draft came out
  // fully unpriced. The matcher must fill the gap before validation runs.
  const stub = (toolCalls: unknown[]) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      message: { tool_calls: toolCalls },
      prompt_eval_count: 10,
      eval_count: 10,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  }

  afterEach(() => vi.unstubAllGlobals())

  it('prices a line whose catalogue id the model left out', async () => {
    stub([{ function: { name: 'draft_scope_quote', arguments: { lines: [{ description: 'Kiswahili Dadisi Gredi 4', quantity: 2 }], reply: 'Thanks' } } }])
    const result = await draftScopeQuote({ scope: bookshop, enquiry: enquiry('Kiswahili Dadisi Gredi 4 x2'), catalogue, context })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.lines[0].unitPrice).toBe(620)
    expect(result.draft.lines[0].needsPrice).toBe(false)
    expect(result.draft.lines[0].catalogueItemId).toBe('book-1')
  })

  it('still refuses to price a line the model cannot match', async () => {
    stub([{ function: { name: 'draft_scope_quote', arguments: { lines: [{ description: 'Moran Science Grade 4', quantity: 1 }], reply: 'Thanks' } } }])
    const result = await draftScopeQuote({ scope: bookshop, enquiry: enquiry('Moran Science Grade 4'), catalogue, context })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.lines[0].unitPrice).toBe(0)
    expect(result.draft.lines[0].needsPrice).toBe(true)
  })

  it('honours a price the customer actually wrote', async () => {
    stub([{ function: { name: 'draft_scope_quote', arguments: { lines: [{ description: 'Delivery to site', quantity: 1, priceSource: 'user', unitPrice: 500 }], reply: 'Thanks' } } }])
    const result = await draftScopeQuote({ scope: bookshop, enquiry: enquiry('Delivery to site at 500'), catalogue, context })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.lines[0].unitPrice).toBe(500)
  })

  it('drops a catalogue id the model invented', async () => {
    stub([{ function: { name: 'draft_scope_quote', arguments: { lines: [{ description: 'Some other title', quantity: 1, catalogueItemId: 'book-1', priceSource: 'catalogue' }], reply: 'Thanks' } } }])
    const result = await draftScopeQuote({ scope: bookshop, enquiry: enquiry('Some other title'), catalogue, context })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.lines[0].unitPrice).toBe(0)
    expect(result.draft.lines[0].needsPrice).toBe(true)
  })

  it('merges one-call-per-line replies into a full draft', async () => {
    stub([
      { function: { name: 'draft_scope_quote', arguments: { description: 'Kiswahili Dadisi Gredi 4', quantity: 2 } } },
      { function: { name: 'draft_scope_quote', arguments: { description: 'Oxford Primary Maths 4', quantity: 1 } } },
    ])
    const result = await draftScopeQuote({ scope: bookshop, enquiry: enquiry('two books'), catalogue, context })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.lines).toHaveLength(2)
    expect(result.draft.lines.map((line) => line.unitPrice)).toEqual([620, 780])
  })
})

describe('fallbackReply', () => {  it('greets the customer by first name and names the business', () => {
    const reply = fallbackReply(bookshop, enquiry('1. Kiswahili Dadisi Gredi 4'), context, [], 0)
    expect(reply).toContain('Hi Jane')
    expect(reply).toContain('Riverside Books')
  })

  it('says a price check is coming when lines are unpriced', () => {
    const reply = fallbackReply(bookshop, enquiry('x'), context, [], 2)
    expect(reply).toMatch(/price check/i)
  })

  it('never contains a currency amount', () => {
    const reply = fallbackReply(bookshop, enquiry('1. Kiswahili Dadisi Gredi 4'), context, [], 1)
    expect(reply).not.toMatch(/\d{3,}/)
  })
})
