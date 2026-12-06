import { articleFromPayload, articleFromWiktionary, type DictionaryArticle } from './senses.ts'

const cache = new Map<string, DictionaryArticle>()

const emptyArticle: DictionaryArticle = { senses: [], examples: [] }

export type DictionaryRead =
  | { status: 'ready'; article: DictionaryArticle }
  | { status: 'miss' }
  | { status: 'down' }

export async function lookupSenses(term: string, signal?: AbortSignal): Promise<DictionaryArticle> {
  const cached = cache.get(term)
  if (cached) return cached

  const primary = await readDictionary(
    `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(term)}`,
    articleFromWiktionary,
    signal,
  )
  if (primary.status === 'ready') {
    cache.set(term, primary.article)
    return primary.article
  }

  const fallback = await readDictionary(
    `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term)}`,
    articleFromPayload,
    signal,
  )
  const article = preferDictionary(primary, fallback)
  cache.set(term, article)
  return article
}

export function preferDictionary(primary: DictionaryRead, fallback: DictionaryRead): DictionaryArticle {
  if (primary.status === 'ready') return primary.article
  if (fallback.status === 'ready') return fallback.article
  if (primary.status === 'down' || fallback.status === 'down') throw new Error('Dictionary is unavailable')
  return emptyArticle
}

async function readDictionary(
  url: string,
  read: (payload: unknown) => DictionaryArticle,
  signal?: AbortSignal,
): Promise<DictionaryRead> {
  try {
    const response = await fetch(url, { signal })
    if (response.status === 404) return { status: 'miss' }
    if (!response.ok) return { status: 'down' }
    const article = read(await response.json())
    return article.senses.length > 0 ? { status: 'ready', article } : { status: 'miss' }
  } catch (caught) {
    if (isAbort(caught)) throw caught
    return { status: 'down' }
  }
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === 'AbortError'
}
