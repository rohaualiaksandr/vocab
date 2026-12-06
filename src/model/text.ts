import type { Card } from './types.ts'

export function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

export function normalizeWord(value: string): string {
  return value.trim().toLocaleLowerCase('en')
}

export function hasSameWord(cards: readonly Card[], front: string, exceptId?: string): boolean {
  const key = normalizeWord(front)
  if (!key) return false
  return cards.some((card) => card.id !== exceptId && normalizeWord(card.front) === key)
}

export function cleanExamples(values: readonly string[]): string[] {
  const examples: string[] = []
  for (const value of values) {
    const text = value.trim()
    if (!text || examples.includes(text)) continue
    examples.push(text)
  }
  return examples
}

export function fileSlug(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
  return cleaned.slice(0, 48) || 'deck'
}
