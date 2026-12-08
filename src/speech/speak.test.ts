import { describe, expect, it } from 'vitest'
import { pickEnglishVoice } from './speak.ts'

describe('английский голос', () => {
  it('предпочитает американское произношение', () => {
    const voices = [{ lang: 'ru-RU' }, { lang: 'en-GB' }, { lang: 'en-US' }]
    expect(pickEnglishVoice(voices)?.lang).toBe('en-US')
  })

  it('берёт любой английский голос, если американского нет', () => {
    expect(pickEnglishVoice([{ lang: 'fr-FR' }, { lang: 'en-GB' }])?.lang).toBe('en-GB')
    expect(pickEnglishVoice([{ lang: 'ru-RU' }])).toBeUndefined()
  })
})
