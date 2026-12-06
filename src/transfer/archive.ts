import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Card, CardStatus, Deck, Folder, MediaRecord, Progress } from '../model/types.ts'
import { ARCHIVE_README } from './readme.ts'

export const ARCHIVE_VERSION = 1

export class ArchiveError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArchiveError'
  }
}

export interface ArchiveBundle {
  folders: Folder[]
  decks: Deck[]
  cards: Card[]
  progress: Progress[] | null
  media: MediaRecord[]
  scope?: 'library' | 'folder' | 'deck'
}

export function encodeArchive(bundle: ArchiveBundle): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'README.txt': strToU8(ARCHIVE_README),
    'library.json': strToU8(
      `${JSON.stringify(
        {
          version: ARCHIVE_VERSION,
          exportedAt: new Date().toISOString(),
          scope: bundle.scope ?? 'library',
          folders: bundle.folders.map((folder) => ({
            id: folder.id,
            name: folder.name,
            parentId: folder.parentId,
            createdAt: folder.createdAt,
          })),
          decks: bundle.decks.map((deck) => ({
            id: deck.id,
            name: deck.name,
            folderId: deck.folderId,
            createdAt: deck.createdAt,
          })),
        },
        null,
        2,
      )}\n`,
    ),
  }

  for (const deck of bundle.decks) {
    files[`decks/${deck.id}/deck.json`] = strToU8(
      `${JSON.stringify(
        {
          id: deck.id,
          name: deck.name,
          folderId: deck.folderId,
          createdAt: deck.createdAt,
        },
        null,
        2,
      )}\n`,
    )
    const cards = bundle.cards
      .filter((card) => card.deckId === deck.id)
      .map((card) => ({
        id: card.id,
        front: card.front,
        back: card.back,
        image: card.image,
        ...(card.imageCredit ? { imageCredit: card.imageCredit } : {}),
        examples: card.examples,
        status: card.status,
        createdAt: card.createdAt,
      }))
    files[`decks/${deck.id}/cards.json`] = strToU8(`${JSON.stringify(cards, null, 2)}\n`)
  }

  for (const item of bundle.media) {
    const relativePath = cleanRelative(item.relativePath)
    if (!relativePath) continue
    files[`decks/${item.deckId}/${relativePath}`] = item.bytes
  }

  if (bundle.progress) {
    files['progress.json'] = strToU8(`${JSON.stringify(bundle.progress, null, 2)}\n`)
  }

  return zipSync(files, { level: 6 })
}

