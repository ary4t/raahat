import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Schema } from './resource'
import {
  applyCommand, canCommand, dispatchGroups, dispatchSnapshot, emptyLedger, findShelter, findTarget, normalizeLedger,
  proposeSplit, publicDiscoverySnapshot, type CommandName, type Identity, type Ledger, type SplitPlan, type StoredLedger,
} from '../../src/dispatch-ledger.ts'
import {
  applyShiftCommand, createEmptyShiftStore, readShiftEventsPage, readShiftWorkspace, receiptStorageKey, resolveMember,
  type CompactOperationReceipt, type ShiftCommand, type ShiftStore,
} from '../../src/shift-ledger.ts'

type Receipt = { fingerprint: string; run: StoredLedger; code?: string; message?: string }
type QueryHandler = Schema['getRun']['functionHandler']
type PublicDiscoveryHandler = Schema['getPublicDiscovery']['functionHandler']
type CommandHandler = Schema['runCommand']['functionHandler']
type PreviewHandler = Schema['previewSplit']['functionHandler']
type QueryEvent = Parameters<QueryHandler>[0]
type PublicDiscoveryEvent = Parameters<PublicDiscoveryHandler>[0]
type CommandEvent = Parameters<CommandHandler>[0]
type PreviewEvent = Parameters<PreviewHandler>[0]
type ShiftEventsQueryHandler = Schema['getShiftEvents']['functionHandler']
type ShiftCommandHandler = Schema['runShiftCommand']['functionHandler']
type ShiftEventsQueryEvent = Parameters<ShiftEventsQueryHandler>[0]
type ShiftCommandEvent = Parameters<ShiftCommandHandler>[0]

const table = process.env.RUN_TABLE!
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const runKey = 'RUN#BR-001'
const shiftStoreKey = 'SHIFT_STORE#GLOBAL'

function identityOf(value: unknown): Identity | null {
  if (typeof value !== 'object' || value === null || !('sub' in value) || !('groups' in value)) return null
  if (typeof value.sub !== 'string' || !Array.isArray(value.groups)) return null
  return { sub: value.sub, groups: value.groups.filter((group): group is string => typeof group === 'string') }
}

async function read<T>(pk: string): Promise<T | undefined> {
  const result = await db.send(new GetCommand({ TableName: table, Key: { pk }, ConsistentRead: true }))
  return result.Item as T | undefined
}

async function readLedger() {
  return normalizeLedger(await read<StoredLedger>(runKey))
}

function response(ledger: Ledger, caller: Identity | null, code = 'OK', message = '', plan: SplitPlan | null = null) {
  return {
    ok: code === 'OK' || code === 'CLAIM_RELEASED',
    code,
    message,
    snapshot: JSON.stringify(dispatchSnapshot(ledger, caller, new Date().toISOString(), {
      exceptionEscalationMinutes: process.env.EXCEPTION_ESCALATION_MINUTES,
    })),
    plan,
  }
}

export const getPublicDiscovery = (async () => {
  const ledger = await readLedger()
  const snapshot = publicDiscoverySnapshot(ledger)
  return {
    ok: true,
    version: snapshot.version,
    snapshot: JSON.stringify(snapshot),
  }
}) satisfies PublicDiscoveryHandler

export const getRun = (async (event: QueryEvent) => {
  const caller = identityOf(event.identity)
  if (!caller || !caller.groups.some(group => dispatchGroups.includes(group))) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  return response(await readLedger(), caller)
}) satisfies QueryHandler

export const previewSplit = (async (event: PreviewEvent) => {
  const caller = identityOf(event.identity)
  if (!caller?.groups.includes('Volunteer')) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Only the assigned volunteer can preview a split.')
  }
  const { bundleId, shelterId } = event.arguments
  const ledger = await readLedger()
  const target = findTarget(bundleId, shelterId, ledger)
  if (!target) return response(ledger, caller, 'INVALID_INPUT', 'Choose a valid bundle and shelter.')
  const result = proposeSplit(ledger, caller, target)
  return result.ok
    ? response(ledger, caller, 'OK', '', result.plan)
    : response(ledger, caller, result.code, result.message)
}) satisfies PreviewHandler

