import type { ImageSource } from '../model/types.ts'

export interface PictureChoice {
  id: string
  thumbUrl: string
  fullUrl: string
  credit: string
  pageUrl: string
}

const PICTURE_LIMIT = 6

export function findPictures(
  source: ImageSource,
  word: string,
  meaning: string,
  unsplashKey: string,
  signal: AbortSignal,
  seed = Date.now(),
): Promise<PictureChoice[]> {
  const term = word.trim()
  if (!term) return Promise.reject(new Error('Enter a word'))
  if (source === 'pollinations') return Promise.resolve([pollinationsChoice(term, meaning, seed)])
  if (source === 'unsplash') return unsplashPictures(term, unsplashKey, signal)
  return wikimediaPictures(term, signal)
}

export function pollinationsChoice(word: string, meaning: string, seed: number): PictureChoice {
  const sense = meaning.trim()
  const prompt = sense ? `A clear photo of ${word}: ${sense}` : `A clear photo of ${word}`
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=512&height=512&seed=${seed}`
  return {
    id: `pollinations-${seed}`,
    thumbUrl: url,
    fullUrl: url,
    credit: 'Pollinations',
    pageUrl: 'https://pollinations.ai',
  }
}

export function parseWikimedia(payload: unknown): PictureChoice[] {
  const pages = record(record(payload)?.query)?.pages
  if (!pages || typeof pages !== 'object') return []
  const choices: PictureChoice[] = []
  for (const page of Object.values(pages)) {
    const info = record(page)?.imageinfo
    const first = Array.isArray(info) ? record(info[0]) : null
    const thumbUrl = stringField(first?.thumburl)
    const fullUrl = stringField(first?.url)
    if (!thumbUrl || !fullUrl || !isBitmap(fullUrl)) continue
    const meta = record(first?.extmetadata)
    const license = plainText(record(meta?.LicenseShortName)?.value)
    const artist = plainText(record(meta?.Artist)?.value)
    const credit = [artist, license].filter(Boolean).join(', ') || 'Wikimedia Commons'
    choices.push({
      id: stringField(record(page)?.title) || fullUrl,
      thumbUrl,
      fullUrl: thumbUrl,
      credit,
      pageUrl: stringField(first?.descriptionurl) || 'https://commons.wikimedia.org',
    })
    if (choices.length >= PICTURE_LIMIT) break
  }
  return choices
}

export function parseUnsplash(payload: unknown): PictureChoice[] {
  const results = record(payload)?.results
  if (!Array.isArray(results)) return []
  const choices: PictureChoice[] = []
  for (const item of results) {
    const photo = record(item)
    const urls = record(photo?.urls)
    const thumbUrl = stringField(urls?.small) || stringField(urls?.thumb)
    const fullUrl = stringField(urls?.regular) || thumbUrl
    if (!thumbUrl || !fullUrl) continue
    const user = record(photo?.user)
    const name = stringField(user?.name) || 'Unsplash'
    const photographer = stringField(record(user?.links)?.html)
    choices.push({
      id: stringField(photo?.id) || thumbUrl,
      thumbUrl,
      fullUrl: thumbUrl,
      credit: `Photo by ${name} on Unsplash`,
      pageUrl: photographer || stringField(record(photo?.links)?.html) || 'https://unsplash.com',
    })
    if (choices.length >= PICTURE_LIMIT) break
  }
  return choices
}

export async function downloadPicture(choice: PictureChoice, signal: AbortSignal): Promise<{ bytes: Uint8Array; extension: 'jpg' | 'png' | 'webp' | 'gif' }> {
  const response = await fetch(choice.fullUrl, { signal, headers: { Accept: 'image/jpeg,image/png,image/webp,image/gif' } })
  if (response.status === 402) throw new Error('Wait about 45 seconds, then ask for another picture.')
  if (!response.ok) throw new Error('Pictures are unavailable right now.')
  const type = response.headers.get('content-type') ?? ''
  const extension = extensionFor(type)
  if (!extension) throw new Error('Pictures are unavailable right now.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength === 0 || bytes.byteLength > 4_000_000) throw new Error('That picture is too large.')
  return { bytes, extension }
}

async function wikimediaPictures(word: string, signal: AbortSignal): Promise<PictureChoice[]> {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `${word} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '12',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '480',
    iiextmetadatafilter: 'LicenseShortName|Artist',
    format: 'json',
    origin: '*',
  })
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { signal })
  if (!response.ok) throw new Error('Pictures are unavailable right now.')
  return parseWikimedia(await response.json())
}

async function unsplashPictures(word: string, key: string, signal: AbortSignal): Promise<PictureChoice[]> {
  const accessKey = key.trim()
  if (!accessKey) throw new Error('Add an Unsplash key in Settings.')
  const params = new URLSearchParams({ query: word, per_page: String(PICTURE_LIMIT) })
  const response = await fetch(`https://api.unsplash.com/search/photos?${params}`, {
    signal,
    headers: { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' },
  })
  if (response.status === 401 || response.status === 403) throw new Error('Unsplash rejected the key.')
  if (!response.ok) throw new Error('Pictures are unavailable right now.')
  return parseUnsplash(await response.json())
}

function extensionFor(type: string): 'jpg' | 'png' | 'webp' | 'gif' | null {
  if (type.includes('png')) return 'png'
  if (type.includes('webp')) return 'webp'
  if (type.includes('gif')) return 'gif'
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg'
  return null
}

function isBitmap(url: string): boolean {
  return /\.(jpe?g|png|webp|gif)(?:$|\?)/i.test(url)
}

function plainText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

function stringField(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null
}
