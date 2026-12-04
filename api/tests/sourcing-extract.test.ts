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

  it('lifts a leading quantity and its unit out of the name', () => {
    const items = extractLineItemsDeterministically('200 bags cement 50kg\n20 boxes examination gloves\n500 branded T-shirts')
    expect(items).toEqual([
      { description: 'cement 50kg', quantity: '200', unit: 'unit', specification: '' },
      { description: 'examination gloves', quantity: '20', unit: 'unit', specification: '' },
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
})
