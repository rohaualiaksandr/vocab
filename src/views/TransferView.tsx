import { useState } from 'react'
import { useBackupFolder } from '../backup/folder.ts'
import { exportScope, importArchive, previewArchive, type ArchivePreview } from '../data/library.ts'
import { errorMessage, useSnapshot } from '../data/useSnapshot.ts'
import { countLabel } from '../model/text.ts'
import { compareByCreated } from '../model/tree.ts'
import { downloadBytes } from '../transfer/download.ts'

type ScopeKind = 'library' | 'folder' | 'deck'

export function TransferView() {
  const { data, error, setError, reload } = useSnapshot()
  const [kind, setKind] = useState<ScopeKind>('library')
  const [targetId, setTargetId] = useState('')
  const [preview, setPreview] = useState<{ bytes: Uint8Array; info: ArchivePreview } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [fileKey, setFileKey] = useState(0)

  async function onExport() {
    if (!data) return
    setBusy(true)
    setNotice(null)
    try {
      const scope =
        kind === 'library'
          ? ({ type: 'library' } as const)
          : { type: kind, id: targetId }
      if (kind !== 'library' && !targetId) throw new Error(kind === 'folder' ? 'Choose a folder' : 'Choose a deck')
      const file = await exportScope(scope)
      downloadBytes(file.filename, file.bytes)
      setError(null)
      setNotice(`Saved ${file.filename}. You can open it and edit it.`)
    } catch (caught) {
      setError(errorMessage(caught, 'Could not export the archive'))
    } finally {
      setBusy(false)
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    setNotice(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      setPreview({ bytes, info: previewArchive(bytes) })
      setError(null)
    } catch (caught) {
      setPreview(null)
      setError(errorMessage(caught, 'Could not read the archive'))
    }
  }

  async function onImport() {
    if (!preview) return
    setBusy(true)
    try {
      const info = await importArchive(preview.bytes)
      setPreview(null)
      setFileKey((value) => value + 1)
      setError(null)
      setNotice(`Imported: ${describe(info)}.`)
      await reload()
    } catch (caught) {
      setError(errorMessage(caught, 'Could not import the archive'))
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <p className="status">{error ?? 'Opening the vocabulary…'}</p>

  const folders = [...data.folders].sort(compareByCreated)
  const decks = [...data.decks].sort(compareByCreated)

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Transfer</h1>
          <p className="lead">
            A zip file is a folder of JSON. A full library backup also keeps review dates.
          </p>
        </div>
      </div>
      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p className="notice">{notice}</p> : null}

      <BackupFolder />

      <section className="panel stack">
        <h2>Export</h2>
        <fieldset className="choices">
          <legend>What to save</legend>
          <label>
            <input
              type="radio"
              name="scope"
              checked={kind === 'library'}
              onChange={() => setKind('library')}
            />
            Whole library
          </label>
          <label>
            <input type="radio" name="scope" checked={kind === 'folder'} onChange={() => setKind('folder')} />
            A folder and everything inside it
          </label>
          <label>
            <input type="radio" name="scope" checked={kind === 'deck'} onChange={() => setKind('deck')} />
            One deck
          </label>
        </fieldset>

        {kind === 'folder' ? (
          <label>
            Folder
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
              <option value="">Choose a folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {kind === 'deck' ? (
          <label>
            Deck
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)}>
              <option value="">Choose a deck</option>
              {decks.map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void onExport()}>
          Download zip
        </button>
      </section>

      <section className="panel stack">
        <h2>Import</h2>
        <label>
          Zip file
          <input
            key={fileKey}
            type="file"
            accept=".zip,application/zip"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
        </label>
        {preview ? (
          <div className="stack">
            <p>{describe(preview.info)}.</p>
            <p className="meta">
              {preview.info.hasProgress
                ? 'Review dates will be taken from the archive.'
                : 'Review dates on this device will stay as they are.'}
            </p>
            <div className="row-actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void onImport()}>
                Add to the vocabulary
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setPreview(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}

function BackupFolder() {
  const backup = useBackupFolder()
  const [error, setError] = useState<string | null>(null)

  async function choose() {
    setError(null)
    try {
      await backup.choose()
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') return
      setError(errorMessage(caught, 'Could not use that folder'))
    }
  }

  return (
    <section className="panel stack">
      <h2>Backup folder</h2>
      <p className="hint">
        Pick a folder on this computer. Vocab keeps a second copy there as vocab.zip and updates it after each change. Keys stay in this browser.
      </p>
      {backup.supported ? null : <p className="hint">This browser cannot keep a folder open. Use Download zip instead.</p>}
      {backup.name ? <p className="hint">Folder: {backup.name}</p> : null}
      {backup.phase === 'saving' ? <p className="status">Saving vocab.zip…</p> : null}
      {backup.phase === 'saved' && backup.name ? <p className="notice">vocab.zip is up to date in {backup.name}.</p> : null}
      {backup.phase === 'blocked' ? <p className="warning">{backup.detail}</p> : null}
      {backup.phase === 'error' && backup.detail ? <p className="warning">{backup.detail}</p> : null}
      {error ? <p className="warning">{error}</p> : null}
      <div className="row-actions">
        <button type="button" className="btn btn-primary" disabled={!backup.supported} onClick={() => void choose()}>
          {backup.name ? 'Change folder' : 'Choose folder'}
        </button>
        {backup.name ? (
          <button type="button" className="btn" onClick={() => void backup.saveNow()}>
            Save now
          </button>
        ) : null}
        {backup.name ? (
          <button type="button" className="btn btn-quiet" onClick={() => void backup.forget()}>
            Stop using this folder
          </button>
        ) : null}
      </div>
    </section>
  )
}

function describe(info: ArchivePreview): string {
  return [
    countLabel(info.folders, 'folder', 'folders'),
    countLabel(info.decks, 'deck', 'decks'),
    countLabel(info.cards, 'card', 'cards'),
  ].join(', ')
}
