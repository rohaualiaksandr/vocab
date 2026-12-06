import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { CardImageUpdate } from '../data/library.ts'
import { errorMessage } from '../data/useSnapshot.ts'
import type { ImageSource } from '../model/types.ts'
import { downloadPicture, findPictures, type PictureChoice } from '../pictures/find.ts'
import { CardPhoto } from '../pictures/preview.tsx'

const SOURCES: { id: ImageSource; label: string }[] = [
  { id: 'wikimedia', label: 'Wikimedia Commons' },
  { id: 'unsplash', label: 'Unsplash' },
  { id: 'pollinations', label: 'Pollinations' },
]

export function PictureField({
  word,
  meaning,
  source,
  unsplashKey,
  initialBytes,
  initialCredit,
  onSource,
  onChange,
}: {
  word: string
  meaning: string
  source: ImageSource
  unsplashKey: string
  initialBytes: Uint8Array | null
  initialCredit: string
  onSource: (source: ImageSource) => void
  onChange: (update: CardImageUpdate) => void
}) {
  const location = useLocation()
  const fileRef = useRef<HTMLInputElement>(null)
  const [choices, setChoices] = useState<PictureChoice[]>([])
  const [picked, setPicked] = useState<PictureChoice | null>(null)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [removed, setRemoved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [seed, setSeed] = useState(1)
  const preview = bytes ?? (removed ? null : initialBytes)
  const credit = picked?.credit ?? (removed ? '' : initialCredit)

  async function search(nextSeed = seed) {
    setBusy(true)
    setError(null)
    const controller = new AbortController()
    try {
      const found = await findPictures(source, word, meaning, unsplashKey, controller.signal, nextSeed)
      if (found.length === 0) {
        setChoices([])
        setError('No pictures for that word.')
        return
      }
      if (source === 'pollinations') {
        setChoices(found)
        await choose(found[0])
        return
      }
      setChoices(found)
    } catch (caught) {
      setError(errorMessage(caught, 'Pictures are unavailable right now.'))
    } finally {
      setBusy(false)
    }
  }

  async function choose(choice: PictureChoice) {
    setBusy(true)
    setError(null)
    try {
      const file = await downloadPicture(choice, new AbortController().signal)
      setPicked(choice)
      setBytes(file.bytes)
      setRemoved(false)
      onChange({ action: 'set', bytes: file.bytes, extension: file.extension, credit: choice.credit })
    } catch (caught) {
      setError(errorMessage(caught, 'Pictures are unavailable right now.'))
    } finally {
      setBusy(false)
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return
    const extension = extensionForFile(file)
    if (!extension || file.size > 4_000_000) {
      setError('Use a JPEG, PNG, WebP, or GIF under 4 MB.')
      return
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    setPicked(null)
    setChoices([])
    setBytes(bytes)
    setRemoved(false)
    setError(null)
    onChange({ action: 'set', bytes, extension, credit: 'Uploaded' })
  }

  function remove() {
    setPicked(null)
    setBytes(null)
    setRemoved(true)
    setChoices([])
    onChange({ action: 'clear' })
  }

  return (
    <div className="examples-editor">
      <label>
        Picture source
        <select className="inline-select" value={source} onChange={(event) => onSource(event.target.value as ImageSource)}>
          {SOURCES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row-actions">
        <button
          type="button"
          className="btn"
          disabled={!word.trim() || busy}
          onClick={() => {
            const nextSeed = source === 'pollinations' ? Date.now() : seed
            setSeed(nextSeed)
            void search(nextSeed)
          }}
        >
          {busy ? 'Looking for a picture…' : source === 'pollinations' ? 'Draw a picture' : 'Find pictures'}
        </button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          Upload a picture
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            void upload(file)
          }}
        />
        {preview ? (
          <button type="button" className="btn btn-quiet" onClick={remove}>
            Remove picture
          </button>
        ) : null}
      </div>
      {error === 'Add an Unsplash key in Settings.' ? (
        <p className="warning" role="alert">
          Add an Unsplash key in <Link to="/settings" state={{ from: location.pathname }}>Settings</Link>.
        </p>
      ) : null}
      {error && error !== 'Add an Unsplash key in Settings.' ? (
        <p className="warning" role="alert">
          {error}
        </p>
      ) : null}
      {choices.length > 1 ? (
        <div className="picture-grid" role="listbox" aria-label="Pictures">
          {choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              role="option"
              aria-pressed={picked?.id === choice.id}
              aria-label={choice.credit}
              onClick={() => void choose(choice)}
            >
              <img src={choice.thumbUrl} alt="" />
            </button>
          ))}
        </div>
      ) : null}
      {preview ? <CardPhoto bytes={preview} alt={word.trim() || 'Card picture'} className="picture-preview" /> : null}
      {credit ? <p className="hint">{credit}</p> : null}
    </div>
  )
}

function extensionForFile(file: File): 'jpg' | 'png' | 'webp' | 'gif' | null {
  const type = file.type.toLowerCase()
  if (type.includes('png')) return 'png'
  if (type.includes('webp')) return 'webp'
  if (type.includes('gif')) return 'gif'
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg'
  const name = file.name.toLowerCase()
  if (name.endsWith('.png')) return 'png'
  if (name.endsWith('.webp')) return 'webp'
  if (name.endsWith('.gif')) return 'gif'
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'jpg'
  return null
}
