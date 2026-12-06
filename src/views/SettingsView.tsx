import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { FREE_MODELS, PROVIDERS, choiceLabel, modelsFor, parseChoice, type AiProvider, type ModelChoice } from '../ai/models.ts'
import { setAiSettings } from '../data/library.ts'
import { errorMessage, useSnapshot } from '../data/useSnapshot.ts'
import {
  DEFAULT_EXAMPLE_PROMPT,
  DEFAULT_PICTURE_MAX_TOKENS,
  DEFAULT_PICTURE_PROMPT,
  type AiMode,
  type ImageSource,
  type Settings,
} from '../model/types.ts'

export function SettingsView() {
  const snapshot = useSnapshot()
  if (!snapshot.data) {
    return <p className="status">{snapshot.error ?? 'Opening settings…'}</p>
  }
  return <SettingsForm settings={snapshot.data.settings} setError={snapshot.setError} error={snapshot.error} />
}

function SettingsForm({
  settings,
  error,
  setError,
}: {
  settings: Settings
  error: string | null
  setError: (value: string | null) => void
}) {
  const [keys, setKeys] = useState({
    gemini: settings.geminiKey,
    groq: settings.groqKey,
    openrouter: settings.openRouterKey,
  })
  const [mode, setMode] = useState<AiMode>(settings.aiMode)
  const [menuId, setMenuId] = useState(initialMenu(settings))
  const [customId, setCustomId] = useState(initialCustom(settings))
  const [customProvider, setCustomProvider] = useState<AiProvider>(settings.aiModels[0]?.provider ?? 'gemini')
  const [queue, setQueue] = useState<ModelChoice[]>(settings.aiModels)
  const [prompt, setPrompt] = useState(settings.examplePrompt)
  const [picturePrompt, setPicturePrompt] = useState(settings.picturePrompt)
  const [imageSource, setImageSource] = useState<ImageSource>(settings.imageSource)
  const [unsplashKey, setUnsplashKey] = useState(settings.unsplashKey)
  const [pictureMaxTokens, setPictureMaxTokens] = useState(String(settings.pictureMaxTokens))
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  function draftedChoice(): ModelChoice | null {
    const typed = customId.trim()
    if (!typed) {
      const listed = FREE_MODELS.find((model) => model.id === menuId)
      return listed ? { provider: listed.provider, id: listed.id } : null
    }
    try {
      return parseChoice(customProvider, typed)
    } catch {
      return null
    }
  }

  function chooseMode(next: AiMode) {
    const choice = draftedChoice()
    setMode(next)
    if (next === 'all') setQueue(choice ? [choice] : queue.slice(0, 1))
    if (next === 'one' && queue[0]) {
      const known = FREE_MODELS.some((model) => model.id === queue[0].id)
      setMenuId(known ? queue[0].id : menuId)
      setCustomId(known ? '' : queue[0].id)
      setCustomProvider(queue[0].provider)
    }
  }

  function addChoice() {
    const choice = draftedChoice()
    if (!choice) {
      setError('Enter a model name')
      return
    }
    setQueue((current) =>
      current.some((item) => item.provider === choice.provider && item.id === choice.id) ? current : [...current, choice],
    )
    setCustomId('')
    setError(null)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await setAiSettings({
        geminiKey: keys.gemini,
        groqKey: keys.groq,
        openRouterKey: keys.openrouter,
        aiMode: mode,
        aiModels: mode === 'one' ? compactChoice(draftedChoice()) : queue,
        examplePrompt: prompt,
        imageSource,
        unsplashKey,
        pictureMaxTokens: Number(pictureMaxTokens),
        picturePrompt,
      })
      setError(null)
      navigate(returnPath(location.state), { replace: true })
    } catch (caught) {
      setBusy(false)
      setError(errorMessage(caught, 'Could not save the settings'))
    }
  }

  return (
    <form className="stack" onSubmit={(event) => void save(event)}>
      <div>
        <h1>Settings</h1>
        <p className="lead">A selected model writes example sentences. The lines stay in the form until you save the card.</p>
      </div>
      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}
      <section className="panel stack">
        <h2>Models</h2>
        <fieldset className="choices">
          <legend>How to ask</legend>
          <label>
            <input type="radio" name="ai-mode" checked={mode === 'one'} onChange={() => chooseMode('one')} />
            One model
          </label>
          <label>
            <input type="radio" name="ai-mode" checked={mode === 'all'} onChange={() => chooseMode('all')} />
            All of them, in order
          </label>
        </fieldset>
        <p className="hint">
          {mode === 'all'
            ? 'Vocab tries the models in this list from top to bottom and stops when one answers.'
            : 'Vocab asks only the selected model.'}
        </p>
        <label>
          Model
          <select value={menuId} onChange={(event) => setMenuId(event.target.value)}>
            {PROVIDERS.map((provider) => (
              <optgroup key={provider.id} label={provider.title}>
                {modelsFor(provider.id).map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          Or type a model name
          <input
            value={customId}
            onChange={(event) => setCustomId(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder="gemini-3.5-flash"
          />
        </label>
        <label>
          Service for the typed name
          <select value={customProvider} onChange={(event) => setCustomProvider(event.target.value as AiProvider)}>
            {PROVIDERS.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.title}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">Leave the name blank to use the menu. A typed name is sent to the service you pick.</p>
        {mode === 'all' ? (
          <>
            <div className="row-actions">
              <button type="button" className="btn" onClick={addChoice}>
                Add
              </button>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() =>
                  setQueue(FREE_MODELS.map((model) => ({ provider: model.provider, id: model.id })))
                }
              >
                Add every listed model
              </button>
            </div>
            {queue.length > 0 ? (
              <ol className="choice-queue">
                {queue.map((choice) => (
                  <li key={`${choice.provider}:${choice.id}`}>
                    <span>{choiceLabel(choice)}</span>
                    <button
                      type="button"
                      className="btn btn-quiet"
                      onClick={() =>
                        setQueue((current) =>
                          current.filter((item) => item.provider !== choice.provider || item.id !== choice.id),
                        )
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">Add at least one model.</p>
            )}
          </>
        ) : null}
      </section>
      {PROVIDERS.map((provider) => (
        <section className="panel stack" key={provider.id}>
          <h2>{provider.title}</h2>
          <SecretField
            label={provider.keyLabel}
            value={keys[provider.id]}
            placeholder={provider.placeholder}
            onChange={(value) => setKeys((current) => ({ ...current, [provider.id]: value }))}
            hint={
              <>
                Paste a key from{' '}
                <a href={provider.href} target="_blank" rel="noreferrer">
                  {provider.linkLabel}
                </a>
                . {provider.hint}
              </>
            }
          />
        </section>
      ))}
      <section className="panel stack">
        <h2>Pictures</h2>
        <label>
          Picture source
          <select className="inline-select" value={imageSource} onChange={(event) => setImageSource(event.target.value as ImageSource)}>
            <option value="wikimedia">Wikimedia Commons</option>
            <option value="unsplash">Unsplash</option>
            <option value="pollinations">Pollinations</option>
          </select>
        </label>
        <p className="hint">The card form uses this source. Wikimedia and Pollinations need no key. A card can switch the source before it looks up a picture.</p>
        <label>
          Picture reply length
          <input
            type="number"
            min={512}
            max={32768}
            step={256}
            value={pictureMaxTokens}
            onChange={(event) => setPictureMaxTokens(event.target.value)}
          />
        </label>
        <p className="hint">
          How many tokens the model may write when it reads a picture. {DEFAULT_PICTURE_MAX_TOKENS} keeps a long word list. Groq’s free plan allows about 8000 tokens a minute, and the picture counts too.
        </p>
        <label>
          Prompt for a picture
          <textarea value={picturePrompt} onChange={(event) => setPicturePrompt(event.target.value)} spellCheck />
        </label>
        <p className="hint">Chat uses this when you send a picture. It asks for English words and short phrases.</p>
        <div className="row-actions">
          <button type="button" className="btn btn-quiet" onClick={() => setPicturePrompt(DEFAULT_PICTURE_PROMPT)}>
            Use the default prompt
          </button>
        </div>
        <SecretField
          label="Unsplash access key"
          value={unsplashKey}
          placeholder="Access key"
          onChange={setUnsplashKey}
          hint={
            <>
              Paste an access key from{' '}
              <a href="https://unsplash.com/developers" target="_blank" rel="noreferrer">
                Unsplash developers
              </a>
              . The key stays in this browser. Credit the photographer on the card.
            </>
          }
        />
      </section>
      <section className="panel stack">
        <h2>Example prompt</h2>
        <label>
          Prompt
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} spellCheck />
        </label>
        <p className="hint">{'{{word}} is the word on the card. {{meaning}} is its meaning.'}</p>
        <div className="row-actions">
          <button type="button" className="btn btn-quiet" onClick={() => setPrompt(DEFAULT_EXAMPLE_PROMPT)}>
            Use the default prompt
          </button>
        </div>
      </section>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  )
}

function returnPath(state: unknown): string {
  if (state && typeof state === 'object' && 'from' in state && typeof state.from === 'string' && state.from.startsWith('/') && state.from !== '/settings') {
    return state.from
  }
  return '/'
}

function initialMenu(settings: Settings): string {
  const first = settings.aiMode === 'one' ? settings.aiModels[0] : undefined
  if (first && FREE_MODELS.some((model) => model.id === first.id)) return first.id
  return FREE_MODELS[0]?.id ?? ''
}

function initialCustom(settings: Settings): string {
  const first = settings.aiMode === 'one' ? settings.aiModels[0] : undefined
  if (!first || FREE_MODELS.some((model) => model.id === first.id)) return ''
  return first.id
}

function compactChoice(choice: ModelChoice | null): ModelChoice[] {
  return choice ? [choice] : []
}

function SecretField({
  label,
  value,
  placeholder,
  onChange,
  hint,
}: {
  label: string
  value: string
  placeholder: string
  onChange: (value: string) => void
  hint: ReactNode
}) {
  const [visible, setVisible] = useState(false)
  return (
    <label>
      {label}
      <span className="key-row">
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          type={visible ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
        />
        <button type="button" className="btn btn-quiet" onClick={() => setVisible((current) => !current)}>
          {visible ? 'Hide' : 'Show'}
        </button>
      </span>
      <p className="hint">{hint}</p>
    </label>
  )
}
