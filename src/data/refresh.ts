const libraryChanged = 'vocab-library-changed'

export function notifyLibraryChanged(): void {
  window.dispatchEvent(new Event(libraryChanged))
}

export function onLibraryChanged(refresh: () => void): () => void {
  window.addEventListener(libraryChanged, refresh)
  return () => window.removeEventListener(libraryChanged, refresh)
}
