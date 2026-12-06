import { parseChoice, type ModelChoice } from '../ai/models.ts'
import { cleanApiKey } from '../ai/prompt.ts'
import { db } from '../db/db.ts'
import { notifyLibraryChanged } from './refresh.ts'
import { createId } from '../model/ids.ts'
import { cleanExamples, fileSlug, normalizeWord } from '../model/text.ts'
import { decksInFolder, descendantFolderIds } from '../model/tree.ts'
import { normalizeSettings, type AiMode, type Card, type CardStatus, type LibraryData, type Settings } from '../model/types.ts'
import {
  applyAnswer,
  introduce,
  introducedToday,
  shuffleCards,
  studyCards,
  todayISO,
  type StudyOrder,
  type StudySet,
} from '../srs/schedule.ts'
import { decodeArchive, encodeArchive, type ArchiveBundle } from '../transfer/archive.ts'
import { mergeArchive } from '../transfer/merge.ts'

export interface StudyScope {
  type: 'deck' | 'folder'
  id: string
}

export interface StudySession {
  cards: Card[]
  activeCount: number
}

export interface ArchivePreview {
  folders: number
  decks: number
  cards: number
  hasProgress: boolean
}

export async function loadLibrary(): Promise<LibraryData> {
  const [folders, decks, cards, progress, media, settings] = await Promise.all([
    db.folders.toArray(),
    db.decks.toArray(),
    db.cards.toArray(),
    db.progress.toArray(),
    db.media.toArray(),
    db.settings.get('app'),
  ])
  return {
    folders,
    decks,
    cards,
    progress,
    media,
    settings: normalizeSettings(settings),
  }
}

export async function createFolder(name: string, parentId: string | null): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a folder name')
  if (parentId && !(await db.folders.get(parentId))) throw new Error('Folder not found')
  await db.folders.add({ id: createId(), name: trimmed, parentId, createdAt: Date.now() })
  notifyLibraryChanged()
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const folder = await db.folders.get(id)
  if (!folder) throw new Error('Folder not found')
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a folder name')
  await db.folders.put({ ...folder, name: trimmed })
  notifyLibraryChanged()
}

export async function deleteFolder(id: string): Promise<void> {
  const data = await loadLibrary()
  if (!data.folders.some((folder) => folder.id === id)) throw new Error('Folder not found')
  const folderIds = descendantFolderIds(data.folders, id)
  const folderIdSet = new Set(folderIds)
  const deckIds = data.decks
    .filter((deck) => deck.folderId !== null && folderIdSet.has(deck.folderId))
    .map((deck) => deck.id)
  const deckIdSet = new Set(deckIds)
  const cardIds = data.cards.filter((card) => deckIdSet.has(card.deckId)).map((card) => card.id)

  await db.transaction('rw', [db.folders, db.decks, db.cards, db.progress, db.media], async () => {
    await db.cards.bulkDelete(cardIds)
    await db.progress.bulkDelete(cardIds)
    for (const deckId of deckIds) await db.media.where('deckId').equals(deckId).delete()
    await db.decks.bulkDelete(deckIds)
    await db.folders.bulkDelete(folderIds)
  })
  notifyLibraryChanged()
}

export async function createDeck(name: string, folderId: string | null): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a deck name')
  if (folderId && !(await db.folders.get(folderId))) throw new Error('Folder not found')
  await db.decks.add({ id: createId(), name: trimmed, folderId, createdAt: Date.now() })
  notifyLibraryChanged()
}

export async function renameDeck(id: string, name: string): Promise<void> {
  const deck = await db.decks.get(id)
  if (!deck) throw new Error('Deck not found')
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a deck name')
  await db.decks.put({ ...deck, name: trimmed })
  notifyLibraryChanged()
}

export async function moveDeck(id: string, folderId: string | null): Promise<void> {
  const deck = await db.decks.get(id)
  if (!deck) throw new Error('Deck not found')
  if (folderId && !(await db.folders.get(folderId))) throw new Error('Folder not found')
  if (deck.folderId === folderId) return
  await db.decks.put({ ...deck, folderId })
  notifyLibraryChanged()
}

export async function deleteDeck(id: string): Promise<void> {
  const cards = await db.cards.where('deckId').equals(id).toArray()
  if (!(await db.decks.get(id))) throw new Error('Deck not found')
  const cardIds = cards.map((card) => card.id)
  await db.transaction('rw', [db.decks, db.cards, db.progress, db.media], async () => {
    await db.cards.bulkDelete(cardIds)
    await db.progress.bulkDelete(cardIds)
    await db.media.where('deckId').equals(id).delete()
    await db.decks.delete(id)
  })
  notifyLibraryChanged()
}

