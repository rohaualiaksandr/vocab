import Dexie, { type Table } from 'dexie'
import type { Card, Deck, Folder, MediaRecord, Progress, Settings } from '../model/types.ts'

class VocabDB extends Dexie {
  folders!: Table<Folder, string>
  decks!: Table<Deck, string>
  cards!: Table<Card, string>
  progress!: Table<Progress, string>
  media!: Table<MediaRecord, string>
  settings!: Table<Settings, string>
  backup!: Table<BackupFolder, string>

  constructor() {
    super('stady-english')
    this.version(1).stores({
      folders: 'id, parentId',
      decks: 'id, folderId',
      cards: 'id, deckId, status',
      progress: 'cardId',
      media: 'id, deckId',
      settings: 'id',
    })
    this.version(2).stores({
      backup: 'id',
    })
  }
}

export interface BackupFolder {
  id: 'folder'
  handle: FileSystemDirectoryHandle
}

export const db = new VocabDB()
