import { canSpeak, speakWord } from './speak.ts'

export function ListenButton({ text }: { text: string }) {
  return (
    <button type="button" className="btn btn-quiet" disabled={!canSpeak() || !text.trim()} onClick={() => speakWord(text)}>
      Listen
    </button>
  )
}
