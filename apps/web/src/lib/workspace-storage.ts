import type { CloudCommand, CloudIntent, Snapshot } from '../cloud.ts'

export const SNAPSHOT_CACHE_KEY = 'raahat-last-snapshot-v1'
export const PENDING_CMD_KEY = 'raahat-pending-command-v1'
export const CACHED_PUBLIC_NEEDS_KEY = 'raahat-cached-public-needs-v1'
export const PENDING_PLATFORM_OPS_KEY = 'raahat-pending-platform-ops-v1'
export const PRIVATE_NOTIFICATIONS_KEY = 'raahat-private-notifications-v1'
export const ACTIVE_RUN_ID = 'RUN#BR-001'

const WORKSPACE_STORAGE_PREFIXES = [
  'raahat-last-snapshot',
  'raahat-pending-command',
  'raahat-pending-platform-ops',
  'raahat-private-notifications',
  'raahat-draft',
  'raahat-onboarding-profile',
  'raahat-donation-draft',
  'raahat-auth-intent',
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

export interface PendingPlatformOp {
  userId: string
  operationId: string
  kind: 'submit_contribution' | 'record_intake' | 'deliver_batch' | 'record_external' | 'verify_handover'
  targetId: string
  expectedVersion: number
  payloadJson: string
  createdAtIso: string
}

export function loadPendingPlatformOps(userId: string, storage?: StorageLike): PendingPlatformOp[] {
  const store = defaultStorage(storage)
  if (!store || !userId) return []
  try {
    const raw = store.getItem(`${PENDING_PLATFORM_OPS_KEY}:${userId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is PendingPlatformOp =>
        Boolean(item && typeof item === 'object' && (item as PendingPlatformOp).userId === userId && (item as PendingPlatformOp).operationId),
    )
  } catch {
    return []
  }
}

export function enqueuePendingPlatformOp(op: PendingPlatformOp, storage?: StorageLike): PendingPlatformOp[] {
  const store = defaultStorage(storage)
  const existing = loadPendingPlatformOps(op.userId, storage)
  if (existing.some(item => item.operationId === op.operationId)) return existing
  const next = [...existing, op].slice(-20)
  if (store) {
    try {
      store.setItem(`${PENDING_PLATFORM_OPS_KEY}:${op.userId}`, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors.
    }
  }
  return next
}

export function removePendingPlatformOp(userId: string, operationId: string, storage?: StorageLike): PendingPlatformOp[] {
  const store = defaultStorage(storage)
  const next = loadPendingPlatformOps(userId, storage).filter(op => op.operationId !== operationId)
  if (store) {
    try {
      if (next.length === 0) store.removeItem(`${PENDING_PLATFORM_OPS_KEY}:${userId}`)
      else store.setItem(`${PENDING_PLATFORM_OPS_KEY}:${userId}`, JSON.stringify(next))
    } catch {
      // Ignore storage errors.
    }
  }
  return next
}

export function assertDeviceFreshForMutation(input: {
  isOnline: boolean
  outageSimulated?: boolean
  expectedVersion: number
  latestKnownVersion?: number | null
}): { ok: true } | { ok: false; code: 'OFFLINE_QUEUED_NEEDED' | 'STALE_DEVICE_STATE'; message: string } {
  if (!input.isOnline || input.outageSimulated) {
    return {
      ok: false,
      code: 'OFFLINE_QUEUED_NEEDED',
      message: 'Connection is offline. Draft/action saved with its operation ID — reconnect and refresh before syncing.',
    }
  }
  if (
    typeof input.latestKnownVersion === 'number' &&
    input.expectedVersion < input.latestKnownVersion
  ) {
    return {
      ok: false,
      code: 'STALE_DEVICE_STATE',
      message: `Local view is stale (v${input.expectedVersion} vs server v${input.latestKnownVersion}). Refresh live counts before submitting.`,
    }
  }
  return { ok: true }
}

export async function reconcilePendingPlatformOps(
  userId: string,
  replayFn: (op: PendingPlatformOp) => Promise<{ ok: boolean; code?: string; dropFromQueue?: boolean }>,
  storage?: StorageLike,
): Promise<{ replayed: number; cleared: number; remaining: number }> {
  const ops = loadPendingPlatformOps(userId, storage)
  let replayed = 0
  let cleared = 0
  for (const op of ops) {
    const res = await replayFn(op)
    replayed += 1
    if (res.ok || res.dropFromQueue || res.code === 'CONFLICT' || res.code === 'INVALID_INPUT') {
      removePendingPlatformOp(userId, op.operationId, storage)
      cleared += 1
    }
  }
  return {
    replayed,
    cleared,
    remaining: loadPendingPlatformOps(userId, storage).length,
  }
}

export interface DatedPublicNeedsCache<T = unknown> {
  cachedAtIso: string
  items: T[]
}

export function saveDatedPublicNeedsCache<T>(items: T[], cachedAtIso = new Date().toISOString(), storage?: StorageLike): void {
  const store = defaultStorage(storage)
  if (!store) return
  try {
    store.setItem(CACHED_PUBLIC_NEEDS_KEY, JSON.stringify({ cachedAtIso, items }))
  } catch {
    // Ignore storage errors.
  }
}

export function loadDatedPublicNeedsCache<T>(storage?: StorageLike): DatedPublicNeedsCache<T> | null {
  const store = defaultStorage(storage)
  if (!store) return null
  try {
    const raw = store.getItem(CACHED_PUBLIC_NEEDS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DatedPublicNeedsCache<T>>
    if (typeof parsed?.cachedAtIso === 'string' && Array.isArray(parsed?.items)) {
      return { cachedAtIso: parsed.cachedAtIso, items: parsed.items }
    }
  } catch {
    return null
  }
  return null
}

export interface StoredNotificationEnvelope {
  id: string
  eventId?: string
  recipientSub?: string
  createdAtIso?: string
  read: boolean
  readAtIso?: string
}

export function mergeDeduplicatedNotifications<T extends StoredNotificationEnvelope>(
  existing: T[],
  incoming: T[],
  maxItems = 60,
): T[] {
  const byKey = new Map<string, T>()
  const addItem = (item: T) => {
    const key = item.eventId ? `${item.recipientSub ?? ''}:${item.eventId}` : item.id
    const prev = byKey.get(key)
    if (!prev) {
      byKey.set(key, item)
      return
    }
    byKey.set(key, {
      ...prev,
      ...item,
      read: prev.read || item.read,
      readAtIso: item.readAtIso ?? prev.readAtIso,
    })
  }
  for (const item of existing) addItem(item)
  for (const item of incoming) addItem(item)
  return Array.from(byKey.values())
    .sort((a, b) => (b.createdAtIso ?? '').localeCompare(a.createdAtIso ?? ''))
    .slice(0, maxItems)
}

export function loadPrivateNotificationsCache<T extends StoredNotificationEnvelope>(
  userId: string | null | undefined,
  storage?: StorageLike,
): T[] {
  if (!userId) return []
  const store = defaultStorage(storage)
  if (!store) return []
  try {
    const raw = store.getItem(`${PRIVATE_NOTIFICATIONS_KEY}:${userId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { userId?: string; items?: unknown } | null
    if (parsed?.userId !== userId || !Array.isArray(parsed.items)) return []
    return parsed.items as T[]
  } catch {
    return []
  }
}

export function savePrivateNotificationsCache<T extends StoredNotificationEnvelope>(
  userId: string | null | undefined,
  items: T[],
  storage?: StorageLike,
): void {
  if (!userId) return
  const store = defaultStorage(storage)
  if (!store) return
  try {
    store.setItem(
      `${PRIVATE_NOTIFICATIONS_KEY}:${userId}`,
      JSON.stringify({ userId, items: items.slice(0, 60) }),
    )
  } catch {
    // Ignore storage errors.
  }
}
