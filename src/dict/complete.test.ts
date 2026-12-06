import { describe, expect, it } from 'vitest'
import { suggestPrefix, wordsFromSuggestions } from './complete.ts'

describe('подсказка написания', () => {
  it('берёт начало английского слова с первой буквы', () => {
    expect(suggestPrefix('  App ')).toBe('app')
    expect(suggestPrefix('a')).toBe('a')
    expect(suggestPrefix('well-known')).toBe('well-known')
    expect(suggestPrefix('яблоко')).toBeNull()
    expect(suggestPrefix('boarding pass')).toBeNull()
    expect(suggestPrefix('')).toBeNull()
  })

  it('оставляет пять слов, которые продолжают набранное', () => {
    const payload = [
      { word: 'apply', score: 1 },
      { word: 'apple of discord', score: 2 },
      { word: 'apple', score: 3 },
      { word: 'application', score: 4 },
      { word: 'applaud', score: 5 },
      { word: 'applicable', score: 6 },
      { word: 'approach', score: 7 },
    ]
    expect(wordsFromSuggestions(payload, 'appl')).toEqual([
      'apply',
      'apple',
      'application',
      'applaud',
      'applicable',
    ])
  })

  it('пропускает пустой и чужой ответ', () => {
    expect(wordsFromSuggestions({ word: 'apple' }, 'app')).toEqual([])
    expect(wordsFromSuggestions([{ word: '   ' }, { word: 5 }], 'app')).toEqual([])
  })
})
