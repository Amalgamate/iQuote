import { describe, expect, it } from 'vitest'
import { extractLineItemsDeterministically, matchCatalogueItem, splitBuyerLines } from '../src/sourcing-extract.js'

describe('extractLineItemsDeterministically', () => {
  it('reads one item per line, the shape a pasted booklist arrives in', () => {
    const items = extractLineItemsDeterministically('Kenya Primary Atlas\nKiswahili-English Dictionary')
    expect(items.map((item) => item.description)).toEqual(['Kenya Primary Atlas', 'Kiswahili-English Dictionary'])
    expect(items.every((item) => item.quantity === '')).toBe(true)
  })

  it('strips bullets, numbers and table pipes', () => {
    const items = extractLineItemsDeterministically('- Atlas\n* Dictionary\n1. Thesaurus\n| Workbook |')
    expect(items.map((item) => item.description)).toEqual(['Atlas', 'Dictionary', 'Thesaurus', 'Workbook'])
  })

  it('lifts a leading quantity out of the name and records the packaging as the unit', () => {
    const items = extractLineItemsDeterministically('200 bags cement 50kg\n20 boxes examination gloves\n500 branded T-shirts')
    expect(items).toEqual([
      { description: 'bags cement 50kg', quantity: '200', unit: 'bags', specification: '' },
      { description: 'boxes examination gloves', quantity: '20', unit: 'boxes', specification: '' },
      { description: 'branded T-shirts', quantity: '500', unit: 'unit', specification: '' },
    ])
  })

  it('reads a trailing bracket quantity', () => {
    expect(extractLineItemsDeterministically('Exercise book (20)')[0]).toMatchObject({ description: 'Exercise book', quantity: '20' })
    expect(extractLineItemsDeterministically('Graph book [5 pcs]')[0]).toMatchObject({ description: 'Graph book', quantity: '5' })
  })

  it('reads a trailing comma quantity', () => {
    expect(extractLineItemsDeterministically('Scientific calculator, qty 10')[0]).toMatchObject({ description: 'Scientific calculator', quantity: '10' })
  })

  it('keeps a number that is part of the product name', () => {
    // "A5" and "60" are the product, not a quantity.
    expect(extractLineItemsDeterministically('A5 exercise book 60 pages')[0]).toMatchObject({
      description: 'A5 exercise book 60 pages', quantity: '',
    })
  })

  it('does not treat a lone number as an item', () => {
    expect(extractLineItemsDeterministically('Kenya Primary Atlas\n1500\nKiswahili-English Dictionary').map((i) => i.description))
      .toEqual(['Kenya Primary Atlas', 'Kiswahili-English Dictionary'])
  })

  it('drops a heading that introduces the list', () => {
    const text = 'Books needed for Form 1:\n1. Kenya Primary Atlas\n2. Kiswahili-English Dictionary'
    expect(extractLineItemsDeterministically(text).map((item) => item.description))
      .toEqual(['Kenya Primary Atlas', 'Kiswahili-English Dictionary'])
  })

  it('reads an "x N" trailing quantity', () => {
    expect(extractLineItemsDeterministically('A5 exercise book 60 pages x 20')[0])
      .toMatchObject({ description: 'A5 exercise book 60 pages', quantity: '20' })
  })

  it('drops prose, greetings and totals', () => {
    const text = [
      'Hi, I need the following for our school:',
      'Kenya Primary Atlas',
      'Total: 3 items',
      'Please deliver by Friday.',
      'Kiswahili-English Dictionary',
      'Thank you',
    ].join('\n')
    expect(extractLineItemsDeterministically(text).map((item) => item.description))
      .toEqual(['Kenya Primary Atlas', 'Kiswahili-English Dictionary'])
  })

  it('splits a comma-separated run into items', () => {
    expect(extractLineItemsDeterministically('Atlas, Dictionary, Thesaurus, Workbook').map((item) => item.description))
      .toEqual(['Atlas', 'Dictionary', 'Thesaurus', 'Workbook'])
  })

  it('does not split a sentence that contains a comma', () => {
    const items = extractLineItemsDeterministically('Lunch for 150 delegates, served at 1pm on 12 March')
    expect(items).toHaveLength(1)
  })

  it('keeps the first occurrence of a repeated item', () => {
    expect(extractLineItemsDeterministically('Atlas\nAtlas\nDictionary').map((item) => item.description))
      .toEqual(['Atlas', 'Dictionary'])
  })

  it('returns nothing for text with no items', () => {
    expect(extractLineItemsDeterministically('hello there')).toEqual([])
    expect(extractLineItemsDeterministically('   ')).toEqual([])
    expect(extractLineItemsDeterministically('---')).toEqual([])
  })

  it('caps the number of items', () => {
    const text = Array.from({ length: 200 }, (_, i) => `Item number ${i}`).join('\n')
    expect(extractLineItemsDeterministically(text, 10)).toHaveLength(10)
  })

  /**
   * Regression: "I need 50 office chairs and 20 desktop computers".
   *
   * This is the most natural way a buyer types a request, and it used to return
   * zero items — the old NOISE_PATTERNS dropped any line starting "I need",
   * which threw away the items along with the politeness. Production answered
   * the buyer with "No usable items were found". The request phrase is now
   * stripped from the front instead of the line being discarded.
   */
  it('reads items out of an "I need ..." sentence', () => {
    expect(extractLineItemsDeterministically('I need 50 office chairs and 20 desktop computers for our new office')).toEqual([
      { description: 'office chairs', quantity: '50', unit: 'unit', specification: '' },
      { description: 'desktop computers', quantity: '20', unit: 'unit', specification: '' },
    ])
  })

  it('splits one sentence into an item wherever a new quantity starts', () => {
    expect(extractLineItemsDeterministically('We need 100 bags of cement, 50 rolls of paint and 20 hammers')).toEqual([
      { description: 'bags of cement', quantity: '100', unit: 'bags', specification: '' },
      { description: 'rolls of paint', quantity: '50', unit: 'rolls', specification: '' },
      { description: 'hammers', quantity: '20', unit: 'unit', specification: '' },
    ])
  })

  it('keeps "and" inside a name when neither side carries a quantity', () => {
    // The split is conditional on a following number, so a compound name stays whole.
    expect(extractLineItemsDeterministically('tables and chairs').map((item) => item.description))
      .toEqual(['tables and chairs'])
  })

  /**
   * The packaging word is the unit, and it belongs in the name too.
   *
   * "100 bags of cement" used to become the item "cement" with the unit
   * "unit" — the word "bags" was swallowed by the quantity regex. That is a
   * shopping problem, not a cosmetic one: a supplier's catalogue lists "A4
   * Paper Ream" and "Cement Bag", not "Paper" and "Cement", so the stripped
   * name matched nothing and the request could not be quoted accurately.
   */
  it('keeps the packaging word in the name and records it as the unit', () => {
    expect(extractLineItemsDeterministically('100 bags of cement')[0])
      .toMatchObject({ description: 'bags of cement', quantity: '100', unit: 'bags' })
    expect(extractLineItemsDeterministically('30 reams of paper')[0])
      .toMatchObject({ description: 'reams of paper', quantity: '30', unit: 'reams' })
    // Without the connector the name still reads naturally.
    expect(extractLineItemsDeterministically('200 bags cement')[0])
      .toMatchObject({ description: 'bags cement', quantity: '200', unit: 'bags' })
  })

  it('reads a quantity that follows "of"', () => {
    expect(extractLineItemsDeterministically('100 bags of cement')[0])
      .toMatchObject({ description: 'bags of cement', quantity: '100' })
  })

  /**
   * A generic count word is part of the count, not packaging. "3 units of pens"
   * must not become the item "units of pens".
   */
  it('treats generic count words as part of the quantity', () => {
    expect(extractLineItemsDeterministically('3 units of pens')[0])
      .toMatchObject({ description: 'pens', quantity: '3', unit: 'unit' })
  })

  it('strips an infinitive request phrase', () => {
    // "would like to order" must go as a whole, or "to order" survives in front
    // of the first item name.
    expect(extractLineItemsDeterministically('We would like to order 12 laptops and 12 monitors')).toEqual([
      { description: 'laptops', quantity: '12', unit: 'unit', specification: '' },
      { description: 'monitors', quantity: '12', unit: 'unit', specification: '' },
    ])
  })

  it('strips a quote verb without swallowing the items', () => {
    expect(extractLineItemsDeterministically('Please quote for tables and chairs').map((item) => item.description))
      .toEqual(['tables and chairs'])
    expect(extractLineItemsDeterministically('Please quote for 15 tables')[0])
      .toMatchObject({ description: 'tables', quantity: '15' })
    expect(extractLineItemsDeterministically('I need a quotation for 25 chairs')[0])
      .toMatchObject({ description: 'chairs', quantity: '25' })
  })

  it('strips a document header that carries items on the same line', () => {
    expect(extractLineItemsDeterministically('Request for quotation: 200 exercise books')[0])
      .toMatchObject({ description: 'exercise books', quantity: '200' })
  })

  it('drops a list introduction that names no item', () => {
    // "I need the following for our new office:" used to leave "following"
    // behind, because the request-phrase strip only removes "I need the".
    expect(extractLineItemsDeterministically('I need the following for our new office:')).toEqual([])
    expect(extractLineItemsDeterministically('The following items for our school:')).toEqual([])
  })

  /**
   * The imperative request form used to be dropped entirely.
   *
   * "Kindly supply 30 desks" was thrown away as noise because the
   * request-phrase strip only matched a subject ("I need", "We want"). The
   * buyer got "No usable items were found" for an order that named the goods
   * and the quantity.
   */
  it('reads an imperative request', () => {
    expect(extractLineItemsDeterministically('Kindly supply 30 desks')[0])
      .toMatchObject({ description: 'desks', quantity: '30' })
    expect(extractLineItemsDeterministically('Please supply 10 desks')[0])
      .toMatchObject({ description: 'desks', quantity: '10' })
    expect(extractLineItemsDeterministically('Could you send me 20 chairs')[0])
      .toMatchObject({ description: 'chairs', quantity: '20' })
  })

  it('does not treat a numbered line as framing', () => {
    // The list-intro guard must not eat real items: "Item number 3" has a digit.
    expect(extractLineItemsDeterministically('Item number 3').map((item) => item.description))
      .toEqual(['Item number 3'])
  })

  it('strips a trailing purpose clause from an item', () => {
    expect(extractLineItemsDeterministically('We need 20 hammers for the workshop')[0])
      .toMatchObject({ description: 'hammers', quantity: '20' })
  })

  it('keeps a trailing clause that carries a specification', () => {
    // "Lunch for 150 delegates on 12 March" is one item, and the headcount
    // and the date are exactly what the buyer needs quoted. Stripping the
    // clause because it ends in "for"/"on" would leave "Lunch" — no headcount,
    // no date, nothing for a caterer to price.
    expect(extractLineItemsDeterministically('Lunch for 150 delegates on 12 March')[0])
      .toMatchObject({ description: 'Lunch for 150 delegates on 12 March', quantity: '' })
  })

  it('needs a separator after a greeting', () => {
    // Without one, "hello there" becomes the item "there".
    expect(extractLineItemsDeterministically('hello there')).toEqual([])
    expect(extractLineItemsDeterministically('Hi, 50 chairs')[0]).toMatchObject({ description: 'chairs', quantity: '50' })
  })

  /**
   * A greeting on its own is conversation, not an order.
   *
   * The buyer typing "hi" into the sourcing field used to produce a request
   * card with one line item called "hi" (or, when the greeting was one the
   * noise filter did not know, an item called "good morning" and a question
   * asking how many good mornings were needed). The whole set of greetings has
   * to be recognised, so the list of small talk matches the list of greetings
   * the filler strips know about.
   */
  it('drops a greeting that carries no request', () => {
    for (const greeting of [
      'hi', 'hello', 'hey', 'heya', 'hiya', 'howdy', 'yo', 'greetings',
      'good morning', 'good afternoon', 'good evening', 'Good Morning!',
      'morning', 'afternoon', 'evening', 'jambo', 'habari', 'sasa', 'mambo',
      'bonjour', 'salamu', 'hi there', 'hello there', 'hi everyone',
      'hello team', 'hi sir', 'hey guys', 'hi there again',
    ]) {
      expect(extractLineItemsDeterministically(greeting), greeting).toEqual([])
    }
  })

  it('drops courtesy and filler that carries no request', () => {
    for (const line of [
      'thanks', 'thank you', 'thank you very much', 'cheers',
      'ok', 'okay', 'yes', 'no', 'sure', 'great', 'nice', 'cool', 'perfect',
      'noted', 'got it', 'test', 'testing', 'hello world', 'help', 'start',
    ]) {
      expect(extractLineItemsDeterministically(line), line).toEqual([])
    }
  })

  it('drops a question about the tool rather than a shopping list', () => {
    for (const line of [
      'who are you', 'what can you do', 'how does this work', 'what is this',
      'anyone there', 'are you there', 'can you help', 'help me',
    ]) {
      expect(extractLineItemsDeterministically(line), line).toEqual([])
    }
  })

  it('drops a request phrase whose object was never supplied', () => {
    // "I need some" strips to "some", which then became the item name.
    for (const line of ['i need', 'we need', 'i need some', 'we would like', 'please quote']) {
      expect(extractLineItemsDeterministically(line), line).toEqual([])
    }
  })

  /**
   * A greeting in front of a real request must not cost the buyer the order.
   *
   * "Good morning! We need 200 bags of cement" used to survive whole, because
   * the greeting strip required a comma or a colon after the greeting and an
   * exclamation mark is neither. The line then became an item called "Good
   * morning! We need 200 bags of cement".
   */
  it('strips a greeting that precedes a real request', () => {
    expect(extractLineItemsDeterministically('Good morning! We need 200 bags of cement')[0])
      .toMatchObject({ description: 'bags of cement', quantity: '200' })
    expect(extractLineItemsDeterministically('Good morning, can you quote 30 reams of paper please')[0])
      .toMatchObject({ description: 'reams of paper', quantity: '30' })
    expect(extractLineItemsDeterministically('Hey there, please send 15 reams of paper')[0])
      .toMatchObject({ description: 'reams of paper', quantity: '15' })
    expect(extractLineItemsDeterministically('hey can you quote 50 chairs')[0])
      .toMatchObject({ description: 'chairs', quantity: '50' })
  })

  it('drops a trailing courtesy word from an item name', () => {
    // "Hello, 20 desks please" used to produce the item "desks please".
    expect(extractLineItemsDeterministically('Hello, 20 desks please')[0])
      .toMatchObject({ description: 'desks', quantity: '20' })
  })

  it('drops a remark about when or where with nothing to deliver', () => {
    // "Please deliver by Friday." strips to "by Friday." — a remark, not goods.
    expect(extractLineItemsDeterministically('Please deliver by Friday.')).toEqual([])
    expect(extractLineItemsDeterministically('by Friday')).toEqual([])
    expect(extractLineItemsDeterministically('on 12 March')).toEqual([])
  })

  /**
   * Regression: a document title is not a line item.
   *
   * "Grade 7 Booklist - Mombasa Road Academy" is the heading on a school
   * booklist, not something a supplier can quote. It used to be extracted as
   * the first line item, which then polluted the request title and the
   * category guess, and left the buyer staring at a fourth row they had to
   * delete by hand.
   */
  it('drops a booklist title and keeps the books under it', () => {
    const text = [
      'Grade 7 Booklist – Mombasa Road Academy',
      'Oxford Kiswahili Kitukuzwe x 40',
      'Longhorn Mathematics Learner x 120',
      'KLB Secondary Physics x 35',
    ].join('\n')
    expect(extractLineItemsDeterministically(text).map((item) => item.description)).toEqual([
      'Oxford Kiswahili Kitukuzwe',
      'Longhorn Mathematics Learner',
      'KLB Secondary Physics',
    ])
  })

  it('drops a booklist title that has no dash', () => {
    expect(extractLineItemsDeterministically('Grade 7 Booklist for Mombasa Road Academy\nOxford Kiswahili Kitukuzwe x 40')
      .map((item) => item.description)).toEqual(['Oxford Kiswahili Kitukuzwe'])
  })

  it('drops a term and period document title', () => {
    expect(extractLineItemsDeterministically('Term 2 Stationery Requirements\nHB pencils pack of 10')
      .map((item) => item.description)).toEqual(['HB pencils pack of 10'])
  })

  it('keeps a product whose name happens to contain "booklist"', () => {
    // The title rule must not eat a real product.
    expect(extractLineItemsDeterministically('Classroom Booklist Organiser').map((item) => item.description))
      .toEqual(['Classroom Booklist Organiser'])
  })
})

