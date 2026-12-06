import { useEffect, useState } from 'react'
import { exportScope } from '../data/library.ts'
import { onLibraryChanged } from '../data/refresh.ts'
import { db } from '../db/db.ts'

export const BACKUP_FILE = 'vocab.zip'

export interface BackupState {
  supported: boolean
  name: string | null
  phase: 'idle' | 'saving' | 'saved' | 'blocked' | 'error'
  detail: string | null
}

const listeners = new Set<(state: BackupState) => void>()
let state: BackupState = {
  supported: typeof window !== 'undefined' && typeof picker() === 'function',
  name: null,
  phase: 'idle',
  detail: null,
}
let timer = 0
let writing = false
let started = false

export function useBackupFolder(): BackupState & {
  choose: () => Promise<void>
  saveNow: () => Promise<void>
  forget: () => Promise<void>
} {
  const [snapshot, setSnapshot] = useState(state)
  useEffect(() => {
    const stop = subscribeBackup(setSnapshot)
    void refreshBackup()
    return stop
  }, [])
  return {
    ...snapshot,
    choose: chooseBackupFolder,
    saveNow: () => writeBackup(true),
    forget: forgetBackupFolder,
  }
}

export function startFolderBackup(): void {
  if (started || typeof window === 'undefined') return
  started = true
  onLibraryChanged(() => scheduleBackup())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void writeBackup(false)
  })
  void refreshBackup()
}

async function chooseBackupFolder(): Promise<void> {
  if (!state.supported) throw new Error('This browser cannot keep a folder open. Use Download zip instead.')
  const open = picker()
  if (!open) throw new Error('This browser cannot keep a folder open. Use Download zip instead.')
  const handle = await open({ id: 'vocab-backup', mode: 'readwrite' })
  await db.backup.put({ id: 'folder', handle })
  publish({ ...state, name: handle.name, phase: 'saving', detail: null })
  await writeBackup(true)
}

async function forgetBackupFolder(): Promise<void> {
  window.clearTimeout(timer)
  await db.backup.delete('folder')
  publish({ ...state, name: null, phase: 'idle', detail: null })
}

async function refreshBackup(): Promise<void> {
  const stored = await db.backup.get('folder')
  if (!stored) {
    publish({ ...state, name: null, phase: 'idle', detail: null })
    return
  }
  const allowed = await permission(stored.handle, false)
  publish({
    ...state,
    name: stored.handle.name,
    phase: allowed ? 'saved' : 'blocked',
    detail: allowed ? null : 'Allow Vocab to save in this folder.',
  })
}

function scheduleBackup(): void {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    void writeBackup(false)
  }, 700)
}

async function writeBackup(ask: boolean): Promise<void> {
  window.clearTimeout(timer)
  const stored = await db.backup.get('folder')
  if (!stored) return
  if (writing) {
    scheduleBackup()
    return
  }
  const allowed = await permission(stored.handle, ask)
  if (!allowed) {
    publish({ ...state, name: stored.handle.name, phase: 'blocked', detail: 'Allow Vocab to save in this folder.' })
    return
  }
  writing = true
  publish({ ...state, name: stored.handle.name, phase: 'saving', detail: null })
  try {
    const file = await exportScope({ type: 'library' })
    const target = await stored.handle.getFileHandle(BACKUP_FILE, { create: true })
    const writable = await target.createWritable()
    const copy = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer
    await writable.write(copy)
    await writable.close()
    publish({ ...state, name: stored.handle.name, phase: 'saved', detail: null })
  } catch (caught) {
    const detail = caught instanceof Error && caught.message ? caught.message : 'Could not save the backup.'
    publish({ ...state, name: stored.handle.name, phase: 'error', detail })
  } finally {
    writing = false
  }
}

async function permission(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const access = handle as DirectoryAccess
  const mode = { mode: 'readwrite' as const }
  try {
    if ((await access.queryPermission(mode)) === 'granted') return true
    if (!ask) return false
    return (await access.requestPermission(mode)) === 'granted'
  } catch {
    return false
  }
}

function picker(): ((options: { id?: string; mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>) | undefined {
  const host = window as Window & {
    showDirectoryPicker?: (options: { id?: string; mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
  }
  return host.showDirectoryPicker
}

interface DirectoryAccess extends FileSystemDirectoryHandle {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
}

function subscribeBackup(listener: (next: BackupState) => void): () => void {
  listeners.add(listener)
  listener(state)
  return () => listeners.delete(listener)
}

function publish(next: BackupState): void {
  state = next
  for (const listener of listeners) listener(state)
}
