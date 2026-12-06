import { describe, expect, it } from 'vitest'
import type { Card, Deck, Folder, LibraryData, Progress } from '../model/types.ts'
import { defaultSettings } from '../model/types.ts'
import { decodeArchive, encodeArchive } from './archive.ts'
import { mergeArchive } from './merge.ts'

function folder(id: string, name: string, parentId: string | null): Folder {
  return { id, name, parentId, createdAt: 10 }
}

function deck(id: string, name: string, folderId: string | null): Deck {
  return { id, name, folderId, createdAt: 20 }
}

function card(
  id: string,
  deckId: string,
  front: string,
  back: string,
  status: Card['status'] = 'active',
): Card {
  return {
    id,
    deckId,
    front,
    back,
    image: 'media/apple.png',
    examples: ['An apple a day'],
    status,
    createdAt: 30,
  }
}

function emptyLibrary(partial: Partial<LibraryData> = {}): LibraryData {
  return {
    folders: [],
    decks: [],
    cards: [],
    progress: [],
    media: [],
    settings: defaultSettings(),
    ...partial,
  }
}

describe('zip словаря', () => {
  it('сохраняет русские поля, картинку и не кладёт прогресс в обычную выгрузку', () => {
    const bytes = encodeArchive({
      scope: 'deck',
      folders: [folder('travel', 'Путешествия', null)],
      decks: [deck('airport', 'Аэропорт', 'travel')],
      cards: [card('pass', 'airport', 'boarding pass', 'посадочный талон', 'inbox')],
      progress: null,
      media: [
        {
          id: 'airport/media/apple.png',
          deckId: 'airport',
          relativePath: 'media/apple.png',
          bytes: new Uint8Array([1, 2, 3, 4]),
        },
      ],
    })

    const decoded = decodeArchive(bytes)
    expect(decoded.progress).toBeNull()
    expect(decoded.folders[0]?.name).toBe('Путешествия')
    expect(decoded.cards[0]).toMatchObject({
      front: 'boarding pass',
      back: 'посадочный талон',
      status: 'inbox',
      image: 'media/apple.png',
      examples: ['An apple a day'],
    })
    expect(Array.from(decoded.media[0]?.bytes ?? [])).toEqual([1, 2, 3, 4])
  })

  it('читает полную копию вместе с прогрессом', () => {
    const progress: Progress[] = [
      { cardId: 'pass', step: 2, dueAt: '2026-12-08', lapses: 1, introducedOn: '2026-12-05' },
    ]
    const bytes = encodeArchive({
      folders: [],
      decks: [deck('airport', 'Аэропорт', null)],
      cards: [card('pass', 'airport', 'gate', 'выход')],
      progress,
      media: [],
    })
    const decoded = decodeArchive(bytes)
    expect(decoded.progress).toEqual(progress)
  })

  it('отклоняет случайный файл', () => {
    expect(() => decodeArchive(new Uint8Array([1, 2, 3]))).toThrow(/archive/i)
  })
})

describe('слияние архива с библиотекой', () => {
  it('при загрузке набора оставляет папку уже существующего набора', () => {
    const local = emptyLibrary({
      folders: [folder('travel', 'Путешествия', null)],
      decks: [deck('airport', 'Старое имя', 'travel')],
      cards: [card('pass', 'airport', 'gate', 'старый перевод')],
    })
    const archive = decodeArchive(
      encodeArchive({
        scope: 'deck',
        folders: [],
        decks: [deck('airport', 'Аэропорт', null)],
        cards: [card('pass', 'airport', 'gate', 'выход на посадку')],
        progress: null,
        media: [],
      }),
    )

    const plan = mergeArchive(local, archive)
    expect(plan.restoreProgress).toBe(false)
    expect(plan.decks[0]).toMatchObject({ id: 'airport', name: 'Аэропорт', folderId: 'travel' })
    expect(plan.cards[0]?.back).toBe('выход на посадку')
    expect(plan.progress).toEqual([])
  })

  it('полная копия переносит набор в папку из архива и обновляет сроки', () => {
    const local = emptyLibrary({
      folders: [folder('travel', 'Путешествия', null), folder('home', 'Дом', null)],
      decks: [deck('airport', 'Аэропорт', 'home')],
      progress: [
        { cardId: 'pass', step: 4, dueAt: '2026-12-20', lapses: 0, introducedOn: '2026-11-01' },
      ],
    })
    const archive = decodeArchive(
      encodeArchive({
        scope: 'library',
        folders: [folder('travel', 'Путешествия', null)],
        decks: [deck('airport', 'Аэропорт', 'travel')],
        cards: [card('pass', 'airport', 'gate', 'выход')],
        progress: [
          { cardId: 'pass', step: 1, dueAt: '2026-12-06', lapses: 2, introducedOn: '2026-12-05' },
        ],
        media: [],
      }),
    )

    const plan = mergeArchive(local, archive)
    expect(plan.restoreProgress).toBe(true)
    expect(plan.decks[0]?.folderId).toBe('travel')
    expect(plan.progress[0]).toMatchObject({ step: 1, lapses: 2 })
  })

  it('новую папку без родителя ставит в корень', () => {
    const archive = decodeArchive(
      encodeArchive({
        folders: [folder('child', 'Вложенная', 'missing-parent')],
        decks: [],
        cards: [],
        progress: null,
        media: [],
      }),
    )
    const plan = mergeArchive(emptyLibrary(), archive)
    expect(plan.folders[0]?.parentId).toBeNull()
  })
})
