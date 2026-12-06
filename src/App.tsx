import { useEffect, useState, type FormEvent } from 'react'
import { startFolderBackup } from './backup/folder.ts'
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { DeckView } from './views/DeckView.tsx'
import { ChatPanel } from './views/ChatPanel.tsx'
import { LibraryView } from './views/LibraryView.tsx'
import { SettingsView } from './views/SettingsView.tsx'
import { StudyView } from './views/StudyView.tsx'
import { TransferView } from './views/TransferView.tsx'

export default function App() {
  return (
    <HashRouter>
      <AppShell />
    </HashRouter>
  )
}

function AppShell() {
  const [chatOpen, setChatOpen] = useState(false)
  useEffect(() => startFolderBackup(), [])
  return (
      <div className="app">
        <header className="app-header">
          <NavLink to="/" className="brand" end>
            <span className="mark" aria-hidden="true" />
            Vocab
          </NavLink>
          <div className="header-tools">
            <nav className="app-nav">
              <NavLink to="/" end>
                Library
              </NavLink>
              <NavLink to="/transfer">Transfer</NavLink>
            </nav>
            <button type="button" className={chatOpen ? 'icon-btn active' : 'icon-btn'} aria-label="Chat" title="Chat" onClick={() => setChatOpen(true)}>
              <ChatIcon />
            </button>
            <SettingsLink />
          </div>
        </header>
        <main className="page">
          <Routes>
            <Route path="/" element={<LibraryView />} />
            <Route path="/deck/:deckId" element={<DeckView />} />
            <Route path="/study/deck/:deckId" element={<StudyView kind="deck" />} />
            <Route path="/study/folder/:folderId" element={<StudyView kind="folder" />} />
            <Route path="/transfer" element={<TransferView />} />
            <Route path="/settings" element={<SettingsView />} />
          </Routes>
        </main>
        <Feedback />
        {chatOpen ? <ChatPanel onClose={() => setChatOpen(false)} /> : null}
      </div>
  )
}

const FEEDBACK_ADDRESS = 'rogovalexandr2@gmail.com'

function Feedback() {
  const [message, setMessage] = useState('')
  const text = message.trim()

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text) return
    const subject = encodeURIComponent('Vocab feedback')
    const body = encodeURIComponent(text)
    window.location.href = `mailto:${FEEDBACK_ADDRESS}?subject=${subject}&body=${body}`
  }

  return (
    <footer className="feedback">
      <form onSubmit={send}>
        <h2>Feedback</h2>
        <label>
          Message
          <textarea
            value={message}
            rows={3}
            maxLength={1500}
            required
            placeholder="What should change?"
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <div className="row-actions">
          <button type="submit" className="btn btn-primary" disabled={!text}>
            Send
          </button>
        </div>
      </form>
    </footer>
  )
}

function SettingsLink() {
  const location = useLocation()
  return (
    <NavLink to="/settings" state={{ from: location.pathname }} className="icon-btn" aria-label="Settings" title="Settings">
      <GearIcon />
    </NavLink>
  )
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="currentColor"
        d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v7A2.5 2.5 0 0 1 16.5 15H9l-3.6 2.7c-.5.4-1.4.1-1.4-.6V5.5z"
      />
    </svg>
  )
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="currentColor"
        d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.2 7.2 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.58.23-1.12.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.31.6.22l2.39-.96c.51.4 1.05.71 1.63.94l.36 2.54c.05.24.26.42.5.42h3.84c.24 0 .45-.18.5-.42l.36-2.54c.58-.23 1.12-.54 1.63-.94l2.39.96c.22.09.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"
      />
    </svg>
  )
}
