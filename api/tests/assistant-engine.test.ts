import { describe, expect, it } from 'vitest'
import { runPublicAssistant, runWorkspaceAssistant } from '../src/assistant-engine.js'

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

/**
 * The public assistant serves two audiences from one widget. A signed-out
 * visitor must never be handed workspace facts, and a signed-in user must not
 * be able to reach drafting from it. These pin the system prompt, which is
 * where that boundary actually lives.
 */
describe('public assistant', () => {
  const captureSystemPrompt = async (workspace?: Parameters<typeof runPublicAssistant>[2]) => {
    const originalFetch = globalThis.fetch
    let body: { messages?: Array<{ role: string; content: string }>; options?: Record<string, unknown> } | undefined
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as typeof body
      return new Response(JSON.stringify({
        message: { tool_calls: [{ function: { name: 'answer_iquote_question', arguments: { reply: 'Here is how that works.' } } }] },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch
    try {
      const result = await runPublicAssistant('How do quotes work?', [], workspace)
      return { result, systemPrompt: body?.messages?.[0]?.content ?? '', options: body?.options ?? {} }
    } finally {
      globalThis.fetch = originalFetch
    }
  }

  const workspace = {
    businessName: 'Mama Njeri Books',
    businessType: 'bookshop',
    currency: 'KES',
    planName: 'GROWTH',
    activeCustomerCount: 12,
    catalogueItemCount: 340,
    quotesByStatus: [{ status: 'SENT', count: 3, value: 24000 }],
  }

  it('gives a signed-out visitor the product guide and no workspace facts', async () => {
    const { result, systemPrompt } = await captureSystemPrompt()
    expect(result.reply).toBe('Here is how that works.')
    expect(systemPrompt).toContain('not signed in')
    expect(systemPrompt).not.toContain('Live workspace facts')
    expect(systemPrompt).not.toContain('Mama Njeri Books')
  })

  it('gives a signed-in user their own aggregate facts', async () => {
    const { systemPrompt } = await captureSystemPrompt(workspace)
    expect(systemPrompt).toContain('Mama Njeri Books')
    expect(systemPrompt).toContain('"activeCustomerCount":12')
    expect(systemPrompt).toContain('"catalogueItemCount":340')
  })

  it('never lets the public assistant draft or price, even with workspace facts', async () => {
    const { systemPrompt } = await captureSystemPrompt(workspace)
    expect(systemPrompt).toContain('cannot open, edit, send, or draft anything from here')
    expect(systemPrompt).toContain('Never quote a price for a catalogue item')
    // The proposal tool must not be reachable from this prompt at all.
    expect(systemPrompt).not.toContain('quote_draft')
  })

  it('caps public replies so a runaway generation cannot stall the widget', async () => {
    const { options } = await captureSystemPrompt(workspace)
    expect(options.num_predict).toBe(400)
  })

  it('keeps a prose answer when the model never calls the tool', async () => {
    // This is the exact shape qwen2.5:1.5b-instruct returns for a product
    // question in production: fluent prose, no tool call. It used to be
    // discarded, and the visitor saw a 502 about "quote lines".
    const prose = 'A quote approval is the process of verifying a quote before it is finalised and sent to the customer.'
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({
      message: { role: 'assistant', content: prose },
      eval_count: 80,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
    try {
      const result = await runPublicAssistant('What is a quote approval?')
      expect(result.reply).toBe(prose)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
