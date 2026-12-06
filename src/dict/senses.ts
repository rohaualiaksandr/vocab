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

export function examplesForChoice(sense: DictionarySense, articleExamples: readonly string[]): string[] {
  if (sense.example) return [sense.example]
  return articleExamples.slice(0, EXAMPLE_FALLBACK_LIMIT)
}

function readExample(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text || null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