export type CardImageUpdate =
  | { action: 'keep' }
  | { action: 'clear' }
  | { action: 'set'; bytes: Uint8Array; extension: 'jpg' | 'png' | 'webp' | 'gif'; credit: string }

export async function createCard(
  deckId: string,
  front: string,
  back: string,
  examples: readonly string[] = [],
  image: CardImageUpdate = { action: 'keep' },
): Promise<void> {
  if (!(await db.decks.get(deckId))) throw new Error('Deck not found')
  const word = front.trim()
  const meaning = back.trim()
  if (!word || !meaning) throw new Error('Enter a word and a meaning')
  const stored = image.action === 'set' ? storedImage(deckId, image) : null
  await db.transaction('rw', [db.cards, db.media], async () => {
    if (stored) await db.media.put(stored.record)
    await db.cards.add({
      id: createId(),
      deckId,
      front: word,
      back: meaning,
      image: stored?.path ?? null,
      imageCredit: stored?.credit,
      examples: cleanExamples(examples),
      status: 'active',
      createdAt: Date.now(),
    })
  })
  notifyLibraryChanged()
}

export async function savePickedCards(input: {
  folderId: string | null
  deckId: string | null
  newDeckName: string
  cards: readonly {
    word: string
    meaning: string
    examples?: readonly string[]
    image?: { bytes: Uint8Array; extension: 'jpg' | 'png' | 'webp' | 'gif'; credit: string } | null
  }[]
}): Promise<{ added: number; skipped: string[]; deckId: string }> {
  if (input.folderId && !(await db.folders.get(input.folderId))) throw new Error('Folder not found')
  let target = input.deckId
  if (target) {
    const deck = await db.decks.get(target)
    const allowed = input.folderId
      ? new Set(descendantFolderIds(await db.folders.toArray(), input.folderId))
      : null
    const inPlace = deck && (allowed ? deck.folderId !== null && allowed.has(deck.folderId) : deck.folderId === null)
    if (!inPlace) throw new Error('Deck not found')
  }
  const known = new Set((await db.cards.toArray()).map((card) => normalizeWord(card.front)))
  const skipped: string[] = []
  const fresh: (typeof input.cards)[number][] = []
  for (const card of input.cards) {
    const word = card.word.trim()
    const meaning = card.meaning.trim()
    const key = normalizeWord(word)
    if (!key || !meaning) continue
    if (known.has(key)) {
      skipped.push(word)
      continue
    }
    known.add(key)
    fresh.push({ ...card, word, meaning })
  }
  if (fresh.length === 0) return { added: 0, skipped, deckId: target ?? '' }
  if (!target) {
    const name = input.newDeckName.trim()
    if (!name) throw new Error('Enter a deck name')
    target = createId()
    await db.decks.add({ id: target, name, folderId: input.folderId, createdAt: Date.now() })
  }
  const deckId = target
  await db.transaction('rw', [db.cards, db.media], async () => {
    for (const card of fresh) {
      const stored = card.image ? storedImage(deckId, { action: 'set', ...card.image }) : null
      if (stored) await db.media.put(stored.record)
      await db.cards.add({
        id: createId(),
        deckId,
        front: card.word,
        back: card.meaning,
        image: stored?.path ?? null,
        imageCredit: stored?.credit,
        examples: cleanExamples(card.examples ?? []),
        status: 'active',
        createdAt: Date.now(),
      })
    }
  })
  notifyLibraryChanged()
  return { added: fresh.length, skipped, deckId }
}

export async function updateCard(
  id: string,
  front: string,
  back: string,
  examples: readonly string[] = [],
  image: CardImageUpdate = { action: 'keep' },
): Promise<void> {
  const card = await db.cards.get(id)
  if (!card) throw new Error('Card not found')
  const word = front.trim()
  const meaning = back.trim()
  if (!word || !meaning) throw new Error('Enter a word and a meaning')
  const stored = image.action === 'set' ? storedImage(card.deckId, image) : null
  const removing = image.action === 'clear' || image.action === 'set'
  const previous = removing ? card.image : null
  await db.transaction('rw', [db.cards, db.media], async () => {
    if (stored) await db.media.put(stored.record)
    const next: Card = {
      ...card,
      front: word,
      back: meaning,
      examples: cleanExamples(examples),
      image: image.action === 'keep' ? card.image : (stored?.path ?? null),
    }
    if (image.action === 'set') next.imageCredit = stored?.credit
    if (image.action === 'clear') delete next.imageCredit
    await db.cards.put(next)
    if (previous) await deleteUnusedImage(card.deckId, previous, id)
  })
  notifyLibraryChanged()
}

