export const SENSE_LIMIT = 5

export const EXAMPLE_FALLBACK_LIMIT = 3

export interface DictionarySense {
  partOfSpeech: string
  definition: string
  example: string | null
}

export interface DictionaryArticle {
  senses: DictionarySense[]
  examples: string[]
}

export function lookupTerm(value: string): string | null {
  const term = value.trim().toLowerCase()
  if (!/^[a-z][a-z'-]{1,}$/.test(term)) return null
  return term
}

export function sensesFromPayload(payload: unknown, limit = SENSE_LIMIT): DictionarySense[] {
  return articleFromPayload(payload, limit).senses
}

export function articleFromPayload(payload: unknown, limit = SENSE_LIMIT): DictionaryArticle {
  const senses: DictionarySense[] = []
  const examples: string[] = []
  if (!Array.isArray(payload)) return { senses, examples }
  for (const entry of payload) {
    if (!isRecord(entry) || !Array.isArray(entry.meanings)) continue
    for (const meaning of entry.meanings) {
      if (!isRecord(meaning) || !Array.isArray(meaning.definitions)) continue
      const partOfSpeech = typeof meaning.partOfSpeech === 'string' ? meaning.partOfSpeech : ''
      for (const item of meaning.definitions) {
        if (!isRecord(item)) continue
        const example = readExample(item.example)
        if (example && !examples.includes(example)) examples.push(example)
        if (typeof item.definition !== 'string') continue
        const definition = item.definition.trim()
        if (!definition || senses.length >= limit) continue
        senses.push({ partOfSpeech, definition, example })
      }
    }
  }
  return { senses, examples }
}

export function articleFromWiktionary(payload: unknown, limit = SENSE_LIMIT): DictionaryArticle {
  const senses: DictionarySense[] = []
  const examples: string[] = []
  const english = isRecord(payload) && Array.isArray(payload.en) ? payload.en : []
  for (const entry of english) {
    if (!isRecord(entry) || !Array.isArray(entry.definitions)) continue
    const partOfSpeech = typeof entry.partOfSpeech === 'string' ? entry.partOfSpeech.trim().toLowerCase() : ''
    for (const item of entry.definitions) {
      if (!isRecord(item) || typeof item.definition !== 'string') continue
      const definition = plainDictionaryText(item.definition)
      const example = firstExample(item.examples)
      if (example && !examples.includes(example)) examples.push(example)
      if (!definition || senses.length >= limit) continue
      senses.push({ partOfSpeech, definition, example })
    }
  }
  return { senses, examples }
}

export function plainDictionaryText(value: string): string {
  const withoutTags = value
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
  const decoded = withoutTags
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
  return decoded.replace(/\s+/g, ' ').trim()
}

export function examplesForChoice(sense: DictionarySense, articleExamples: readonly string[]): string[] {
  if (sense.example) return [sense.example]
  return articleExamples.slice(0, EXAMPLE_FALLBACK_LIMIT)
}

const EXAMPLE_WORDS = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'on', 'for', 'with', 'and', 'or', 'but', 'is', 'are', 'was', 'were',
  'be', 'he', 'she', 'it', 'they', 'his', 'her', 'their', 'my', 'your', 'i', 'we', 'you', 'from', 'as',
  'at', 'by', 'only', 'this', 'that', 'not', 'if', 'when', 'who', 'what',
])

function firstExample(value: unknown): string | null {
  if (!Array.isArray(value)) return null
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = plainDictionaryText(item)
    if (usableExample(text)) return text
  }
  return null
}

function usableExample(text: string): boolean {
  const words = text
    .split(' ')
    .map((word) => word.replace(/^[^a-z]+|[^a-z]+$/gi, '').toLowerCase())
    .filter(Boolean)
  if (words.length < 4) return false
  return /[.!?]/.test(text) || words.some((word) => EXAMPLE_WORDS.has(word))
}

function readExample(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text || null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
