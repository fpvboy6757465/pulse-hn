export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  readonly length: number
  key(index: number): string | null
}

export interface CacheEntry<T> {
  value: T
  updatedAt: number
}

export const CACHE_PREFIX = 'pulse.cache.v1:'

export function getBrowserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function readCache<T>(
  storage: KeyValueStorage | null,
  key: string,
): CacheEntry<T> | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const candidate = parsed as Record<string, unknown>
    if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) return null
    if (!('value' in candidate)) return null
    return { value: candidate.value as T, updatedAt: candidate.updatedAt }
  } catch {
    return null
  }
}

export function writeCache<T>(
  storage: KeyValueStorage | null,
  key: string,
  value: T,
  updatedAt: number,
): void {
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify({ value, updatedAt } satisfies CacheEntry<T>))
  } catch {
    // Переполнение квоты или приватный режим: кэш просто не сохраняется.
  }
}

export function isFresh(entry: { updatedAt: number }, now: number, ttlMs: number): boolean {
  const age = now - entry.updatedAt
  return age >= 0 && age < ttlMs
}

export function clearCache(storage: KeyValueStorage | null = getBrowserStorage()): void {
  if (!storage) return
  try {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(CACHE_PREFIX)) keys.push(key)
    }
    keys.forEach((key) => storage.removeItem(key))
  } catch {
    // ignore
  }
}