export const runCommand = (async (event: CommandEvent) => {
  const caller = identityOf(event.identity)
  const {
    operationId, action, version, bundleId, shelterId, requestedTotal, destinationShelterId,
    returnReason, returnedQuantity, item, quantity, urgency, hubName, distanceKm, managerGroup, splitQuantity,
    receivedQuantity, missingQuantity, temporarilyClosed, acceptingUntil, gateNotes, priorityReason,
    exceptionId, exceptionDecision,
  } = event.arguments
  const name = action as CommandName
  if (!caller || !caller.groups.some(group => dispatchGroups.includes(group))) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  const current = await readLedger()
  const target = findTarget(bundleId ?? 'BR-001', shelterId ?? 'A', current)
  if (!target || !/^[a-zA-Z0-9-]{16,64}$/.test(operationId) || !Number.isSafeInteger(version) || version < 0
    || (name !== 'reviseRequest' && requestedTotal != null)
    || (name !== 'reportFailedHandoff' && name !== 'ackPartialCustody' && name !== 'ackException' && name !== 'verifyReturn' && returnReason != null)
    || (name !== 'verifyReturn' && returnedQuantity != null)
    || (name !== 'register' && name !== 'request' && (item != null || quantity != null))
    || (name !== 'request' && name !== 'reviseRequest' && urgency != null)
    || (name !== 'addPoint' && name !== 'addShelter' && hubName != null)
    || (name !== 'addShelter' && (distanceKm != null || managerGroup != null))
    || (name !== 'repackBundle' && splitQuantity != null)
    || (name !== 'partialReceive' && receivedQuantity != null)
    || (name !== 'ackPartialCustody' && missingQuantity != null)
    || (name !== 'updateShelterStatus' && (temporarilyClosed != null || acceptingUntil != null || gateNotes != null))
    || (name !== 'overridePriority' && priorityReason != null)
    || (name !== 'ackException' && (exceptionId != null || exceptionDecision != null))) {
    return response(current, caller, 'INVALID_INPUT', 'The route, command ID or run version is invalid.')
  }
  const destination = destinationShelterId == null ? undefined : findShelter(destinationShelterId, current)
  if (name === 'acceptSplit' ? !destination : destinationShelterId != null) {
    return response(current, caller, 'INVALID_INPUT', 'Use a valid destination when accepting a split.')
  }
  if (!canCommand(caller, name, target.shelterId, current)) {
    return response(current, caller, 'FORBIDDEN', 'This action requires the assigned demo role.')
  }

  const receiptKey = `COMMAND#${caller.sub}#${operationId}`
  const baseFingerprint = `${name}:${version}`
  const routeFingerprint = `${baseFingerprint}:${target.bundleId}:${target.shelterId}`
  const fingerprint = name === 'reviseRequest'
    ? `${routeFingerprint}:${requestedTotal}${urgency != null ? `:${urgency}` : ''}`
    : name === 'acceptSplit' ? `${routeFingerprint}:${destination}`
    : name === 'reportFailedHandoff' ? `${routeFingerprint}:${(returnReason ?? '').trim()}`
    : name === 'verifyReturn' ? `${routeFingerprint}:${returnedQuantity}`
    : name === 'register' ? `${routeFingerprint}:${item ?? 'BLANKET'}:${quantity ?? 20}`
    : name === 'request' ? `${routeFingerprint}:${item ?? 'BLANKET'}:${quantity ?? 20}:${urgency ?? 'NORMAL'}`
    : name === 'addPoint' ? `${routeFingerprint}:${(hubName ?? '').trim()}`
    : name === 'addShelter' ? `${routeFingerprint}:${(hubName ?? '').trim()}:${distanceKm ?? 1.8}:${managerGroup ?? 'ShelterManager'}`
    : name === 'repackBundle' ? `${routeFingerprint}:${splitQuantity}`
    : name === 'partialReceive' ? `${routeFingerprint}:${receivedQuantity}`
    : name === 'ackPartialCustody' ? `${routeFingerprint}:${missingQuantity ?? 0}:${(returnReason ?? '').trim()}`
    : name === 'updateShelterStatus' ? `${routeFingerprint}:${temporarilyClosed ?? ''}:${acceptingUntil ?? ''}:${(gateNotes ?? '').trim()}`
    : name === 'overridePriority' ? `${routeFingerprint}:${(priorityReason ?? '').trim()}`
    : name === 'ackException' ? `${routeFingerprint}:${exceptionId ?? ''}:${exceptionDecision ?? ''}:${(returnReason ?? '').trim()}`
    : routeFingerprint
  const replay = async () => {
    const receipt = await read<Receipt>(receiptKey)
    if (!receipt) return undefined
    const matchesLegacy = target.bundleId === 'BR-001' && target.shelterId === 'A'
      && receipt.fingerprint === baseFingerprint
    return receipt.fingerprint === fingerprint || matchesLegacy
      ? response(normalizeLedger(receipt.run), caller, receipt.code ?? 'OK', receipt.message ?? '')
      : response(await readLedger(), caller, 'INVALID_INPUT', 'Use a new command ID for a different action.')
  }
  const prior = await replay()
  if (prior) return prior

  if (current.version !== version) {
    return await replay() ?? response(current, caller, 'CONFLICT', 'The run changed. Review the latest stock and try again.')
  }
  const result = applyCommand(current, caller, name, target, new Date().toISOString(),
    requestedTotal, destination, returnReason, returnedQuantity, {
      requestedTotal, destinationShelterId: destination, returnReason, returnedQuantity,
      item, quantity, urgency, hubName, distanceKm, managerGroup, splitQuantity,
      receivedQuantity, missingQuantity, temporarilyClosed, acceptingUntil, gateNotes, priorityReason,
      exceptionId, exceptionDecision,
      reservationTtlMinutes: process.env.RESERVATION_TTL_MINUTES,
      exceptionEscalationMinutes: process.env.EXCEPTION_ESCALATION_MINUTES,
    })
  if (!result.ok) return response(current, caller, result.code, result.message)
  const next = result.ledger
  const outcomeCode = result.code ?? 'OK'
  const outcomeMessage = result.message ?? ''

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: { pk: runKey, ...next },
            ...(version === 0 ? { ConditionExpression: 'attribute_not_exists(pk)' } : {
              ConditionExpression: '#version = :expected',
              ExpressionAttributeNames: { '#version': 'version' },
              ExpressionAttributeValues: { ':expected': version },
            }),
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint,
              run: next,
              ...(outcomeCode !== 'OK' ? { code: outcomeCode } : {}),
              ...(outcomeMessage ? { message: outcomeMessage } : {}),
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return response(next, caller, outcomeCode, outcomeMessage)
  } catch (error) {
    const latest = await readLedger()
    const committed = await replay()
    if (committed) return committed
    if (latest.version !== version) {
      return response(latest, caller, 'CONFLICT', 'Another session updated the run. Review the latest state.')
    }
    console.error('Run transaction failed', error instanceof Error ? error.name : 'UnknownError')
    return response(latest, caller, 'RETRY', 'The outcome could not be confirmed. Retry the same action.')
  }
}) satisfies CommandHandler

