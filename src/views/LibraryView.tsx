import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  createDeck,
  createFolder,
  deleteDeck,
  deleteFolder,
  moveDeck,
  renameDeck,
  renameFolder,
  setNewPerDay,
} from '../data/library.ts'
import { errorMessage, useSnapshot } from '../data/useSnapshot.ts'
import { countLabel } from '../model/text.ts'
import { compareByCreated, descendantFolderIds } from '../model/tree.ts'
import type { Card, Deck, Folder, LibraryData, Progress } from '../model/types.ts'
import { buildQueue, introducedToday, todayISO } from '../srs/schedule.ts'

type Composer =
  | { kind: 'folder'; parentId: string | null }
  | { kind: 'deck'; folderId: string | null }
  | { kind: 'rename-folder'; id: string; name: string }
  | { kind: 'rename-deck'; id: string; name: string }
  | { kind: 'delete-folder'; id: string }
  | { kind: 'delete-deck'; id: string }
  | null

export function LibraryView() {
  const { data, error, setError, reload } = useSnapshot()
  const [composer, setComposer] = useState<Composer>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      setError(null)
      setComposer(null)
      await reload()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save'))
    } finally {
      setBusy(false)
    }
  }

  async function saveSetting(value: number) {
    try {
      await setNewPerDay(value)
      setError(null)
      await reload()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not save the setting'))
    }
  }

  if (!data) {
    return <p className="status">{error ?? 'Opening the vocabulary…'}</p>
  }

  const rootFolders = data.folders.filter((folder) => folder.parentId === null).sort(compareByCreated)
  const rootDecks = data.decks.filter((deck) => deck.folderId === null).sort(compareByCreated)
  const empty = data.folders.length === 0 && data.decks.length === 0

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Library</h1>
          <p className="lead">
            Words and meanings stay in this browser. A zip file takes them to another device.
          </p>
        </div>
        <NewPerDayField
          key={data.settings.newPerDay}
          value={data.settings.newPerDay}
          disabled={busy}
          onSave={(value) => void saveSetting(value)}
        />
      </div>

      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}

      <div className="row-actions">
        <button type="button" className="btn btn-primary" onClick={() => setComposer({ kind: 'folder', parentId: null })}>
          New folder
        </button>
        <button type="button" className="btn" onClick={() => setComposer({ kind: 'deck', folderId: null })}>
          New deck
        </button>
      </div>

      {composer ? (
        <ComposerForm
          key={composerKey(composer)}
          composer={composer}
          busy={busy}
          onCancel={() => setComposer(null)}
          onSubmit={(name) => {
            if (composer.kind === 'folder') void run(() => createFolder(name, composer.parentId))
            if (composer.kind === 'deck') void run(() => createDeck(name, composer.folderId))
            if (composer.kind === 'rename-folder') void run(() => renameFolder(composer.id, name))
            if (composer.kind === 'rename-deck') void run(() => renameDeck(composer.id, name))
          }}
          onConfirm={() => {
            if (composer.kind === 'delete-folder') void run(() => deleteFolder(composer.id))
            if (composer.kind === 'delete-deck') void run(() => deleteDeck(composer.id))
          }}
        />
      ) : null}

      {empty ? (
        <section className="empty">
          <h2>Nothing here yet</h2>
          <p>Create a folder or a deck and add the first word.</p>
        </section>
      ) : (
        <div className="tree">
          {rootFolders.map((folder) => (
            <FolderBranch
              key={folder.id}
              folder={folder}
              data={data}
              onComposer={setComposer}
              onMove={(deckId, folderId) => void run(() => moveDeck(deckId, folderId))}
            />
          ))}
          {rootDecks.map((deck) => (
            <DeckRow
              key={deck.id}
              deck={deck}
              data={data}
              onComposer={setComposer}
              onMove={(folderId) => void run(() => moveDeck(deck.id, folderId))}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function FolderBranch({
  folder,
  data,
  onComposer,
  onMove,
}: {
  folder: Folder
  data: LibraryData
  onComposer: (composer: Composer) => void
  onMove: (deckId: string, folderId: string | null) => void
}) {
  const children = data.folders.filter((item) => item.parentId === folder.id).sort(compareByCreated)
  const decks = data.decks.filter((deck) => deck.folderId === folder.id).sort(compareByCreated)
  const due = queueSize(data, folder.id, 'folder')

  return (
    <section className="tree-node">
      <div className="entity">
        <div>
          <h2>{folder.name}</h2>
          <p className="meta">
            {countLabel(children.length, 'subfolder', 'subfolders')},{' '}
            {countLabel(decks.length, 'deck', 'decks')}
            {due > 0 ? `, ${due} due` : ''}
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn btn-primary" to={`/study/folder/${folder.id}`}>
            Study
          </Link>
          <button type="button" className="btn" onClick={() => onComposer({ kind: 'folder', parentId: folder.id })}>
            Subfolder
          </button>
          <button type="button" className="btn" onClick={() => onComposer({ kind: 'deck', folderId: folder.id })}>
            Deck
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => onComposer({ kind: 'rename-folder', id: folder.id, name: folder.name })}
          >
            Rename
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => onComposer({ kind: 'delete-folder', id: folder.id })}>
            Delete
          </button>
        </div>
      </div>
      {children.length > 0 || decks.length > 0 ? (
        <div className="tree-children">
          {children.map((child) => (
            <FolderBranch key={child.id} folder={child} data={data} onComposer={onComposer} onMove={onMove} />
          ))}
          {decks.map((deck) => (
            <DeckRow
              key={deck.id}
              deck={deck}
              data={data}
              onComposer={onComposer}
              onMove={(folderId) => onMove(deck.id, folderId)}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

function DeckRow({
  deck,
  data,
  onComposer,
  onMove,
}: {
  deck: Deck
  data: LibraryData
  onComposer: (composer: Composer) => void
  onMove: (folderId: string | null) => void
}) {
  const count = data.cards.filter((card) => card.deckId === deck.id).length
  const due = queueSize(data, deck.id, 'deck')
  const options = folderOptions(data.folders)

  return (
    <article className="entity deck-row">
      <div>
        <h3>
          <Link to={`/deck/${deck.id}`}>{deck.name}</Link>
        </h3>
        <p className="meta">
          {countLabel(count, 'card', 'cards')}
          {due > 0 ? `, ${due} due` : ''}
        </p>
      </div>
      <div className="row-actions">
        <Link className="btn btn-primary" to={`/study/deck/${deck.id}`}>
          Study
        </Link>
        <Link className="btn" to={`/deck/${deck.id}`}>
          Open
        </Link>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => onComposer({ kind: 'rename-deck', id: deck.id, name: deck.name })}
        >
          Rename
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onComposer({ kind: 'delete-deck', id: deck.id })}>
          Delete
        </button>
      </div>
      <label className="inline-select">
        Folder
        <select
          value={deck.folderId ?? ''}
          onChange={(event) => onMove(event.target.value || null)}
        >
          <option value="">No folder</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </article>
  )
}

function ComposerForm({
  composer,
  busy,
  onSubmit,
  onConfirm,
  onCancel,
}: {
  composer: Exclude<Composer, null>
  busy: boolean
  onSubmit: (name: string) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const [name, setName] = useState(
    composer.kind === 'rename-folder' || composer.kind === 'rename-deck' ? composer.name : '',
  )

  if (composer.kind === 'delete-folder' || composer.kind === 'delete-deck') {
    const text =
      composer.kind === 'delete-folder'
        ? 'Delete this folder, including its subfolders, decks, and cards?'
        : 'Delete this deck and all of its cards?'
    return (
      <div className="panel confirm">
        <p>{text}</p>
        <div className="row-actions">
          <button type="button" className="btn btn-danger" disabled={busy} onClick={onConfirm}>
            Delete
          </button>
          <button type="button" className="btn btn-quiet" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  const label =
    composer.kind === 'folder'
      ? 'Folder name'
      : composer.kind === 'deck'
        ? 'Deck name'
        : 'New name'
  const submitLabel = composer.kind === 'rename-folder' || composer.kind === 'rename-deck' ? 'Save' : 'Create'

  return (
    <form
      className="panel"
      onSubmit={(event) => {
        event.preventDefault()
        if (name.trim()) onSubmit(name.trim())
      }}
    >
      <label>
        {label}
        <input value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      </label>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
          {submitLabel}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function queueSize(data: LibraryData, id: string, kind: 'deck' | 'folder'): number {
  const cards = cardsInScope(data, id, kind)
  const progress = new Map<string, Progress>(data.progress.map((item) => [item.cardId, item]))
  const today = todayISO()
  return buildQueue(cards, progress, data.settings.newPerDay, today, introducedToday(data.progress, today)).length
}

function cardsInScope(data: LibraryData, id: string, kind: 'deck' | 'folder'): Card[] {
  if (kind === 'deck') return data.cards.filter((card) => card.deckId === id)
  const folderIds = new Set(descendantFolderIds(data.folders, id))
  const deckIds = new Set(
    data.decks.filter((deck) => deck.folderId !== null && folderIds.has(deck.folderId)).map((deck) => deck.id),
  )
  return data.cards.filter((card) => deckIds.has(card.deckId))
}

function NewPerDayField({
  value,
  disabled,
  onSave,
}: {
  value: number
  disabled: boolean
  onSave: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))

  return (
    <label className="setting">
      New per day
      <input
        type="number"
        min={1}
        max={200}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const next = Number(draft)
          if (!Number.isFinite(next)) {
            setDraft(String(value))
            return
          }
          if (next !== value) onSave(next)
        }}
      />
    </label>
  )
}

function composerKey(composer: Exclude<Composer, null>): string {
  if (composer.kind === 'folder') return `folder-${composer.parentId ?? 'root'}`
  if (composer.kind === 'deck') return `deck-${composer.folderId ?? 'root'}`
  return `${composer.kind}-${composer.id}`
}

function folderOptions(folders: Folder[]): { id: string; label: string }[] {
  const result: { id: string; label: string }[] = []
  const walk = (parentId: string | null, depth: number) => {
    const level = folders.filter((folder) => folder.parentId === parentId).sort(compareByCreated)
    for (const folder of level) {
      result.push({ id: folder.id, label: `${'· '.repeat(depth)}${folder.name}` })
      walk(folder.id, depth + 1)
    }
  }
  walk(null, 0)
  return result
}
