import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'script-guard-desk:entries'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function seedFallback(): Record<string, EntryRow[]> {
  return clone(SEED_ROWS)
}

/** 始终从磁盘（localStorage）读取最新数据，并与示例种子按模块合并。 */
function readDisk(): Record<string, EntryRow[]> {
  const fallback = seedFallback()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readDisk()
  }
  return cache
}

/** 丢弃内存缓存，下一次读取回到 localStorage 最新内容（用于跨标签页同步）。 */
export function refreshCache(): Record<string, EntryRow[]> {
  cache = readDisk()
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

/** 读取某个模块的最新行（绕过可能过期的内存缓存）。 */
export function freshListRows(key: string): EntryRow[] {
  return refreshCache()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  // 关键：写入前先读磁盘，把另一个标签页刚提交的其它模块记录保留下来，
  // 不能用本标签页的旧缓存整体覆盖（跨页办理沙箱变更的场景）。
  const disk = readDisk()
  const next = { ...disk, [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}
