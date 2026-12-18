import type { CloudCommand, CloudIntent, Snapshot } from '../cloud.ts'

export const SNAPSHOT_CACHE_KEY = 'raahat-last-snapshot-v1'
export const PENDING_CMD_KEY = 'raahat-pending-command-v1'
export const ACTIVE_RUN_ID = 'RUN#BR-001'

const WORKSPACE_STORAGE_PREFIXES = [
  'raahat-last-snapshot',
  'raahat-pending-command',
  'raahat-draft',
] as const

export interface StorageLike {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface CachedSnapshotRecord {
  userId: string
  runId: typeof ACTIVE_RUN_ID
  snapshot: Snapshot
  savedAt: number
}

export interface PendingCommandRecord {
  userId: string
  runId: typeof ACTIVE_RUN_ID
  operationId: string
  inputDigest: string
  command: CloudCommand
  createdAt: number
}

function defaultStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function stableInputDigest(intent: CloudIntent): string {
  const entries = Object.entries(intent)
    .filter(([key, value]) => key !== 'operationId' && value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(Object.fromEntries(entries))
}

export function loadCachedSnapshot(
  userId: string,
  storage?: StorageLike,
): { snapshot: Snapshot; savedAt: number } | null {
  const store = defaultStorage(storage)
  if (!store) return null
  try {
    const raw = store.getItem(`${SNAPSHOT_CACHE_KEY}:${userId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedSnapshotRecord> | null
    if (
      parsed?.userId === userId
      && parsed?.runId === ACTIVE_RUN_ID
      && parsed?.snapshot
      && typeof parsed.savedAt === 'number'
      && Array.isArray(parsed.snapshot.routes)
    ) {
      return { snapshot: parsed.snapshot, savedAt: parsed.savedAt }
    }
  } catch {
    // Ignore corrupt or unavailable cache.
  }
  return null
}

export function saveCachedSnapshot(
  userId: string,
  snapshot: Snapshot,
  savedAt: number,
  storage?: StorageLike,
): void {
  const store = defaultStorage(storage)
  if (!store) return
  try {
    const record: CachedSnapshotRecord = {
      userId,
      runId: ACTIVE_RUN_ID,
      snapshot,
      savedAt,
    }
    store.setItem(`${SNAPSHOT_CACHE_KEY}:${userId}`, JSON.stringify(record))
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
}

export function loadPendingCommand(userId: string, storage?: StorageLike): PendingCommandRecord | null {
  const store = defaultStorage(storage)
  if (!store) return null
  try {
    const raw = store.getItem(`${PENDING_CMD_KEY}:${userId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingCommandRecord> | null
    if (
      parsed?.userId === userId
      && parsed?.runId === ACTIVE_RUN_ID
      && parsed.operationId
      && parsed.command?.operationId === parsed.operationId
      && typeof parsed.inputDigest === 'string'
      && stableInputDigest(parsed.command) === parsed.inputDigest
    ) {
      return parsed as PendingCommandRecord
    }
  } catch {
    return null
  }
  return null
}

export function savePendingCommand(
  userId: string,
  record: PendingCommandRecord | null,
  storage?: StorageLike,
): void {
  const store = defaultStorage(storage)
  if (!store) return
  try {
    if (record) {
      if (record.userId !== userId || record.runId !== ACTIVE_RUN_ID) return
      store.setItem(`${PENDING_CMD_KEY}:${userId}`, JSON.stringify(record))
    } else {
      store.removeItem(`${PENDING_CMD_KEY}:${userId}`)
    }
  } catch {
    // Ignore storage errors.
  }
}

/** Purge cached workspace snapshots, pending commands, and drafts on shared-phone sign-out. */
export function purgeWorkspaceClientState(storage?: StorageLike): void {
  const store = defaultStorage(storage)
  if (!store) return
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i)
      if (key && WORKSPACE_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      store.removeItem(key)
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}
