type ToolDefinition = {
  name: string
  description?: string
  input_schema: Record<string, unknown>
}

type OllamaMessage = { role: 'system' | 'user' | 'assistant'; content: string }

type OllamaToolCall = { function?: { name?: string; arguments?: unknown } }

type OllamaChatResponse = {
  message?: {
    content?: string
    tool_calls?: OllamaToolCall[]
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
  timeoutMs?: number
  /**
   * Hard cap on generated tokens. The shared gateway is CPU-only, so an
   * uncapped model can spend minutes producing a reply nobody reads. Callers
   * with short answers (public chat) should pass a small number; drafting
   * callers need enough room for a full tool call.
   */
  maxTokens?: number
  /** Return an empty result instead of throwing when nothing structured can be recovered. */
  tolerateUnstructured?: boolean
  /**
   * Field to place a plain prose answer in when the model ignores the tool.
   *
   * The 1.5B model answers product questions in fluent prose and never calls
   * the tool, even when the schema is one string. Discarding that content threw
   * away a perfectly good answer and surfaced "could not structure this request
   * as quote lines" to a visitor asking what a quote approval is. With this set,
   * the prose becomes `{ [textResultKey]: content }`.
   */
  textResultKey?: string
}): Promise<{ result: T; rawResponse: OllamaChatResponse; tokensUsed: number | null }> {
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434').replace(/\/$/, '')
  // The shared trendscore AI gateway requires a per-app bearer key. A direct
  // Ollama instance does not, so the header is only sent when a key is set.
  const apiKey = process.env.OLLAMA_API_KEY?.trim()
  const controller = new AbortController()
  // The shared gateway aborts upstream at 120s. The client must outlast it,
  // otherwise it reports a local timeout while the model is still working and
  // the caller shows a misleading "AI service took too long" error.
  const timeoutMs = options.timeoutMs ?? Number(process.env.OLLAMA_TIMEOUT_MS ?? 150_000)
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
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
        options: { temperature: 0.2, ...(options.maxTokens ? { num_predict: options.maxTokens } : {}) },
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
    // The shared gateway rejects with 429 when this app already has requests
    // queued. That is a "try again in a moment" case, not a broken service,
    // and the message should say so.
    const queueFull = response.status === 429 || /AI_APP_QUEUE_FULL|queue/i.test(detail)
    throw new OllamaClientError(
      missingModel
        ? `The Ollama model “${options.model}” is not installed. Pull the model and try again.`
        : queueFull
          ? 'The AI service is busy with other requests right now. Please try again in a moment.'
          : 'The local AI service could not complete the draft. Try again shortly.',
      missingModel ? 'MODEL_NOT_FOUND' : 'REQUEST_FAILED',
    )
  }

  let rawResponse: OllamaChatResponse
  try {
    rawResponse = await response.json() as OllamaChatResponse
  } catch {
    throw new OllamaClientError('The local AI service returned an unreadable response.', 'INVALID_RESPONSE')
  }
  const calls = (rawResponse.message?.tool_calls ?? []).filter((item) => item.function?.name === options.toolName)
  const parsed = calls.map(parseArguments).filter((value) => value !== undefined)
  if (parsed.length === 0) {
    // Small local models sometimes answer in prose instead of calling the tool.
    // Treat a prose answer that contains JSON as a call, so a useful draft is
    // not thrown away over formatting.
    const salvaged = salvageJsonFromText(rawResponse.message?.content)
    if (salvaged === null) {
      // A prose answer is still an answer. Keep it when the caller named a
      // field for it, before falling back to tolerate-or-throw below.
      const prose = rawResponse.message?.content?.trim()
      if (options.textResultKey && prose) {
        return {
          result: { [options.textResultKey]: prose } as T,
          rawResponse,
          tokensUsed: tokenCount(rawResponse),
        }
      }
      // Nothing structured could be recovered. The assistant tolerates this
      // and falls back to a deterministic answer, but the sourcing path
      // needs a hard failure so it does not pretend it drafted a request.
      if (options.tolerateUnstructured) {
        return { result: {} as T, rawResponse, tokensUsed: tokenCount(rawResponse) }
      }
      throw new OllamaClientError('The AI could not structure this request as quote lines. Add more detail and try again.', 'INVALID_RESPONSE')
    }
    return { result: salvaged as T, rawResponse, tokensUsed: tokenCount(rawResponse) }
  }
  return { result: mergeToolCalls(parsed) as T, rawResponse, tokensUsed: tokenCount(rawResponse) }
}

function parseArguments(call: OllamaToolCall): unknown {
  const args = call.function?.arguments
  if (args === undefined) return undefined
  if (typeof args !== 'string') return args
  try {
    return JSON.parse(args)
  } catch {
    return undefined
  }
}

/**
 * Merge the tool calls from one response into a single result.
 *
 * Two things small models do that a naive client gets wrong:
 *
 * 1. Given a flat object schema they emit ONE TOOL CALL PER ITEM rather than one
 *    call containing an array. Keeping only the first call silently dropped
 *    every line after the first.
 * 2. They rename the array. A 1.5B asked for `lines` will happily answer with
 *    `order`, `items`, or `list`. The caller validates the shape, so the useful
 *    thing to do is collect whatever array they produced and let the validator
 *    decide whether it is acceptable.
 */
