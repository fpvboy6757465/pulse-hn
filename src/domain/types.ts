export type FeedType = 'top' | 'new' | 'best'

export interface FeedDefinition {
  id: FeedType
  label: string
  hint: string
}

export const FEEDS: FeedDefinition[] = [
  { id: 'top', label: 'Топ', hint: 'самые обсуждаемые' },
  { id: 'new', label: 'Новые', hint: 'только что с сервера' },
  { id: 'best', label: 'Лучшие', hint: 'высокий рейтинг' },
]

export function isFeedType(value: string | null): value is FeedType {
  return value === 'top' || value === 'new' || value === 'best'
}

export interface Story {
  id: number
  title: string
  url: string | null
  domain: string | null
  by: string
  score: number
  time: number
  comments: number
  hnUrl: string
}
