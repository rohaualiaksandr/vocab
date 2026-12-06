export const SUGGEST_LIMIT = 5

export function suggestPrefix(value: string): string | null {
  const prefix = value.trim().toLowerCase()
  if (!/^[a-z][a-z'-]*$/.test(prefix)) return null
  return prefix
}

export function wordsFromSuggestions(payload: unknown, prefix: string, limit = SUGGEST_LIMIT): string[] {
  if (!Array.isArray(payload)) return []
  const words: string[] = []
  for (const item of payload) {
    if (!isRecord(item)) continue
    const raw = item.word
    if (typeof raw !== 'string') continue
    const word = raw.trim().toLowerCase()
    if (!word.startsWith(prefix)) continue
    if (!/^[a-z][a-z'-]*$/.test(word)) continue
    if (words.includes(word)) continue
    words.push(word)
    if (words.length >= limit) break
  }
  return words
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
