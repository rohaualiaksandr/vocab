import { cleanExamples } from '../model/text.ts'
import { DEFAULT_EXAMPLE_PROMPT } from '../model/types.ts'

export const EXAMPLE_LIMIT = 5

const OUTPUT_RULE =
  'Reply with example sentences only, one per line, with no numbering or extra commentary.'

export function cleanApiKey(value: string): string {
  const key = value.trim()
  if (!key) return ''
  if (key.length > 200 || /\s/.test(key)) throw new Error('That does not look like an API key.')
  return key
}

export function modelId(value: string): string {
  const id = value.trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(id)) throw new Error('Enter a model name')
  return id
}

export function buildExampleRequest(template: string, word: string, meaning: string): string {
  const source = template.trim() || DEFAULT_EXAMPLE_PROMPT
  const sense = meaning.trim() || 'the usual meaning'
  const filled = source.replaceAll('{{word}}', word.trim()).replaceAll('{{meaning}}', sense)
  const lines = [filled]
  if (!source.includes('{{word}}')) lines.push(`Word: ${word.trim()}`)
  if (!source.includes('{{meaning}}')) lines.push(`Meaning: ${sense}`)
  lines.push(OUTPUT_RULE)
  return lines.join('\n\n')
}

export function parseExamples(text: string, limit = EXAMPLE_LIMIT): string[] {
  const stripped = text.replace(/```(?:json)?/gi, '').trim()
  const fromJson = examplesFromJson(stripped)
  const raw = fromJson ?? linesOf(stripped)
  return cleanExamples(raw.map(stripDecorations).filter(isSentence)).slice(0, limit)
}

function examplesFromJson(text: string): string[] | null {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end <= start) return null
  const slice = text.slice(start, end + 1)
  if (text.trim().length - slice.length > 40) return null
  try {
    const parsed = JSON.parse(slice) as unknown
    if (!Array.isArray(parsed)) return null
    const lines = parsed.filter((item): item is string => typeof item === 'string')
    return lines.length > 0 ? lines : null
  } catch {
    return null
  }
}

function linesOf(text: string): string[] {
  const pieces = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (pieces.length !== 1) return pieces
  const sentences = pieces[0]?.split(/(?<=[.!?])\s+(?=[A-Z"“])/) ?? []
  return sentences.length > 1 ? sentences : pieces
}

function stripDecorations(line: string): string {
  return line
    .trim()
    .replace(/^\s*(?:[-*•]+|\d+[.)])\s+/, '')
    .replace(/^["“”']+|["“”']+$/g, '')
    .replace(/^\*+|\*+$/g, '')
    .trim()
}

function isSentence(line: string): boolean {
  if (line.length < 2) return false
  return !/^(examples?|sentences?)\s*:?$/i.test(line)
}
