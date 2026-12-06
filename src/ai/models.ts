import type { Settings } from '../model/types.ts'

export type AiProvider = 'gemini' | 'groq' | 'openrouter'

export interface ModelChoice {
  provider: AiProvider
  id: string
}

export interface FreeModel extends ModelChoice {
  label: string
}

export interface ProviderInfo {
  id: AiProvider
  title: string
  keyLabel: string
  placeholder: string
  href: string
  linkLabel: string
  hint: string
}

export const DEFAULT_FREE_MODEL = 'gemini-3.5-flash-lite'

export const FREE_MODELS: readonly FreeModel[] = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', provider: 'gemini' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', provider: 'gemini' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', provider: 'gemini' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', provider: 'gemini' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', provider: 'gemini' },
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', provider: 'groq' },
  { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', provider: 'groq' },
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', provider: 'groq' },
  { id: 'openrouter/free', label: 'Free model router', provider: 'openrouter' },
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', label: 'Nemotron 3 Nano Omni', provider: 'openrouter' },
  { id: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super', provider: 'openrouter' },
  { id: 'recursive/flint-v1.1:free', label: 'Flint 1.1', provider: 'openrouter' },
  { id: 'baidu/ernie-5.5-flash-preview:free', label: 'ERNIE 5.5 Flash', provider: 'openrouter' },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra', provider: 'openrouter' },
  { id: '~recursive/flint-latest:free', label: 'Flint Latest', provider: 'openrouter' },
  { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning', provider: 'openrouter' },
  { id: 'liquid/lfm-3-1.7b:free', label: 'LFM 3 1.7B', provider: 'openrouter' },
  { id: 'stealth/tinsel-alpha', label: 'Tinsel Alpha', provider: 'openrouter' },
  { id: 'particle-ai/particle-1:free', label: 'Particle-1', provider: 'openrouter' },
  { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B', provider: 'openrouter' },
  { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B', provider: 'openrouter' },
  { id: 'scaledown/toolcall:free', label: 'Toolcall', provider: 'openrouter' },
]

export const PROVIDERS: readonly ProviderInfo[] = [
  {
    id: 'gemini',
    title: 'Google Gemini',
    keyLabel: 'Gemini API key',
    placeholder: 'AIza…',
    href: 'https://aistudio.google.com/apikey',
    linkLabel: 'Google AI Studio',
    hint: 'One key covers every Gemini model. The key stays in this browser.',
  },
  {
    id: 'groq',
    title: 'Groq',
    keyLabel: 'Groq API key',
    placeholder: 'gsk_…',
    href: 'https://console.groq.com/keys',
    linkLabel: 'Groq console',
    hint: 'One key covers every Groq model. The key stays in this browser.',
  },
  {
    id: 'openrouter',
    title: 'OpenRouter',
    keyLabel: 'OpenRouter API key',
    placeholder: 'sk-or-…',
    href: 'https://openrouter.ai/keys',
    linkLabel: 'OpenRouter',
    hint: 'One key covers every OpenRouter model. The key stays in this browser.',
  },
]

const MODEL_BY_ID = new Map(FREE_MODELS.map((model) => [model.id, model]))

export function modelsFor(provider: AiProvider): FreeModel[] {
  return FREE_MODELS.filter((model) => model.provider === provider)
}

export function choiceLabel(choice: ModelChoice): string {
  return MODEL_BY_ID.get(choice.id)?.label ?? choice.id
}

export function cleanModelId(value: string): string {
  const id = value.trim()
  if (!/^[A-Za-z0-9~][A-Za-z0-9._~:/+-]{0,120}$/.test(id)) throw new Error('Enter a model name')
  return id
}

export function parseChoice(provider: AiProvider, id: string): ModelChoice {
  const cleaned = cleanModelId(id)
  const known = MODEL_BY_ID.get(cleaned)
  if (known) return { provider: known.provider, id: known.id }
  if (provider !== 'gemini' && provider !== 'groq' && provider !== 'openrouter') throw new Error('Enter a model name')
  return { provider, id: cleaned }
}

export function readModelChoices(value: unknown, legacyModel = ''): ModelChoice[] {
  const parsed = choicesFrom(value)
  if (parsed.length > 0) return parsed
  const legacy = MODEL_BY_ID.get(legacyModel.trim())
  if (legacy) return [{ provider: legacy.provider, id: legacy.id }]
  return [{ provider: 'gemini', id: DEFAULT_FREE_MODEL }]
}

export function planAttempts(settings: Pick<Settings, 'aiMode' | 'aiModels'>): ModelChoice[] {
  return settings.aiMode === 'one' ? settings.aiModels.slice(0, 1) : settings.aiModels
}

export function seesImages(choice: ModelChoice): boolean {
  if (choice.provider === 'gemini') return true
  if (choice.provider === 'groq') return choice.id === 'qwen/qwen3.8-27b'
  const id = choice.id.toLowerCase()
  return id.includes('-vl') || id.includes('vision')
}

function choicesFrom(value: unknown): ModelChoice[] {
  if (!Array.isArray(value)) return []
  const choices: ModelChoice[] = []
  for (const item of value) {
    const choice = choiceFrom(item)
    if (!choice) continue
    if (choices.some((current) => current.provider === choice.provider && current.id === choice.id)) continue
    choices.push(choice)
  }
  return choices
}

function choiceFrom(item: unknown): ModelChoice | null {
  if (typeof item === 'string') {
    const known = MODEL_BY_ID.get(item.trim())
    return known ? { provider: known.provider, id: known.id } : null
  }
  if (!item || typeof item !== 'object') return null
  const provider = (item as { provider?: unknown }).provider
  const id = (item as { id?: unknown }).id
  if ((provider !== 'gemini' && provider !== 'groq' && provider !== 'openrouter') || typeof id !== 'string') return null
  try {
    return parseChoice(provider, id)
  } catch {
    return null
  }
}

export function keyFor(
  settings: Pick<Settings, 'geminiKey' | 'groqKey' | 'openRouterKey'>,
  provider: AiProvider,
): string {
  if (provider === 'gemini') return settings.geminiKey.trim()
  if (provider === 'groq') return settings.groqKey.trim()
  return settings.openRouterKey.trim()
}

export function hasUsableModel(
  settings: Pick<Settings, 'aiMode' | 'aiModels' | 'geminiKey' | 'groqKey' | 'openRouterKey'>,
): boolean {
  return planAttempts(settings).some((model) => keyFor(settings, model.provider).length > 0)
}
