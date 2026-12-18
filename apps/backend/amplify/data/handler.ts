import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Schema } from './resource'
import {
  applyCommand, canCommand, dispatchGroups, dispatchSnapshot, emptyLedger, findShelter, findTarget, normalizeLedger,
  proposeSplit, publicDiscoverySnapshot, type CommandName, type Identity, type Ledger, type SplitPlan, type StoredLedger,
} from '../../src/dispatch-ledger.ts'

type Receipt = { fingerprint: string; run: StoredLedger; code?: string; message?: string }
type QueryHandler = Schema['getRun']['functionHandler']
type PublicDiscoveryHandler = Schema['getPublicDiscovery']['functionHandler']
type CommandHandler = Schema['runCommand']['functionHandler']
type PreviewHandler = Schema['previewSplit']['functionHandler']
type QueryEvent = Parameters<QueryHandler>[0]
type PublicDiscoveryEvent = Parameters<PublicDiscoveryHandler>[0]
type CommandEvent = Parameters<CommandHandler>[0]
type PreviewEvent = Parameters<PreviewHandler>[0]

const table = process.env.RUN_TABLE!
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const runKey = 'RUN#BR-001'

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
    snapshot: JSON.stringify(dispatchSnapshot(ledger, caller)),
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
  const result = proposeSplit(ledger, caller, target, new Date().toISOString())
  return result.ok
    ? response(ledger, caller, 'OK', '', result.plan)
    : response(ledger, caller, result.code, result.message)
}) satisfies PreviewHandler

export const runCommand = (async (event: CommandEvent) => {
  const caller = identityOf(event.identity)
  const {
    operationId, action, version, bundleId, shelterId, requestedTotal, destinationShelterId,
    returnReason, returnedQuantity, item, quantity, urgency, hubName, distanceKm, managerGroup, splitQuantity, claimId,
    acceptingUntil, temporarilyClosed, reason, acceptedQuantity, discrepancyStatus, exceptionKey,
    pickupHours, landmark, gateNotes,
  } = event.arguments
  const name = action as CommandName
  if (!caller || !caller.groups.some(group => dispatchGroups.includes(group))) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  const current = await readLedger()
  const target = findTarget(bundleId ?? 'BR-001', shelterId ?? 'A', current)
  if (!target || !/^[a-zA-Z0-9-]{16,64}$/.test(operationId) || !Number.isSafeInteger(version) || version < 0
    || (name !== 'reviseRequest' && requestedTotal != null)
    || (name !== 'reportFailedHandoff' && returnReason != null)
    || (name !== 'verifyReturn' && returnedQuantity != null)
    || (name !== 'register' && name !== 'request' && (item != null || quantity != null))
    || (name !== 'request' && name !== 'reviseRequest' && urgency != null)
    || (name !== 'addPoint' && name !== 'addShelter' && hubName != null)
    || (name !== 'addShelter' && (distanceKm != null || managerGroup != null))
    || (name !== 'repackBundle' && splitQuantity != null)
    || (name !== 'expireReservation' && claimId != null)
    || (name !== 'updateShelterStatus' && (acceptingUntil != null || temporarilyClosed != null))
    || (name !== 'receive' && acceptedQuantity != null)
    || (name !== 'resolveDiscrepancy' && discrepancyStatus != null)
    || (name !== 'acknowledgeException' && name !== 'declineException' && name !== 'escalateException' && exceptionKey != null)
    || (name !== 'updateShelterStatus' && name !== 'updatePointInstructions' && (pickupHours != null || landmark != null || gateNotes != null))
    || (!['receive', 'overridePriority', 'updateShelterStatus', 'declineException', 'declineDetour', 'resolveDiscrepancy', 'acknowledgePartialRemaining'].includes(name) && reason != null)) {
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
    : name === 'expireReservation' ? `${routeFingerprint}:${claimId ?? ''}`
    : name === 'overridePriority' ? `${routeFingerprint}:${(reason ?? '').trim()}`
    : name === 'updateShelterStatus' ? `${routeFingerprint}:${temporarilyClosed ?? ''}:${acceptingUntil ?? ''}:${(reason ?? '').trim()}:${(landmark ?? '').trim()}:${(gateNotes ?? '').trim()}`
    : name === 'updatePointInstructions' ? `${routeFingerprint}:${(pickupHours ?? '').trim()}:${(landmark ?? '').trim()}:${(gateNotes ?? '').trim()}`
    : name === 'receive' && acceptedQuantity != null ? `${routeFingerprint}:${acceptedQuantity}`
    : name === 'resolveDiscrepancy' ? `${routeFingerprint}:${discrepancyStatus ?? ''}:${(reason ?? '').trim()}`
    : name === 'acknowledgePartialRemaining' || name === 'declineDetour' ? `${routeFingerprint}:${(reason ?? '').trim()}`
    : name === 'acknowledgeException' || name === 'declineException' || name === 'escalateException'
      ? `${routeFingerprint}:${(exceptionKey ?? '').trim()}:${(reason ?? '').trim()}`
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
      item, quantity, urgency, hubName, distanceKm, managerGroup, splitQuantity, claimId,
      acceptingUntil, temporarilyClosed, reason, acceptedQuantity, discrepancyStatus, exceptionKey,
      pickupHours, landmark, gateNotes,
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

type DispatchEvent = (QueryEvent | PublicDiscoveryEvent | CommandEvent | PreviewEvent) & {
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
    default: throw new Error('Unknown dispatch operation')
  }
}
