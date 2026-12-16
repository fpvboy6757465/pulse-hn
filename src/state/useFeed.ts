import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FeedType, Story } from '../domain/types'
import { pluralize } from '../domain/format'
import { getBrowserStorage } from '../data/cache'
import {
  PAGE_SIZE,
  loadFeedIds,
  readCachedFeed,
  readCachedStory,
  resolveItems,
} from '../data/feedService'

export type FeedStatus = 'loading' | 'refreshing' | 'ready' | 'error'

interface InitialState {
  ids: number[]
  stories: Record<number, Story>
  page: number
  status: FeedStatus
  updatedAt: number | null
}

function createInitialState(feed: FeedType): InitialState {
  const storage = getBrowserStorage()
  const cachedFeed = readCachedFeed(feed, storage)
  if (!cachedFeed) {
    return { ids: [], stories: {}, page: 1, status: 'loading', updatedAt: null }
  }
  const stories: Record<number, Story> = {}
  for (const id of cachedFeed.ids.slice(0, PAGE_SIZE)) {
    const cached = readCachedStory(id, storage)
    if (cached) stories[id] = cached.story
  }
  return {
    ids: cachedFeed.ids,
    stories,
    page: 1,
    status: 'refreshing',
    updatedAt: cachedFeed.updatedAt,
  }
}

function itemsNotice(failedCount: number, hasStale: boolean): string | null {
  if (hasStale) return 'Нет связи с Hacker News — показаны сохранённые данные.'
  if (failedCount > 0) {
    return `Не удалось загрузить ${failedCount} ${pluralize(failedCount, 'историю', 'истории', 'историй')}. Попробуйте обновить.`
  }
  return null
}

export interface FeedController {
  ids: number[]
  /** id, которые нужно показать на текущей странице (без учёта пропущенных). */
  targetIds: number[]
  stories: Record<number, Story>
  failedIds: number[]
  skippedIds: number[]
  page: number
  status: FeedStatus
  loadingMore: boolean
  error: string | null
  notice: string | null
  updatedAt: number | null
  hasMore: boolean
  loadedCount: number
  loadMore: () => Promise<void>
  reload: () => void
}

export function useFeed(feed: FeedType): FeedController {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<InitialState>(() => createInitialState(feed))
  const [failedIds, setFailedIds] = useState<number[]>([])
  const [skippedIds, setSkippedIds] = useState<number[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    const run = async () => {
      const storage = getBrowserStorage()
      try {
        const result = await loadFeedIds(feed, {
          storage,
          signal: controller.signal,
        })
        if (cancelled) return
        const ids = result.ids
        const targetIds = ids.slice(0, PAGE_SIZE)
        let feedNotice: string | null =
          result.stale ? 'Не удалось обновить ленту — показаны сохранённые данные.' : null

        if (targetIds.length === 0) {
          setState((previous) => ({
            ...previous,
            ids,
            stories: {},
            updatedAt: result.updatedAt,
            status: 'ready',
          }))
          setFailedIds([])
          setSkippedIds([])
          setError(null)
          setNotice(feedNotice)
          return
        }

        const resolved = await resolveItems(targetIds, {
          storage,
          signal: controller.signal,
        })
        if (cancelled) return

        const stories: Record<number, Story> = {}
        resolved.items.forEach((story) => {
          stories[story.id] = story
        })
        feedNotice = itemsNotice(resolved.failedIds.length, resolved.usedStale) ?? feedNotice

        setState({
          ids,
          stories,
          page: 1,
          status: 'ready',
          updatedAt: result.updatedAt,
        })
        setFailedIds(resolved.failedIds)
        setSkippedIds(resolved.skippedIds)
        setError(null)
        setNotice(feedNotice)
      } catch (caught) {
        if (cancelled || controller.signal.aborted) return
        const message =
          caught instanceof Error ? caught.message : 'Не удалось загрузить ленту Hacker News'
        setState((previous) => ({ ...previous, status: 'error' }))
        setError(message)
      }
    }

    void run()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [feed, attempt])

  const loadMore = useCallback(async () => {
    if (loadingMore || state.status !== 'ready') return
    const nextPage = state.page + 1
    const nextIds = state.ids.slice(state.page * PAGE_SIZE, nextPage * PAGE_SIZE)
    if (nextIds.length === 0) return

    setLoadingMore(true)
    const resolved = await resolveItems(nextIds, { storage: getBrowserStorage() })
    setState((previous) => {
      const stories = { ...previous.stories }
      resolved.items.forEach((story) => {
        stories[story.id] = story
      })
      return { ...previous, stories, page: nextPage }
    })
    setFailedIds((previous) => [...previous, ...resolved.failedIds])
    setSkippedIds((previous) => [...previous, ...resolved.skippedIds])
    const nextNotice = itemsNotice(resolved.failedIds.length, resolved.usedStale)
    if (nextNotice) setNotice(nextNotice)
    setLoadingMore(false)
  }, [loadingMore, state.page, state.ids, state.status])

  const reload = useCallback(() => {
    setError(null)
    setNotice(null)
    setState((previous) => ({
      ...previous,
      status: previous.ids.length > 0 ? 'refreshing' : 'loading',
    }))
    setAttempt((value) => value + 1)
  }, [])

  const targetIds = useMemo(
    () => state.ids.slice(0, state.page * PAGE_SIZE),
    [state.ids, state.page],
  )

  const loadedCount = Math.min(state.ids.length, state.page * PAGE_SIZE)

  return {
    ids: state.ids,
    targetIds,
    stories: state.stories,
    failedIds,
    skippedIds,
    page: state.page,
    status: state.status,
    loadingMore,
    error,
    notice,
    updatedAt: state.updatedAt,
    hasMore: state.ids.length > state.page * PAGE_SIZE,
    loadedCount,
    loadMore,
    reload,
  }
}