export function decodeArchive(bytes: Uint8Array): ArchiveBundle {
  let unpacked: Record<string, Uint8Array>
  try {
    unpacked = unzipSync(bytes)
  } catch {
    throw new ArchiveError('This is not a vocabulary archive')
  }

  const files = new Map<string, Uint8Array>()
  for (const [path, data] of Object.entries(unpacked)) {
    const name = path.replace(/\\/g, '/').replace(/^\.\//, '')
    if (name.startsWith('__MACOSX/') || name.endsWith('.DS_Store') || name.endsWith('/')) continue
    files.set(name, data)
  }

  let folders: Folder[] = []
  let listedDecks: Deck[] = []
  let scope: ArchiveBundle['scope']
  const libraryFile = files.get('library.json')
  if (libraryFile) {
    const library = parseJson(libraryFile, 'library.json')
    if (isRecord(library) && typeof library.version === 'number' && library.version > ARCHIVE_VERSION) {
      throw new ArchiveError('This archive is from a newer version of the app')
    }
    if (isRecord(library)) {
      folders = sanitizeFolders(library.folders)
      listedDecks = sanitizeDecks(library.decks)
      if (library.scope === 'library' || library.scope === 'folder' || library.scope === 'deck') {
        scope = library.scope
      }
    }
  }

  const decksById = new Map(listedDecks.map((deck) => [deck.id, deck]))
  const cards: Card[] = []
  const media: MediaRecord[] = []
  const deckDirs = new Map<string, { meta?: unknown; cards?: unknown }>()

  for (const [path, data] of files) {
    const metaMatch = /^decks\/([^/]+)\/deck\.json$/.exec(path)
    const cardsMatch = /^decks\/([^/]+)\/cards\.json$/.exec(path)
    const mediaMatch = /^decks\/([^/]+)\/(media\/.+)$/.exec(path)
    if (metaMatch) {
      const bucket = deckDirs.get(metaMatch[1]) ?? {}
      bucket.meta = parseJson(data, path)
      deckDirs.set(metaMatch[1], bucket)
    } else if (cardsMatch) {
      const bucket = deckDirs.get(cardsMatch[1]) ?? {}
      bucket.cards = parseJson(data, path)
      deckDirs.set(cardsMatch[1], bucket)
    } else if (mediaMatch) {
      const relativePath = cleanRelative(mediaMatch[2])
      if (!relativePath) continue
      media.push({
        id: `${mediaMatch[1]}/${relativePath}`,
        deckId: mediaMatch[1],
        relativePath,
        bytes: data.slice(),
      })
    }
  }

  for (const [dirId, bucket] of deckDirs) {
    const meta = isRecord(bucket.meta) ? bucket.meta : {}
    const id = asId(meta.id) ?? dirId
    const listed = decksById.get(id)
    const deck: Deck = {
      id,
      name: asName(meta.name) ?? listed?.name ?? 'Deck',
      folderId: meta.folderId === undefined ? (listed?.folderId ?? null) : asParent(meta.folderId),
      createdAt: asTime(meta.createdAt) ?? listed?.createdAt ?? 0,
    }
    decksById.set(id, deck)
    const rawCards = Array.isArray(bucket.cards) ? bucket.cards : []
    for (const raw of rawCards) {
      const parsed = sanitizeCard(raw, id)
      if (parsed) cards.push(parsed)
    }
  }

  let progress: Progress[] | null = null
  const progressFile = files.get('progress.json')
  if (progressFile) {
    const raw = parseJson(progressFile, 'progress.json')
    progress = Array.isArray(raw)
      ? raw.flatMap((item) => {
          const parsed = sanitizeProgress(item)
          return parsed ? [parsed] : []
        })
      : []
  }

  const decks = [...decksById.values()]
  if (!libraryFile && folders.length === 0 && decks.length === 0) {
    throw new ArchiveError('The archive has no vocabulary')
  }

  return { folders, decks, cards, progress, media, scope }
}

function parseJson(bytes: Uint8Array, label: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes)) as unknown
  } catch {
    throw new ArchiveError(`File ${label} is not valid JSON`)
  }
}

function sanitizeFolders(value: unknown): Folder[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item)) return []
    const id = asId(item.id)
    const name = asName(item.name)
    if (!id || !name) return []
    return [{ id, name, parentId: asParent(item.parentId), createdAt: asTime(item.createdAt) ?? 0 }]
  })
}

function sanitizeDecks(value: unknown): Deck[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item)) return []
    const id = asId(item.id)
    const name = asName(item.name)
    if (!id || !name) return []
    return [{ id, name, folderId: asParent(item.folderId), createdAt: asTime(item.createdAt) ?? 0 }]
  })
}

function sanitizeCard(value: unknown, deckId: string): Card | null {
  if (!isRecord(value)) return null
  const id = asId(value.id)
  const front = asName(value.front)
  const back = asName(value.back)
  if (!id || !front || !back) return null
  const examples = Array.isArray(value.examples)
    ? value.examples.flatMap((item) => (typeof item === 'string' && item.trim() ? [item.trim()] : []))
    : []
  return {
    id,
    deckId,
    front,
    back,
    image: cleanRelative(typeof value.image === 'string' ? value.image : null),
    ...(typeof value.imageCredit === 'string' && value.imageCredit.trim() ? { imageCredit: value.imageCredit.trim().slice(0, 200) } : {}),
    examples,
    status: asStatus(value.status),
    createdAt: asTime(value.createdAt) ?? 0,
  }
}

function sanitizeProgress(value: unknown): Progress | null {
  if (!isRecord(value)) return null
  const cardId = asId(value.cardId)
  const dueAt = typeof value.dueAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.dueAt) ? value.dueAt : null
  if (!cardId || !dueAt) return null
  return {
    cardId,
    step: asCount(value.step),
    dueAt,
    lapses: asCount(value.lapses),
    introducedOn:
      typeof value.introducedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.introducedOn)
        ? value.introducedOn
        : null,
  }
}

function asStatus(value: unknown): CardStatus {
  return value === 'inbox' ? 'inbox' : 'active'
}

function asCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

function asTime(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function asId(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function asName(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function asParent(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function cleanRelative(value: string | null): string | null {
  if (!value) return null
  const cleaned = value.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!cleaned || cleaned.includes('..')) return null
  return cleaned
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
