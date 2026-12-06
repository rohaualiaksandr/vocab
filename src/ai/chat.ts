import { textFromGemini } from './gemini.ts'
import { messageFromStatus, textFromChat } from './generate.ts'
import { choiceLabel, keyFor, planAttempts, seesImages, type ModelChoice } from './models.ts'
import { normalizeWord } from '../model/text.ts'
import { DEFAULT_PICTURE_PROMPT, pictureTokenLimit, type Settings } from '../model/types.ts'

export interface ChatImage {
  mimeType: string
  dataBase64: string
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface WordCard {
  word: string
  meaning: string
}

type ChatSettings = Pick<Settings, 'geminiKey' | 'groqKey' | 'openRouterKey' | 'aiMode' | 'aiModels' | 'pictureMaxTokens' | 'picturePrompt'>

const TEXT_MAX_TOKENS = 1500

const SYSTEM = `You help someone build a personal English vocabulary.
Talk in short, plain English.
When the user shares a picture or asks you to collect words, end your reply with a JSON array inside a json code fence.
Each item is {"word":"english word","meaning":"short english meaning"}.
Only include words that are clearly useful to study. Meanings stay in English.
If you are only chatting and not proposing cards, do not include the JSON.`

const JSON_TAIL = `End your reply with a JSON array inside a json code fence.
Each item is {"word":"english word or short phrase","meaning":"short english meaning"}.`

export async function askChat(
  settings: ChatSettings,
  history: readonly ChatTurn[],
  images: readonly ChatImage[],
  signal?: AbortSignal,
  onAttempt?: (label: string) => void,
): Promise<string> {
  const turns = history.filter((turn) => turn.text.trim() || (turn.role === 'user' && images.length > 0)).slice(-8)
  if (turns.length === 0) throw new Error('Write a message or add a picture')
  const needsVision = images.length > 0
  const targets = (needsVision ? planAttempts(settings).filter(seesImages) : planAttempts(settings)).filter((model) =>
    keyFor(settings, model.provider),
  )
  if (targets.length === 0) {
    throw new Error(
      needsVision
        ? 'Choose a model that can read pictures: a Gemini model, Groq Qwen 3.8 27B, or Nemotron 3.5 Super.'
        : 'Add an API key in Settings.',
    )
  }
  const skipped = new Set<ModelChoice['provider']>()
  let last = 'The model did not answer.'
  for (const model of targets) {
    if (signal?.aborted) throw abortError()
    if (skipped.has(model.provider)) continue
    onAttempt?.(choiceLabel(model))
    try {
      const maxTokens = images.length > 0 ? pictureTokenLimit(settings.pictureMaxTokens) : TEXT_MAX_TOKENS
      const guide = instruction(images, settings.picturePrompt)
      const text =
        model.provider === 'gemini'
          ? await askGemini(model.id, keyFor(settings, model.provider), turns, images, maxTokens, guide, signal)
          : await askOpenAI(model, keyFor(settings, model.provider), turns, images, maxTokens, guide, signal)
      if (text.trim()) return text
      last = `${choiceLabel(model)} did not answer.`
    } catch (caught) {
      if (isAbort(caught)) throw caught
      if (caught instanceof ChatFailure && (caught.status === 401 || caught.status === 403)) skipped.add(model.provider)
      last = caught instanceof Error && caught.message ? caught.message : last
    }
  }
  throw new Error(last)
}

export function wordLimitForTokens(maxTokens: number): number {
  return Math.min(300, Math.max(40, Math.floor(pictureTokenLimit(maxTokens) / 30)))
}

export function parseWordCards(text: string, limit = 40): WordCard[] {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const source = fenced?.[1] ?? text
  const start = source.indexOf('[')
  const end = source.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(source.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const cards: WordCard[] = []
  const seen = new Set<string>()
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue
    const word = textField((item as { word?: unknown }).word)
    const meaning = textField((item as { meaning?: unknown }).meaning)
    const key = normalizeWord(word)
    if (!key || !meaning || word.length > 120 || meaning.length > 240 || seen.has(key)) continue
    seen.add(key)
    cards.push({ word, meaning })
  }
  return cards.slice(0, Math.max(1, limit))
}

async function askGemini(
  model: string,
  key: string,
  history: readonly ChatTurn[],
  images: readonly ChatImage[],
  maxTokens: number,
  guide: string,
  signal?: AbortSignal,
): Promise<string> {
  const contents = history.map((turn, index) => ({
    role: turn.role === 'assistant' ? 'model' : 'user',
    parts: partsFor(turn.text, index === history.length - 1 ? images : []),
  }))
  const response = await send(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: guide }] },
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
      }),
    },
  )
  return textFromGemini(await readJson(response))
}

async function askOpenAI(
  model: ModelChoice,
  key: string,
  history: readonly ChatTurn[],
  images: readonly ChatImage[],
  maxTokens: number,
  guide: string,
  signal?: AbortSignal,
): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  }
  if (model.provider === 'openrouter') {
    headers['X-Title'] = 'Vocab'
    const origin = typeof globalThis.location === 'undefined' ? '' : globalThis.location.origin
    if (origin) headers['HTTP-Referer'] = origin
  }
  const messages = [
    { role: 'system', content: guide },
    ...history.map((turn, index) => ({
      role: turn.role,
      content: index === history.length - 1 && turn.role === 'user' ? openAIContent(turn.text, images) : turn.text,
    })),
  ]
  const response = await send(model.provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({ model: model.id, messages, temperature: 0.4, max_tokens: maxTokens }),
  })
  return textFromChat(await readJson(response))
}

function instruction(images: readonly ChatImage[], picturePrompt: string): string {
  if (images.length === 0) return SYSTEM
  const custom = picturePrompt.trim() || DEFAULT_PICTURE_PROMPT
  return `${custom}\n\n${JSON_TAIL}`
}

function partsFor(text: string, images: readonly ChatImage[]) {
  const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = []
  if (text.trim()) parts.push({ text: text.trim() })
  for (const image of images) parts.push({ inlineData: { mimeType: image.mimeType, data: image.dataBase64 } })
  if (parts.length === 0) parts.push({ text: 'List the English words I should study from these pictures.' })
  return parts
}

function openAIContent(text: string, images: readonly ChatImage[]) {
  if (images.length === 0) return text
  return [
    { type: 'text', text: text.trim() || 'List the English words I should study from these pictures.' },
    ...images.map((image) => ({
      type: 'image_url',
      image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` },
    })),
  ]
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    const response = await fetch(url, init)
    if (!response.ok) throw new ChatFailure(messageFromStatus(response.status), response.status)
    return response
  } catch (caught) {
    if (caught instanceof ChatFailure || isAbort(caught)) throw caught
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

function textField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

class ChatFailure extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ChatFailure'
    this.status = status
  }
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === 'AbortError'
}

function abortError(): Error {
  return new DOMException('Aborted', 'AbortError')
}