describe('splitBuyerLines', () => {
  it('keeps blank input empty', () => {
    expect(splitBuyerLines('')).toEqual([])
  })
})

describe('matchCatalogueItem', () => {
  const catalogue = [
    { name: 'Kenya Primary Atlas', category: 'Reference Books' },
    { name: 'Kiswahili-English Dictionary', category: 'Reference Books' },
    { name: 'Concise Thesaurus', category: 'Reference Books' },
    { name: 'A5 exercise book 60 pages', category: 'Stationery' },
  ]

  it('matches an exact name', () => {
    expect(matchCatalogueItem('Kenya Primary Atlas', catalogue)?.name).toBe('Kenya Primary Atlas')
  })

  it('matches regardless of case and punctuation', () => {
    expect(matchCatalogueItem('kenya primary atlas!', catalogue)?.name).toBe('Kenya Primary Atlas')
  })

  it('matches when the buyer adds extra words', () => {
    expect(matchCatalogueItem('Kiswahili-English Dictionary Oxford', catalogue)?.name).toBe('Kiswahili-English Dictionary')
  })

  it('does not match a single generic word to a specific product', () => {
    expect(matchCatalogueItem('Atlas', catalogue)).toBeNull()
    expect(matchCatalogueItem('Dictionary', catalogue)).toBeNull()
    expect(matchCatalogueItem('Book', catalogue)).toBeNull()
  })

  it('does not match an unrelated product', () => {
    expect(matchCatalogueItem('Longhorn Biology Form 4', catalogue)).toBeNull()
  })

  it('matches a product whose name carries numbers', () => {
    expect(matchCatalogueItem('A5 exercise book 60 pages', catalogue)?.name).toBe('A5 exercise book 60 pages')
  })

  /**
   * The buyer types what they know, not what the catalogue says.
   *
   * Every case below used to return null, so the buyer saw "no verified
   * suppliers matched" for a request that named the goods perfectly well.
   * A typo, a plural, an abbreviation and a shortened name are all the same
   * product, and a matcher that only accepts exact words is unusable.
   */
  it('matches a plural against the singular catalogue name', () => {
    expect(matchCatalogueItem('chairs', [{ name: 'Office Chair', category: 'Furniture' }])?.name).toBe('Office Chair')
    expect(matchCatalogueItem('gloves boxes', [{ name: 'Examination Gloves Box', category: 'Medical' }])?.name)
      .toBe('Examination Gloves Box')
  })

  it('matches a misspelt word', () => {
    expect(matchCatalogueItem('ocfice chair', [{ name: 'Office Chair', category: 'Furniture' }])?.name)
      .toBe('Office Chair')
    expect(matchCatalogueItem('cemnt', [{ name: 'Cement 50kg', category: 'Building' }])?.name)
      .toBe('Cement 50kg')
    expect(matchCatalogueItem('exemination gloves', [{ name: 'Examination Gloves Box', category: 'Medical' }])?.name)
      .toBe('Examination Gloves Box')
  })

  it('matches an abbreviated word', () => {
    expect(matchCatalogueItem('exam gloves', [{ name: 'Examination Gloves Box', category: 'Medical' }])?.name)
      .toBe('Examination Gloves Box')
    expect(matchCatalogueItem('desktop comp', [{ name: 'Desktop Computer', category: 'Electronics' }])?.name)
      .toBe('Desktop Computer')
  })

  it('matches when the buyer shortens the catalogue name', () => {
    expect(matchCatalogueItem('A4 paper', [{ name: 'A4 Paper Ream', category: 'Stationery' }])?.name)
      .toBe('A4 Paper Ream')
    expect(matchCatalogueItem('ream of paper', [{ name: 'A4 Paper Ream', category: 'Stationery' }])?.name)
      .toBe('A4 Paper Ream')
  })

  /**
   * Tolerance must not become guessing.
   *
   * A single word that is only a fragment of a longer name identifies
   * nothing: "Atlas" could be any atlas, and picking one would show the
   * buyer a price for a book they never named.
   */
  it('does not match a single word that is only part of a longer name', () => {
    expect(matchCatalogueItem('Atlas', catalogue)).toBeNull()
    expect(matchCatalogueItem('Dictionary', catalogue)).toBeNull()
    expect(matchCatalogueItem('Book', catalogue)).toBeNull()
  })

  it('does not let a short word claim a longer one', () => {
    // "car" must not match "Carpet Tiles" just because it is a prefix.
    expect(matchCatalogueItem('car', [{ name: 'Carpet Tiles', category: 'Flooring' }])).toBeNull()
    expect(matchCatalogueItem('pen', [{ name: 'Pencil Case', category: 'Stationery' }])).toBeNull()
  })

  it('reports how confident the match is', () => {
    const entries = [{ name: 'Office Chair', category: 'Furniture' }]
    expect(matchCatalogueItem('Office Chair', entries)?.confidence).toBe('exact')
    expect(matchCatalogueItem('office chairs', entries)?.confidence).toBe('variant')
    expect(matchCatalogueItem('ocfice chair', entries)?.confidence).toBe('fuzzy')
  })
})
