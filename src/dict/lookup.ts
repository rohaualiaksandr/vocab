import { articleFromPayload, type DictionaryArticle } from './senses.ts'

const cache = new Map<string, DictionaryArticle>()

const emptyArticle: DictionaryArticle = { senses: [], examples: [] }

export async function lookupSenses(term: string, signal?: AbortSignal): Promise<DictionaryArticle> {
  const cached = cache.get(term)
  if (cached) return cached

  const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term)}`, {
    signal,
  })
  if (response.status === 404) {
    cache.set(term, emptyArticle)
    return emptyArticle
  }
  if (!response.ok) throw new Error('Dictionary is unavailable')

  const article = articleFromPayload(await response.json())
  cache.set(term, article)
  return article
}
