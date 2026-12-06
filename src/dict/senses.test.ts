import { describe, expect, it } from 'vitest'
import { articleFromPayload, articleFromWiktionary, examplesForChoice, lookupTerm, sensesFromPayload } from './senses.ts'

describe('подсказка словаря', () => {
  it('берёт одно английское слово', () => {
    expect(lookupTerm('  Apple ')).toBe('apple')
    expect(lookupTerm('well-known')).toBe('well-known')
    expect(lookupTerm('яблоко')).toBeNull()
    expect(lookupTerm('boarding pass')).toBeNull()
    expect(lookupTerm('a')).toBeNull()
  })

  it('оставляет не больше пяти значений', () => {
    const payload = [
      {
        word: 'apple',
        meanings: [
          {
            partOfSpeech: 'noun',
            definitions: Array.from({ length: 7 }, (_, index) => ({
              definition: `Meaning ${index + 1}`,
            })),
          },
        ],
      },
    ]
    const senses = sensesFromPayload(payload)
    expect(senses).toHaveLength(5)
    expect(senses[0]).toEqual({ partOfSpeech: 'noun', definition: 'Meaning 1', example: null })
    expect(senses[4]?.definition).toBe('Meaning 5')
  })

  it('берёт пример выбранного значения, а без него — до трёх из статьи', () => {
    const payload = [
      {
        meanings: [
          {
            partOfSpeech: 'noun',
            definitions: [
              { definition: 'First' },
              { definition: 'Second', example: '  Second use.  ' },
              { definition: 'Third', example: 'Third use.' },
              { definition: 'Fourth', example: 'Fourth use.' },
              { definition: 'Fifth', example: 'Fifth use.' },
              { definition: 'Sixth', example: 'Sixth use.' },
            ],
          },
        ],
      },
    ]
    const article = articleFromPayload(payload)
    expect(article.senses).toHaveLength(5)
    expect(article.senses[1]?.example).toBe('Second use.')
    expect(article.examples).toEqual(['Second use.', 'Third use.', 'Fourth use.', 'Fifth use.', 'Sixth use.'])
    expect(examplesForChoice(article.senses[1]!, article.examples)).toEqual(['Second use.'])
    expect(examplesForChoice(article.senses[0]!, article.examples)).toEqual([
      'Second use.',
      'Third use.',
      'Fourth use.',
    ])
  })

  it('берёт английские значения Wiktionary и живой пример', () => {
    const article = articleFromWiktionary({
      en: [
        {
          partOfSpeech: 'Noun',
          definitions: [
            { definition: '' },
            {
              definition: 'A collection of <a href="/wiki/sheet">sheets</a> of paper.',
              examples: ['custard apple', 'She opened the <b>book</b> to page 37 and began to read aloud.'],
            },
          ],
        },
      ],
      other: [{ partOfSpeech: 'Noun', definitions: [{ definition: 'alternative form of appel' }] }],
    })
    expect(article.senses).toEqual([
      {
        partOfSpeech: 'noun',
        definition: 'A collection of sheets of paper.',
        example: 'She opened the book to page 37 and began to read aloud.',
      },
    ])
  })

  it('пропускает пустой и чужой ответ', () => {
    expect(sensesFromPayload({ title: 'No Definitions Found' })).toEqual([])
    expect(sensesFromPayload([{ meanings: [{ partOfSpeech: 'verb', definitions: [{ definition: '  ' }] }] }])).toEqual([])
  })
})
