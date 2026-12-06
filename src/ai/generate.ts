import { buildExampleRequest, parseExamples } from './prompt.ts'
import { textFromGemini } from './gemini.ts'
import { choiceLabel, keyFor, planAttempts, type ModelChoice } from './models.ts'
import type { Settings } from '../model/types.ts'

type AiSettings = Pick<
  Settings,
  'geminiKey' | 'groqKey' | 'openRouterKey' | 'aiMode' | 'aiModels' | 'examplePrompt'
>

export async function generateExamples(
  settings: AiSettings,
  word: string,
  meaning: string,
  signal?: AbortSignal,
  onAttempt?: (label: string) => void,
): Promise<string[]> {
  const term = word.trim()
  if (!term) throw new Error('Enter a word')
  const targets = planAttempts(settings).filter((model) => keyFor(settings, model.provider))
  if (targets.length === 0) throw new Error('Add an API key in Settings.')
  const prompt = buildExampleRequest(settings.examplePrompt, term, meaning)
  const skipped = new Set<ModelChoice['provider']>()
  let last = 'The model did not answer.'
  for (const model of targets) {
    if (signal?.aborted) throw abortError()
    if (skipped.has(model.provider)) continue
    const label = choiceLabel(model)
    onAttempt?.(label)
    try {
      const text = await requestModel(model, keyFor(settings, model.provider), prompt, signal)
      const examples = parseExamples(text)
      if (examples.length > 0) return examples
      last = `${label} did not return any examples.`
    } catch (caught) {
      if (isAbort(caught)) throw caught
      if (caught instanceof ModelFailure && (caught.status === 401 || caught.status === 403)) {
        skipped.add(model.provider)
      }
      last = caught instanceof Error && caught.message ? caught.message : last
    }
  }
  throw new Error(last)
}

async function requestModel(model: ModelChoice, key: string, prompt: string, signal?: AbortSignal): Promise<string> {
  if (model.provider === 'gemini') return requestGemini(model.id, key, prompt, signal)
  return requestChat(model, key, prompt, signal)
}

async function requestGemini(model: string, key: string, prompt: string, signal?: AbortSignal): Promise<string> {
  const response = await send(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 400 },
      }),
    },
  )
  return textFromGemini(await readJson(response))
}

async function requestChat(model: ModelChoice, key: string, prompt: string, signal?: AbortSignal): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  }
  if (model.provider === 'openrouter') {
    headers['X-Title'] = 'Vocab'
    const origin = typeof globalThis.location === 'undefined' ? '' : globalThis.location.origin
    if (origin) headers['HTTP-Referer'] = origin
  }
  const response = await send(chatUrl(model.provider), {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      model: model.id,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 400,
    }),
  })
  return textFromChat(await readJson(response))
}

function chatUrl(provider: ModelChoice['provider']): string {
  if (provider === 'groq') return 'https://api.groq.com/openai/v1/chat/completions'
  return 'https://openrouter.ai/api/v1/chat/completions'
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    const response = await fetch(url, init)
    if (!response.ok) throw new ModelFailure(messageFromStatus(response.status), response.status)
    return response
  } catch (caught) {
    if (caught instanceof ModelFailure || isAbort(caught)) throw caught
    throw new Error('The model is unavailable right now.')
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

export function textFromChat(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== 'object') return ''
  const content = (choices[0] as { message?: { content?: unknown } }).message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
    .join('\n')
}

export function messageFromStatus(status: number): string {
  if (status === 400 || status === 401 || status === 403) return 'The model rejected the key. Check it in Settings.'
  if (status === 404) return 'That model name was not found. Check it in Settings.'
  if (status === 429) return 'The model is busy. Try again in a moment.'
  return 'The model did not answer.'
}

class ModelFailure extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ModelFailure'
    this.status = status
  }
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === 'AbortError'
}

function abortError(): Error {
  return new DOMException('Aborted', 'AbortError')
}
