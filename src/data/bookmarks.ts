import type { Story } from '../domain/types'
import { getBrowserStorage, type KeyValueStorage } from './cache'

export const BOOKMARKS_KEY = 'pulse.bookmarks.v1'

export function isStory(value: unknown): value is Story {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.title === 'string' &&
    (candidate.url === null || typeof candidate.url === 'string') &&
    (candidate.domain === null || typeof candidate.domain === 'string') &&
    typeof candidate.by === 'string' &&
    typeof candidate.score === 'number' &&
    typeof candidate.time === 'number' &&
    typeof candidate.comments === 'number' &&
    typeof candidate.hnUrl === 'string'
  )
}

/** Читает закладки; повреждённые элементы пропускаются, а не роняют приложение. */
export function loadBookmarks(storage: KeyValueStorage | null = getBrowserStorage()): Story[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(BOOKMARKS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<number>()
    return parsed.filter((item): item is Story => {
      if (!isStory(item) || seen.has(item.id)) return false
      seen.add(item.id)
      return true
    })
  } catch {
    return []
  }
}

export function saveBookmarks(
  bookmarks: Story[],
  storage: KeyValueStorage | null = getBrowserStorage(),
): void {
  if (!storage) return
  try {
    storage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks))
  } catch {
    // Хранилище недоступно — закладки продолжат работать в памяти.
  }
}

/** Добавляет историю в начало списка или убирает её, если она уже сохранена. */
export function toggleBookmark(
  bookmarks: Story[],
  story: Story,
): Story[] {
  const exists = bookmarks.some((item) => item.id === story.id)
  return exists ? bookmarks.filter((item) => item.id !== story.id) : [story, ...bookmarks]
}

export function removeBookmark(bookmarks: Story[], id: number): Story[] {
  return bookmarks.filter((item) => item.id !== id)
}
