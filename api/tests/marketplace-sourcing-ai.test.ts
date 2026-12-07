import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/ollama-client.js', () => ({ callOllamaTool: vi.fn() }))

import { callOllamaTool } from '../src/ollama-client.js'
import { prepareSourcingRequest, type SourcingCandidate } from '../src/marketplace-sourcing-ai.js'

const mocked = vi.mocked(callOllamaTool)

function aiReturns(result: unknown) {
  mocked.mockResolvedValueOnce({ result, tokensUsed: 42 } as never)
}

function aiFails() {
  mocked.mockRejectedValueOnce(new Error('The AI could not structure this request as quote lines.'))
}

beforeEach(() => mocked.mockReset())

function supplier(
  id: string,
  categories: string[],
  coverageAreas: string[] = ['Nairobi'],
  catalogue: Array<{ name: string; category: string | null; defaultPrice?: number | null }> = [],
): SourcingCandidate {
  return { supplierOrgId: id, displayName: `Supplier ${id}`, description: null, serviceCategories: categories, coverageAreas, emailEnabled: true, whatsAppEnabled: false, catalogue }
}

const candidates = [
  supplier('s-build', ['Construction & Building Materials'], ['Nairobi', 'Kiambu']),
  supplier('s-med', ['Medical & Clinic Supplies'], ['Nationwide']),
  supplier('s-cater', ['Catering & Events'], ['Mombasa']),
  supplier('s-print', ['Printing & Branding']),
  supplier('s-office', ['Office Furniture & Equipment']),
]

