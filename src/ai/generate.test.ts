import { afterEach, describe, expect, it, vi } from 'vitest'
import { FREE_MODELS, type ModelChoice } from './models.ts'
import { generateExamples } from './generate.ts'
import { defaultSettings } from '../model/types.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('очередь бесплатных моделей', () => {
  it('после занятой модели пробует следующую', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url)
      if (urls.length === 1) return jsonResponse({}, 429)
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: 'She ate an apple.' }] } }],
      })
    })

    const examples = await generateExamples(settings(['gemini-3.8-flash', 'gemini-3.5-flash-lite'], 'gemini-key'), 'apple', 'a fruit')
    expect(examples).toEqual(['She ate an apple.'])
    expect(urls.map(modelIn)).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite'])
  })

  it('после отклонённого ключа пропускает остальные модели этого сервиса', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url)
      if (url.includes('googleapis')) return jsonResponse({}, 401)
      return jsonResponse({ choices: [{ message: { content: 'He left the gate open.' } }] })
    })

    const examples = await generateExamples(
      settings(['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'openai/gpt-oss-20b'], 'gemini-key', 'groq-key'),
      'gate',
      'an opening',
    )
    expect(examples).toEqual(['He left the gate open.'])
    expect(urls).toHaveLength(2)
    expect(urls[1]).toContain('groq.com')
  })

  it('без ключа не вызывает модель', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateExamples(settings(['gemini-3.5-flash-lite']), 'apple', '')).rejects.toThrow(
      'Add an API key in Settings.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

function settings(ids: string[], geminiKey = '', groqKey = '', openRouterKey = '') {
  const aiModels: ModelChoice[] = ids.map((id) => {
    const model = FREE_MODELS.find((item) => item.id === id)
    return { provider: model?.provider ?? 'gemini', id }
  })
  return {
    ...defaultSettings(),
    aiMode: 'all' as const,
    aiModels,
    geminiKey,
    groqKey,
    openRouterKey,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function modelIn(url: string): string {
  const id = url.split('/models/')[1]?.split(':')[0] ?? ''
  return decodeURIComponent(id)
}
