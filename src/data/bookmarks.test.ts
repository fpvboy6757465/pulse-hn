import { describe, expect, it } from 'vitest'
import type { Story } from '../domain/types'
import { createMemoryStorage, createThrowingStorage } from '../test/memoryStorage'
import {
  BOOKMARKS_KEY,
  isStory,
  loadBookmarks,
  removeBookmark,
  saveBookmarks,
  toggleBookmark,
} from './bookmarks'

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

describe('bookmarks', () => {
  it('сохраняет и загружает закладки', () => {
    const storage = createMemoryStorage()
    const stories = [makeStory(1), makeStory(2)]
    saveBookmarks(stories, storage)
    expect(loadBookmarks(storage)).toEqual(stories)
  })

  it('возвращает пустой список без хранилища, для битых данных и исключений', () => {
    expect(loadBookmarks(null)).toEqual([])
    expect(loadBookmarks(createMemoryStorage())).toEqual([])
    expect(loadBookmarks(createMemoryStorage({ [BOOKMARKS_KEY]: '{bad' }))).toEqual([])
    expect(loadBookmarks(createMemoryStorage({ [BOOKMARKS_KEY]: '{"a":1}' }))).toEqual([])
    expect(loadBookmarks(createThrowingStorage())).toEqual([])
    expect(() => saveBookmarks([makeStory(1)], createThrowingStorage())).not.toThrow()
    expect(() => saveBookmarks([makeStory(1)], null)).not.toThrow()
  })

  it('отфильтровывает повреждённые элементы и дубликаты id', () => {
    const storage = createMemoryStorage({
      [BOOKMARKS_KEY]: JSON.stringify([
        makeStory(1),
        { ...makeStory(2), title: 123 },
        makeStory(1, 'Дубль'),
        makeStory(3),
        null,
      ]),
    })
    expect(loadBookmarks(storage).map((story) => story.id)).toEqual([1, 3])
  })

  it('isStory проверяет обязательные поля', () => {
    expect(isStory(makeStory(1))).toBe(true)
    expect(isStory({ ...makeStory(1), url: null, domain: null })).toBe(true)
    expect(isStory(null)).toBe(false)
    expect(isStory({ ...makeStory(1), score: '10' })).toBe(false)
  })

  it('toggleBookmark добавляет в начало и убирает существующую', () => {
    const first = makeStory(1)
    const second = makeStory(2)
    const once = toggleBookmark([first], second)
    expect(once.map((story) => story.id)).toEqual([2, 1])
    const twice = toggleBookmark(once, second)
    expect(twice.map((story) => story.id)).toEqual([1])
  })

  it('removeBookmark удаляет по id, не трогая остальные', () => {
    const list = [makeStory(1), makeStory(2), makeStory(3)]
    expect(removeBookmark(list, 2).map((story) => story.id)).toEqual([1, 3])
    expect(removeBookmark(list, 99)).toHaveLength(3)
  })
})
