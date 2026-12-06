import { useCallback, useEffect, useState } from 'react'
import { loadLibrary } from './library.ts'
import { onLibraryChanged } from './refresh.ts'
import type { LibraryData } from '../model/types.ts'

export function errorMessage(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message ? caught.message : fallback
}

export function useSnapshot() {
  const [data, setData] = useState<LibraryData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setData(await loadLibrary())
    } catch (caught) {
      setError(errorMessage(caught, 'Could not open the vocabulary'))
    }
  }, [])

  useEffect(() => {
    void reload()
    const refresh = () => {
      void reload()
    }
    return onLibraryChanged(refresh)
  }, [reload])

  return { data, error, setError, reload }
}
