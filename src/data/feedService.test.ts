import { describe, expect, it, vi } from 'vitest'
import type { Story } from '../domain/types'
import { createMemoryStorage } from '../test/memoryStorage'
import { writeCache } from './cache'
import type { FetchLike } from './hnApi'
import {
  FEED_TTL_MS,
  ITEM_TTL_MS,
  PAGE_SIZE,
  feedCacheKey,
  loadFeedIds,
  readCachedFeed,
  readCachedStory,
  resolveItems,
  storyCacheKey,
} from './feedService'

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response
}

function makeStory(id: number, title = `История ${id}`): Story {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    domain: 'example.com',
    by: 'alice',
    score: id * 10,
    time: 1_700_000_000 + id,
    comments: id,
    hnUrl: `https://news.ycombinator.com/item?id=${id}`,
  }
}

function makeRawItem(id: number, title = `История ${id}`) {
  return {
    id,
    type: 'story',
    title,
    url: `https://example.com/${id}`,
    by: 'alice',
    score: id * 10,
    time: 1_700_000_000 + id,
    descendants: id,
  }
}

describe('loadFeedIds', () => {
  it('загружает id из сети и сохраняет в кэш', async () => {
    const storage = createMemoryStorage()
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse([1, 2, 3]))
    const result = await loadFeedIds('top', { storage, now: 5000, fetchImpl })
    expect(result).toEqual({ ids: [1, 2, 3], updatedAt: 5000, source: 'network', stale: false })
    expect(readCachedFeed('top', storage)).toEqual({ ids: [1, 2, 3], updatedAt: 5000 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('отдаёт свежий кэш без обращения к сети', async () => {
    const storage = createMemoryStorage()
    writeCache(storage, feedCacheKey('new'), [7, 8], 1000)
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse([9]))
    const result = await loadFeedIds('new', {
      storage,
      now: 1000 + FEED_TTL_MS - 1,
      fetchImpl,
    })
    expect(result).toEqual({ ids: [7, 8], updatedAt: 1000, source: 'cache', stale: false })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('обновляет истёкший кэш из сети', async () => {
    const storage = createMemoryStorage()
    writeCache(storage, feedCacheKey('top'), [1, 2], 1000)
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse([3, 4]))
    const now = 1000 + FEED_TTL_MS
    const result = await loadFeedIds('top', { storage, now, fetchImpl })
    expect(result).toEqual({ ids: [3, 4], updatedAt: now, source: 'network', stale: false })
    expect(readCachedFeed('top', storage)).toEqual({ ids: [3, 4], updatedAt: now })
  })

  it('при недоступной сети возвращает устаревший кэш с пометкой stale', async () => {
    const storage = createMemoryStorage()
    writeCache(storage, feedCacheKey('best'), [11, 12], 1000)
    const fetchImpl = vi.fn<FetchLike>(async () => {
      throw new TypeError('offline')
    })
    const result = await loadFeedIds('best', {
      storage,
      now: 1000 + FEED_TTL_MS + 1,
      fetchImpl,
    })
    expect(result).toEqual({ ids: [11, 12], updatedAt: 1000, source: 'stale-cache', stale: true })
  })

  it('пробрасывает ошибку сети, если кэша нет', async () => {
    const storage = createMemoryStorage()
    const fetchImpl: FetchLike = async () => {
      throw new TypeError('offline')
    }
    await expect(loadFeedIds('top', { storage, now: 1, fetchImpl })).rejects.toThrow(
      'Не удалось связаться с Hacker News',
    )
  })

  it('force игнорирует свежий кэш', async () => {
    const storage = createMemoryStorage()
    writeCache(storage, feedCacheKey('top'), [1], 1000)
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse([2]))
    const result = await loadFeedIds('top', { storage, now: 1001, fetchImpl, force: true })
    expect(result.source).toBe('network')
    expect(result.ids).toEqual([2])
  })

  it('игнорирует повреждённый кэш и не откатывается на него при отмене', async () => {
    const storage = createMemoryStorage()
    writeCache(storage, feedCacheKey('top'), { not: 'array' }, 1000)
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse([5]))
    const result = await loadFeedIds('top', { storage, now: 1001, fetchImpl })
    expect(result.ids).toEqual([5])

    writeCache(storage, feedCacheKey('top'), [1], 1000)
    const controller = new AbortController()
    controller.abort()
    const abortError = new DOMException('Aborted', 'AbortError')
    const abortingFetch: FetchLike = async () => {
      throw abortError
    }
    await expect(
      loadFeedIds('top', {
        storage,
        now: 1000 + FEED_TTL_MS + 1,
        fetchImpl: abortingFetch,
        signal: controller.signal,
      }),
    ).rejects.toBe(abortError)
  })
})

describe('resolveItems', () => {
  it('не ходит в сеть за свежими историями из кэша', async () => {
    const storage = createMemoryStorage()
    const story = makeStory(1)
    const now = 50_000
    writeCache(storage, storyCacheKey(1), story, now - ITEM_TTL_MS + 1)
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse(makeRawItem(1)))
    const result = await resolveItems([1], { storage, now, fetchImpl })
    expect(result.items).toEqual([story])
    expect(result.fetched).toBe(0)
    expect(result.usedStale).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('загружает отсутствующие истории с ограничением параллельности и сохраняет порядок', async () => {
    const storage = createMemoryStorage()
    let inFlight = 0
    let maxInFlight = 0
    const fetchImpl: FetchLike = async (input) => {
      const id = Number(/item\/(\d+)\.json/.exec(input)![1])
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return jsonResponse(makeRawItem(id))
    }
    const ids = [1, 2, 3, 4, 5, 6]
    const result = await resolveItems(ids, { storage, now: 9000, fetchImpl, concurrency: 2 })
    expect(maxInFlight).toBe(2)
    expect(result.items.map((story) => story.id)).toEqual(ids)
    expect(result.fetched).toBe(6)
    expect(result.failedIds).toEqual([])
    expect(result.skippedIds).toEqual([])
    expect(readCachedStory(3, storage)?.story.title).toBe('История 3')
  })

  it('использует устаревший кэш, если сеть упала', async () => {
    const storage = createMemoryStorage()
    const cached = makeStory(1, 'Старый заголовок')
    writeCache(storage, storyCacheKey(1), cached, 1000)
    const fetchImpl: FetchLike = async () => {
      throw new TypeError('offline')
    }
    const result = await resolveItems([1], { storage, now: 1000 + ITEM_TTL_MS, fetchImpl })
    expect(result.items).toEqual([cached])
    expect(result.usedStale).toBe(true)
    expect(result.failedIds).toEqual([])
  })

  it('помечает истории без кэша как failedIds, а удалённые — как skippedIds', async () => {
    const storage = createMemoryStorage()
    const fetchImpl: FetchLike = async (input) => {
      if (input.includes('/item/1.json')) throw new TypeError('offline')
      if (input.includes('/item/2.json')) return jsonResponse(null)
      if (input.includes('/item/3.json')) return jsonResponse({ ...makeRawItem(3), deleted: true })
      return jsonResponse(makeRawItem(4))
    }
    const result = await resolveItems([1, 2, 3, 4], { storage, now: 500, fetchImpl })
    expect(result.items.map((story) => story.id)).toEqual([4])
    expect(result.failedIds).toEqual([1])
    expect(result.skippedIds).toEqual([2, 3])
  })

  it('force перезапрашивает даже свежий кэш', async () => {
    const storage = createMemoryStorage()
    writeCache(storage, storyCacheKey(1), makeStory(1, 'Старое'), 1000)
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse(makeRawItem(1, 'Новое')))
    const result = await resolveItems([1], { storage, now: 1001, fetchImpl, force: true })
    expect(result.items[0].title).toBe('Новое')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('экспортирует размер страницы и TTL', () => {
    expect(PAGE_SIZE).toBeGreaterThan(0)
    expect(FEED_TTL_MS).toBe(5 * 60_000)
    expect(ITEM_TTL_MS).toBe(30 * 60_000)
  })
})
