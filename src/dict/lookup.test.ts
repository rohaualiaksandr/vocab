import { describe, expect, it } from 'vitest'
import { preferDictionary } from './lookup.ts'

const ready = {
  status: 'ready' as const,
  article: {
    senses: [{ partOfSpeech: 'noun', definition: 'A book.', example: null }],
    examples: [],
  },
}

describe('выбор словаря', () => {
  it('оставляет Wiktionary, когда в нём есть значения', () => {
    const fallback = {
      status: 'ready' as const,
      article: {
        senses: [{ partOfSpeech: 'noun', definition: 'Other.', example: null }],
        examples: [],
      },
    }
    expect(preferDictionary(ready, fallback).senses[0]?.definition).toBe('A book.')
  })

  it('берёт запасной словарь, если Wiktionary не знает слово', () => {
    expect(preferDictionary({ status: 'miss' }, ready).senses[0]?.definition).toBe('A book.')
  })

  it('сообщает, что словарь недоступен, только когда оба молчат', () => {
    expect(() => preferDictionary({ status: 'down' }, { status: 'down' })).toThrow('Dictionary is unavailable')
    expect(preferDictionary({ status: 'miss' }, { status: 'miss' })).toEqual({ senses: [], examples: [] })
  })
})
