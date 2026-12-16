import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import type { FetchLike } from './data/hnApi'
import { FEED_TTL_MS, feedCacheKey, storyCacheKey } from './data/feedService'
import type { FeedType, Story } from './domain/types'

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response
}

const rawItem = (id: number, title = `История номер ${id}`) => ({
  id,
  type: 'story',
  title,
  url: `https://example.com/${id}`,
  by: 'tester',
  score: id * 7,
  time: Math.floor(Date.now() / 1000) - 120,
  descendants: id,
})

function makeStory(id: number, title = `История номер ${id}`): Story {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    domain: 'example.com',
    by: 'tester',
    score: id * 7,
    time: 1_700_000_000,
    comments: id,
    hnUrl: `https://news.ycombinator.com/item?id=${id}`,
  }
}

interface ApiOptions {
  feeds: Record<FeedType, number[]>
  titles?: Record<number, string>
  failItems?: Set<number>
  failAll?: boolean
}

function createApi(options: ApiOptions) {
  const state = { ...options, failAll: options.failAll ?? false }
  const fetchImpl: FetchLike = async (input) => {
    const url = String(input)
    const feed = /\/(top|new|best)stories\.json$/.exec(url)?.[1] as FeedType | undefined
    if (feed) {
      if (state.failAll) throw new TypeError('Failed to fetch')
      return jsonResponse(state.feeds[feed])
    }
    const item = /\/item\/(\d+)\.json$/.exec(url)
    if (item) {
      if (state.failAll) throw new TypeError('Failed to fetch')
      const id = Number(item[1])
      if (state.failItems?.has(id)) throw new TypeError('Failed to fetch')
      const title = state.titles?.[id]
      return jsonResponse(rawItem(id, title ?? `История номер ${id}`))
    }
    return jsonResponse(null, 404)
  }
  return { state, fetchImpl }
}

function storyRequests(fetchMock: ReturnType<typeof vi.fn>): number[] {
  return fetchMock.mock.calls
    .map(([input]) => /\/item\/(\d+)\.json$/.exec(String(input))?.[1])
    .filter((value): value is string => Boolean(value))
    .map(Number)
}

const topIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('показывает первую страницу ленты и догружает остальные по кнопке', async () => {
    const api = createApi({ feeds: { top: topIds, new: [21, 22], best: [31] } })
    const fetchMock = vi.fn(api.fetchImpl)
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
    expect(screen.getByText('показано 8 из 12')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'История номер 8' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'История номер 9' })).not.toBeInTheDocument()
    expect(storyRequests(fetchMock).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])

    const loadMore = screen.getByRole('button', { name: 'Загрузить ещё 4' })
    await user.click(loadMore)

    expect(await screen.findByRole('heading', { name: 'История номер 12' })).toBeInTheDocument()
    expect(screen.getByText('показано 12 из 12')).toBeInTheDocument()
    expect(screen.getByText(/Вы дошли до конца ленты — 12 историй/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Загрузить ещё/ })).not.toBeInTheDocument()
    expect(storyRequests(fetchMock).sort((a, b) => a - b)).toEqual(topIds)
  })

  it('переключает ленты Топ / Новые / Лучшие', async () => {
    const api = createApi({ feeds: { top: [1], new: [21], best: [31] } })
    vi.stubGlobal('fetch', vi.fn(api.fetchImpl))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Разделы' })

    await user.click(within(nav).getByRole('button', { name: 'Новые' }))
    expect(await screen.findByRole('heading', { name: 'История номер 21' })).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Новые' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByText('только что с сервера')).toBeInTheDocument()

    await user.click(within(nav).getByRole('button', { name: 'Лучшие' }))
    expect(await screen.findByRole('heading', { name: 'История номер 31' })).toBeInTheDocument()
    expect(screen.getByText('высокий рейтинг')).toBeInTheDocument()
  })

  it('сохраняет закладки между запусками и показывает их во вкладке', async () => {
    const api = createApi({ feeds: { top: [1, 2], new: [], best: [] } })
    vi.stubGlobal('fetch', vi.fn(api.fetchImpl))
    const user = userEvent.setup()
    const { unmount } = render(<App />)

    expect(await screen.findByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Добавить в закладки: История номер 1' }))
    expect(
      screen.getByRole('button', { name: 'Убрать из закладок: История номер 1' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('pulse.bookmarks.v1')).toContain('История номер 1')

    const nav = screen.getByRole('navigation', { name: 'Разделы' })
    const bookmarksTab = within(nav).getByRole('button', { name: /Закладки/ })
    expect(bookmarksTab).toHaveTextContent('1')
    await user.click(bookmarksTab)
    expect(screen.getByRole('region', { name: 'Закладки' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()

    unmount()
    render(<App />)
    const restoredNav = screen.getByRole('navigation', { name: 'Разделы' })
    expect(within(restoredNav).getByRole('button', { name: /Закладки/ })).toHaveTextContent('1')
    await user.click(within(restoredNav).getByRole('button', { name: /Закладки/ }))
    expect(screen.getByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Убрать из закладок: История номер 1' }))
    expect(screen.getByRole('heading', { name: 'Закладок пока нет' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Открыть ленту' }))
    expect(await screen.findByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
  })

  it('показывает ошибку и восстанавливается по кнопке «Попробовать снова»', async () => {
    const api = createApi({ feeds: { top: [1], new: [], best: [] }, failAll: true })
    vi.stubGlobal('fetch', vi.fn(api.fetchImpl))
    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Лента не отвечает' })).toBeInTheDocument()
    expect(screen.getByText('Не удалось связаться с Hacker News')).toBeInTheDocument()

    api.state.failAll = false
    await user.click(screen.getByRole('button', { name: 'Попробовать снова' }))
    expect(await screen.findByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
  })

  it('сообщает о частично недоступных историях и продолжает показывать остальные', async () => {
    const api = createApi({
      feeds: { top: [1, 2], new: [], best: [] },
      failItems: new Set([1]),
    })
    vi.stubGlobal('fetch', vi.fn(api.fetchImpl))
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'История номер 2' })).toBeInTheDocument()
    expect(
      await screen.findByText('Не удалось загрузить 1 историю. Попробуйте обновить.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'История номер 1' })).not.toBeInTheDocument()
  })

  it('открывает свежий кэш без единого сетевого запроса', async () => {
    const now = Date.now()
    localStorage.setItem(
      feedCacheKey('top'),
      JSON.stringify({ value: [1, 2], updatedAt: now }),
    )
    localStorage.setItem(
      storyCacheKey(1),
      JSON.stringify({ value: makeStory(1), updatedAt: now }),
    )
    localStorage.setItem(
      storyCacheKey(2),
      JSON.stringify({ value: makeStory(2), updatedAt: now }),
    )
    const fetchMock = vi.fn<FetchLike>(async () => {
      throw new TypeError('offline')
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<App />)

    expect(screen.getByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('показано 2 из 2')).toBeInTheDocument()
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('показывает устаревший кэш с предупреждением, если сеть недоступна', async () => {
    const now = Date.now()
    const old = now - FEED_TTL_MS - 60_000
    localStorage.setItem(feedCacheKey('top'), JSON.stringify({ value: [1], updatedAt: old }))
    localStorage.setItem(storyCacheKey(1), JSON.stringify({ value: makeStory(1), updatedAt: old }))
    vi.stubGlobal(
      'fetch',
      vi.fn<FetchLike>(async () => {
        throw new TypeError('offline')
      }),
    )

    render(<App />)

    expect(screen.getByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
    expect(
      await screen.findByText('Не удалось обновить ленту — показаны сохранённые данные.'),
    ).toBeInTheDocument()
  })

  it('реагирует на потерю и возврат сети', async () => {
    const api = createApi({ feeds: { top: [1], new: [], best: [] } })
    vi.stubGlobal('fetch', vi.fn(api.fetchImpl))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'История номер 1' })).toBeInTheDocument()
    expect(screen.getByTestId('connection')).toHaveTextContent('онлайн')

    window.dispatchEvent(new Event('offline'))
    expect(await screen.findByTestId('connection')).toHaveTextContent('офлайн')
    expect(
      screen.getByText('Сети нет — Pulse показывает кэш и сохранённые закладки.'),
    ).toBeInTheDocument()

    window.dispatchEvent(new Event('online'))
    expect(await screen.findByTestId('connection')).toHaveTextContent('онлайн')
    expect(
      screen.queryByText('Сети нет — Pulse показывает кэш и сохранённые закладки.'),
    ).not.toBeInTheDocument()
  })
})
