import { describe, expect, it, vi } from 'vitest'
import {
  HnApiError,
  fetchFeedIds,
  fetchStory,
  itemEndpoint,
  normalizeStory,
  type FetchLike,
} from './hnApi'

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response
}

const rawStory = {
  id: 42,
  type: 'story',
  title: '  Show HN: Pulse  ',
  url: 'https://www.example.com/pulse',
  by: 'alice',
  score: 128,
  time: 1_700_000_000,
  descendants: 37,
}

describe('normalizeStory', () => {
  it('нормализует историю с сайтом', () => {
    expect(normalizeStory(rawStory)).toEqual({
      id: 42,
      title: 'Show HN: Pulse',
      url: 'https://www.example.com/pulse',
      domain: 'example.com',
      by: 'alice',
      score: 128,
      time: 1_700_000_000,
      comments: 37,
      hnUrl: 'https://news.ycombinator.com/item?id=42',
    })
  })

  it('поддерживает Ask HN без url и с дефолтами', () => {
    const story = normalizeStory({
      id: 7,
      type: 'story',
      title: 'Ask HN: Как тестировать?',
      time: 100,
    })
    expect(story).toMatchObject({
      id: 7,
      url: null,
      domain: null,
      by: 'unknown',
      score: 0,
      comments: 0,
    })
  })

  it('отбрасывает нестандартные схемы url', () => {
    expect(normalizeStory({ ...rawStory, url: 'javascript:alert(1)' })?.url).toBeNull()
    expect(normalizeStory({ ...rawStory, url: 'ftp://example.com/file' })?.url).toBeNull()
  })

  it.each([
    ['удалённая', { ...rawStory, deleted: true }],
    ['мёртвая', { ...rawStory, dead: true }],
    ['комментарий, а не история', { ...rawStory, type: 'comment' }],
    ['без заголовка', { ...rawStory, title: '   ' }],
    ['без id', { ...rawStory, id: '42' }],
    ['без времени', { ...rawStory, time: null }],
    ['null', null],
    ['строка', 'story'],
  ])('возвращает null: %s', (_label, raw) => {
    expect(normalizeStory(raw)).toBeNull()
  })
})

describe('fetchFeedIds', () => {
  it('запрашивает нужный endpoint и фильтрует некорректные id', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse([1, '2', 3, null, 4.5, -1, 0, 5]))
    const ids = await fetchFeedIds('best', fetchImpl)
    expect(ids).toEqual([1, 3, 5])
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://hacker-news.firebaseio.com/v0/beststories.json',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
  })

  it('падает с HnApiError, если ответ не список', async () => {
    const fetchImpl: FetchLike = async () => jsonResponse({ stories: [] })
    await expect(fetchFeedIds('top', fetchImpl)).rejects.toThrow(
      new HnApiError('Hacker News вернул не список историй'),
    )
  })

  it('падает с HnApiError на HTTP-ошибке', async () => {
    const fetchImpl: FetchLike = async () => jsonResponse(null, 503)
    await expect(fetchFeedIds('new', fetchImpl)).rejects.toThrow('Hacker News ответил кодом 503')
  })

  it('падает с HnApiError на битом JSON', async () => {
    const fetchImpl: FetchLike = async () =>
      ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('bad json')
        },
      }) as unknown as Response
    await expect(fetchFeedIds('top', fetchImpl)).rejects.toThrow(
      'Hacker News вернул некорректный JSON',
    )
  })

  it('превращает сетевую ошибку в HnApiError', async () => {
    const fetchImpl: FetchLike = async () => {
      throw new TypeError('Failed to fetch')
    }
    await expect(fetchFeedIds('top', fetchImpl)).rejects.toThrow(
      'Не удалось связаться с Hacker News',
    )
  })

  it('пробрасывает ошибку отмены без подмены', async () => {
    const controller = new AbortController()
    controller.abort()
    const abortError = new DOMException('Aborted', 'AbortError')
    const fetchImpl: FetchLike = async () => {
      throw abortError
    }
    await expect(fetchFeedIds('top', fetchImpl, controller.signal)).rejects.toBe(abortError)
  })
})

describe('fetchStory', () => {
  it('загружает и нормализует историю по id', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => jsonResponse(rawStory))
    const story = await fetchStory(42, fetchImpl)
    expect(fetchImpl).toHaveBeenCalledWith(
      itemEndpoint(42),
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(story?.title).toBe('Show HN: Pulse')
  })

  it('возвращает null для удалённой истории', async () => {
    const fetchImpl: FetchLike = async () => jsonResponse(null)
    await expect(fetchStory(42, fetchImpl)).resolves.toBeNull()
  })
})
