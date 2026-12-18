import type { CloudCommand, Snapshot } from '../cloud.ts'

export interface StorageAdapter {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export interface ScopedSnapshotRecord {
  userId: string
  runKey: string
  savedAt: number
  snapshot: Snapshot
}

export interface DurablePendingCommand {
  userId: string
  runKey: string
  command: CloudCommand
  fingerprint: string
  createdAt: number
}

export interface DispatchDraft {
  userId: string
  runKey: string
  note: string
  updatedAt: number
}

const LEGACY_SNAPSHOT_KEY = 'raahat-last-snapshot-v1'
const LEGACY_PENDING_KEY = 'raahat-pending-command-v1'
const SCOPED_CACHE_PREFIX = 'raahat-dispatch-cache-v2:'
const SCOPED_PENDING_PREFIX = 'raahat-dispatch-pending-v2:'
const SCOPED_DRAFT_PREFIX = 'raahat-dispatch-draft-v2:'

function defaultStorage(): StorageAdapter | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function normalizeScope(userId: string | undefined | null, runKey: string | undefined | null) {
  const uid = (userId ?? '').trim()
  const run = (runKey ?? '').trim() || 'RUN#BR-001'
  return uid ? { userId: uid, runKey: run } : null
}

/**
 * Produces a deterministic fingerprint for a queued command so reload
 * reconciliation only replays the exact unchanged command input.
 */
export function commandFingerprint(command: CloudCommand): string {
  const extras = command as CloudCommand & Record<string, unknown>
  const parts = [
    command.action,
    String(command.version),
    command.bundleId,
    command.shelterId,
    String(extras.requestedTotal ?? ''),
    String(extras.destinationShelterId ?? ''),
    String(extras.returnReason ?? '').trim(),
    String(extras.returnedQuantity ?? ''),
    String(extras.item ?? ''),
    String(extras.quantity ?? ''),
    String(extras.urgency ?? ''),
    String(extras.hubName ?? '').trim(),
    String(extras.distanceKm ?? ''),
    String(extras.managerGroup ?? ''),
    String(extras.splitQuantity ?? ''),
    String(extras.receivedQuantity ?? ''),
    String(extras.missingQuantity ?? ''),
    String(extras.temporarilyClosed ?? ''),
    String(extras.acceptingUntil ?? ''),
    String(extras.gateNotes ?? '').trim(),
    String(extras.priorityReason ?? '').trim(),
    String(extras.exceptionId ?? ''),
    String(extras.exceptionDecision ?? ''),
  ]
  return parts.join('|')
}

export function saveScopedSnapshotCache(
  userId: string,
  runKey: string,
  snapshot: Snapshot,
  savedAt = Date.now(),
  storage: StorageAdapter | null = defaultStorage(),
): void {
  const scope = normalizeScope(userId, runKey)
  if (!scope || !storage) return
  try {
    const payload: ScopedSnapshotRecord = {
      userId: scope.userId,
      runKey: scope.runKey,
      savedAt,
      snapshot,
    }
    storage.setItem(`${SCOPED_CACHE_PREFIX}${scope.userId}`, JSON.stringify(payload))
  } catch {
    // Ignore storage quota errors on restricted phones.
  }
}

export function loadScopedSnapshotCache(
  userId: string,
  runKey: string,
  storage: StorageAdapter | null = defaultStorage(),
): { snapshot: Snapshot; savedAt: number } | null {
  const scope = normalizeScope(userId, runKey)
  if (!scope || !storage) return null
  try {
    const raw = storage.getItem(`${SCOPED_CACHE_PREFIX}${scope.userId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ScopedSnapshotRecord> | null
    if (
      !parsed ||
      parsed.userId !== scope.userId ||
      parsed.runKey !== scope.runKey ||
      typeof parsed.savedAt !== 'number' ||
      !parsed.snapshot ||
      !Array.isArray(parsed.snapshot.routes)
    ) {
      return null
    }
    return { snapshot: parsed.snapshot, savedAt: parsed.savedAt }
  } catch {
    return null
  }
}

export function saveScopedPendingCommand(
  userId: string,
  runKey: string,
  command: CloudCommand | null,
  createdAt = Date.now(),
  storage: StorageAdapter | null = defaultStorage(),
): DurablePendingCommand | null {
  const scope = normalizeScope(userId, runKey)
  if (!scope || !storage) return null
  try {
    const key = `${SCOPED_PENDING_PREFIX}${scope.userId}`
    if (!command) {
      storage.removeItem(key)
      return null
    }
    const record: DurablePendingCommand = {
      userId: scope.userId,
      runKey: scope.runKey,
      command,
      fingerprint: commandFingerprint(command),
      createdAt,
    }
    storage.setItem(key, JSON.stringify(record))
    return record
  } catch {
    return null
  }
}

export function loadScopedPendingCommand(
  userId: string,
  runKey: string,
  storage: StorageAdapter | null = defaultStorage(),
): DurablePendingCommand | null {
  const scope = normalizeScope(userId, runKey)
  if (!scope || !storage) return null
  try {
    const raw = storage.getItem(`${SCOPED_PENDING_PREFIX}${scope.userId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DurablePendingCommand> | null
    if (
      !parsed ||
      parsed.userId !== scope.userId ||
      parsed.runKey !== scope.runKey ||
      !parsed.command?.operationId ||
      !parsed.command?.action ||
      typeof parsed.fingerprint !== 'string'
    ) {
      return null
    }
    if (commandFingerprint(parsed.command) !== parsed.fingerprint) {
      return null
    }
    return parsed as DurablePendingCommand
  } catch {
    return null
  }
}

export function saveScopedDraft(
  userId: string,
  runKey: string,
  note: string,
  storage: StorageAdapter | null = defaultStorage(),
): void {
  const scope = normalizeScope(userId, runKey)
  if (!scope || !storage) return
  try {
    const key = `${SCOPED_DRAFT_PREFIX}${scope.userId}`
    if (!note.trim()) {
      storage.removeItem(key)
      return
    }
    const draft: DispatchDraft = {
      userId: scope.userId,
      runKey: scope.runKey,
      note,
      updatedAt: Date.now(),
    }
    storage.setItem(key, JSON.stringify(draft))
  } catch {
    // Ignore storage errors.
  }
}

export function loadScopedDraft(
  userId: string,
  runKey: string,
  storage: StorageAdapter | null = defaultStorage(),
): string {
  const scope = normalizeScope(userId, runKey)
  if (!scope || !storage) return ''
  try {
    const raw = storage.getItem(`${SCOPED_DRAFT_PREFIX}${scope.userId}`)
    if (!raw) return ''
    const parsed = JSON.parse(raw) as Partial<DispatchDraft> | null
    if (!parsed || parsed.userId !== scope.userId || parsed.runKey !== scope.runKey) return ''
    return typeof parsed.note === 'string' ? parsed.note : ''
  } catch {
    return ''
  }
}

export function clearScopedDispatchStorage(
  userId?: string | null,
  storage: StorageAdapter | null = defaultStorage(),
): void {
  if (!storage) return
  try {
    storage.removeItem(LEGACY_SNAPSHOT_KEY)
    storage.removeItem(LEGACY_PENDING_KEY)
    const uid = (userId ?? '').trim()
    if (uid) {
      storage.removeItem(`${SCOPED_CACHE_PREFIX}${uid}`)
      storage.removeItem(`${SCOPED_PENDING_PREFIX}${uid}`)
      storage.removeItem(`${SCOPED_DRAFT_PREFIX}${uid}`)
    }
  } catch {
    // Ignore storage errors.
  }
}
