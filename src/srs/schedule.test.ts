import { describe, expect, it } from 'vitest'
import type { Card, Progress } from '../model/types.ts'
import { applyAnswer, buildQueue, daysForStep, introduce, shuffleCards, studyCards } from './schedule.ts'

function card(id: string, createdAt: number, status: Card['status'] = 'active'): Card {
  return {
    id,
    deckId: 'deck',
    front: id,
    back: id,
    image: null,
    examples: [],
    status,
    createdAt,
  }
}

function progressOf(cardId: string, fields: Omit<Progress, 'cardId'>): Progress {
  return { cardId, ...fields }
}

describe('лестница повторения', () => {
  it('после «Знаю» ставит 1, 3, 7 и 21 день', () => {
    let state = introduce('2026-12-05')
    const expected = [
      { dueAt: '2026-12-06', step: 1 },
      { dueAt: '2026-12-09', step: 2 },
      { dueAt: '2026-12-16', step: 3 },
      { dueAt: '2027-01-06', step: 4 },
      { dueAt: '2027-01-27', step: 4 },
    ]
    let today = '2026-12-05'
    for (const item of expected) {
      state = applyAnswer(state, true, today)
      expect(state.step).toBe(item.step)
      expect(state.dueAt).toBe(item.dueAt)
      expect(daysForStep(state.step)).toBe(
        item.step === 1 ? 1 : item.step === 2 ? 3 : item.step === 3 ? 7 : 21,
      )
      today = state.dueAt
    }
  })

  it('«Не знаю» обнуляет шаг и оставляет срок сегодняшним', () => {
    const known = applyAnswer(introduce('2026-12-05'), true, '2026-12-05')
    const again = applyAnswer(known, false, '2026-12-06')
    expect(again.step).toBe(0)
    expect(again.dueAt).toBe('2026-12-06')
    expect(again.lapses).toBe(1)
    const recovered = applyAnswer(again, true, '2026-12-06')
    expect(recovered.step).toBe(1)
    expect(recovered.dueAt).toBe('2026-12-07')
  })
})

describe('очередь на сегодня', () => {
  const today = '2026-12-05'

  it('берёт просроченные и ограничивает новые общим лимитом', () => {
    const cards = [card('due', 1), card('new-a', 2), card('new-b', 3), card('later', 4)]
    const progress = new Map<string, Progress>([
      ['due', progressOf('due', { step: 2, dueAt: '2026-12-04', lapses: 0, introducedOn: '2026-12-01' })],
      ['later', progressOf('later', { step: 1, dueAt: '2026-12-08', lapses: 0, introducedOn: '2026-12-01' })],
    ])

    const queue = buildQueue(cards, progress, 1, today, 0)
    expect(queue.map((item) => item.id)).toEqual(['due', 'new-a'])
  })

  it('не добавляет новые, если лимит на сегодня уже выбран в другом наборе', () => {
    const cards = [card('new-a', 1), card('new-b', 2)]
    const queue = buildQueue(cards, new Map(), 20, today, 20)
    expect(queue).toEqual([])
  })

  it('оставляет уже открытые сегодня карточки в очереди', () => {
    const cards = [card('opened', 1), card('fresh', 2)]
    const progress = new Map<string, Progress>([
      ['opened', progressOf('opened', introduce(today))],
    ])
    const queue = buildQueue(cards, progress, 1, today, 1)
    expect(queue.map((item) => item.id)).toEqual(['opened'])
  })

  it('повторяет выученные карточки до их следующего дня', () => {
    const cards = [card('future', 1), card('due', 2), card('new', 3), card('draft', 4, 'inbox')]
    const progress = new Map<string, Progress>([
      ['future', progressOf('future', { step: 2, dueAt: '2026-12-20', lapses: 0, introducedOn: '2026-12-01' })],
      ['due', progressOf('due', { step: 1, dueAt: today, lapses: 0, introducedOn: '2026-12-01' })],
    ])

    expect(studyCards(cards, progress, 'learned', 20, today).map((item) => item.id)).toEqual(['future'])
    expect(studyCards(cards, progress, 'all', 20, today).map((item) => item.id)).toEqual(['future', 'due', 'new'])
  })

  it('перемешивает копию списка', () => {
    const cards = [card('a', 1), card('b', 2), card('c', 3)]
    expect(shuffleCards(cards, () => 0).map((item) => item.id)).toEqual(['b', 'c', 'a'])
    expect(cards.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('не ставит черновики в очередь', () => {
    const cards = [card('draft', 1, 'inbox'), card('live', 2)]
    const queue = buildQueue(cards, new Map(), 20, today, 0)
    expect(queue.map((item) => item.id)).toEqual(['live'])
  })
})
