import { storyDomain } from '../domain/format'
import type { FeedType, Story } from '../domain/types'

export const HN_API_BASE = 'https://hacker-news.firebaseio.com/v0'
export const HN_WEB_BASE = 'https://news.ycombinator.com'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export class HnApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HnApiError'
  }
}

export function feedEndpoint(type: FeedType): string {
  return `${HN_API_BASE}/${type}stories.json`
}

export function itemEndpoint(id: number): string {
  return `${HN_API_BASE}/item/${id}.json`
}

async function fetchJson(url: string, fetchImpl: FetchLike, signal?: AbortSignal): Promise<unknown> {
  let response: Response
  try {
    response = await fetchImpl(url, { signal, headers: { Accept: 'application/json' } })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new HnApiError('Не удалось связаться с Hacker News')
  }
  if (!response.ok) {
    throw new HnApiError(`Hacker News ответил кодом ${response.status}`)
  }
  try {
    return (await response.json()) as unknown
  } catch {
    throw new HnApiError('Hacker News вернул некорректный JSON')
  }
}

/** Загружает список id историй для ленты. */
export async function fetchFeedIds(
  type: FeedType,
  fetchImpl: FetchLike = fetch,
  signal?: AbortSignal,
): Promise<number[]> {
  const data = await fetchJson(feedEndpoint(type), fetchImpl, signal)
  if (!Array.isArray(data)) {
    throw new HnApiError('Hacker News вернул не список историй')
  }
  return data.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Приводит ответ item/{id}.json к Story. Возвращает null для удалённых, мёртвых и не-историй. */
export function normalizeStory(raw: unknown): Story | null {
  if (!isRecord(raw)) return null
  if (raw.type !== 'story' || raw.deleted === true || raw.dead === true) return null
  if (typeof raw.id !== 'number' || typeof raw.title !== 'string' || raw.title.trim() === '') return null
  if (typeof raw.time !== 'number') return null
  const url = typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url) ? raw.url : null
  return {
    id: raw.id,
    title: raw.title.trim(),
    url,
    domain: storyDomain(url),
    by: typeof raw.by === 'string' && raw.by ? raw.by : 'unknown',
    score: typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0,
    time: raw.time,
    comments:
      typeof raw.descendants === 'number' && Number.isFinite(raw.descendants) ? raw.descendants : 0,
    hnUrl: `${HN_WEB_BASE}/item?id=${raw.id}`,
  }
}

/** Загружает и нормализует одну историю; null означает, что история нам не подходит. */
export async function fetchStory(
  id: number,
  fetchImpl: FetchLike = fetch,
  signal?: AbortSignal,
): Promise<Story | null> {
  const raw = await fetchJson(itemEndpoint(id), fetchImpl, signal)
  return normalizeStory(raw)
}
