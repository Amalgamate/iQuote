import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/ollama-client.js', () => ({ callOllamaTool: vi.fn() }))

import { callOllamaTool } from '../src/ollama-client.js'
import { prepareSourcingRequest, type SourcingCandidate } from '../src/marketplace-sourcing-ai.js'

const mocked = vi.mocked(callOllamaTool)

function supplier(id: string, categories: string[], coverageAreas: string[] = ['Nairobi']): SourcingCandidate {
  return { supplierOrgId: id, displayName: `Supplier ${id}`, description: null, serviceCategories: categories, coverageAreas, emailEnabled: true, whatsAppEnabled: false }
}

const candidates = [
  supplier('s-build', ['Construction & Building Materials'], ['Nairobi', 'Kiambu']),
  supplier('s-med', ['Medical & Clinic Supplies'], ['Nationwide']),
  supplier('s-cater', ['Catering & Events'], ['Mombasa']),
  supplier('s-print', ['Printing & Branding']),
  supplier('s-office', ['Office Furniture & Equipment']),
]

function aiReturns(result: unknown) {
  mocked.mockResolvedValueOnce({ result, tokensUsed: 42 } as never)
}

beforeEach(() => mocked.mockReset())

describe('prepareSourcingRequest works for non-book sectors', () => {
  const scenarios = [
    { name: 'construction BOQ', text: '200 bags cement 50kg, 5 tonnes y12 steel, delivered to Kiambu', category: 'Construction & Building Materials', location: 'Kiambu', supplier: 's-build', line: 'Portland cement 50kg', qty: 200 },
    { name: 'clinic supplies', text: '20 boxes examination gloves, 10 BP monitors', category: 'Medical & Clinic Supplies', location: 'Kisumu', supplier: 's-med', line: 'Examination gloves', qty: 20 },
    { name: 'catering', text: 'Lunch for 150 delegates on 12 March', category: 'Catering & Events', location: 'Mombasa', supplier: 's-cater', line: 'Delegate lunch', qty: 150 },
    { name: 'printing', text: '500 branded T-shirts and 2 roll-up banners', category: 'Printing & Branding', location: 'Nairobi', supplier: 's-print', line: 'Branded T-shirts', qty: 500 },
    { name: 'office fit-out', text: '30 ergonomic chairs and 15 desks', category: 'Office Furniture & Equipment', location: 'Nairobi', supplier: 's-office', line: 'Ergonomic office chairs', qty: 30 },
  ]

  for (const s of scenarios) {
    it(`handles ${s.name}`, async () => {
      aiReturns({
        title: s.name, description: s.text, category: s.category, location: s.location,
        lineItems: [{ description: s.line, quantity: s.qty, unit: 'unit', specification: '' }],
        questions: [], assumptions: [],
        matches: [{ supplierOrgId: s.supplier, reason: 'Lists this category.' }],
      })
      const out = await prepareSourcingRequest(s.text, candidates)
      expect(out.request.category).toBe(s.category)
      expect(out.request.lineItems[0]).toMatchObject({ description: s.line, quantity: String(s.qty) })
      expect(out.suppliers.map((x) => x.supplierOrgId)).toEqual([s.supplier])
      expect(out.tokensUsed).toBe(42)
    })
  }

  it('sends the candidate categories, not a fixed book list, to the model', async () => {
    aiReturns({ title: 't', description: '', category: '', location: '', lineItems: [{ description: 'x' }], questions: [], assumptions: [], matches: [] })
    await prepareSourcingRequest('anything', candidates)
    const prompt = JSON.stringify(mocked.mock.calls[0][0])
    expect(prompt).toContain('Construction & Building Materials')
    expect(prompt).not.toMatch(/textbook|bookshop/i)
  })
})

describe('prepareSourcingRequest safety filters', () => {
  const base = { title: 'T', description: '', location: '', lineItems: [{ description: 'Item', quantity: 1 }], questions: [], assumptions: [] }

  it('drops a category that is not one of the supplier labels', async () => {
    aiReturns({ ...base, category: 'Building', matches: [{ supplierOrgId: 's-build', reason: 'ok' }] })
    const out = await prepareSourcingRequest('x', candidates)
    expect(out.request.category).toBe('')
    expect(out.suppliers).toEqual([])
  })

  it('ignores invented supplier ids', async () => {
    aiReturns({ ...base, category: 'Printing & Branding', matches: [{ supplierOrgId: 'ghost', reason: 'made up' }] })
    expect((await prepareSourcingRequest('x', candidates)).suppliers).toEqual([])
  })

  it('does not match a supplier from another category', async () => {
    aiReturns({ ...base, category: 'Printing & Branding', matches: [{ supplierOrgId: 's-med', reason: 'wrong sector' }] })
    expect((await prepareSourcingRequest('x', candidates)).suppliers).toEqual([])
  })

  it('does not match a supplier outside the requested location', async () => {
    aiReturns({ ...base, category: 'Catering & Events', location: 'Nairobi', matches: [{ supplierOrgId: 's-cater', reason: 'far away' }] })
    expect((await prepareSourcingRequest('x', candidates)).suppliers).toEqual([])
  })

  it('accepts nationwide suppliers for any location', async () => {
    aiReturns({ ...base, category: 'Medical & Clinic Supplies', location: 'Eldoret', matches: [{ supplierOrgId: 's-med', reason: 'covers Kenya' }] })
    expect((await prepareSourcingRequest('x', candidates)).suppliers).toHaveLength(1)
  })

  it('blanks unusable quantities and never invents one', async () => {
    aiReturns({ ...base, category: '', lineItems: [{ description: 'Paint', quantity: 'a few' }, { description: 'Brushes', quantity: -3 }], matches: [] })
    const out = await prepareSourcingRequest('x', candidates)
    expect(out.request.lineItems.map((l) => l.quantity)).toEqual(['', ''])
  })

  it('throws when no line items are found', async () => {
    aiReturns({ ...base, category: '', lineItems: [], matches: [] })
    await expect(prepareSourcingRequest('hello', candidates)).rejects.toThrow('No usable items were found')
  })

  it('throws on a non-object response', async () => {
    aiReturns(null)
    await expect(prepareSourcingRequest('x', candidates)).rejects.toThrow('invalid sourcing request')
  })
})
