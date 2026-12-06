import { describe, expect, it } from 'vitest'
import { textFromGemini } from './gemini.ts'
import { buildExampleRequest, cleanApiKey, modelId, parseExamples } from './prompt.ts'

describe('промпт примеров', () => {
  it('подставляет слово и значение', () => {
    const request = buildExampleRequest('Word {{word}}. Meaning {{meaning}}.', 'apple', 'a round fruit')
    expect(request).toContain('Word apple. Meaning a round fruit.')
    expect(request).not.toContain('Word: apple')
  })

  it('добавляет слово, если в промпте нет метки', () => {
    const request = buildExampleRequest('Write a sentence.', 'gate', '')
    expect(request).toContain('Word: gate')
    expect(request).toContain('Meaning: the usual meaning')
  })

  it('разбирает нумерованный список и отбрасывает лишнее', () => {
    expect(
      parseExamples(`Examples:
1. She ate an apple.
2. She ate an apple.
- He left the gate open.`),
    ).toEqual(['She ate an apple.', 'He left the gate open.'])
  })

  it('разбирает json и однострочный ответ', () => {
    expect(parseExamples('```json\n["She read the book.", "The book is new."]\n```')).toEqual([
      'She read the book.',
      'The book is new.',
    ])
    expect(parseExamples('She read the book. The book is new.')).toEqual([
      'She read the book.',
      'The book is new.',
    ])
  })

  it('оставляет не больше пяти строк', () => {
    const lines = ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.']
    expect(parseExamples(lines.join('\n'))).toHaveLength(5)
  })

  it('проверяет ключ и имя модели', () => {
    expect(cleanApiKey('  abc  ')).toBe('abc')
    expect(cleanApiKey('')).toBe('')
    expect(() => cleanApiKey('not a key')).toThrow('That does not look like an API key.')
    expect(modelId(' gemini-3.8-flash ')).toBe('gemini-3.8-flash')
    expect(() => modelId('gemini flash')).toThrow('Enter a model name')
  })

  it('собирает текст ответа модели', () => {
    expect(
      textFromGemini({
        candidates: [{ content: { parts: [{ text: 'She ate an apple.' }, { text: 'The apple is red.' }] } }],
      }),
    ).toBe('She ate an apple.\nThe apple is red.')
    expect(textFromGemini({})).toBe('')
  })
})
