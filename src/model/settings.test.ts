import { describe, expect, it } from 'vitest'
import { DEFAULT_FREE_MODEL } from '../ai/models.ts'
import { DEFAULT_EXAMPLE_PROMPT, DEFAULT_PICTURE_PROMPT, normalizeSettings } from './types.ts'

describe('настройки', () => {
  it('дополняет старую запись лимитом новых карточек', () => {
    expect(normalizeSettings({ newPerDay: 12 })).toEqual({
      id: 'app',
      newPerDay: 12,
      examplePrompt: DEFAULT_EXAMPLE_PROMPT,
      geminiKey: '',
      groqKey: '',
      openRouterKey: '',
      aiMode: 'one',
      aiModels: [{ provider: 'gemini', id: DEFAULT_FREE_MODEL }],
      imageSource: 'wikimedia',
      unsplashKey: '',
      pictureMaxTokens: 8192,
      picturePrompt: DEFAULT_PICTURE_PROMPT,
    })
  })

  it('подставляет лимит, если числа нет', () => {
    expect(normalizeSettings(null)).toMatchObject({
      newPerDay: 20,
      aiModels: [{ provider: 'gemini', id: DEFAULT_FREE_MODEL }],
    })
  })

  it('переносит старый ключ Gemini и выбранную модель', () => {
    expect(
      normalizeSettings({
        newPerDay: 8,
        aiApiKey: 'abc',
        aiModel: 'gemini-3.8-flash',
        examplePrompt: 'Say {{word}}',
      }),
    ).toEqual({
      id: 'app',
      newPerDay: 8,
      examplePrompt: 'Say {{word}}',
      geminiKey: 'abc',
      groqKey: '',
      openRouterKey: '',
      aiMode: 'one',
      aiModels: [{ provider: 'gemini', id: 'gemini-3.8-flash' }],
      imageSource: 'wikimedia',
      unsplashKey: '',
      pictureMaxTokens: 8192,
      picturePrompt: DEFAULT_PICTURE_PROMPT,
    })
  })

  it('сохраняет вписанную модель и порядок списка', () => {
    expect(
      normalizeSettings({
        aiMode: 'all',
        aiModels: [
          { provider: 'groq', id: 'my-model' },
          'openrouter/free',
          { provider: 'gemini', id: 'gemini-3.8-flash' },
        ],
      }).aiModels,
    ).toEqual([
      { provider: 'groq', id: 'my-model' },
      { provider: 'openrouter', id: 'openrouter/free' },
      { provider: 'gemini', id: 'gemini-3.8-flash' },
    ])
  })

  it('запоминает длину ответа для картинки', () => {
    expect(normalizeSettings({ pictureMaxTokens: 16000 }).pictureMaxTokens).toBe(16000)
    expect(normalizeSettings({ pictureMaxTokens: 10 }).pictureMaxTokens).toBe(512)
    expect(normalizeSettings({ pictureMaxTokens: 999999 }).pictureMaxTokens).toBe(32768)
    expect(normalizeSettings({ picturePrompt: 'List every phrase.' }).picturePrompt).toBe('List every phrase.')
  })

  it('запоминает источник картинки и ключ Unsplash', () => {
    expect(normalizeSettings({ imageSource: 'pollinations', unsplashKey: 'access' })).toMatchObject({
      imageSource: 'pollinations',
      unsplashKey: 'access',
    })
  })
})
