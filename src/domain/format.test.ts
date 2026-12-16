import { describe, expect, it } from 'vitest'
import { formatNumber, pluralize, storyDomain, timeAgo } from './format'

describe('pluralize', () => {
  const forms = ['история', 'истории', 'историй'] as const

  it.each([
    [1, 'история'],
    [21, 'история'],
    [101, 'история'],
    [2, 'истории'],
    [3, 'истории'],
    [4, 'истории'],
    [22, 'истории'],
    [0, 'историй'],
    [5, 'историй'],
    [11, 'историй'],
    [12, 'историй'],
    [14, 'историй'],
    [111, 'историй'],
  ])('для %i выбирает «%s»', (count, expected) => {
    expect(pluralize(count, ...forms)).toBe(expected)
  })
})

describe('formatNumber', () => {
  it('группирует разряды по-русски', () => {
    expect(formatNumber(1284)).toMatch(/^1\s284$/)
    expect(formatNumber(42)).toBe('42')
  })
})

describe('timeAgo', () => {
  const now = 1_800_000_000_000 // мс
  const nowSec = now / 1000

  it('только что — меньше минуты и для времени из будущего', () => {
    expect(timeAgo(nowSec, now)).toBe('только что')
    expect(timeAgo(nowSec - 59, now)).toBe('только что')
    expect(timeAgo(nowSec + 30, now)).toBe('только что')
  })

  it('минуты с правильными формами слова', () => {
    expect(timeAgo(nowSec - 60, now)).toBe('1 минуту назад')
    expect(timeAgo(nowSec - 120, now)).toBe('2 минуты назад')
    expect(timeAgo(nowSec - 300, now)).toBe('5 минут назад')
    expect(timeAgo(nowSec - 11 * 60, now)).toBe('11 минут назад')
    expect(timeAgo(nowSec - 21 * 60, now)).toBe('21 минуту назад')
  })

  it('часы и дни', () => {
    expect(timeAgo(nowSec - 3600, now)).toBe('1 час назад')
    expect(timeAgo(nowSec - 2 * 3600, now)).toBe('2 часа назад')
    expect(timeAgo(nowSec - 5 * 3600, now)).toBe('5 часов назад')
    expect(timeAgo(nowSec - 86400, now)).toBe('1 день назад')
    expect(timeAgo(nowSec - 2 * 86400, now)).toBe('2 дня назад')
    expect(timeAgo(nowSec - 11 * 86400, now)).toBe('11 дней назад')
    expect(timeAgo(nowSec - 21 * 86400, now)).toBe('21 день назад')
  })

  it('после 30 дней показывает дату', () => {
    const old = Math.floor(new Date('2026-10-05T12:00:00Z').getTime() / 1000)
    const label = timeAgo(old, now)
    expect(label).toMatch(/2026/)
    expect(label).not.toContain('назад')
  })
})

describe('storyDomain', () => {
  it('извлекает домен без www', () => {
    expect(storyDomain('https://www.example.com/path?q=1')).toBe('example.com')
    expect(storyDomain('http://sub.domain.org/a')).toBe('sub.domain.org')
  })

  it('возвращает null для пустых и некорректных адресов', () => {
    expect(storyDomain(null)).toBeNull()
    expect(storyDomain('')).toBeNull()
    expect(storyDomain('not a url')).toBeNull()
  })
})
