import { DEFAULT_FREE_MODEL, readModelChoices, type ModelChoice } from '../ai/models.ts'

export type CardStatus = 'active' | 'inbox'

export interface Folder {
  id: string
  name: string
  parentId: string | null
  createdAt: number
}

export interface Deck {
  id: string
  name: string
  folderId: string | null
  createdAt: number
}

export interface Card {
  id: string
  deckId: string
  front: string
  back: string
  image: string | null
  imageCredit?: string
  examples: string[]
  status: CardStatus
  createdAt: number
}

export interface Progress {
  cardId: string
  step: number
  dueAt: string
  lapses: number
  introducedOn: string | null
}

export interface MediaRecord {
  id: string
  deckId: string
  relativePath: string
  bytes: Uint8Array
}

export type AiMode = 'one' | 'all'

export type ImageSource = 'wikimedia' | 'unsplash' | 'pollinations'

export interface Settings {
  id: 'app'
  newPerDay: number
  examplePrompt: string
  geminiKey: string
  groqKey: string
  openRouterKey: string
  aiMode: AiMode
  aiModels: ModelChoice[]
  imageSource: ImageSource
  unsplashKey: string
  pictureMaxTokens: number
  picturePrompt: string
}

export interface LibraryData {
  folders: Folder[]
  decks: Deck[]
  cards: Card[]
  progress: Progress[]
  media: MediaRecord[]
  settings: Settings
}

export const DEFAULT_NEW_PER_DAY = 20

export const DEFAULT_PICTURE_MAX_TOKENS = 8192

export const DEFAULT_EXAMPLE_PROMPT = `Write 3 short, natural English sentences that a learner could meet in daily life.
The word is "{{word}}".
Show this meaning: {{meaning}}
Keep each sentence on its own line.`

export const DEFAULT_PICTURE_PROMPT = `Look at the picture and collect English words and short phrases that are worth studying.
Include signs, labels, and useful phrases. Skip numbers, tiny print, and words that are not useful on their own.
Give each item a short English meaning.`

export function defaultSettings(): Settings {
  return {
    id: 'app',
    newPerDay: DEFAULT_NEW_PER_DAY,
    examplePrompt: DEFAULT_EXAMPLE_PROMPT,
    geminiKey: '',
    groqKey: '',
    openRouterKey: '',
    aiMode: 'one',
    aiModels: [{ provider: 'gemini', id: DEFAULT_FREE_MODEL }],
    imageSource: 'wikimedia',
    unsplashKey: '',
    pictureMaxTokens: DEFAULT_PICTURE_MAX_TOKENS,
    picturePrompt: DEFAULT_PICTURE_PROMPT,
  }
}

export function normalizeSettings(
  value?: {
    newPerDay?: unknown
    examplePrompt?: unknown
    geminiKey?: unknown
    groqKey?: unknown
    openRouterKey?: unknown
    aiApiKey?: unknown
    aiModel?: unknown
    aiMode?: unknown
    aiModels?: unknown
    imageSource?: unknown
    unsplashKey?: unknown
    pictureMaxTokens?: unknown
    picturePrompt?: unknown
  } | null,
): Settings {
  const base = defaultSettings()
  const newPerDay = typeof value?.newPerDay === 'number' ? value.newPerDay : base.newPerDay
  const examplePrompt = typeof value?.examplePrompt === 'string' ? value.examplePrompt.trim() : ''
  const picturePrompt = typeof value?.picturePrompt === 'string' ? value.picturePrompt.trim() : ''
  const legacyModel = typeof value?.aiModel === 'string' ? value.aiModel.trim() : ''
  const aiMode = value?.aiMode === 'all' ? 'all' : 'one'
  const aiModels = readModelChoices(value?.aiModels, legacyModel)
  return {
    id: 'app',
    newPerDay: Math.min(200, Math.max(1, Math.round(newPerDay))),
    examplePrompt: examplePrompt || base.examplePrompt,
    geminiKey: storedKey(value?.geminiKey, value?.aiApiKey),
    groqKey: storedKey(value?.groqKey),
    openRouterKey: storedKey(value?.openRouterKey),
    aiMode,
    aiModels: aiMode === 'one' ? aiModels.slice(0, 1) : aiModels,
    imageSource: imageSourceOf(value?.imageSource),
    unsplashKey: storedKey(value?.unsplashKey),
    pictureMaxTokens: pictureTokenLimit(value?.pictureMaxTokens),
    picturePrompt: picturePrompt || base.picturePrompt,
  }
}

export function pictureTokenLimit(value: unknown): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN
  if (!Number.isFinite(parsed)) return DEFAULT_PICTURE_MAX_TOKENS
  return Math.min(32768, Math.max(512, Math.round(parsed)))
}

function imageSourceOf(value: unknown): ImageSource {
  if (value === 'unsplash' || value === 'pollinations' || value === 'wikimedia') return value
  return 'wikimedia'
}

function storedKey(value: unknown, legacy?: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof legacy === 'string') return legacy.trim()
  return ''
}