async function readShiftStore(): Promise<ShiftStore> {
  const stored = await read<ShiftStore & { pk?: string }>(shiftStoreKey)
  if (!stored) return createEmptyShiftStore()
  const { pk: _pk, ...rest } = stored
  return rest
}

export const getShiftEvents = (async (event: ShiftEventsQueryEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', eventsJson: '[]', nextCursor: null, totalCount: 0 }
  }
  const store = await readShiftStore()
  const page = readShiftEventsPage(store, caller.sub, {
    orgIdHint: event.arguments.orgIdHint ?? undefined,
    shiftId: event.arguments.shiftId ?? undefined,
    cursor: event.arguments.cursor ?? undefined,
    limit: event.arguments.limit ?? undefined,
  })
  if (!page.ok) {
    return { ok: false, code: page.code, eventsJson: '[]', nextCursor: null, totalCount: 0 }
  }
  return {
    ok: true,
    code: 'OK',
    eventsJson: JSON.stringify(page.events),
    nextCursor: page.nextCursor,
    totalCount: page.totalCount,
  }
}) satisfies ShiftEventsQueryHandler

export const runShiftCommand = (async (event: ShiftCommandEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Authentication required.', workspaceJson: 'null', receiptJson: null }
  }
  const store = await readShiftStore()
  let parsedCommand: ShiftCommand
  try {
    parsedCommand = JSON.parse(event.arguments.commandJson) as ShiftCommand
  } catch {
    return { ok: false, code: 'INVALID_INPUT', message: 'Invalid command payload.', workspaceJson: 'null', receiptJson: null }
  }
  const member = resolveMember(store, caller.sub, event.arguments.orgIdHint ?? undefined)
  if (!member) {
    return { ok: false, code: 'FORBIDDEN', message: 'No active organization membership.', workspaceJson: 'null', receiptJson: null }
  }
  const compactKey = receiptStorageKey(member.orgId, caller.sub, event.arguments.operationId)
  const existingReceipt = await read<CompactOperationReceipt & { pk?: string }>(compactKey)
  if (existingReceipt) {
    const { pk: _pk, ...receiptOnly } = existingReceipt
    return {
      ok: true,
      code: receiptOnly.code,
      message: receiptOnly.message,
      workspaceJson: JSON.stringify(readShiftWorkspace(store, caller.sub, member.orgId)),
      receiptJson: JSON.stringify(receiptOnly),
    }
  }

  const applied = applyShiftCommand(
    store,
    caller.sub,
    { ...parsedCommand, operationId: event.arguments.operationId, expectedVersion: event.arguments.expectedVersion },
    new Date().toISOString(),
    member.orgId,
  )
  if (!applied.ok) {
    return {
      ok: false,
      code: applied.code,
      message: applied.message,
      workspaceJson: JSON.stringify(readShiftWorkspace(store, caller.sub, member.orgId)),
      receiptJson: null,
    }
  }

  const expectedVer = event.arguments.expectedVersion
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: { pk: shiftStoreKey, ...applied.store },
            ...(expectedVer === 0 ? { ConditionExpression: 'attribute_not_exists(pk)' } : {
              ConditionExpression: '#version = :expected',
              ExpressionAttributeNames: { '#version': 'version' },
              ExpressionAttributeValues: { ':expected': expectedVer },
            }),
          },
        },
        {
          Put: {
            TableName: table,
            Item: { pk: compactKey, ...applied.receipt },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return {
      ok: true,
      code: applied.receipt.code,
      message: applied.receipt.message,
      workspaceJson: JSON.stringify(readShiftWorkspace(applied.store, caller.sub, member.orgId)),
      receiptJson: JSON.stringify(applied.receipt),
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Shift ledger changed concurrently; refresh before retrying.',
      workspaceJson: JSON.stringify(readShiftWorkspace(await readShiftStore(), caller.sub, member.orgId)),
      receiptJson: null,
    }
  }
}) satisfies ShiftCommandHandler

type DispatchEvent = (
  QueryEvent | PublicDiscoveryEvent | CommandEvent | PreviewEvent | ShiftEventsQueryEvent | ShiftCommandEvent
) & {
  fieldName?: string
  info?: { fieldName?: string }
}

export async function handler(event: DispatchEvent) {
  const fieldName = event.fieldName ?? event.info?.fieldName
  switch (fieldName) {
    case 'getPublicDiscovery': return getPublicDiscovery()
    case 'getRun': return getRun(event as QueryEvent)
    case 'previewSplit': return previewSplit(event as PreviewEvent)
    case 'runCommand': return runCommand(event as CommandEvent)
    case 'getShiftEvents': return getShiftEvents(event as ShiftEventsQueryEvent)
    case 'runShiftCommand': return runShiftCommand(event as ShiftCommandEvent)
    default: throw new Error('Unknown dispatch operation')
  }
}
