import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { generateExamples } from '../ai/generate.ts'
import { hasUsableModel } from '../ai/models.ts'
import { createCard, deleteCard, renameDeck, setCardStatus, updateCard, type CardImageUpdate } from '../data/library.ts'
import { suggestPrefix } from '../dict/complete.ts'
import { lookupSenses } from '../dict/lookup.ts'
import { examplesForChoice, lookupTerm, type DictionarySense } from '../dict/senses.ts'
import { suggestWords } from '../dict/suggest.ts'
import { errorMessage, useSnapshot } from '../data/useSnapshot.ts'
import { cleanExamples, hasSameWord } from '../model/text.ts'
import { compareByCreated } from '../model/tree.ts'
import type { Card, MediaRecord, Settings } from '../model/types.ts'
import { PictureField } from './PictureField.tsx'
import { CardPhoto } from '../pictures/preview.tsx'
import { ListenButton } from '../speech/ListenButton.tsx'

export function DeckView() {
  const { deckId = '' } = useParams()
  const { data, error, setError, reload } = useSnapshot()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')

  async function run(action: () => Promise<void>) {
    try {
      await action()
      setError(null)
      await reload()
      return true
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save the card'))
      return false
    }
  }

  if (!data) return <p className="status">{error ?? 'Opening the deck…'}</p>

  const deck = data.decks.find((item) => item.id === deckId)
  if (!deck) {
    return (
      <section className="empty">
        <h1>Deck not found</h1>
        <Link to="/">Back to the library</Link>
      </section>
    )
  }

  const cards = data.cards.filter((card) => card.deckId === deck.id).sort(compareByCreated)
  const deckName = deck.name

  async function saveName() {
    const next = nameDraft.trim()
    if (!next || next === deckName) {
      setRenaming(false)
      return
    }
    const saved = await run(() => renameDeck(deckId, next))
    if (saved) setRenaming(false)
  }

  return (
    <div className="stack">
      <Link className="back" to="/">
        Library
      </Link>
      <div className="page-head">
        {renaming ? (
          <form
            className="title-edit"
            onSubmit={(event) => {
              event.preventDefault()
              void saveName()
            }}
          >
            <label>
              Deck name
              <input
                name="name"
                value={nameDraft}
                autoFocus
                onChange={(event) => setNameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setRenaming(false)
                }}
              />
            </label>
            <div className="row-actions">
              <button type="submit" className="btn btn-primary" disabled={!nameDraft.trim()}>
                Save
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setRenaming(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="title-row">
            <h1>{deck.name}</h1>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setNameDraft(deck.name)
                setRenaming(true)
              }}
            >
              Edit
            </button>
          </div>
        )}
        <Link className="btn btn-primary" to={`/study/deck/${deck.id}`}>
          Study
        </Link>
      </div>
      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}

      <CardForm
        cards={cards}
        ai={data.settings}
        submitLabel="Add card"
        onSubmit={(front, back, examples, image) => run(() => createCard(deck.id, front, back, examples, image))}
      />

      {cards.length === 0 ? (
        <p className="status">This deck has no cards yet.</p>
      ) : (
        <ul className="card-list">
          {cards.map((card) => (
            <li key={card.id}>
              {editingId === card.id ? (
                <CardForm
                  cards={cards}
                  ai={data.settings}
                  exceptId={card.id}
                  initialFront={card.front}
                  initialBack={card.back}
                  initialExamples={card.examples}
                  initialImage={card.image}
                  initialCredit={card.imageCredit ?? ''}
                  media={data.media}
                  deckId={deck.id}
                  submitLabel="Save"
                  autoFocus
                  onCancel={() => setEditingId(null)}
                  onSubmit={async (front, back, examples, image) => {
                    const saved = await run(() => updateCard(card.id, front, back, examples, image))
                    if (saved) setEditingId(null)
                    return saved
                  }}
                />
              ) : (
                <div className="card-row">
                  <div>
                    <CardPhoto bytes={bytesFor(data.media, deck.id, card.image)} alt={card.front} className="card-photo" />
                    <div className="word-line">
                      <p className="card-front">{card.front}</p>
                      <ListenButton text={card.front} />
                    </div>
                    <p className="card-back">{card.back}</p>
                    {card.examples.length > 0 ? (
                      <ul className="card-examples">
                        {card.examples.map((example) => (
                          <li key={example}>
                            <span className="example-line">
                              <span>{example}</span>
                              <ListenButton text={example} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {card.imageCredit ? <p className="hint">{card.imageCredit}</p> : null}
                    {card.status === 'inbox' ? <span className="badge">Draft</span> : null}
                  </div>
                  <div className="row-actions">
                    {card.status === 'inbox' ? (
                      <button type="button" className="btn" onClick={() => void run(() => setCardStatus(card.id, 'active'))}>
                        Study this
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-quiet" onClick={() => setEditingId(card.id)}>
                      Edit
                    </button>
                    {pendingDelete === card.id ? (
                      <>
                        <button type="button" className="btn btn-danger" onClick={() => void run(() => deleteCard(card.id))}>
                          Delete
                        </button>
                        <button type="button" className="btn btn-quiet" onClick={() => setPendingDelete(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-quiet" onClick={() => setPendingDelete(card.id)}>
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function bytesFor(media: MediaRecord[], deckId: string, image: string | null): Uint8Array | null {
  if (!image) return null
  return media.find((item) => item.deckId === deckId && item.relativePath === image)?.bytes ?? null
}

function CardForm({
  cards,
  ai,
  exceptId,
  initialFront = '',
  initialBack = '',
  initialExamples = [],
  initialImage = null,
  initialCredit = '',
  media = [],
  deckId = '',
  submitLabel,
  autoFocus = false,
  onSubmit,
  onCancel,
}: {
  cards: Card[]
  ai: Pick<Settings, 'geminiKey' | 'groqKey' | 'openRouterKey' | 'aiMode' | 'aiModels' | 'examplePrompt' | 'imageSource' | 'unsplashKey'>
  exceptId?: string
  initialFront?: string
  initialBack?: string
  initialExamples?: string[]
  initialImage?: string | null
  initialCredit?: string
  media?: MediaRecord[]
  deckId?: string
  submitLabel: string
  autoFocus?: boolean
  onSubmit: (front: string, back: string, examples: string[], image: CardImageUpdate) => boolean | Promise<boolean>
  onCancel?: () => void
}) {
  const [front, setFront] = useState(initialFront)
  const [back, setBack] = useState(initialBack)
  const [examples, setExamples] = useState(initialExamples)
  const [articleExamples, setArticleExamples] = useState<string[]>([])
  const [senses, setSenses] = useState<DictionarySense[]>([])
  const [lookupState, setLookupState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle')
  const [menuOpen, setMenuOpen] = useState(false)
  const [spellings, setSpellings] = useState<string[]>([])
  const [spellState, setSpellState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle')
  const [spellOpen, setSpellOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [attempt, setAttempt] = useState<string | null>(null)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [pictureSource, setPictureSource] = useState(ai.imageSource)
  const [imageUpdate, setImageUpdate] = useState<CardImageUpdate>({ action: 'keep' })
  const [pictureEpoch, setPictureEpoch] = useState(0)
  const location = useLocation()
  const requestId = useRef(0)
  const timer = useRef<number | null>(null)
  const lookupAbort = useRef<AbortController | null>(null)
  const spellRequest = useRef(0)
  const spellTimer = useRef<number | null>(null)
  const spellAbort = useRef<AbortController | null>(null)
  const generateAbort = useRef<AbortController | null>(null)
  const wordFocused = useRef(false)
  const listId = useId()
  const spellListId = useId()
  const duplicate = hasSameWord(cards, front, exceptId)
  const ready = front.trim().length > 0 && back.trim().length > 0

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      if (spellTimer.current !== null) window.clearTimeout(spellTimer.current)
      lookupAbort.current?.abort()
      spellAbort.current?.abort()
      generateAbort.current?.abort()
    }
  }, [])

  function scheduleSenses(value: string) {
    if (timer.current !== null) window.clearTimeout(timer.current)
    lookupAbort.current?.abort()
    const term = lookupTerm(value)
    const request = ++requestId.current
    if (!term) {
      setSenses([])
      setArticleExamples([])
      setLookupState('idle')
      return
    }
    setLookupState('loading')
    timer.current = window.setTimeout(() => {
      const controller = new AbortController()
      lookupAbort.current = controller
      lookupSenses(term, controller.signal)
        .then((article) => {
          if (request !== requestId.current) return
          setSenses(article.senses)
          setArticleExamples(article.examples)
          setLookupState(article.senses.length > 0 ? 'ready' : 'empty')
        })
        .catch((caught: unknown) => {
          if (caught instanceof DOMException && caught.name === 'AbortError') return
          if (request !== requestId.current) return
          setSenses([])
          setArticleExamples([])
          setLookupState('error')
        })
    }, 350)
  }

  function scheduleSpell(value: string) {
    if (spellTimer.current !== null) window.clearTimeout(spellTimer.current)
    spellAbort.current?.abort()
    const prefix = suggestPrefix(value)
    const request = ++spellRequest.current
    if (!prefix) {
      setSpellings([])
      setSpellState('idle')
      return
    }
    setSpellings([])
    setSpellState('loading')
    spellTimer.current = window.setTimeout(() => {
      const controller = new AbortController()
      spellAbort.current = controller
      suggestWords(prefix, controller.signal)
        .then((words) => {
          if (request !== spellRequest.current) return
          setSpellings(words)
          setSpellState(words.length > 0 ? 'ready' : 'empty')
        })
        .catch((caught: unknown) => {
          if (caught instanceof DOMException && caught.name === 'AbortError') return
          if (request !== spellRequest.current) return
          setSpellings([])
          setSpellState('error')
        })
    }, 150)
  }

  function changeFront(value: string, keepSpellClosed = false) {
    setFront(value)
    setGenerateError(null)
    if (!keepSpellClosed) setSpellOpen(true)
    scheduleSenses(value)
    scheduleSpell(value)
  }

  function generate() {
    if (!front.trim() || generating) return
    setSpellOpen(false)
    if (!hasUsableModel(ai)) {
      setGenerateError('settings')
      return
    }
    generateAbort.current?.abort()
    const controller = new AbortController()
    generateAbort.current = controller
    setGenerating(true)
    setAttempt(null)
    setGenerateError(null)
    generateExamples(ai, front, back, controller.signal, setAttempt)
      .then((next) => {
        if (generateAbort.current !== controller) return
        setExamples(next)
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return
        if (generateAbort.current !== controller) return
        setGenerateError(errorMessage(caught, 'Could not write examples'))
      })
      .finally(() => {
        if (generateAbort.current === controller) setGenerating(false)
      })
  }

  return (
    <form
      className="panel card-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!ready) return
        void Promise.resolve(onSubmit(front, back, cleanExamples(examples), imageUpdate)).then((saved) => {
          if (saved && !onCancel) {
            changeFront('')
            setBack('')
            setExamples([])
            setImageUpdate({ action: 'keep' })
            setPictureSource(ai.imageSource)
            setPictureEpoch((value) => value + 1)
          }
        })
      }}
    >
      <div
        className="suggest-anchor"
        onMouseEnter={() => setSpellOpen(true)}
        onMouseLeave={() => {
          if (!wordFocused.current) setSpellOpen(false)
        }}
      >
        <label>
          Word
          <input
            value={front}
            onChange={(event) => changeFront(event.target.value)}
            onFocus={() => {
              wordFocused.current = true
              setSpellOpen(true)
            }}
            onBlur={() => {
              wordFocused.current = false
              setSpellOpen(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSpellOpen(false)
            }}
            placeholder="apple"
            spellCheck={false}
            autoComplete="off"
            autoFocus={autoFocus}
            aria-expanded={spellOpen && spellState !== 'idle'}
            aria-controls={spellListId}
            aria-autocomplete="list"
          />
        </label>
        {spellOpen && spellState !== 'idle' ? (
          <div className="suggest" id={spellListId} role="listbox" aria-label="Similar words">
            {spellState === 'loading' ? <p>Looking up words…</p> : null}
            {spellState === 'empty' ? <p>No similar words.</p> : null}
            {spellState === 'error' ? <p>Suggestions are unavailable right now.</p> : null}
            {spellState === 'ready'
              ? spellings.map((word) => (
                  <button
                    key={word}
                    type="button"
                    role="option"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      changeFront(word, true)
                      setSpellOpen(false)
                    }}
                  >
                    {word}
                  </button>
                ))
              : null}
          </div>
        ) : null}
      </div>
      <div
        className="suggest-anchor"
        onMouseEnter={() => setMenuOpen(true)}
        onMouseLeave={() => setMenuOpen(false)}
      >
        <label>
          Meaning
          <input
            value={back}
            onChange={(event) => setBack(event.target.value)}
            onFocus={() => setMenuOpen(true)}
            placeholder="a round fruit"
            autoComplete="off"
            aria-expanded={menuOpen && lookupState !== 'idle'}
            aria-controls={listId}
          />
        </label>
        {menuOpen && lookupState !== 'idle' ? (
          <div className="suggest" id={listId} role="listbox" aria-label="English meanings">
            {lookupState === 'loading' ? <p>Looking up meanings…</p> : null}
            {lookupState === 'empty' ? <p>That word is not in the dictionary.</p> : null}
            {lookupState === 'error' ? <p>The dictionary is unavailable right now.</p> : null}
            {lookupState === 'ready'
              ? senses.map((sense, index) => (
                  <button
                    key={`${sense.partOfSpeech}-${index}`}
                    type="button"
                    role="option"
                    onMouseDown={(event) => {
                      event.preventDefault()
                      setBack(sense.definition)
                      setExamples(examplesForChoice(sense, articleExamples))
                      setMenuOpen(false)
                    }}
                  >
                    {sense.partOfSpeech ? <span>{sense.partOfSpeech}</span> : null}
                    {sense.definition}
                  </button>
                ))
              : null}
          </div>
        ) : null}
      </div>
      <PictureField
        key={pictureEpoch}
        word={front}
        meaning={back}
        source={pictureSource}
        unsplashKey={ai.unsplashKey}
        initialBytes={bytesFor(media, deckId, initialImage)}
        initialCredit={initialCredit}
        onSource={setPictureSource}
        onChange={setImageUpdate}
      />
      <div className="examples-editor">
        <p className="field-label">Examples</p>
        {examples.map((example, index) => (
          <div className="example-row" key={index}>
            <input
              value={example}
              aria-label={`Example ${index + 1}`}
              onChange={(event) => {
                const next = examples.slice()
                next[index] = event.target.value
                setExamples(next)
              }}
            />
            <ListenButton text={example} />
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setExamples(examples.filter((_, item) => item !== index))}
            >
              Remove
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-quiet" onClick={() => setExamples([...examples, ''])}>
          Add example
        </button>
      </div>
      {duplicate ? (
        <p className="warning" role="status">
          This word is already in the deck. You can still save another card.
        </p>
      ) : null}
      {generateError === 'settings' ? (
        <p className="warning" role="alert">
          Add an API key in <Link to="/settings" state={{ from: location.pathname }}>Settings</Link>.
        </p>
      ) : null}
      {generateError && generateError !== 'settings' ? (
        <p className="warning" role="alert">
          {generateError}
        </p>
      ) : null}
      <div className="row-actions">
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          {submitLabel}
        </button>
          <button type="button" className="btn" onClick={generate} disabled={!front.trim() || generating}>
            {generating ? `Trying ${attempt ?? 'a model'}…` : 'Generate examples'}
          </button>
        {onCancel ? (
          <button type="button" className="btn btn-quiet" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  )
}
