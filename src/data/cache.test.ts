import { describe, expect, it } from 'vitest'
import { createMemoryStorage, createThrowingStorage } from '../test/memoryStorage'
import {
  CACHE_PREFIX,
  clearCache,
  isFresh,
  readCache,
  writeCache,
} from './cache'

describe('cache', () => {
  it('сохраняет и читает значение с временем обновления', () => {
    const storage = createMemoryStorage()
    writeCache(storage, `${CACHE_PREFIX}feed:top`, [1, 2, 3], 1000)
    expect(readCache<number[]>(storage, `${CACHE_PREFIX}feed:top`)).toEqual({
      value: [1, 2, 3],
      updatedAt: 1000,
    })
  })

  it('возвращает null для отсутствующего ключа, битого JSON и неверной формы', () => {
    const storage = createMemoryStorage({
      [`${CACHE_PREFIX}broken`]: '{not json',
      [`${CACHE_PREFIX}novalue`]: JSON.stringify({ updatedAt: 10 }),
      [`${CACHE_PREFIX}badtime`]: JSON.stringify({ value: 1, updatedAt: 'now' }),
      [`${CACHE_PREFIX}null`]: 'null',
    })
    expect(readCache(storage, `${CACHE_PREFIX}missing`)).toBeNull()
    expect(readCache(storage, `${CACHE_PREFIX}broken`)).toBeNull()
    expect(readCache(storage, `${CACHE_PREFIX}novalue`)).toBeNull()
    expect(readCache(storage, `${CACHE_PREFIX}badtime`)).toBeNull()
    expect(readCache(storage, `${CACHE_PREFIX}null`)).toBeNull()
  })

  it('не падает без хранилища и при исключениях хранилища', () => {
    const throwing = createThrowingStorage()
    expect(readCache(null, 'any')).toBeNull()
    expect(readCache(throwing, 'any')).toBeNull()
    expect(() => writeCache(null, 'any', 1, 1)).not.toThrow()
    expect(() => writeCache(throwing, 'any', 1, 1)).not.toThrow()
    expect(() => clearCache(null)).not.toThrow()
    expect(() => clearCache(throwing)).not.toThrow()
  })

  it('isFresh учитывает TTL и границы', () => {
    const entry = { updatedAt: 1000 }
    expect(isFresh(entry, 1000, 5000)).toBe(true)
    expect(isFresh(entry, 5999, 5000)).toBe(true)
    expect(isFresh(entry, 6000, 5000)).toBe(false)
    expect(isFresh(entry, 100, 5000)).toBe(false)
  })

  it('clearCache удаляет только ключи кэша Pulse', () => {
    const storage = createMemoryStorage({
      [`${CACHE_PREFIX}feed:top`]: '{}',
      [`${CACHE_PREFIX}story:1`]: '{}',
      'pulse.bookmarks.v1': '[]',
      'other.app': 'keep',
    })
    clearCache(storage)
    expect(storage.dump()).toEqual({
      'pulse.bookmarks.v1': '[]',
      'other.app': 'keep',
    })
  })
})
