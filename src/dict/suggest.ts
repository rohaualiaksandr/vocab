import { wordsFromSuggestions } from './complete.ts'

const cache = new Map<string, string[]>()

export async function suggestWords(prefix: string, signal?: AbortSignal): Promise<string[]> {
  const cached = cache.get(prefix)
  if (cached) return cached

  const response = await fetch(
    `https://api.datamuse.com/sug?s=${encodeURIComponent(prefix)}&max=10`,
    { signal },
  )
  if (!response.ok) throw new Error('Suggestions are unavailable')

  const words = wordsFromSuggestions(await response.json(), prefix)
  cache.set(prefix, words)
  return words
}
