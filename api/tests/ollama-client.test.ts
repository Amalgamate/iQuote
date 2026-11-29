import { afterEach, describe, expect, it, vi } from 'vitest'
import { callOllamaTool, OllamaClientError } from '../src/ollama-client.js'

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
})
