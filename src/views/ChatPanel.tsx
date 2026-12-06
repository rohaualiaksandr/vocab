import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { askChat, parseWordCards, wordLimitForTokens, type ChatImage } from '../ai/chat.ts'
import { generateExamples } from '../ai/generate.ts'
import { hasUsableModel } from '../ai/models.ts'
import { savePickedCards } from '../data/library.ts'
import { errorMessage, useSnapshot } from '../data/useSnapshot.ts'
import { hasSameWord, normalizeWord } from '../model/text.ts'
import { compareByCreated, decksInFolder } from '../model/tree.ts'
import type { Card, Folder, Settings } from '../model/types.ts'

interface Draft {
  id: string
  word: string
  meaning: string
  selected: boolean
  examples: string[]
}

interface Attachment extends ChatImage {
  id: string
  name: string
  url: string
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  images: string[]
}

const IMAGE_LIMIT = 4
const IMAGE_BYTES = 4_000_000

export function ChatPanel({ onClose }: { onClose: () => void }) {
  const snapshot = useSnapshot()
  const location = useLocation()
  const titleId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [skipped, setSkipped] = useState<string[]>([])
  const [folderId, setFolderId] = useState('')
  const [deckId, setDeckId] = useState('')
  const [newDeckName, setNewDeckName] = useState('From pictures')
  const [placeReady, setPlaceReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [withExamples, setWithExamples] = useState(false)
  const [exampleBusy, setExampleBusy] = useState(false)
  const [attempt, setAttempt] = useState<string | null>(null)
  const draftsRef = useRef<Draft[]>([])
  const examplesOn = useRef(false)
  const exampleRun = useRef(new AbortController())
  const exampleChain = useRef(Promise.resolve())
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const data = snapshot.data
  const cards = data?.cards ?? []
  const folders = folderOptions(data?.folders ?? [])
  const decks = (
    folderId && data ? decksInFolder(data.folders, data.decks, folderId) : (data?.decks ?? []).filter((deck) => deck.folderId === null)
  ).sort(compareByCreated)
  const chosen = drafts.filter((item) => item.selected && !hasSameWord(cards, item.word))
  draftsRef.current = drafts

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const run = exampleRun.current
    return () => {
      window.removeEventListener('keydown', onKey)
      run.abort()
    }
  }, [onClose])

  useEffect(() => {
    if (placeReady || !data) return
    const match = location.pathname.match(/^\/deck\/([^/]+)$/)
    const deck = match ? data.decks.find((item) => item.id === decodeURIComponent(match[1])) : undefined
    if (deck) {
      setFolderId(deck.folderId ?? '')
      setDeckId(deck.id)
    }
    setPlaceReady(true)
  }, [data, location.pathname, placeReady])

  async function addFiles(list: FileList | null) {
    if (!list) return
    const next = files.slice()
    for (const file of list) {
      if (next.length >= IMAGE_LIMIT) break
      if (!file.type.startsWith('image/') || file.size > IMAGE_BYTES) {
        setError('Use a JPEG, PNG, WebP, or GIF under 4 MB.')
        continue
      }
      const dataBase64 = await fileToBase64(file)
      next.push({ id: crypto.randomUUID(), name: file.name, mimeType: file.type, dataBase64, url: URL.createObjectURL(file) })
    }
    setFiles(next)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function send() {
    const text = draft.trim()
    if (busy || (!text && files.length === 0)) return
    const settings = data?.settings
    if (!settings || !hasUsableModel(settings)) {
      setError('settings')
      return
    }
    const images = files.map(({ mimeType, dataBase64 }) => ({ mimeType, dataBase64 }))
    const userText = text || 'List the English words and short phrases I should study from these pictures.'
    const history = [
      ...messages.map((message) => ({ role: message.role, text: message.text })),
      { role: 'user' as const, text: userText },
    ]
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: 'user', text: userText, images: files.map((file) => file.url) },
    ])
    setDraft('')
    setFiles([])
    setBusy(true)
    setError(null)
    setNotice(null)
    setAttempt(null)
    try {
      const reply = await askChat(settings, history, images, undefined, setAttempt)
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', text: chatNote(reply), images: [] }])
      const limit = images.length > 0 ? wordLimitForTokens(settings.pictureMaxTokens) : 40
      acceptWords(parseWordCards(reply, limit))
    } catch (caught) {
      setError(errorMessage(caught, 'The model did not answer.'))
    } finally {
      setBusy(false)
    }
  }

  function acceptWords(incoming: { word: string; meaning: string }[]) {
    if (incoming.length === 0) return
    const next = draftsRef.current.slice()
    const seen = new Set(next.map((item) => normalizeWord(item.word)))
    const blocked: string[] = []
    const added: Draft[] = []
    for (const card of incoming) {
      const key = normalizeWord(card.word)
      if (seen.has(key)) continue
      seen.add(key)
      if (hasSameWord(cards, card.word)) {
        blocked.push(card.word)
        continue
      }
      const row = { id: crypto.randomUUID(), word: card.word, meaning: card.meaning, selected: true, examples: [] }
      next.push(row)
      added.push(row)
    }
    if (blocked.length > 0) setSkipped((previous) => [...new Set([...previous, ...blocked])])
    draftsRef.current = next
    setDrafts(next)
    if (examplesOn.current && added.length > 0) enqueueExamples(added)
  }

  function toggleExamples(on: boolean) {
    examplesOn.current = on
    setWithExamples(on)
    stopExamples()
    if (!on) {
      setDrafts((current) => current.map((row) => ({ ...row, examples: [] })))
      return
    }
    const settings = data?.settings
    if (!settings || !hasUsableModel(settings)) {
      examplesOn.current = false
      setWithExamples(false)
      setError('settings')
      return
    }
    enqueueExamples(keptRows(draftsRef.current, cards).filter((row) => row.examples.length === 0))
  }

  function enqueueExamples(rows: Draft[]) {
    const settings = data?.settings
    const pending = rows.filter((row) => row.word.trim() && row.meaning.trim() && row.examples.length === 0)
    if (!settings || pending.length === 0) return
    const controller = exampleRun.current
    setExampleBusy(true)
    exampleChain.current = exampleChain.current
      .catch(() => undefined)
      .then(() => writeExamples(settings, pending, controller))
  }

  async function writeExamples(settings: Settings, rows: Draft[], controller: AbortController) {
    try {
      for (const row of rows) {
        if (!examplesOn.current || controller.signal.aborted) return
        const examples = await generateExamples(settings, row.word, row.meaning, controller.signal, setAttempt)
        if (!examplesOn.current || controller.signal.aborted) return
        setDrafts((current) => current.map((item) => (item.id === row.id ? { ...item, examples } : item)))
      }
    } catch (caught) {
      if (!isAbort(caught)) setError(errorMessage(caught, 'The model did not write examples.'))
    } finally {
      if (exampleRun.current === controller) setExampleBusy(false)
    }
  }

  function stopExamples() {
    exampleRun.current.abort()
    exampleRun.current = new AbortController()
    exampleChain.current = Promise.resolve()
    setExampleBusy(false)
  }

  function changeWord(id: string, word: string) {
    setDrafts((current) =>
      current.map((item) => (item.id === id ? { ...item, word, selected: hasSameWord(cards, word) ? false : item.selected } : item)),
    )
  }

  async function save() {
    if (saving || chosen.length === 0) return
    setSaving(true)
    setError(null)
    try {
      const result = await savePickedCards({
        folderId: folderId || null,
        deckId: deckId || null,
        newDeckName,
        cards: chosen.map((item) => ({ word: item.word, meaning: item.meaning, examples: item.examples })),
      })
      const saved = new Set(chosen.map((item) => normalizeWord(item.word)))
      setDrafts((current) => current.filter((item) => !saved.has(normalizeWord(item.word))))
      if (result.skipped.length > 0) setSkipped((previous) => [...new Set([...previous, ...result.skipped])])
      if (result.deckId) setDeckId(result.deckId)
      setNotice(
        result.added === 0
          ? 'Nothing new to save. Those words are already in the library.'
          : result.added === 1
            ? 'Saved 1 card.'
            : `Saved ${result.added} cards.`,
      )
      await snapshot.reload()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save the cards'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="chat-backdrop" onMouseDown={onClose}>
      <section
        className="chat-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="chat-head">
          <div>
            <h2 id={titleId}>Chat</h2>
            <p className="hint">Send a picture or ask for words. You save only the ones you keep.</p>
          </div>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="chat-body">
          <div className="chat-thread">
            {messages.length === 0 ? <p className="status">Add a picture of a page, a sign, or an object.</p> : null}
            {messages.map((message) => (
              <article key={message.id} className={message.role === 'user' ? 'chat-user' : 'chat-assistant'}>
                <p>{message.text}</p>
                {message.images.length > 0 ? (
                  <div className="chat-thumbs">
                    {message.images.map((url) => (
                      <img key={url} src={url} alt="" />
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
            {busy ? <p className="status">Asking {attempt ?? 'a model'}…</p> : null}
          </div>
          <div className="chat-review">
            <label>
              Folder
              <select
                value={folderId}
                onChange={(event) => {
                  setFolderId(event.target.value)
                  setDeckId('')
                }}
              >
                <option value="">No folder</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Deck
              <select value={deckId} onChange={(event) => setDeckId(event.target.value)}>
                <option value="">New deck</option>
                {decks.map((deck) => (
                  <option key={deck.id} value={deck.id}>
                    {deck.name}
                  </option>
                ))}
              </select>
            </label>
            {deckId ? null : (
              <label>
                New deck name
                <input value={newDeckName} onChange={(event) => setNewDeckName(event.target.value)} />
              </label>
            )}
            <label className="chat-option">
              <input type="checkbox" checked={withExamples} onChange={(event) => toggleExamples(event.target.checked)} />
              Generate examples
            </label>
            <p className="hint">Examples are written for the words you keep. Remove a line before saving if you do not want it.</p>
            {exampleBusy ? <p className="status">Writing examples…</p> : null}
            {drafts.length === 0 && skipped.length === 0 ? <p className="hint">Words show up here before anything is saved.</p> : null}
            {drafts.length > 0 ? (
              <ul className="chat-cards">
                {drafts.map((item) => {
                  const duplicate = hasSameWord(cards, item.word)
                  return (
                    <li key={item.id}>
                      <label className="chat-check">
                        <input
                          type="checkbox"
                          checked={item.selected && !duplicate}
                          disabled={duplicate}
                          onChange={(event) =>
                            setDrafts((current) => current.map((row) => (row.id === item.id ? { ...row, selected: event.target.checked } : row)))
                          }
                        />
                        <span className="sr-only">Keep {item.word || 'this word'}</span>
                      </label>
                      <div className="chat-card-fields">
                        <input aria-label="Word" value={item.word} onChange={(event) => changeWord(item.id, event.target.value)} />
                        <input
                          aria-label="Meaning"
                          value={item.meaning}
                          onChange={(event) =>
                            setDrafts((current) => current.map((row) => (row.id === item.id ? { ...row, meaning: event.target.value } : row)))
                          }
                        />
                        {item.examples.map((example, index) => (
                          <div className="chat-example" key={`${item.id}-${index}`}>
                            <input
                              aria-label="Example"
                              value={example}
                              onChange={(event) =>
                                setDrafts((current) =>
                                  current.map((row) =>
                                    row.id === item.id
                                      ? { ...row, examples: row.examples.map((line, lineIndex) => (lineIndex === index ? event.target.value : line)) }
                                      : row,
                                  ),
                                )
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-quiet"
                              onClick={() =>
                                setDrafts((current) =>
                                  current.map((row) =>
                                    row.id === item.id ? { ...row, examples: row.examples.filter((_, lineIndex) => lineIndex !== index) } : row,
                                  ),
                                )
                              }
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                        {duplicate ? <p className="hint">Already in the library.</p> : null}
                      </div>
                      <button type="button" className="btn btn-quiet" onClick={() => setDrafts((current) => current.filter((row) => row.id !== item.id))}>
                        Remove
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            {skipped.length > 0 ? <p className="hint">Skipped, already in the library: {skipped.join(', ')}.</p> : null}
            <button type="button" className="btn btn-primary" disabled={chosen.length === 0 || saving} onClick={() => void save()}>
              {saving ? 'Saving…' : `Save selected (${chosen.length})`}
            </button>
          </div>
        </div>
        <form
          className="chat-compose"
          onSubmit={(event) => {
            event.preventDefault()
            void send()
          }}
        >
          {error === 'settings' ? (
            <p className="warning" role="alert">
              Add an API key in <Link to="/settings" state={{ from: location.pathname }} onClick={onClose}>Settings</Link>.
            </p>
          ) : null}
          {error && error !== 'settings' ? (
            <p className="warning" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="notice" role="status">
              {notice}
            </p>
          ) : null}
          {files.length > 0 ? (
            <div className="chat-thumbs">
              {files.map((file) => (
                <button key={file.id} type="button" onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))}>
                  <img src={file.url} alt={file.name} />
                  <span>Remove</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="chat-compose-row">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              hidden
              onChange={(event) => void addFiles(event.target.files)}
            />
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              Add pictures
            </button>
            <textarea
              value={draft}
              aria-label="Message"
              placeholder="Ask about the picture, or paste a list"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send()
                }
              }}
            />
            <button type="submit" className="btn btn-primary" disabled={busy || (!draft.trim() && files.length === 0)}>
              Send
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function keptRows(rows: readonly Draft[], library: readonly Card[]): Draft[] {
  return rows.filter((row) => row.selected && !hasSameWord(library, row.word))
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === 'AbortError'
}

function chatNote(text: string): string {
  const note = text.replace(/```(?:json)?\s*[\s\S]*?```/gi, '').trim()
  return note || 'Here are the words I found. Keep the ones you want, then save.'
}

function folderOptions(folders: readonly Folder[]): { id: string; label: string }[] {
  const result: { id: string; label: string }[] = []
  const walk = (parentId: string | null, depth: number) => {
    for (const folder of folders.filter((item) => item.parentId === parentId).sort(compareByCreated)) {
      result.push({ id: folder.id, label: `${'· '.repeat(depth)}${folder.name}` })
      walk(folder.id, depth + 1)
    }
  }
  walk(null, 0)
  return result
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the picture'))
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : ''
      const encoded = value.split(',')[1]
      if (!encoded) reject(new Error('Could not read the picture'))
      else resolve(encoded)
    }
    reader.readAsDataURL(file)
  })
}