describe('line items are extracted in code, not by the model', () => {
  const scenarios = [
    { name: 'construction BOQ', text: '200 bags cement 50kg\n5 tonnes y12 steel', category: 'Construction & Building Materials', location: 'Kiambu', supplier: 's-build', firstLine: 'bags cement 50kg', firstQty: '200' },
    { name: 'clinic supplies', text: '20 boxes examination gloves\n10 BP monitors', category: 'Medical & Clinic Supplies', location: 'Kisumu', supplier: 's-med', firstLine: 'boxes examination gloves', firstQty: '20' },
    { name: 'catering', text: 'Lunch for 150 delegates on 12 March', category: 'Catering & Events', location: 'Mombasa', supplier: 's-cater', firstLine: 'Lunch for 150 delegates on 12 March', firstQty: '' },
    { name: 'printing', text: '500 branded T-shirts\n2 roll-up banners', category: 'Printing & Branding', location: 'Nairobi', supplier: 's-print', firstLine: 'branded T-shirts', firstQty: '500' },
    { name: 'office fit-out', text: '30 ergonomic chairs\n15 desks', category: 'Office Furniture & Equipment', location: 'Nairobi', supplier: 's-office', firstLine: 'ergonomic chairs', firstQty: '30' },
  ]

  for (const s of scenarios) {
    it(`handles ${s.name}`, async () => {
      aiReturns({
        title: s.name, description: s.text, category: s.category, location: s.location,
        lineItems: [], questions: [], assumptions: [],
        matches: [{ supplierOrgId: s.supplier, reason: 'Lists this category.' }],
      })
      const out = await prepareSourcingRequest(s.text, candidates)
      expect(out.request.category).toBe(s.category)
      expect(out.request.lineItems[0]).toMatchObject({ description: s.firstLine, quantity: s.firstQty })
      expect(out.suppliers.map((x) => x.supplierOrgId)).toEqual([s.supplier])
      expect(out.tokensUsed).toBe(42)
    })
  }

  it('returns every book in a pasted list', async () => {
    aiReturns({ title: '', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nKiswahili-English Dictionary', candidates)
    expect(out.request.lineItems.map((line) => line.description))
      .toEqual(['Kenya Primary Atlas', 'Kiswahili-English Dictionary'])
  })

  it('sends the candidate categories, not a fixed book list, to the model', async () => {
    aiReturns({ title: 't', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    await prepareSourcingRequest('anything at all', candidates)
    const prompt = JSON.stringify(mocked.mock.calls[0][0])
    expect(prompt).toContain('Construction & Building Materials')
    expect(prompt).not.toMatch(/textbook|bookshop/i)
  })
})

describe('the model cannot break the request', () => {
  it('still returns line items when the AI call fails', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nKiswahili-English Dictionary', candidates)
    expect(out.request.lineItems).toHaveLength(2)
    expect(out.tokensUsed).toBeNull()
  })

  it('ignores line items the model tries to add or change', async () => {
    aiReturns({
      title: 'Books', description: '', category: '', location: '',
      lineItems: [{ description: 'Something the buyer never asked for', quantity: 99 }],
      questions: [], assumptions: [], matches: [],
    })
    const out = await prepareSourcingRequest('Kenya Primary Atlas', candidates)
    expect(out.request.lineItems.map((line) => line.description)).toEqual(['Kenya Primary Atlas'])
  })

  it('builds a title covering every item when the model gives none', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nKiswahili-English Dictionary', candidates)
    expect(out.request.title).toBe('Kenya Primary Atlas and Kiswahili-English Dictionary')
  })

  it('replaces a model title that only names the first item', async () => {
    // Observed in production: the model titled a two-book request with one book.
    aiReturns({ title: 'Kenya Primary Atlas', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nKiswahili-English Dictionary', candidates)
    expect(out.request.title).toBe('Kenya Primary Atlas and Kiswahili-English Dictionary')
  })

  it('keeps a model title that already covers the request', async () => {
    aiReturns({ title: 'Primary atlas and Kiswahili dictionary', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nKiswahili-English Dictionary', candidates)
    expect(out.request.title).toBe('Primary atlas and Kiswahili dictionary')
  })

  it('summarises a long list rather than truncating it', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Atlas\nDictionary\nThesaurus\nWorkbook', candidates)
    expect(out.request.title).toBe('Atlas, Dictionary and 2 more')
  })

  it('throws only when the buyer text has no item at all', async () => {
    aiReturns({ title: '', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    await expect(prepareSourcingRequest('hello there', candidates)).rejects.toThrow('No usable items were found')
  })
})

describe('prepareSourcingRequest safety filters', () => {
  const base = { title: 'T', description: '', location: '', lineItems: [], questions: [], assumptions: [] }

  it('drops a category that is not one of the supplier labels', async () => {
    aiReturns({ ...base, category: 'Building', matches: [{ supplierOrgId: 's-build', reason: 'ok' }] })
    const out = await prepareSourcingRequest('cement', candidates)
    expect(out.request.category).toBe('')
    expect(out.suppliers).toEqual([])
  })

  it('ignores invented supplier ids', async () => {
    aiReturns({ ...base, category: 'Printing & Branding', matches: [{ supplierOrgId: 'ghost', reason: 'made up' }] })
    expect((await prepareSourcingRequest('banners', candidates)).suppliers).toEqual([])
  })

  it('does not match a supplier from another category', async () => {
    aiReturns({ ...base, category: 'Printing & Branding', matches: [{ supplierOrgId: 's-med', reason: 'wrong sector' }] })
    expect((await prepareSourcingRequest('banners', candidates)).suppliers).toEqual([])
  })

  it('does not match a supplier outside the requested location', async () => {
    aiReturns({ ...base, category: 'Catering & Events', location: 'Nairobi', matches: [{ supplierOrgId: 's-cater', reason: 'far away' }] })
    expect((await prepareSourcingRequest('lunch', candidates)).suppliers).toEqual([])
  })

  it('accepts nationwide suppliers for any location', async () => {
    aiReturns({ ...base, category: 'Medical & Clinic Supplies', location: 'Eldoret', matches: [{ supplierOrgId: 's-med', reason: 'covers Kenya' }] })
    expect((await prepareSourcingRequest('gloves', candidates)).suppliers).toHaveLength(1)
  })
})

describe('hand-typed supplier category labels', () => {
  const base = { title: 'T', description: '', location: '', lineItems: [], questions: [], assumptions: [] }

  it('matches a misspelled supplier label against the clean one', async () => {
    // Helelo bookshop stores "Boks and Stationery" for "Books and Stationery".
    const bookshop = [supplier('s-book', ['Boks and Stationery'], ['Isiolo'])]
    aiReturns({ ...base, category: 'Books and Stationery', location: 'Isiolo', matches: [{ supplierOrgId: 's-book', reason: 'sells reference books' }] })
    const out = await prepareSourcingRequest('Kenya Primary Atlas', bookshop)
    expect(out.request.category).toBe('Boks and Stationery')
    expect(out.suppliers.map((x) => x.supplierOrgId)).toEqual(['s-book'])
  })

  it('matches when only casing and the ampersand differ', async () => {
    const shop = [supplier('s-print', ['print'], ['kenya'])]
    aiReturns({ ...base, category: 'Print & Branding', location: 'Nairobi', matches: [{ supplierOrgId: 's-print', reason: 'prints' }] })
    const out = await prepareSourcingRequest('banners', shop)
    expect(out.suppliers.map((x) => x.supplierOrgId)).toEqual(['s-print'])
  })

  it('prefers a full label over a single-word supplier shorthand', async () => {
    // Production saw "print" chosen for a book request because one supplier
    // typed "print" and the bookshop's label was a misspelling.
    const mixed = [
      supplier('s-print', ['print'], ['Nairobi']),
      supplier('s-book', ['Boks and Stationery'], ['Isiolo']),
    ]
    aiReturns({ ...base, category: 'Books and Stationery', location: 'Isiolo', matches: [] })
    const out = await prepareSourcingRequest('Kenya Primary Atlas', mixed)
    expect(out.request.category).toBe('Boks and Stationery')
  })

  it('keeps no category and no suppliers when the label matches nothing', async () => {
    aiReturns({ ...base, category: 'Aerospace Tooling', matches: [{ supplierOrgId: 's-build', reason: 'made up' }] })
    const out = await prepareSourcingRequest('cement', candidates)
    expect(out.request.category).toBe('')
    expect(out.suppliers).toEqual([])
  })
})

describe('catalogue matching', () => {
  const bookshop = [supplier('s-book', ['Reference Books'], ['Isiolo'], [
    { name: 'Kenya Primary Atlas', category: 'Reference Books', defaultPrice: 720 },
    { name: 'Kiswahili-English Dictionary', category: 'Reference Books', defaultPrice: 580 },
    { name: 'Concise Thesaurus', category: 'Reference Books', defaultPrice: 500 },
  ])]

  it('links a requested item to the catalogue product and its price', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nKiswahili-English Dictionary', bookshop)
    expect(out.request.lineItems[0].catalogueItem).toMatchObject({
      supplierOrgId: 's-book', name: 'Kenya Primary Atlas', price: 720,
    })
    expect(out.request.lineItems[1].catalogueItem).toMatchObject({ name: 'Kiswahili-English Dictionary', price: 580 })
  })

  it('suggests the supplier even when the model suggested nobody', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Kenya Primary Atlas', bookshop)
    expect(out.suppliers.map((x) => x.supplierOrgId)).toEqual(['s-book'])
    expect(out.suppliers[0].reason).toMatch(/already lists Kenya Primary Atlas/i)
  })

  it('does not link an item the catalogue does not stock', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Kenya Primary Atlas\nLonghorn Biology Form 4', bookshop)
    expect(out.request.lineItems[0].catalogueItem?.name).toBe('Kenya Primary Atlas')
    expect(out.request.lineItems[1].catalogueItem).toBeNull()
  })

  it('does not match on a single weak word', async () => {
    aiFails()
    const out = await prepareSourcingRequest('Atlas', bookshop)
    // "Atlas" alone is too weak to claim the Kenya Primary Atlas.
    expect(out.request.lineItems[0].catalogueItem).toBeNull()
  })

  it('includes the products a supplier already stocks in the prompt', async () => {
    aiReturns({ title: 't', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    await prepareSourcingRequest('Kenya Primary Atlas', bookshop)
    const prompt = JSON.stringify(mocked.mock.calls[0][0])
    expect(prompt).toContain('Kenya Primary Atlas (Reference Books)')
  })

  /**
   * Regression: only the first matching supplier was ever returned.
   *
   * Several bookshops routinely carry the same title at different prices, and
   * the whole point of showing a match is that the buyer can compare those
   * prices. Returning one supplier hid the rest of the market.
   */
  it('links every supplier that stocks the item', async () => {
    const twoShops = [
      supplier('s-book-1', ['Bookshop / Stationery'], ['Isiolo'], [{ name: 'Oxford Kiswahili Kitukuzwe', category: 'Textbooks', defaultPrice: 520 }]),
      supplier('s-book-2', ['Bookshop / Stationery'], ['Isiolo'], [{ name: 'Oxford Kiswahili Kitukuzwe', category: 'Textbooks', defaultPrice: 550 }]),
    ]
    aiFails()
    const out = await prepareSourcingRequest('Oxford Kiswahili Kitukuzwe x 40', twoShops)
    expect(out.request.lineItems[0].catalogueMatches).toHaveLength(2)
    expect(out.suppliers.map((x) => x.supplierOrgId).sort()).toEqual(['s-book-1', 's-book-2'])
  })

  it('keeps each supplier’s own price on the item', async () => {
    const twoShops = [
      supplier('s-book-1', ['Bookshop / Stationery'], ['Isiolo'], [{ name: 'Oxford Kiswahili Kitukuzwe', category: 'Textbooks', defaultPrice: 520 }]),
      supplier('s-book-2', ['Bookshop / Stationery'], ['Isiolo'], [{ name: 'Oxford Kiswahili Kitukuzwe', category: 'Textbooks', defaultPrice: 550 }]),
    ]
    aiFails()
    const out = await prepareSourcingRequest('Oxford Kiswahili Kitukuzwe x 40', twoShops)
    const prices = (out.request.lineItems[0].catalogueMatches ?? []).map((m) => m.price).sort()
    expect(prices).toEqual([520, 550])
  })
})

/**
 * The Grade 7 booklist as a buyer pasted it, against the marketplace as it
 * actually stands: several verified bookshops carrying the three titles.
 *
 * This produced "0 verified suppliers matched" in production while the books
 * were sitting in the suppliers' catalogues.
 */
describe('a school booklist finds the bookshops that stock it', () => {
  const bookshops = [
    supplier('s-book-1', ['Bookshop / Stationery'], ['Isiolo'], [
      { name: 'Oxford Kiswahili Kitukuzwe', category: 'Textbooks', defaultPrice: 520 },
      { name: 'Longhorn Mathematics Learner', category: 'Textbooks', defaultPrice: 480 },
      { name: 'KLB Secondary Physics', category: 'Textbooks', defaultPrice: 450 },
    ]),
    supplier('s-book-2', ['Bookshop / Stationery'], ['Nairobi'], [
      { name: 'Oxford Kiswahili Kitukuzwe', category: 'Textbooks', defaultPrice: 550 },
      { name: 'Longhorn Mathematics Learner', category: 'Textbooks', defaultPrice: 510 },
      { name: 'KLB Secondary Physics', category: 'Textbooks', defaultPrice: 470 },
    ]),
  ]

  const booklist = [
    'Grade 7 Booklist – Mombasa Road Academy',
    'Oxford Kiswahili Kitukuzwe x 40',
    'Longhorn Mathematics Learner x 120',
    'KLB Secondary Physics x 35',
  ].join('\n')

  it('reads only the three books, not the list title', async () => {
    aiFails()
    const out = await prepareSourcingRequest(booklist, bookshops)
    expect(out.request.lineItems.map((line) => line.description)).toEqual([
      'Oxford Kiswahili Kitukuzwe',
      'Longhorn Mathematics Learner',
      'KLB Secondary Physics',
    ])
  })

  it('matches both bookshops even when the model returns no category', async () => {
    // The model's category was empty in production, which filtered every
    // supplier away and told the buyer nobody was found.
    aiReturns({ title: '', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    const out = await prepareSourcingRequest(booklist, bookshops)
    expect(out.suppliers.map((x) => x.supplierOrgId).sort()).toEqual(['s-book-1', 's-book-2'])
  })

  it('does not offer a supplier from an unrelated trade', async () => {
    const mixed = [...bookshops, supplier('s-build', ['Construction & Building Materials'], ['Nairobi'])]
    aiReturns({ title: '', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    const out = await prepareSourcingRequest(booklist, mixed)
    expect(out.suppliers.map((x) => x.supplierOrgId)).not.toContain('s-build')
  })

  it('gives the request a category derived from the stocked books', async () => {
    aiReturns({ title: '', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] })
    const out = await prepareSourcingRequest(booklist, bookshops)
    expect(out.request.category).toBe('Bookshop / Stationery')
  })
})

describe('clarifying questions', () => {
  // Questions come from code, never from the model. The model was asked twice —
  // once as fields on the main tool, once as its own tiny schema — and on the
  // shared gateway it returned no tool call either way (see the note above
  // `deterministicQuestions`). These tests pin the behaviour that replaced it.
  const empty = { title: '', description: '', category: '', location: '', lineItems: [], questions: [], assumptions: [], matches: [] }

  it('asks for a missing quantity', async () => {
    aiReturns(empty)
    const out = await prepareSourcingRequest('I need some office chairs', candidates)
    expect(out.request.questions.join(' ')).toMatch(/how many/i)
  })

  it('asks for a delivery location when none was stated', async () => {
    aiReturns(empty)
    const out = await prepareSourcingRequest('200 bags cement 50kg', candidates)
    expect(out.request.questions.join(' ')).toMatch(/delivered/i)
  })

  it('asks nothing about quantity once every line has one', async () => {
    aiReturns({ ...empty, category: 'Construction & Building Materials', location: 'Kiambu' })
    const out = await prepareSourcingRequest('200 bags cement 50kg\n5 tonnes y12 steel', candidates)
    expect(out.request.questions.join(' ')).not.toMatch(/how many/i)
  })

  it('asks which trade when no category could be resolved', async () => {
    aiReturns(empty)
    const out = await prepareSourcingRequest('200 bags cement 50kg', candidates)
    expect(out.request.questions.join(' ')).toMatch(/which trade/i)
  })

  it('asks nothing at all for a complete request', async () => {
    aiReturns({ ...empty, category: 'Construction & Building Materials', location: 'Kiambu' })
    const out = await prepareSourcingRequest('200 bags cement 50kg', candidates)
    expect(out.request.questions).toEqual([])
  })

  it('does not repeat a trailing count that the extractor left in the name', async () => {
    // "Oxford Kiswahili Kitukuzwe 40" keeps the 40 in the description with an
    // empty quantity, which turned the question into "How many ... 40 do you
    // need?". The line keeps the buyer's words; the question does not.
    aiReturns({ ...empty, category: 'Bookshop / Stationery', location: 'Nairobi' })
    const out = await prepareSourcingRequest('Oxford Kiswahili Kitukuzwe 40\nLonghorn Mathematics Learner 40', candidates)
    expect(out.request.questions[0]).toBe('How many Oxford Kiswahili Kitukuzwe and Longhorn Mathematics Learner do you need?')
    expect(out.request.lineItems[0].description).toBe('Oxford Kiswahili Kitukuzwe 40')
  })

  it('makes exactly one model call', async () => {
    // A second call would cost the buyer seconds for nothing.
    aiReturns(empty)
    await prepareSourcingRequest('200 bags cement 50kg', candidates)
    expect(mocked).toHaveBeenCalledTimes(1)
  })

  it('still answers when the model fails outright', async () => {
    aiFails()
    const out = await prepareSourcingRequest('200 bags cement 50kg', candidates)
    expect(out.request.lineItems).toHaveLength(1)
    expect(out.request.questions.length).toBeGreaterThan(0)
  })
})
