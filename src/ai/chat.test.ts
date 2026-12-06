import { describe, expect, it } from 'vitest'
import { seesImages } from './models.ts'
import { parseWordCards, wordLimitForTokens } from './chat.ts'

describe('чат со словами из картинки', () => {
  it('читает карточки из json-блока и убирает повторы', () => {
    const cards = parseWordCards(`Here are the words.
\`\`\`json
[{"word":" apple ","meaning":"a round fruit"},{"word":"Apple","meaning":"again"},{"word":"gate","meaning":"a movable barrier"}]
\`\`\``)
    expect(cards).toEqual([
      { word: 'apple', meaning: 'a round fruit' },
      { word: 'gate', meaning: 'a movable barrier' },
    ])
  })

  it('оставляет обычный ответ без списка', () => {
    expect(parseWordCards('Tell me which picture to use.')).toEqual([])
  })

  it('берёт больше карточек, когда лимит токенов выше', () => {
    expect(wordLimitForTokens(8192)).toBe(273)
    const cards = Array.from({ length: 50 }, (_, index) => ({ word: `word${index}`, meaning: 'a meaning' }))
    expect(parseWordCards(JSON.stringify(cards), 45)).toHaveLength(45)
  })

  it('отличает модели, которые видят картинку', () => {
    expect(seesImages({ provider: 'gemini', id: 'gemini-3.8-flash' })).toBe(true)
    expect(seesImages({ provider: 'groq', id: 'qwen/qwen3.8-27b' })).toBe(true)
    expect(seesImages({ provider: 'groq', id: 'openai/gpt-oss-20b' })).toBe(false)
    expect(seesImages({ provider: 'openrouter', id: 'nvidia/nemotron-3.5-super-vl:free' })).toBe(true)
    expect(seesImages({ provider: 'openrouter', id: 'google/gemma-4-31b-it:free' })).toBe(false)
  })
})