export async function setCardStatus(id: string, status: CardStatus): Promise<void> {
  const card = await db.cards.get(id)
  if (!card) throw new Error('Card not found')
  await db.cards.put({ ...card, status })
  notifyLibraryChanged()
}

export async function deleteCard(id: string): Promise<void> {
  const card = await db.cards.get(id)
  if (!card) return
  const others = card.image
    ? await db.cards
        .where('deckId')
        .equals(card.deckId)
        .filter((item) => item.id !== id && item.image === card.image)
        .count()
    : 0
  await db.transaction('rw', [db.cards, db.progress, db.media], async () => {
    await db.cards.delete(id)
    await db.progress.delete(id)
    if (card.image && others === 0) await db.media.delete(`${card.deckId}/${card.image}`)
  })
  notifyLibraryChanged()
}

export async function setNewPerDay(value: number): Promise<void> {
  if (!Number.isFinite(value)) throw new Error('Enter a number')
  const newPerDay = Math.min(200, Math.max(1, Math.round(value)))
  const current = normalizeSettings(await db.settings.get('app'))
  await db.settings.put({ ...current, newPerDay })
}

export async function setAiSettings(input: {
  geminiKey: string
  groqKey: string
  openRouterKey: string
  aiMode: AiMode
  aiModels: ModelChoice[]
  examplePrompt: string
  imageSource: Settings['imageSource']
  unsplashKey: string
  pictureMaxTokens: number
  picturePrompt: string
}): Promise<Settings> {
  const geminiKey = cleanApiKey(input.geminiKey)
  const groqKey = cleanApiKey(input.groqKey)
  const openRouterKey = cleanApiKey(input.openRouterKey)
  const unsplashKey = cleanApiKey(input.unsplashKey)
  if (input.examplePrompt.trim().length > 4000 || input.picturePrompt.trim().length > 4000) throw new Error('The prompt is too long.')
  const aiModels = input.aiModels.map((item) => parseChoice(item.provider, item.id))
  if (aiModels.length === 0) throw new Error('Choose a model')
  const current = normalizeSettings(await db.settings.get('app'))
  const next = normalizeSettings({
    ...current,
    geminiKey,
    groqKey,
    openRouterKey,
    aiMode: input.aiMode,
    aiModels,
    examplePrompt: input.examplePrompt,
    imageSource: input.imageSource,
    unsplashKey,
    pictureMaxTokens: input.pictureMaxTokens,
    picturePrompt: input.picturePrompt,
  })
  await db.settings.put(next)
  return next
}

export async function openStudySession(
  scope: StudyScope,
  options: { set?: StudySet; order?: StudyOrder } = {},
): Promise<StudySession> {
  const set = options.set ?? 'due'
  const data = await loadLibrary()
  const cards = cardsForScope(data, scope)
  const today = todayISO()
  const progressById = new Map(data.progress.map((item) => [item.cardId, item]))
  const selected = studyCards(
    cards,
    progressById,
    set,
    data.settings.newPerDay,
    today,
    introducedToday(data.progress, today),
  )
  const queue = options.order === 'random' ? shuffleCards(selected) : selected
  const fresh = set === 'due' ? queue.filter((card) => !progressById.has(card.id)) : []
  if (fresh.length > 0) {
    await db.progress.bulkPut(fresh.map((card) => ({ cardId: card.id, ...introduce(today) })))
  }
  return {
    cards: queue,
    activeCount: cards.filter((card) => card.status === 'active').length,
  }
}

export async function answerCard(cardId: string, know: boolean): Promise<void> {
  const today = todayISO()
  const existing = await db.progress.get(cardId)
  const base = existing ?? { cardId, ...introduce(today) }
  const next = applyAnswer(base, know, today)
  await db.progress.put({ cardId, ...next })
  notifyLibraryChanged()
}

