import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Schema } from './resource'
import {
  applyCommand, canCommand, dispatchGroups, dispatchSnapshot, emptyLedger, findTarget, normalizeLedger,
  type CommandName, type Identity, type Ledger, type StoredLedger,
} from '../../src/dispatch-ledger.ts'

type Receipt = { fingerprint: string; run: StoredLedger }
type QueryHandler = Schema['getRun']['functionHandler']
type CommandHandler = Schema['runCommand']['functionHandler']
type QueryEvent = Parameters<QueryHandler>[0]
type CommandEvent = Parameters<CommandHandler>[0]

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

function response(ledger: Ledger, caller: Identity | null, code = 'OK', message = '') {
  return {
    ok: code === 'OK',
    code,
    message,
    snapshot: JSON.stringify(dispatchSnapshot(ledger, caller)),
  }
}

export const getRun = (async (event: QueryEvent) => {
  const caller = identityOf(event.identity)
  if (!caller || !caller.groups.some(group => dispatchGroups.includes(group))) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  return response(await readLedger(), caller)
}) satisfies QueryHandler

export const runCommand = (async (event: CommandEvent) => {
  const caller = identityOf(event.identity)
  const { operationId, action, version, bundleId, shelterId } = event.arguments
  const name = action as CommandName
  const target = findTarget(bundleId ?? 'BR-001', shelterId ?? 'A')
  if (!caller || !caller.groups.some(group => dispatchGroups.includes(group))) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  if (!target || !/^[a-zA-Z0-9-]{16,64}$/.test(operationId) || !Number.isSafeInteger(version) || version < 0) {
    return response(await readLedger(), caller, 'INVALID_INPUT', 'The route, command ID or run version is invalid.')
  }
  if (!canCommand(caller, name, target.shelterId)) {
    return response(await readLedger(), caller, 'FORBIDDEN', 'This action requires the assigned demo role.')
  }

  const receiptKey = `COMMAND#${caller.sub}#${operationId}`
  const baseFingerprint = `${name}:${version}`
  const fingerprint = `${baseFingerprint}:${target.bundleId}:${target.shelterId}`
  const replay = async () => {
    const receipt = await read<Receipt>(receiptKey)
    if (!receipt) return undefined
    const matchesLegacy = target.bundleId === 'BR-001' && target.shelterId === 'A'
      && receipt.fingerprint === baseFingerprint
    return receipt.fingerprint === fingerprint || matchesLegacy
      ? response(normalizeLedger(receipt.run), caller)
      : response(await readLedger(), caller, 'INVALID_INPUT', 'Use a new command ID for a different action.')
  }
  const prior = await replay()
  if (prior) return prior

  const current = await readLedger()
  if (current.version !== version) {
    return await replay() ?? response(current, caller, 'CONFLICT', 'The run changed. Review the latest stock and try again.')
  }
  const result = applyCommand(current, caller, name, target, new Date().toISOString())
  if (!result.ok) return response(current, caller, result.code, result.message)
  const next = result.ledger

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
            Item: { pk: receiptKey, fingerprint, run: next },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return response(next, caller)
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

export async function handler(event: QueryEvent | CommandEvent) {
  return event.info.fieldName === 'getRun' ? getRun(event as QueryEvent) : runCommand(event as CommandEvent)
}
