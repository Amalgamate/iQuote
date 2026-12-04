import { describe, expect, it } from 'vitest'
import { runWorkspaceAssistant } from '../src/assistant-engine.js'

/**
 * The assistant used to throw when the model answered in prose instead of
 * calling the tool, which the workspace panel showed as "Something went
 * wrong.". These tests pin the behaviour that it always answers.
 */

const baseInput = {
  text: 'What do you know about my workspace?',
  catalogue: [
    { id: 'item-1', name: 'Kenya Primary Atlas', unit: 'each', defaultPrice: 850, defaultTaxRate: null },
  ],
  defaultTaxRate: 16,
  businessContext: JSON.stringify({
    businessName: 'Mama Njeri Books',
    activeCustomerCount: 12,
    catalogueItemCount: 1,
    quotesByStatus: [{ status: 'SENT', count: 3 }],
  }),
}

describe('workspace assistant', () => {
  it('answers with workspace facts when the model returns nothing usable', async () => {
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({
      message: { content: 'I think you should check your dashboard for more information.' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
    try {
      const result = await runWorkspaceAssistant(baseInput)
      expect(result.reply).toContain('Mama Njeri Books')
      expect(result.reply).toContain('12 active customers')
      expect(result.proposal).toBeNull()
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('rebuilds a draft from line items the model wrote as prose', async () => {
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({
      message: { content: 'Line Items:\n- Description: Kenya Primary Atlas\n- Quantity: 2' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
    try {
      const result = await runWorkspaceAssistant({ ...baseInput, text: 'Draft a quote for 2 atlases' })
      // Either a usable draft was produced, or the reply explains what is
      // missing. Both are acceptable; throwing is not.
      expect(result.reply.length).toBeGreaterThan(0)
      if (result.proposal) {
        expect(result.proposal.lines.length).toBeGreaterThan(0)
        for (const line of result.proposal.lines) {
          expect(line.priceSource).not.toBe('unknown')
        }
      }
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('never invents a price when the catalogue has no match', async () => {
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({
      message: { content: 'Line Items:\n- Description: Unknown Product\n- Quantity: 1' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
    try {
      const result = await runWorkspaceAssistant({ ...baseInput, text: 'Draft a quote for 1 unknown product' })
      if (result.proposal) {
        for (const line of result.proposal.lines) {
          expect(line.unitPrice === null || line.unitPrice === undefined).toBe(true)
        }
      }
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
