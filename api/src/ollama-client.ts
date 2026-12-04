type ToolDefinition = {
  name: string
  description?: string
  input_schema: Record<string, unknown>
}

type OllamaMessage = { role: 'system' | 'user' | 'assistant'; content: string }

type OllamaChatResponse = {
  message?: {
    content?: string
    tool_calls?: Array<{ function?: { name?: string; arguments?: unknown } }>
  }
  prompt_eval_count?: number
  eval_count?: number
}

export class OllamaClientError extends Error {
  constructor(message: string, readonly code: 'OFFLINE' | 'MODEL_NOT_FOUND' | 'INVALID_RESPONSE' | 'REQUEST_FAILED') {
    super(message)
    this.name = 'OllamaClientError'
  }
}

/** Calls the local Ollama chat API and returns the requested function arguments. */
export async function callOllamaTool<T>(options: {
  model: string
  messages: OllamaMessage[]
  tools: ToolDefinition[]
  toolName: string
}): Promise<{ result: T; rawResponse: OllamaChatResponse; tokensUsed: number | null }> {
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434').replace(/\/$/, '')
  // The shared trendscore AI gateway requires a per-app bearer key. A direct
  // Ollama instance does not, so the header is only sent when a key is set.
  const apiKey = process.env.OLLAMA_API_KEY?.trim()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 90_000)
  let response: Response
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: options.model,
        messages: options.messages,
        stream: false,
        tools: options.tools.map((tool) => ({
          type: 'function',
          function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
        })),
        options: { temperature: 0.2 },
      }),
    })
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError'
    clearTimeout(timeout)
    throw new OllamaClientError(
      timedOut ? 'The local AI service took too long to respond.' : 'The local AI service is unavailable. Start Ollama and try again.',
      'OFFLINE',
    )
  }
  clearTimeout(timeout)

  if (response.status === 404) {
    throw new OllamaClientError(`The Ollama model “${options.model}” is not installed. Pull the model and try again.`, 'MODEL_NOT_FOUND')
  }
  if (response.status === 401 || response.status === 403) {
    throw new OllamaClientError(
      'The AI service rejected this app’s access key. Check OLLAMA_API_KEY for this workspace.',
      'REQUEST_FAILED',
    )
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    const missingModel = /model .* not found/i.test(detail)
    throw new OllamaClientError(
      missingModel ? `The Ollama model “${options.model}” is not installed. Pull the model and try again.` : 'The local AI service could not complete the draft. Try again shortly.',
      missingModel ? 'MODEL_NOT_FOUND' : 'REQUEST_FAILED',
    )
  }

  let rawResponse: OllamaChatResponse
  try {
    rawResponse = await response.json() as OllamaChatResponse
  } catch {
    throw new OllamaClientError('The local AI service returned an unreadable response.', 'INVALID_RESPONSE')
  }
  const call = rawResponse.message?.tool_calls?.find((item) => item.function?.name === options.toolName)
  if (!call || call.function?.arguments === undefined) {
    // Small local models sometimes answer in prose instead of calling the tool.
    // Treat a prose answer that contains JSON as a call, so a useful draft is
    // not thrown away over formatting.
    const salvaged = salvageJsonFromText(rawResponse.message?.content)
    if (salvaged === null) {
      throw new OllamaClientError('The AI could not structure this request as quote lines. Add more detail and try again.', 'INVALID_RESPONSE')
    }
    return { result: salvaged as T, rawResponse, tokensUsed: tokenCount(rawResponse) }
  }
  let result: T
  try {
    result = (typeof call.function.arguments === 'string' ? JSON.parse(call.function.arguments) : call.function.arguments) as T
  } catch {
    throw new OllamaClientError('The AI returned an invalid quote draft. Please try again.', 'INVALID_RESPONSE')
  }
  return { result, rawResponse, tokensUsed: tokenCount(rawResponse) }
}

function tokenCount(rawResponse: OllamaChatResponse): number | null {
  const promptTokens = Number(rawResponse.prompt_eval_count ?? 0)
  const outputTokens = Number(rawResponse.eval_count ?? 0)
  const tokenTotal = promptTokens + outputTokens
  return Number.isFinite(tokenTotal) && tokenTotal > 0 ? tokenTotal : null
}

/**
 * Pull the first JSON object out of a prose answer. Only used as a fallback:
 * the caller still validates the shape, so a stray object cannot become a quote.
 */
function salvageJsonFromText(content: unknown): unknown {
  if (typeof content !== 'string') return null
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidates = [fenced?.[1], content]
  for (const candidate of candidates) {
    if (!candidate) continue
    const start = candidate.indexOf('{')
    const end = candidate.lastIndexOf('}')
    if (start === -1 || end <= start) continue
    try {
      return JSON.parse(candidate.slice(start, end + 1))
    } catch {
      // Try the next candidate.
    }
  }
  return null
}
