import { expect, test, type Page } from '@playwright/test'

const API = 'https://hacker-news.firebaseio.com/v0/**'

interface ApiMock {
  feeds?: Partial<Record<'top' | 'new' | 'best', number[]>>
  failAll?: boolean
  titles?: Record<number, string>
}

function rawItem(id: number, title?: string) {
  return {
    id,
    type: 'story',
    title: title ?? `История Pulse ${id}`,
    url: `https://example.com/pulse/${id}`,
    by: `author${id}`,
    score: id * 13,
    time: Math.floor(Date.now() / 1000) - id * 60,
    descendants: id * 2,
  }
}

async function mockHnApi(page: Page, options: ApiMock = {}) {
  const state: ApiMock = {
    feeds: {
      top: Array.from({ length: 20 }, (_, index) => index + 1),
      new: [101, 102],
      best: [201, 202, 203],
      ...options.feeds,
    },
    failAll: options.failAll ?? false,
    titles: options.titles ?? {},
  }
  const itemRequests: number[] = []

  await page.route(API, async (route) => {
    const url = route.request().url()
    const headers = { 'access-control-allow-origin': '*' }
    if (state.failAll) {
      await route.abort('failed')
      return
    }
    const feed = /\/(top|new|best)stories\.json$/.exec(url)?.[1] as
      | 'top'
      | 'new'
      | 'best'
      | undefined
    if (feed) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers,
        body: JSON.stringify(state.feeds?.[feed] ?? []),
      })
      return
    }
    const item = /\/item\/(\d+)\.json$/.exec(url)
    if (item) {
      const id = Number(item[1])
      itemRequests.push(id)
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers,
        body: JSON.stringify(rawItem(id, state.titles?.[id])),
      })
      return
    }
    await route.fulfill({ status: 404, headers, body: 'null' })
  })

  return { state, itemRequests }
}

test.describe('Pulse — Hacker News reader', () => {
  test('загружает ленту, переключает разделы и догружает страницы', async ({ page }) => {
    const api = await mockHnApi(page)
    await page.goto('/')

    await expect(page).toHaveTitle(/Pulse/)
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    await expect(page.getByText('показано 8 из 20')).toBeVisible()
    await expect(page.getByText('обновлено только что')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'История Pulse 9', exact: true })).toBeHidden()
    expect([...api.itemRequests].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])

    await page.getByRole('button', { name: 'Загрузить ещё 8' }).click()
    await expect(page.getByRole('heading', { name: 'История Pulse 16', exact: true })).toBeVisible()
    await expect(page.getByText('показано 16 из 20')).toBeVisible()
    await expect(page.getByText('Страница 2 · всего в ленте 20 историй')).toBeVisible()

    await page.getByRole('button', { name: 'Загрузить ещё 4' }).click()
    await expect(page.getByRole('heading', { name: 'История Pulse 20', exact: true })).toBeVisible()
    await expect(page.getByText('показано 20 из 20')).toBeVisible()
    await expect(page.getByText(/Вы дошли до конца ленты — 20 историй/)).toBeVisible()
    await expect(page.getByRole('button', { name: /Загрузить ещё/ })).toHaveCount(0)

    const nav = page.getByRole('navigation', { name: 'Разделы' })
    await nav.getByRole('button', { name: 'Новые' }).click()
    await expect(page.getByRole('heading', { name: 'История Pulse 101', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toHaveCount(0)
    await expect(page.getByText('только что с сервера')).toBeVisible()

    await nav.getByRole('button', { name: 'Лучшие' }).click()
    await expect(page.getByRole('heading', { name: 'История Pulse 201', exact: true })).toBeVisible()
    await expect(page.getByText('показано 3 из 3')).toBeVisible()
  })

  test('сохраняет закладки после перезагрузки и показывает их отдельной вкладкой', async ({ page }) => {
    await mockHnApi(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Добавить в закладки: История Pulse 1' }).click()
    await expect(
      page.getByRole('button', { name: 'Убрать из закладок: История Pulse 1' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Добавить в закладки: История Pulse 3' }).click()

    const nav = page.getByRole('navigation', { name: 'Разделы' })
    await expect(nav.getByRole('button', { name: /Закладки/ })).toContainText('2')

    await page.reload()
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    await expect(nav.getByRole('button', { name: /Закладки/ })).toContainText('2')

    await nav.getByRole('button', { name: /Закладки/ }).click()
    const region = page.getByRole('region', { name: 'Закладки' })
    await expect(region.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    await expect(region.getByRole('heading', { name: 'История Pulse 3', exact: true })).toBeVisible()
    await expect(region.locator('article')).toHaveCount(2)

    const stored = await page.evaluate(() => localStorage.getItem('pulse.bookmarks.v1'))
    expect(stored).toContain('История Pulse 1')
    expect(stored).toContain('История Pulse 3')

    await region.getByRole('button', { name: 'Убрать из закладок: История Pulse 1' }).click()
    await expect(region.locator('article')).toHaveCount(1)
    await expect(region.getByRole('heading', { name: 'История Pulse 1', exact: true })).toHaveCount(0)
  })

  test('показывает ошибку сети и восстанавливается по кнопке повтора', async ({ page }) => {
    const api = await mockHnApi(page, { failAll: true })
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'Лента не отвечает', exact: true })).toBeVisible()
    await expect(page.getByText('Не удалось связаться с Hacker News')).toBeVisible()

    api.state.failAll = false
    await page.getByRole('button', { name: 'Попробовать снова' }).click()
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    await expect(page.getByText('показано 8 из 20')).toBeVisible()
  })

  test('работает офлайн после первого визита: shell, кэш ленты и закладки', async ({
    page,
    context,
  }) => {
    await mockHnApi(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()

    // Ждём, пока service worker закэширует оболочку и ассеты.
    await page.waitForFunction(async () => {
      const registration = await navigator.serviceWorker.ready
      if (!registration.active) return false
      const keys = await caches.keys()
      const cache = await caches.open(keys[0] ?? 'pulse-shell-v1')
      const requests = await cache.keys()
      return requests.some((request) => /\/assets\/index-.*\.js$/.test(request.url))
    })

    await page.reload()
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = localStorage.getItem('pulse.cache.v1:feed:top')
          return raw ? (JSON.parse(raw) as { value: number[] }).value.length : 0
        }),
      )
      .toBe(20)

    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    // Playwright setOffline не меняет navigator.onLine, поэтому проверяем реакцию UI на событие.
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await expect(page.getByTestId('connection')).toContainText('офлайн')
    await expect(
      page.getByText(/показаны сохранённые данные|Сети нет — Pulse показывает кэш/).first(),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Добавить в закладки: История Pulse 2' }).click()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'История Pulse 1', exact: true })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Разделы' })
    await expect(nav.getByRole('button', { name: /Закладки/ })).toContainText('1')
    await nav.getByRole('button', { name: /Закладки/ }).click()
    await expect(page.getByRole('heading', { name: 'История Pulse 2', exact: true })).toBeVisible()

    await context.setOffline(false)
  })
})
