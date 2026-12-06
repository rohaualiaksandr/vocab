import type { CardStatus, Progress } from '../model/types.ts'

const LADDER_DAYS = [1, 3, 7, 21] as const

export function todayISO(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  return todayISO(date)
}

export function daysForStep(step: number): number {
  const index = Math.min(Math.max(Math.floor(step), 1), LADDER_DAYS.length) - 1
  return LADDER_DAYS[index]
}

export function introduce(today: string): Omit<Progress, 'cardId'> {
  return { step: 0, dueAt: today, lapses: 0, introducedOn: today }
}

export function applyAnswer(
  progress: Omit<Progress, 'cardId'>,
  know: boolean,
  today: string,
): Omit<Progress, 'cardId'> {
  if (!know) {
    return {
      step: 0,
      dueAt: today,
      lapses: progress.lapses + 1,
      introducedOn: progress.introducedOn ?? today,
    }
  }

  const step = progress.step >= LADDER_DAYS.length ? LADDER_DAYS.length : progress.step + 1
  return {
    step,
    dueAt: addDays(today, daysForStep(step)),
    lapses: progress.lapses,
    introducedOn: progress.introducedOn ?? today,
  }
}

export function introducedToday(progress: readonly Progress[], today: string): number {
  return progress.filter((item) => item.introducedOn === today).length
}

export type StudySet = 'due' | 'learned' | 'all'
export type StudyOrder = 'scheduled' | 'random'

export function studyCards<T extends { id: string; status: CardStatus; createdAt: number }>(
  cards: readonly T[],
  progressById: ReadonlyMap<string, Progress>,
  set: StudySet,
  newPerDay: number,
  today: string,
  usedToday = 0,
): T[] {
  if (set === 'due') return buildQueue(cards, progressById, newPerDay, today, usedToday)
  const active = cards.filter((card) => card.status === 'active')
  if (set === 'all') return [...active].sort((a, b) => a.createdAt - b.createdAt)
  return active
    .filter((card) => {
      const progress = progressById.get(card.id)
      return !!progress && progress.step >= 1 && progress.dueAt > today
    })
    .sort((a, b) => {
      const left = progressById.get(a.id)?.dueAt ?? ''
      const right = progressById.get(b.id)?.dueAt ?? ''
      if (left !== right) return left < right ? -1 : 1
      return a.createdAt - b.createdAt
    })
}

export function shuffleCards<T>(cards: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...cards]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = copy[index]
    copy[index] = copy[swap]
    copy[swap] = current
  }
  return copy
}

export function buildQueue<T extends { id: string; status: CardStatus; createdAt: number }>(
  cards: readonly T[],
  progressById: ReadonlyMap<string, Progress>,
  newPerDay: number,
  today: string,
  usedToday = 0,
): T[] {
  const due: T[] = []
  const fresh: T[] = []

  for (const card of cards) {
    if (card.status !== 'active') continue
    const progress = progressById.get(card.id)
    const unseen =
      !progress || (progress.step === 0 && progress.lapses === 0 && !progress.introducedOn)
    if (unseen) {
      fresh.push(card)
      continue
    }
    if (progress && progress.dueAt <= today) due.push(card)
  }

  due.sort((a, b) => {
    const left = progressById.get(a.id)?.dueAt ?? ''
    const right = progressById.get(b.id)?.dueAt ?? ''
    if (left !== right) return left < right ? -1 : 1
    return a.createdAt - b.createdAt
  })
  fresh.sort((a, b) => a.createdAt - b.createdAt)

  const slots = Math.max(0, Math.floor(newPerDay) - usedToday)
  return [...due, ...fresh.slice(0, slots)]
}
