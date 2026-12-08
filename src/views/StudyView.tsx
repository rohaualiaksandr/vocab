import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { answerCard, openStudySession, type StudyScope } from '../data/library.ts'
import { errorMessage, useSnapshot } from '../data/useSnapshot.ts'
import type { Card, MediaRecord } from '../model/types.ts'
import { CardPhoto } from '../pictures/preview.tsx'
import { ListenButton } from '../speech/ListenButton.tsx'
import type { StudyOrder, StudySet } from '../srs/schedule.ts'

function emptyStudy(set: StudySet, activeCount: number): { title: string; body: string } {
  if (activeCount === 0) {
    return { title: 'No cards here yet', body: 'Add a word and a meaning, then come back to study.' }
  }
  if (set === 'learned') {
    return {
      title: 'No learned cards yet',
      body: 'Press Know on a word. It can be studied here again before its next day.',
    }
  }
  if (set === 'due') {
    return { title: 'Done for today', body: 'Switch to Learned or All cards to study the other words now.' }
  }
  return { title: 'No cards here yet', body: 'Add a word and a meaning, then come back to study.' }
}

function bytesFor(media: MediaRecord[], card: Card): Uint8Array | null {
  if (!card.image) return null
  return media.find((item) => item.deckId === card.deckId && item.relativePath === card.image)?.bytes ?? null
}

export function StudyView({ kind }: { kind: StudyScope['type'] }) {
  const params = useParams()
  const scopeId = kind === 'deck' ? params.deckId : params.folderId
  const { data, error, setError } = useSnapshot()
  const [queue, setQueue] = useState<Card[] | null>(null)
  const [activeCount, setActiveCount] = useState(0)
  const [failed, setFailed] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [studySet, setStudySet] = useState<StudySet>('due')
  const [studyOrder, setStudyOrder] = useState<StudyOrder>('scheduled')

  useEffect(() => {
    if (!scopeId) return
    let live = true
    setQueue(null)
    setRevealed(false)
    setFailed(false)
    openStudySession({ type: kind, id: scopeId }, { set: studySet, order: studyOrder })
      .then((session) => {
        if (!live) return
        setQueue(session.cards)
        setActiveCount(session.activeCount)
      })
      .catch((caught: unknown) => {
        if (!live) return
        setFailed(true)
        setQueue([])
        setError(errorMessage(caught, 'Could not open the study session'))
      })
    return () => {
      live = false
    }
  }, [kind, scopeId, setError, studySet, studyOrder])

  const title =
    kind === 'deck'
      ? data?.decks.find((deck) => deck.id === scopeId)?.name
      : data?.folders.find((folder) => folder.id === scopeId)?.name
  const current = queue?.[0]

  function skip() {
    if (busy || !queue || queue.length < 2) return
    const [head, ...rest] = queue
    setRevealed(false)
    setQueue([...rest, head])
  }

  async function answer(know: boolean) {
    if (!current || !queue || busy) return
    setBusy(true)
    const [head, ...rest] = queue
    try {
      await answerCard(current.id, know)
      setRevealed(false)
      setQueue(know ? rest : [...rest, head])
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save the answer'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack study">
      <Link className="back" to={kind === 'deck' ? `/deck/${scopeId}` : '/'}>
        {kind === 'deck' ? 'Back to deck' : 'Library'}
      </Link>
      <div className="page-head">
        <h1>{title ?? 'Study'}</h1>
        {queue && !failed ? (
          <p className="meta" aria-live="polite">
            {queue.length} left
          </p>
        ) : null}
      </div>
      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}

      <div className="study-options">
        <fieldset className="choices">
          <legend>Cards</legend>
          <label>
            <input
              type="radio"
              name="study-set"
              checked={studySet === 'due'}
              onChange={() => setStudySet('due')}
            />
            Due today
          </label>
          <label>
            <input
              type="radio"
              name="study-set"
              checked={studySet === 'learned'}
              onChange={() => setStudySet('learned')}
            />
            Learned
          </label>
          <label>
            <input
              type="radio"
              name="study-set"
              checked={studySet === 'all'}
              onChange={() => setStudySet('all')}
            />
            All cards
          </label>
        </fieldset>
        <fieldset className="choices">
          <legend>Order</legend>
          <label>
            <input
              type="radio"
              name="study-order"
              checked={studyOrder === 'scheduled'}
              onChange={() => setStudyOrder('scheduled')}
            />
            In order
          </label>
          <label>
            <input
              type="radio"
              name="study-order"
              checked={studyOrder === 'random'}
              onChange={() => setStudyOrder('random')}
            />
            Random
          </label>
        </fieldset>
        <p className="hint">Learned and All cards include words before their next day. Know and Don't know still update the schedule.</p>
      </div>

      {queue === null ? <p className="status">Gathering cards…</p> : null}

      {queue && !current && !failed ? (
        <section className="empty">
          <h2>{emptyStudy(studySet, activeCount).title}</h2>
          <p>{emptyStudy(studySet, activeCount).body}</p>
        </section>
      ) : null}

      {current ? (
        <section className="face">
          <CardPhoto bytes={bytesFor(data?.media ?? [], current)} alt="" className="study-photo" />
          <p className="eyebrow">Word</p>
          <div className="word-line">
            <p className="word">{current.front}</p>
            <ListenButton text={current.front} />
          </div>
          {revealed ? (
            <>
              <p className="eyebrow">Meaning</p>
              <p className="translation">{current.back}</p>
              {current.examples.length > 0 ? (
                <>
                  <p className="eyebrow">Examples</p>
                  <ul className="study-examples">
                    {current.examples.map((example) => (
                      <li key={example}>
                        <span className="example-line">
                          <span>{example}</span>
                          <ListenButton text={example} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {current.imageCredit ? <p className="hint">{current.imageCredit}</p> : null}
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setRevealed(true)}>
              Show meaning
            </button>
          )}
        </section>
      ) : null}

      {current && revealed ? (
        <div className="study-actions">
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void answer(false)}>
            Don't know
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void answer(true)}>
            Know
          </button>
        </div>
      ) : null}

      {current ? (
        <div className="study-skip">
          <button type="button" className="btn btn-quiet" disabled={busy || queue.length < 2} onClick={skip}>
            Skip
          </button>
        </div>
      ) : null}
    </div>
  )
}
