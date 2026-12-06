import { afterEach, describe, expect, it, vi } from 'vitest'
import { callOllamaTool, mergeToolCalls, OllamaClientError } from '../src/ollama-client.js'

afterEach(() => vi.unstubAllGlobals())

describe('callOllamaTool', () => {
  it('maps the Anthropic-style tool schema to Ollama and returns its arguments', async () => {
    let sentBody: Record<string, unknown> | undefined
    vi.stubGlobal('fetch', vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return new Response(JSON.stringify({
        message: { tool_calls: [{ function: { name: 'propose_quote', arguments: { lines: [{ description: 'Cleaning', quantity: 2 }] } } }] },
        prompt_eval_count: 12,
        eval_count: 8,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }))

    const response = await callOllamaTool<{ lines: Array<{ description: string }> }>({
      model: 'llama3',
      messages: [{ role: 'user', content: 'Clean two rooms' }],
      tools: [{ name: 'propose_quote', description: 'Draft a quote', input_schema: { type: 'object', properties: {} } }],
      toolName: 'propose_quote',
    })

    expect(response.result.lines[0]?.description).toBe('Cleaning')
    expect(response.tokensUsed).toBe(20)
    expect(sentBody).toMatchObject({ model: 'llama3', stream: false, tools: [{ type: 'function', function: { name: 'propose_quote', parameters: { type: 'object' } } }] })
  })

  it('caps generation when maxTokens is set, and leaves the model uncapped when it is not', async () => {
    let sentBody: Record<string, unknown> | undefined
    vi.stubGlobal('fetch', vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return new Response(JSON.stringify({ message: { tool_calls: [{ function: { name: 'answer', arguments: { reply: 'ok' } } }] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }))

    const options = {
      model: 'llama3',
      messages: [{ role: 'user' as const, content: 'hi' }],
      tools: [{ name: 'answer', input_schema: { type: 'object' } }],
      toolName: 'answer',
    }

    await callOllamaTool({ ...options, maxTokens: 400 })
    expect(sentBody).toMatchObject({ options: { temperature: 0.2, num_predict: 400 } })

    await callOllamaTool(options)
    // No cap must not become `num_predict: undefined` in the payload, which
    // Ollama would reject as an invalid option.
    expect((sentBody?.options as Record<string, unknown>).num_predict).toBeUndefined()
  })

  it('reports an offline local Ollama service clearly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    await expect(callOllamaTool({
      model: 'llama3',
      messages: [{ role: 'user', content: 'Draft a quote' }],
      tools: [{ name: 'propose_quote', input_schema: { type: 'object' } }],
      toolName: 'propose_quote',
    })).rejects.toMatchObject({ code: 'OFFLINE' })
  })

  it('identifies an unavailable model', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })))
    const promise = callOllamaTool({
      model: 'llama3',
      messages: [{ role: 'user', content: 'Draft a quote' }],
      tools: [{ name: 'propose_quote', input_schema: { type: 'object' } }],
      toolName: 'propose_quote',
    })
    await expect(promise).rejects.toBeInstanceOf(OllamaClientError)
    await expect(promise).rejects.toMatchObject({ code: 'MODEL_NOT_FOUND' })
  })

  it('salvages a bulleted prose answer that never called the tool', async () => {
    // This is the exact shape qwen2.5:1.5b-instruct returned for a two-book
    // sourcing request in production. It has no braces, so the JSON salvage
    // path missed it and the buyer saw "No usable items were found."
    const prose = [
      'Prepare a sourcing request for the buyer’s requirements:',
      '- Category: Books and stationery',
      '- Description: Kenya Primary Atlas',
      '- Description: Kiswahili-English Dictionary',
      '- Location: Kenya',
      '- Line Items:',
      '  - Description: Kenya Primary Atlas',
      '    - Quantity: 1',
      '  - Description: Kiswahili-English Dictionary',
      '    - Quantity: 1',
      '- Title: Kenya Primary Atlas and Kiswahili-English Dictionary',
    ].join('\n')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      message: { content: prose },
      prompt_eval_count: 10,
      eval_count: 40,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))

    const response = await callOllamaTool<{ lineItems: Array<{ description: string; quantity: string }> }>({
      model: 'llama3',
      messages: [{ role: 'user', content: 'Kenya Primary Atlas, Kiswahili-English Dictionary' }],
      tools: [{ name: 'prepare_sourcing_request', input_schema: { type: 'object' } }],
      toolName: 'prepare_sourcing_request',
    })

    expect(response.result.lineItems.map((item) => item.description))
      .toEqual(['Kenya Primary Atlas', 'Kiswahili-English Dictionary'])
    expect(response.result.lineItems.map((item) => item.quantity)).toEqual(['1', '1'])
  })

  it('salvages prose that renames the key to Product', async () => {
    // Verbatim from production: the same prompt that called the tool on one run
    // answered in prose on the next. A fixed "Description:" key would miss this.
    const prose = [
      "Prepare a sourcing request for the buyer's requirements:",
      '- Product: Kenya Primary Atlas (Reference Books)',
      '- Product: Kiswahili-English Dictionary (Reference Books)',
      '- Location: Isiolo',
      '- Category: Boks and Stationery',
      '- Assumption: Quantity is 1',
      '- Questions: None',
      '- Matches: Helelo bookshop enterprise',
    ].join('\n')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      message: { content: prose },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))

    const response = await callOllamaTool<{ lineItems: Array<{ description: string }> }>({
      model: 'llama3',
      messages: [{ role: 'user', content: 'Kenya Primary Atlas, Kiswahili-English Dictionary' }],
      tools: [{ name: 'prepare_sourcing_request', input_schema: { type: 'object' } }],
      toolName: 'prepare_sourcing_request',
    })

    expect(response.result.lineItems.map((item) => item.description)).toEqual([
      'Kenya Primary Atlas (Reference Books)',
      'Kiswahili-English Dictionary (Reference Books)',
    ])
  })

  it('never trusts a non-numeric quantity from prose', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      message: { content: '- Description: Cement\n  - Quantity: a few bags' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))

    const response = await callOllamaTool<{ lineItems: Array<{ description: string; quantity: string }> }>({
      model: 'llama3',
      messages: [{ role: 'user', content: 'cement' }],
      tools: [{ name: 'prepare_sourcing_request', input_schema: { type: 'object' } }],
      toolName: 'prepare_sourcing_request',
    })

    expect(response.result.lineItems[0]).toMatchObject({ description: 'Cement', quantity: '' })
  })

  it('still fails when the prose contains no list at all', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      message: { content: 'I am not sure what you need. Could you clarify?' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    await expect(callOllamaTool({
      model: 'llama3',
      messages: [{ role: 'user', content: 'hello' }],
      tools: [{ name: 'prepare_sourcing_request', input_schema: { type: 'object' } }],
      toolName: 'prepare_sourcing_request',
    })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})

describe('mergeToolCalls', () => {
  // These lock in two real 1.5B behaviours that silently lost quote lines.
  it('collects one call per item into a single lines array', () => {
    const merged = mergeToolCalls([
      { description: 'Cement 50kg', quantity: 20, priceSource: 'catalogue' },
      { description: 'Roofing sheets', quantity: 12, priceSource: 'catalogue' },
      { description: 'Nails', quantity: 2, priceSource: 'unknown' },
    ]) as { lines: Array<Record<string, unknown>> }
    expect(merged.lines).toHaveLength(3)
    expect(merged.lines.map((line) => line.description)).toEqual(['Cement 50kg', 'Roofing sheets', 'Nails'])
    expect(merged.lines[1].quantity).toBe(12)
  })

  it('renames whatever array key the model chose to lines', () => {
    const merged = mergeToolCalls([{ order: [{ description: 'Cement', quantity: 20 }], reply: 'Thanks' }]) as {
      lines: Array<Record<string, unknown>>; reply?: string; order?: unknown
    }
    expect(merged.lines).toHaveLength(1)
    expect(merged.lines[0].description).toBe('Cement')
    expect(merged.reply).toBe('Thanks')
    // The original key must not survive, or the caller sees a phantom field.
    expect(merged.order).toBeUndefined()
  })

  it('renames items, entries and products too', () => {
    for (const key of ['items', 'entries', 'products', 'list', 'jobs']) {
      const merged = mergeToolCalls([{ [key]: [{ description: 'X', quantity: 1 }] }]) as { lines: unknown[] }
      expect(merged.lines, key).toHaveLength(1)
    }
  })

  it('keeps a well-formed single call untouched', () => {
    const input = { lines: [{ description: 'Cement', quantity: 20 }], reply: 'Hi' }
    expect(mergeToolCalls([input])).toEqual(input)
  })

  it('returns an empty object for no calls', () => {
    expect(mergeToolCalls([])).toEqual({})
  })
})
