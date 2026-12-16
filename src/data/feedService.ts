import type { FeedType, Story } from '../domain/types'
import { CACHE_PREFIX, isFresh, readCache, writeCache, type KeyValueStorage } from './cache'
import { fetchFeedIds, fetchStory, type FetchLike } from './hnApi'

export const PAGE_SIZE = 8
export const FEED_TTL_MS = 5 * 60_000
export const ITEM_TTL_MS = 30 * 60_000
const CONCURRENCY = 4

export function feedCacheKey(type: FeedType): string {
  return `${CACHE_PREFIX}feed:${type}`
}

export function storyCacheKey(id: number): string {
  return `${CACHE_PREFIX}story:${id}`
}

export interface FeedLoadResult {
  ids: number[]
  updatedAt: number
  source: 'cache' | 'network' | 'stale-cache'
  stale: boolean
}

export interface FeedLoadOptions {
  storage: KeyValueStorage | null
  now?: number
  fetchImpl?: FetchLike
  signal?: AbortSignal
  force?: boolean
}

/**
 * Отдаёт id ленты из свежего кэша или из сети. Если сеть недоступна, а в кэше
 * есть устаревшие данные — возвращает их с пометкой stale.
 */
export async function loadFeedIds(
  type: FeedType,
  options: FeedLoadOptions,
): Promise<FeedLoadResult> {
  const { storage, now = Date.now(), fetchImpl = fetch, signal, force = false } = options
  const cached = readCache<number[]>(storage, feedCacheKey(type))
  const validCache =
    cached && Array.isArray(cached.value) && cached.value.every((id) => typeof id === 'number')
      ? cached
      : null

  if (validCache && !force && isFresh(validCache, now, FEED_TTL_MS)) {
    return { ids: validCache.value, updatedAt: validCache.updatedAt, source: 'cache', stale: false }
  }

  try {
    const ids = await fetchFeedIds(type, fetchImpl, signal)
    writeCache(storage, feedCacheKey(type), ids, now)
    return { ids, updatedAt: now, source: 'network', stale: false }
  } catch (error) {
    if (signal?.aborted) throw error
    if (validCache) {
      return {
        ids: validCache.value,
        updatedAt: validCache.updatedAt,
        source: 'stale-cache',
        stale: true,
      }
    }
    throw error
  }
}

export function readCachedFeed(
  type: FeedType,
  storage: KeyValueStorage | null,
): { ids: number[]; updatedAt: number } | null {
  const cached = readCache<number[]>(storage, feedCacheKey(type))
  if (!cached || !Array.isArray(cached.value)) return null
  const ids = cached.value.filter((id): id is number => typeof id === 'number')
  return { ids, updatedAt: cached.updatedAt }
}

export function readCachedStory(
  id: number,
  storage: KeyValueStorage | null,
): { story: Story; updatedAt: number } | null {
  const cached = readCache<Story>(storage, storyCacheKey(id))
  if (!cached || typeof cached.value !== 'object' || cached.value === null) return null
  if (cached.value.id !== id || typeof cached.value.title !== 'string') return null
  return { story: cached.value, updatedAt: cached.updatedAt }
}

export interface ResolveItemsOptions {
  storage: KeyValueStorage | null
  now?: number
  fetchImpl?: FetchLike
  signal?: AbortSignal
  concurrency?: number
  /** Обновить все истории, даже свежие в кэше. */
  force?: boolean
}

export interface ResolvedItems {
  /** Найденные истории в порядке переданных id. */
  items: Story[]
  /** Истории, которые не удалось получить из сети и которых нет в кэше. */
  failedIds: number[]
  /** Удалённые, мёртвые или не-истории — их не показываем. */
  skippedIds: number[]
  /** Сколько историй реально пришло из сети. */
  fetched: number
  /** Для части историй сеть не ответила и использован устаревший кэш. */
  usedStale: boolean
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(runners)
  return results
}

/**
 * Загружает истории для страницы: свежий кэш не требует сети, устаревший
 * используется как fallback, отсутствующие запрашиваются параллельно (до 4).
 */
export async function resolveItems(
  ids: number[],
  options: ResolveItemsOptions,
): Promise<ResolvedItems> {
  const {
    storage,
    now = Date.now(),
    fetchImpl = fetch,
    signal,
    concurrency = CONCURRENCY,
    force = false,
  } = options

  const cachedById = new Map<number, { story: Story; updatedAt: number }>()
  const toRefresh: number[] = []

  for (const id of ids) {
    const cached = readCachedStory(id, storage)
    if (cached) {
      cachedById.set(id, cached)
      if (force || !isFresh(cached, now, ITEM_TTL_MS)) toRefresh.push(id)
    } else {
      toRefresh.push(id)
    }
  }

  const fetchedById = new Map<number, Story>()
  const skipped = new Set<number>()
  let usedStale = false

  await mapLimit(toRefresh, Math.max(1, concurrency), async (id) => {
    try {
      const story = await fetchStory(id, fetchImpl, signal)
      if (!story) {
        skipped.add(id)
        cachedById.delete(id)
        return
      }
      fetchedById.set(id, story)
      writeCache(storage, storyCacheKey(id), story, now)
    } catch (error) {
      if (signal?.aborted) throw error
      if (cachedById.has(id)) {
        usedStale = true
      }
    }
  })

  const items: Story[] = []
  const failedIds: number[] = []
  const skippedIds: number[] = []

  for (const id of ids) {
    const fresh = fetchedById.get(id)
    if (fresh) {
      items.push(fresh)
      continue
    }
    if (skipped.has(id)) {
      skippedIds.push(id)
      continue
    }
    const cached = cachedById.get(id)
    if (cached) {
      items.push(cached.story)
      continue
    }
    failedIds.push(id)
  }

  return { items, failedIds, skippedIds, fetched: fetchedById.size, usedStale }
}
