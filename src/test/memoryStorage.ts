import type { KeyValueStorage } from '../data/cache'

export interface MemoryStorage extends KeyValueStorage {
  dump: () => Record<string, string>
}

export function createMemoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    key(index) {
      return [...map.keys()][index] ?? null
    },
    getItem(key) {
      return map.get(key) ?? null
    },
    setItem(key, value) {
      map.set(key, value)
    },
    removeItem(key) {
      map.delete(key)
    },
    dump() {
      return Object.fromEntries(map)
    },
  }
}

export function createThrowingStorage(): KeyValueStorage {
  return {
    length: 0,
    key: () => null,
    getItem: () => {
      throw new Error('storage disabled')
    },
    setItem: () => {
      throw new Error('quota exceeded')
    },
    removeItem: () => {
      throw new Error('storage disabled')
    },
  }
}