export async function exportScope(
  scope: StudyScope | { type: 'library' },
): Promise<{ filename: string; bytes: Uint8Array }> {
  const data = await loadLibrary()
  const bundle = bundleForScope(data, scope)
  return { filename: bundle.filename, bytes: encodeArchive(bundle.archive) }
}

export function previewArchive(bytes: Uint8Array): ArchivePreview {
  return toPreview(decodeArchive(bytes))
}

export async function importArchive(bytes: Uint8Array): Promise<ArchivePreview> {
  const archive = decodeArchive(bytes)
  const plan = mergeArchive(await loadLibrary(), archive)
  await db.transaction('rw', [db.folders, db.decks, db.cards, db.progress, db.media], async () => {
    if (plan.folders.length > 0) await db.folders.bulkPut(plan.folders)
    if (plan.decks.length > 0) await db.decks.bulkPut(plan.decks)
    if (plan.cards.length > 0) await db.cards.bulkPut(plan.cards)
    if (plan.restoreProgress && plan.progress.length > 0) await db.progress.bulkPut(plan.progress)
    if (plan.media.length > 0) await db.media.bulkPut(plan.media)
  })
  notifyLibraryChanged()
  return toPreview(archive)
}

function storedImage(deckId: string, image: Extract<CardImageUpdate, { action: 'set' }>) {
  const relativePath = `media/${createId()}.${image.extension}`
  return {
    path: relativePath,
    credit: image.credit.trim().slice(0, 200) || undefined,
    record: {
      id: `${deckId}/${relativePath}`,
      deckId,
      relativePath,
      bytes: image.bytes,
    },
  }
}

async function deleteUnusedImage(deckId: string, relativePath: string, exceptCardId: string) {
  const others = await db.cards
    .where('deckId')
    .equals(deckId)
    .filter((item) => item.id !== exceptCardId && item.image === relativePath)
    .count()
  if (others === 0) await db.media.delete(`${deckId}/${relativePath}`)
}

function cardsForScope(data: LibraryData, scope: StudyScope): Card[] {
  if (scope.type === 'deck') {
    if (!data.decks.some((deck) => deck.id === scope.id)) throw new Error('Deck not found')
    return data.cards.filter((card) => card.deckId === scope.id)
  }
  if (!data.folders.some((folder) => folder.id === scope.id)) throw new Error('Folder not found')
  const deckIds = new Set(decksInFolder(data.folders, data.decks, scope.id).map((deck) => deck.id))
  return data.cards.filter((card) => deckIds.has(card.deckId))
}

function bundleForScope(
  data: LibraryData,
  scope: StudyScope | { type: 'library' },
): { filename: string; archive: ArchiveBundle } {
  if (scope.type === 'library') {
    return {
      filename: 'vocab.zip',
      archive: {
        scope: 'library',
        folders: data.folders,
        decks: data.decks,
        cards: data.cards,
        progress: data.progress,
        media: data.media,
      },
    }
  }

  if (scope.type === 'folder') {
    const folder = data.folders.find((item) => item.id === scope.id)
    if (!folder) throw new Error('Folder not found')
    const folderIds = new Set(descendantFolderIds(data.folders, folder.id))
    const folders = data.folders
      .filter((item) => folderIds.has(item.id))
      .map((item) => (item.id === folder.id ? { ...item, parentId: null } : item))
    const decks = data.decks.filter((item) => item.folderId !== null && folderIds.has(item.folderId))
    const deckIds = new Set(decks.map((item) => item.id))
    return {
      filename: `vocab-${fileSlug(folder.name)}.zip`,
      archive: {
        scope: 'folder',
        folders,
        decks,
        cards: data.cards.filter((card) => deckIds.has(card.deckId)),
        progress: null,
        media: data.media.filter((item) => deckIds.has(item.deckId)),
      },
    }
  }

  const deck = data.decks.find((item) => item.id === scope.id)
  if (!deck) throw new Error('Deck not found')
  return {
    filename: `vocab-${fileSlug(deck.name)}.zip`,
    archive: {
      scope: 'deck',
      folders: [],
      decks: [{ ...deck, folderId: null }],
      cards: data.cards.filter((card) => card.deckId === deck.id),
      progress: null,
      media: data.media.filter((item) => item.deckId === deck.id),
    },
  }
}

function toPreview(archive: ArchiveBundle): ArchivePreview {
  return {
    folders: archive.folders.length,
    decks: archive.decks.length,
    cards: archive.cards.length,
    hasProgress: archive.progress !== null,
  }
}
