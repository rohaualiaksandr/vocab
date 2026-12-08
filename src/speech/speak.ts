export function pickEnglishVoice<T extends { lang: string }>(voices: readonly T[]): T | undefined {
  const english = voices.filter((voice) => voice.lang.toLowerCase().startsWith('en'))
  return english.find((voice) => voice.lang.toLowerCase().startsWith('en-us')) ?? english[0]
}

export function speakWord(text: string): void {
  const word = text.trim()
  if (!word || typeof window === 'undefined' || !window.speechSynthesis) return
  const say = () => {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(word)
    utterance.lang = 'en-US'
    utterance.rate = 0.92
    const voice = pickEnglishVoice(window.speechSynthesis.getVoices())
    if (voice) utterance.voice = voice
    window.speechSynthesis.speak(utterance)
  }
  if (window.speechSynthesis.getVoices().length > 0) {
    say()
    return
  }
  window.speechSynthesis.addEventListener('voiceschanged', say, { once: true })
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}