export function mergeToolCalls(calls: unknown[]): unknown {
  if (calls.length === 0) return {}
  if (calls.length === 1) return normaliseArrayKey(calls[0])

  const objects = calls.filter((value): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value))
  if (objects.length !== calls.length) return normaliseArrayKey(calls[0])

  // Already a proper shape on the first call: trust it and ignore the noise.
  const firstArray = findLineArray(objects[0])
  if (firstArray) return normaliseArrayKey(objects[0])

  // Every call carries the same fields -> each call is one line of one list.
  const commonKeys = Object.keys(objects[0]).filter((key) => objects.every((object) => key in object))
  const mergeable = commonKeys.length > 0
  if (!mergeable) return normaliseArrayKey(objects[0])

  const merged: Record<string, unknown> = {}
  for (const key of commonKeys) merged[key] = objects[0][key]
  merged.lines = objects.map((object) => {
    const copy = { ...object }
    delete copy.lines
    return copy
  })
  return merged
}

/** The array of drafted lines, whatever the model decided to call it. */
function findLineArray(value: unknown): { key: string; rows: unknown[] } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const object = value as Record<string, unknown>
  if (Array.isArray(object.lines)) return { key: 'lines', rows: object.lines }
  const preferred = ['lines', 'items', 'order', 'entries', 'products', 'list', 'jobs', 'services']
  for (const key of preferred) {
    if (Array.isArray(object[key])) return { key, rows: object[key] as unknown[] }
  }
  // Anything else that is an array of objects is very likely the lines.
  for (const [key, candidate] of Object.entries(object)) {
    if (Array.isArray(candidate) && candidate.length > 0 && typeof candidate[0] === 'object') {
      return { key, rows: candidate }
    }
  }
  return null
}

/**
 * Rename whatever array key the model chose to `lines`, which is the only shape
 * validateProposal accepts. Unknown keys are dropped so a stray field cannot
 * leak into a quote.
 */
function normaliseArrayKey(value: unknown): unknown {
  const found = findLineArray(value)
  if (!found) return value
  if (found.key === 'lines') return value
  const object = { ...(value as Record<string, unknown>) }
  delete object[found.key]
  object.lines = found.rows
  return object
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
  // A small model that ignored the tool will often answer with a bulleted
  // outline instead of JSON. Recover the list items rather than discarding an
  // answer that plainly contains them.
  return salvageBulletList(content)
}

/**
 * Recover line items from a bulleted prose answer.
 *
 * Observed shapes from qwen2.5:1.5b-instruct when it ignores the tool schema:
 *
 *   - Line Items:
 *     - Description: Kenya Primary Atlas
 *       - Quantity: 1
 *
 *   - Product: Kenya Primary Atlas (Reference Books)
 *   - Product: Kiswahili-English Dictionary (Reference Books)
 *
 * The model also renames the key on almost every run ("Description", "Product",
 * "Item", "Title"), so a fixed key cannot be relied on. Only descriptions are
 * collected; quantity is left empty unless the prose states a positive number
 * for the same item, because a wrong quantity is worse than a blank one.
 * Returns null when nothing list-shaped is present, so callers can still report
 * a genuine failure.
 */
function salvageBulletList(content: string): unknown {
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  // A prose answer often restates the request at the top and then repeats it
  // under a real "Line Items:" heading. Prefer the explicit section so items
  // are not collected twice.
  const startIndex = lines.findIndex((line) => /^(?:[-*•\u2022]\s*)?(?:line\s*items?|items?|products?|requirements?)\s*[:\-]?\s*$/i.test(line))
  const scoped = startIndex === -1 ? lines : lines.slice(startIndex + 1)
  const items: Array<{ description: string; quantity: string; unit: string; specification: string }> = []
  let pending: { description: string; quantity: string } | null = null

  const flush = () => {
    if (pending && pending.description) {
      items.push({ description: pending.description, quantity: pending.quantity, unit: 'unit', specification: '' })
    }
    pending = null
  }

  for (const line of scoped) {
    const body = line.replace(/^[-*•\u2022]\s*/, '').replace(/^\d+[.)]\s*/, '').trim()
    if (!body) continue
    // Any "key: value" pair where the key names a thing rather than metadata.
    const pair = body.match(/^([A-Za-z][A-Za-z ]{1,24})\s*[:\-]\s*(.+)$/)
    if (!pair) {
      if (/^[A-Za-z ]{2,30}\s*[:\-]\s*$/.test(body)) flush()
      continue
    }
    const key = pair[1].trim().toLocaleLowerCase()
    const value = pair[2].trim()
    if (/^(quantit(?:y|ies)|qty)$/.test(key)) {
      if (pending && /^\d{1,9}(?:\.\d{1,3})?$/.test(value) && Number(value) > 0) pending.quantity = value
      continue
    }
    if (/^(description|product|item|book|service|good)$/.test(key)) {
      flush()
      pending = { description: value, quantity: '' }
      continue
    }
    // Location, category, assumptions, questions, matches, etc. end the item.
    flush()
  }
  flush()
  if (!items.length) return null
  // The model sometimes repeats a line; keep the first occurrence of each name.
  const seen = new Set<string>()
  const unique = items.filter((item) => {
    const key = item.description.toLocaleLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { lineItems: unique }
}
