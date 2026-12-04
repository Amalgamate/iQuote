import { describe, expect, it } from 'vitest'
import { BOOKSHOP_DRAFT_TOOL, draftBookshopQuote, fallbackBookshopDraft, parseBooklistLines, type BookshopCatalogueItem } from '../src/bookshop-ai.js'
import { validateProposal } from '../src/ai-quote.js'

const catalogue: BookshopCatalogueItem[] = [
  { id: 'book-1', name: 'Kiswahili Dadisi Gredi 4', unit: 'copy', defaultPrice: 620, defaultTaxRate: 0, sku: null, isbn: '9780190431234', gradeLevel: 'Grade 4', publisher: 'Oxford' },
  { id: 'book-2', name: 'Oxford Primary Maths 4', unit: 'copy', defaultPrice: 780, defaultTaxRate: 0, sku: 'OXM4', isbn: null, gradeLevel: 'Grade 4', publisher: 'Oxford' },
]

describe('bookshop draft tool', () => {
  it('asks the model for lines and a customer reply', () => {
    expect(BOOKSHOP_DRAFT_TOOL.name).toBe('draft_booklist_quote')
    expect(BOOKSHOP_DRAFT_TOOL.input_schema.required).toEqual(['lines', 'reply'])
    const lineProps = BOOKSHOP_DRAFT_TOOL.input_schema.properties.lines.items.properties
    expect(lineProps.priceSource.enum).toEqual(['catalogue', 'user', 'unknown'])
  })
})

describe('bookshop price safety', () => {
  // The engine delegates to validateProposal, so these lock in the guarantee
  // that a booklist request can never be silently mispriced.
  const context = { userText: '1. Kiswahili Dadisi Gredi 4 — 2 copies', catalogue, defaultTaxRate: 0 }

  it('keeps a catalogue price when the line matches', () => {
    const result = validateProposal({
      lines: [{ description: 'Kiswahili Dadisi Gredi 4', quantity: 2, unit: 'copy', priceSource: 'catalogue', catalogueItemId: 'book-1' }],
    }, context)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.lines[0].unitPrice).toBe(620)
    expect(result.lines[0].needsPrice).toBe(false)
  })

  it('leaves the price blank when the model invents one', () => {
    const result = validateProposal({
      lines: [{ description: 'Longhorn English Learner Book', quantity: 1, unit: 'copy', priceSource: 'user', unitPrice: 999 }],
    }, context)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.lines[0].unitPrice).toBe(0)
    expect(result.lines[0].needsPrice).toBe(true)
    expect(result.warnings.join(' ')).toMatch(/not found in your message/)
  })

  it('rejects an unknown catalogue id rather than trusting it', () => {
    const result = validateProposal({
      lines: [{ description: 'Some Other Book', quantity: 1, priceSource: 'catalogue', catalogueItemId: 'not-a-real-id' }],
    }, context)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.lines[0].needsPrice).toBe(true)
  })
})

describe('parseBooklistLines', () => {
  it('reads numbered lines with an em-dash quantity', () => {
    expect(parseBooklistLines('1. Kiswahili Dadisi Gredi 4 — 2 copies\n2. Oxford Primary Maths 4 — 1 copy')).toEqual([
      { description: 'Kiswahili Dadisi Gredi 4', quantity: 2 },
      { description: 'Oxford Primary Maths 4', quantity: 1 },
    ])
  })

  it('reads leading quantity, bullets, and bare counts', () => {
    expect(parseBooklistLines('- 2x Longhorn English Grade 4\n• Moran Science Grade 4 - 3')).toEqual([
      { description: 'Longhorn English Grade 4', quantity: 2 },
      { description: 'Moran Science Grade 4', quantity: 3 },
    ])
  })

  it('defaults to one copy and keeps titles that contain numbers', () => {
    const parsed = parseBooklistLines('1. Grade 4 Kiswahili Dadisi\n2. Oxford Maths 4')
    expect(parsed).toHaveLength(2)
    expect(parsed.every((line) => line.quantity === 1)).toBe(true)
    expect(parsed[0].description).toBe('Grade 4 Kiswahili Dadisi')
  })

  it('ignores a stray heading', () => {
    expect(parseBooklistLines('Booklist:\n1. Oxford Maths 4')).toEqual([{ description: 'Oxford Maths 4', quantity: 1 }])
  })
})

describe('fallbackBookshopDraft', () => {
  const context = { businessName: 'Kamau Books', businessType: 'bookshop', currency: 'KES', defaultTaxRate: 0 }

  it('prices only what is in the catalogue and flags the rest', () => {
    const draft = fallbackBookshopDraft({
      enquiry: {
        reference: 'BQ-1', parentName: 'Jane Kamau', phone: '0712345678', schoolName: '', grade: '', location: 'Nairobi',
        instructions: '1. Kiswahili Dadisi Gredi 4 — 2 copies\n2. Moran Science Grade 4 — 1',
      },
      catalogue,
      context,
    })
    expect(draft.lines).toHaveLength(2)
    expect(draft.lines[0].unitPrice).toBe(620)
    expect(draft.lines[0].needsPrice).toBe(false)
    expect(draft.lines[1].unitPrice).toBe(0)
    expect(draft.lines[1].needsPrice).toBe(true)
    expect(draft.needsPricingCount).toBe(1)
    expect(draft.reply).toContain('Kamau Books')
  })

  it('returns no lines for an empty booklist so the caller can report a real error', () => {
    const draft = fallbackBookshopDraft({
      enquiry: { reference: 'BQ-2', parentName: 'Jane', phone: '07', schoolName: '', grade: '', location: 'Nairobi', instructions: null },
      catalogue,
      context,
    })
    expect(draft.lines).toHaveLength(0)
  })
})

describe('draftBookshopQuote', () => {
  it('falls back to a deterministic draft when the model is unreachable', async () => {
    // No OLLAMA_BASE_URL is set in the test env, so the call fails fast. The
    // shop should still get lines read straight from the booklist.
    const result = await draftBookshopQuote({
      enquiry: {
        reference: 'BQ-20261211-AAAA', parentName: 'Jane Kamau', phone: '0712345678',
        schoolName: 'Riverside Academy', grade: 'Grade 4', location: 'Westlands, Nairobi',
        instructions: '1. Kiswahili Dadisi Gredi 4 — 2 copies',
      },
      catalogue,
      context: { businessName: 'Kamau Books', businessType: 'bookshop', currency: 'KES', defaultTaxRate: 0 },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.draft.lines).toHaveLength(1)
    expect(result.draft.lines[0].description).toBe('Kiswahili Dadisi Gredi 4')
    expect(result.draft.lines[0].unitPrice).toBe(620)
  }, 20_000)
})
