import type { Deck, Folder, LibraryData } from '../model/types.ts'
import type { ArchiveBundle } from './archive.ts'

export interface MergePlan {
  folders: Folder[]
  decks: Deck[]
  cards: LibraryData['cards']
  progress: LibraryData['progress']
  media: LibraryData['media']
  restoreProgress: boolean
}

export function mergeArchive(local: LibraryData, archive: ArchiveBundle): MergePlan {
  const restoreProgress = archive.progress !== null
  const localFolders = new Map(local.folders.map((folder) => [folder.id, folder]))
  const localDecks = new Map(local.decks.map((deck) => [deck.id, deck]))
  const knownFolderIds = new Set<string>([
    ...localFolders.keys(),
    ...archive.folders.map((folder) => folder.id),
  ])

  const folders = archive.folders.map((folder) => {
    const existing = localFolders.get(folder.id)
    if (existing && !restoreProgress) return { ...existing, name: folder.name }
    const parentId = folder.parentId && knownFolderIds.has(folder.parentId) ? folder.parentId : null
    return {
      ...folder,
      parentId,
      createdAt: folder.createdAt || existing?.createdAt || Date.now(),
    }
  })

  const decks = archive.decks.map((deck) => {
    const existing = localDecks.get(deck.id)
    if (existing && !restoreProgress) return { ...existing, name: deck.name }
    const folderId = deck.folderId && knownFolderIds.has(deck.folderId) ? deck.folderId : null
    return {
      ...deck,
      folderId,
      createdAt: deck.createdAt || existing?.createdAt || Date.now(),
    }
  })

  const knownDeckIds = new Set<string>([...localDecks.keys(), ...archive.decks.map((deck) => deck.id)])
  const localCards = new Map(local.cards.map((card) => [card.id, card]))
  const cards = archive.cards.flatMap((card) => {
    if (!knownDeckIds.has(card.deckId)) return []
    const existing = localCards.get(card.id)
    return [
      {
        ...card,
        createdAt: card.createdAt || existing?.createdAt || Date.now(),
      },
    ]
  })

  return {
    folders,
    decks,
    cards,
    progress: archive.progress ?? [],
    media: archive.media,
    restoreProgress,
  }
}
