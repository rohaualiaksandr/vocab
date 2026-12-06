import type { Deck, Folder } from './types.ts'

export function descendantFolderIds(folders: readonly Folder[], rootId: string): string[] {
  const children = new Map<string, string[]>()
  for (const folder of folders) {
    if (!folder.parentId) continue
    const list = children.get(folder.parentId) ?? []
    list.push(folder.id)
    children.set(folder.parentId, list)
  }

  const ids: string[] = []
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    ids.push(id)
    for (const childId of children.get(id) ?? []) walk(childId)
  }
  walk(rootId)
  return ids
}

export function decksInFolder(
  folders: readonly Folder[],
  decks: readonly Deck[],
  folderId: string,
): Deck[] {
  const ids = new Set(descendantFolderIds(folders, folderId))
  return decks.filter((deck) => deck.folderId !== null && ids.has(deck.folderId))
}

export function compareByCreated<T extends { createdAt: number; name?: string }>(a: T, b: T): number {
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt
  return (a.name ?? '').localeCompare(b.name ?? '', 'ru')
}
