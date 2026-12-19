import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Schema } from './resource'
import {
  applyCommand, canCommand, DEFAULT_ORG_ID, DEFAULT_SHIFT_ID, dispatchGroups, dispatchSnapshot,
  emptyLedger, exportShiftCloseout, findShelter, findTarget, getDonorPledgeStatus, inspectHandoffCode,
  isCallerAuthorizedForOrg, normalizeLedger, proposeCombinedPlan, proposeSplit, publicDiscoverySnapshot,
  restoreShiftBackup,
  type CombinedPlan, type CommandName, type Identity, type Ledger, type SplitPlan, type StoredLedger,
} from '../../src/dispatch-ledger.ts'
import {
  APPROVED_REQ_GSI_PK,
  toSafePublicRequirement,
  validateAndBuildRequirementRecord,
  type SafePublicRequirement,
  type StoredApprovedRequirement,
} from '../../src/unified-requirements.ts'

type Receipt = {
  fingerprint: string
  orgId?: string
  shiftId?: string
  resultingVersion?: number
  code?: string
  message?: string
  committedAt?: string
  expiresAt?: number
  run?: StoredLedger
}
type QueryHandler = Schema['getRun']['functionHandler']
type PublicDiscoveryHandler = Schema['getPublicDiscovery']['functionHandler']
type ListRequirementsHandler = Schema['listApprovedRequirements']['functionHandler']
type PublishRequirementHandler = Schema['publishApprovedRequirement']['functionHandler']
type ExportHandler = Schema['exportShift']['functionHandler']
type RestoreHandler = Schema['restoreShift']['functionHandler']
type CommandHandler = Schema['runCommand']['functionHandler']
type PreviewHandler = Schema['previewSplit']['functionHandler']
type PreviewCombinedHandler = Schema['previewCombinedPlan']['functionHandler']
type InspectCodeHandler = Schema['inspectHandoffCode']['functionHandler']
type PledgeStatusHandler = Schema['getDonorPledgeStatus']['functionHandler']
type QueryEvent = Parameters<QueryHandler>[0]
type PublicDiscoveryEvent = Parameters<PublicDiscoveryHandler>[0]
type ListRequirementsEvent = Parameters<ListRequirementsHandler>[0]
type PublishRequirementEvent = Parameters<PublishRequirementHandler>[0]
type ExportEvent = Parameters<ExportHandler>[0]
type RestoreEvent = Parameters<RestoreHandler>[0]
type CommandEvent = Parameters<CommandHandler>[0]
type PreviewEvent = Parameters<PreviewHandler>[0]
type PreviewCombinedEvent = Parameters<PreviewCombinedHandler>[0]
type InspectCodeEvent = Parameters<InspectCodeHandler>[0]
type PledgeStatusEvent = Parameters<PledgeStatusHandler>[0]

const table = process.env.RUN_TABLE!
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const RECEIPT_TTL_SECONDS = 30 * 24 * 60 * 60

function resolveScope(orgId?: string | null, shiftId?: string | null) {
  const o = orgId?.trim() || DEFAULT_ORG_ID
  const s = shiftId?.trim() || DEFAULT_SHIFT_ID
  const key = o === DEFAULT_ORG_ID && s === DEFAULT_SHIFT_ID ? 'RUN#BR-001' : `RUN#${o}#${s}`
  return { orgId: o, shiftId: s, runKey: key }
}

function identityOf(value: unknown): Identity | null {
  if (typeof value !== 'object' || value === null || !('sub' in value) || !('groups' in value)) return null
  if (typeof value.sub !== 'string' || !Array.isArray(value.groups)) return null
  return { sub: value.sub, groups: value.groups.filter((group): group is string => typeof group === 'string') }
}

async function read<T>(pk: string): Promise<T | undefined> {
  const result = await db.send(new GetCommand({ TableName: table, Key: { pk }, ConsistentRead: true }))
  return result.Item as T | undefined
}

async function readLedger(orgId?: string | null, shiftId?: string | null) {
  const scope = resolveScope(orgId, shiftId)
  const stored = await read<StoredLedger>(scope.runKey)
  if (!stored) {
    return {
      ...emptyLedger,
      orgId: scope.orgId,
      shiftId: scope.shiftId,
      shiftLabel: scope.shiftId === DEFAULT_SHIFT_ID ? 'Night Shift 1' : scope.shiftId,
    }
  }
  const normalized = normalizeLedger(stored)
  return {
    ...normalized,
    orgId: normalized.orgId ?? scope.orgId,
    shiftId: normalized.shiftId ?? scope.shiftId,
  }
}

function response(
  ledger: Ledger,
  caller: Identity | null,
  code = 'OK',
  message = '',
  plan: SplitPlan | null = null,
  pagination?: { eventOffset?: number | null; eventLimit?: number | null },
  combinedPlan: CombinedPlan | null = null,
) {
  return {
    ok: code === 'OK' || code === 'CLAIM_RELEASED',
    code,
    message,
    snapshot: JSON.stringify(dispatchSnapshot(ledger, caller, new Date().toISOString(), {
      ...(pagination?.eventOffset != null ? { eventOffset: pagination.eventOffset } : {}),
      ...(pagination?.eventLimit != null ? { eventLimit: pagination.eventLimit } : {}),
    })),
    plan,
    combinedPlan,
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

export const listApprovedRequirements = (async (event: ListRequirementsEvent) => {
  const categoryFilter = event.arguments?.category?.trim()
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0
    ? Math.min(100, rawLimit)
    : 50
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': APPROVED_REQ_GSI_PK },
      ScanIndexForward: true,
      Limit: limit,
    }))
    const rawItems = (queryResult.Items ?? []) as Partial<StoredApprovedRequirement>[]
    const items: SafePublicRequirement[] = []
    for (const raw of rawItems) {
      const safe = toSafePublicRequirement(raw)
      if (!safe) continue
      if (categoryFilter && categoryFilter !== 'All' && safe.category !== categoryFilter) continue
      items.push(safe)
    }
    return {
      ok: true,
      code: 'OK',
      message: '',
      itemsJson: JSON.stringify(items),
    }
  } catch (error) {
    console.error(JSON.stringify({
      metric: 'ListRequirementsFailure',
      error: error instanceof Error ? error.name : 'UnknownError',
    }))
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Live requirements service is temporarily unavailable.',
      itemsJson: '[]',
    }
  }
}) satisfies ListRequirementsHandler

export const publishApprovedRequirement = (async (event: PublishRequirementEvent) => {
  const caller = identityOf(event.identity)
  const nowIso = new Date().toISOString()
  const built = validateAndBuildRequirementRecord(caller, event.arguments, nowIso)
  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      requirementJson: null,
    }
  }

  const receiptKey = `OP#REQ#${caller!.sub}#${event.arguments.operationId}`
  const existingReceipt = await read<{
    fingerprint: string
    requirement?: SafePublicRequirement
    code?: string
    message?: string
  }>(receiptKey)
  if (existingReceipt) {
    if (existingReceipt.fingerprint !== built.fingerprint) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Reuse a new operationId for different requirement details.',
        requirementJson: null,
      }
    }
    return {
      ok: true,
      code: existingReceipt.code ?? 'OK',
      message: existingReceipt.message ?? 'Requirement already published.',
      requirementJson: existingReceipt.requirement ? JSON.stringify(existingReceipt.requirement) : null,
    }
  }

  const safe = toSafePublicRequirement(built.record)!
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.record,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              requirement: safe,
              code: 'OK',
              message: 'Requirement published to live directory.',
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return {
      ok: true,
      code: 'OK',
      message: 'Requirement published to live directory.',
      requirementJson: JSON.stringify(safe),
    }
  } catch (error) {
    console.error(JSON.stringify({
      metric: 'PublishRequirementFailure',
      shelterId: built.record.shelterId,
      error: error instanceof Error ? error.name : 'UnknownError',
    }))
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Could not persist requirement to AWS right now. Retry with the same action.',
      requirementJson: null,
    }
  }
}) satisfies PublishRequirementHandler

export const getRun = (async (event: QueryEvent) => {
  const caller = identityOf(event.identity)
  if (!caller || !caller.groups.some(group => dispatchGroups.includes(group))) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  const args = (event.arguments ?? {}) as { orgId?: string | null; shiftId?: string | null; eventOffset?: number | null; eventLimit?: number | null }
  const ledger = await readLedger(args.orgId, args.shiftId)
  if (!isCallerAuthorizedForOrg(caller, ledger)) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Cross-organization access denied.')
  }
  return response(ledger, caller, 'OK', '', null, { eventOffset: args.eventOffset, eventLimit: args.eventLimit })
}) satisfies QueryHandler

export const exportShift = (async (event: ExportEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.', json: '{}', csv: '', summary: '', redactedReport: '' }
  }
  const args = (event.arguments ?? {}) as { orgId?: string | null; shiftId?: string | null }
  const ledger = await readLedger(args.orgId, args.shiftId)
  const exported = exportShiftCloseout(ledger, caller)
  if (!exported.ok) {
    return { ok: false, code: exported.code, message: exported.message, json: '{}', csv: '', summary: '', redactedReport: '' }
  }
  return { ok: true, code: 'OK', message: '', json: exported.json, csv: exported.csv, summary: exported.summary, redactedReport: exported.redactedReport }
}) satisfies ExportHandler

export const restoreShift = (async (event: RestoreEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in required.')
  }
  const { orgId, shiftId, backupJson } = event.arguments
  const scope = resolveScope(orgId, shiftId)
  const restored = restoreShiftBackup(backupJson, scope.orgId, scope.shiftId, caller)
  if (!restored.ok) {
    return response(emptyLedger, caller, restored.code, restored.message)
  }
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [{
        Put: {
          TableName: table,
          Item: { ...restored.ledger, pk: scope.runKey },
          ConditionExpression: 'attribute_not_exists(pk)',
        },
      }],
    }))
    return response(restored.ledger, caller, 'OK', 'Shift backup restored.')
  } catch {
    return response(await readLedger(scope.orgId, scope.shiftId), caller, 'CONFLICT', 'Target verification shift key already exists.')
  }
}) satisfies RestoreHandler

export const previewSplit = (async (event: PreviewEvent) => {
  const caller = identityOf(event.identity)
  if (!caller?.groups.includes('Volunteer')) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Only the assigned volunteer can preview a split.')
  }
  const { bundleId, shelterId, orgId, shiftId } = event.arguments
  const ledger = await readLedger(orgId, shiftId)
  if (!isCallerAuthorizedForOrg(caller, ledger)) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Cross-organization access denied.')
  }
  const target = findTarget(bundleId, shelterId, ledger)
  if (!target) return response(ledger, caller, 'INVALID_INPUT', 'Choose a valid bundle and shelter.')
  const result = proposeSplit(ledger, caller, target, new Date().toISOString())
  return result.ok
    ? response(ledger, caller, 'OK', '', result.plan)
    : response(ledger, caller, result.code, result.message)
}) satisfies PreviewHandler

export const previewCombinedPlan = (async (event: PreviewCombinedEvent) => {
  const caller = identityOf(event.identity)
  if (!caller?.groups.includes('Volunteer')) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Only a volunteer can preview a combined claim.')
  }
  const { bundleId, shelterId, destinationShelterId, orgId, shiftId } = event.arguments
  const ledger = await readLedger(orgId, shiftId)
  if (!isCallerAuthorizedForOrg(caller, ledger)) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Cross-organization access denied.')
  }
  const result = proposeCombinedPlan(ledger, caller, bundleId, shelterId, destinationShelterId, new Date().toISOString())
  return result.ok
    ? response(ledger, caller, 'OK', '', null, undefined, result.plan)
    : response(ledger, caller, result.code, result.message)
}) satisfies PreviewCombinedHandler

export const inspectHandoffCodeHandler = (async (event: InspectCodeEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  const { code, shelterId, orgId, shiftId } = event.arguments
  const ledger = await readLedger(orgId, shiftId)
  return inspectHandoffCode(ledger, caller, code, shelterId, new Date().toISOString())
}) satisfies InspectCodeHandler

export const getDonorPledgeStatusHandler = (async (event: PledgeStatusEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  const { pledgeId, orgId, shiftId } = event.arguments
  const ledger = await readLedger(orgId, shiftId)
  return getDonorPledgeStatus(ledger, caller, pledgeId)
}) satisfies PledgeStatusHandler

export const runCommand = (async (event: CommandEvent) => {
  const caller = identityOf(event.identity)
  const {
    operationId, action, version, orgId, shiftId, bundleId, shelterId, requestedTotal, destinationShelterId,
    returnReason, returnedQuantity, item, quantity, urgency, hubName, distanceKm, managerGroup, splitQuantity, claimId,
    acceptingUntil, temporarilyClosed, reason, acceptedQuantity, discrepancyStatus, exceptionKey,
    pickupHours, landmark, gateNotes, lotId, memberId, displayName, memberRole, assignedHubIds, assignedShelterIds,
    nextShiftId, shiftLabel, physicalCount, pilotMode, entrancePin, handoffCode, dockSlotId, pledgeId,
  } = event.arguments
  const scope = resolveScope(orgId, shiftId)
  const name = action as CommandName
  if (!caller) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Sign in with an assigned demo role.')
  }
  const current = await readLedger(scope.orgId, scope.shiftId)
  if (!isCallerAuthorizedForOrg(caller, current)) {
    return response(emptyLedger, null, 'FORBIDDEN', 'Cross-organization access denied.')
  }
  const target = findTarget(bundleId ?? 'BR-001', shelterId ?? 'A', current)
  if (!target || !/^[a-zA-Z0-9-]{16,64}$/.test(operationId) || !Number.isSafeInteger(version) || version < 0
    || (name !== 'reviseRequest' && requestedTotal != null)
    || (name !== 'reportFailedHandoff' && returnReason != null)
    || (name !== 'verifyReturn' && returnedQuantity != null)
    || (name !== 'register' && name !== 'registerLot' && name !== 'request' && name !== 'reviseRequest' && name !== 'pledgeDonation' && item != null)
    || (name !== 'register' && name !== 'registerLot' && name !== 'request' && name !== 'pledgeDonation' && quantity != null)
    || (name !== 'request' && name !== 'reviseRequest' && urgency != null)
    || (name !== 'addPoint' && name !== 'addShelter' && hubName != null)
    || (name !== 'addShelter' && (distanceKm != null || managerGroup != null))
    || (name !== 'repackBundle' && splitQuantity != null)
    || (name !== 'expireReservation' && claimId != null)
    || (name !== 'updateShelterStatus' && (acceptingUntil != null || temporarilyClosed != null))
    || (name !== 'receive' && name !== 'acceptPledgeIntake' && acceptedQuantity != null)
    || (name !== 'resolveDiscrepancy' && name !== 'acknowledgePartialRemaining' && discrepancyStatus != null)
    || (name !== 'acknowledgeException' && name !== 'declineException' && name !== 'escalateException' && exceptionKey != null)
    || (name !== 'updateShelterStatus' && name !== 'updatePointInstructions' && (pickupHours != null || landmark != null || gateNotes != null || entrancePin != null))
    || (name !== 'receive' && handoffCode != null)
    || (!['acquireDockLease', 'renewDockLease', 'releaseDockLease'].includes(name) && dockSlotId != null)
    || (!['pledgeDonation', 'acceptPledgeIntake', 'expirePledge'].includes(name) && pledgeId != null)
    || (name !== 'register' && name !== 'registerLot' && lotId != null)
    || (name !== 'inviteMember' && name !== 'revokeMember' && memberId != null)
    || (name !== 'inviteMember' && (displayName != null || memberRole != null || assignedHubIds != null || assignedShelterIds != null))
    || (name !== 'openNextShift' && (nextShiftId != null || shiftLabel != null))
    || (name !== 'closeShift' && physicalCount != null)
    || (name !== 'setPilotMode' && pilotMode != null)
    || (!['receive', 'overridePriority', 'updateShelterStatus', 'declineException', 'declineDetour', 'resolveDiscrepancy', 'acknowledgePartialRemaining', 'closeShift', 'acceptPledgeIntake', 'escalateShiftHandover', 'recordUnverifiedPhoneReport'].includes(name) && reason != null)) {
    return response(current, caller, 'INVALID_INPUT', 'The route, command ID or run version is invalid.')
  }
  const destination = destinationShelterId == null ? undefined : findShelter(destinationShelterId, current)
  if (name === 'acceptSplit' || name === 'acceptCombinedPlan' ? !destination : destinationShelterId != null) {
    return response(current, caller, 'INVALID_INPUT', 'Use a valid destination when accepting a split or combined plan.')
  }
  if (!canCommand(caller, name, target.shelterId, current)) {
    return response(current, caller, 'FORBIDDEN', 'This action requires the assigned demo role.')
  }

  const receiptKey = scope.runKey === 'RUN#BR-001'
    ? `COMMAND#${caller.sub}#${operationId}`
    : `COMMAND#${scope.orgId}#${scope.shiftId}#${caller.sub}#${operationId}`
  const baseFingerprint = `${name}:${version}`
  const routeFingerprint = `${baseFingerprint}:${target.bundleId}:${target.shelterId}`
  const fingerprint = name === 'reviseRequest'
    ? `${routeFingerprint}:${requestedTotal}${urgency != null ? `:${urgency}` : ''}${item != null ? `:${item}` : ''}`
    : name === 'acceptSplit' ? `${routeFingerprint}:${destination}`
    : name === 'acceptCombinedPlan' ? `${routeFingerprint}:${destination}`
    : name === 'acquireDockLease' || name === 'renewDockLease' || name === 'releaseDockLease' ? `${routeFingerprint}:${(dockSlotId ?? '').trim()}`
    : name === 'reportFailedHandoff' ? `${routeFingerprint}:${(returnReason ?? '').trim()}`
    : name === 'verifyReturn' ? `${routeFingerprint}:${returnedQuantity}`
    : name === 'register' || name === 'registerLot' ? `${routeFingerprint}:${item ?? 'BLANKET'}:${quantity ?? 20}:${lotId ?? ''}`
    : name === 'request' ? `${routeFingerprint}:${item ?? 'BLANKET'}:${quantity ?? 20}:${urgency ?? 'NORMAL'}`
    : name === 'addPoint' ? `${routeFingerprint}:${(hubName ?? '').trim()}`
    : name === 'addShelter' ? `${routeFingerprint}:${(hubName ?? '').trim()}:${distanceKm ?? 1.8}:${managerGroup ?? 'ShelterManager'}`
    : name === 'repackBundle' ? `${routeFingerprint}:${splitQuantity}`
    : name === 'expireReservation' ? `${routeFingerprint}:${claimId ?? ''}`
    : name === 'overridePriority' ? `${routeFingerprint}:${(reason ?? '').trim()}`
    : name === 'updateShelterStatus' ? `${routeFingerprint}:${temporarilyClosed ?? ''}:${acceptingUntil ?? ''}:${(reason ?? '').trim()}:${(landmark ?? '').trim()}:${(gateNotes ?? '').trim()}:${(entrancePin ?? '').trim()}`
    : name === 'updatePointInstructions' ? `${routeFingerprint}:${(pickupHours ?? '').trim()}:${(landmark ?? '').trim()}:${(gateNotes ?? '').trim()}:${(entrancePin ?? '').trim()}`
    : name === 'receive' && (acceptedQuantity != null || handoffCode != null) ? `${routeFingerprint}:${acceptedQuantity ?? ''}:${(handoffCode ?? '').trim()}`
    : name === 'resolveDiscrepancy' ? `${routeFingerprint}:${discrepancyStatus ?? ''}:${(reason ?? '').trim()}`
    : name === 'acknowledgePartialRemaining' || name === 'declineDetour' ? `${routeFingerprint}:${(reason ?? '').trim()}`
    : name === 'acknowledgeException' || name === 'declineException' || name === 'escalateException'
      ? `${routeFingerprint}:${(exceptionKey ?? '').trim()}:${(reason ?? '').trim()}`
    : name === 'inviteMember' || name === 'revokeMember' ? `${routeFingerprint}:${(memberId ?? '').trim()}:${memberRole ?? ''}`
    : name === 'closeShift' ? `${routeFingerprint}:${physicalCount ?? ''}:${(reason ?? '').trim()}`
    : name === 'openNextShift' ? `${routeFingerprint}:${nextShiftId ?? ''}:${shiftLabel ?? ''}`
    : name === 'setPilotMode' ? `${routeFingerprint}:${pilotMode ?? ''}`
    : name === 'pledgeDonation' ? `${routeFingerprint}:${item ?? 'BLANKET'}:${quantity ?? 0}:${pledgeId ?? ''}`
    : name === 'acceptPledgeIntake' ? `${routeFingerprint}:${pledgeId ?? ''}:${acceptedQuantity ?? ''}:${(reason ?? '').trim()}`
    : name === 'expirePledge' ? `${routeFingerprint}:${pledgeId ?? ''}`
    : name === 'escalateShiftHandover' || name === 'recordUnverifiedPhoneReport' ? `${routeFingerprint}:${(reason ?? '').trim()}`
    : routeFingerprint
  const replay = async () => {
    const receipt = await read<Receipt>(receiptKey)
    if (!receipt) return undefined
    const matchesLegacy = target.bundleId === 'BR-001' && target.shelterId === 'A'
      && receipt.fingerprint === baseFingerprint
    if (receipt.fingerprint !== fingerprint && !matchesLegacy) {
      return response(await readLedger(scope.orgId, scope.shiftId), caller, 'INVALID_INPUT', 'Use a new command ID for a different action.')
    }
    const replayLedger = receipt.run
      ? normalizeLedger(receipt.run)
      : await readLedger(receipt.orgId ?? scope.orgId, receipt.shiftId ?? scope.shiftId)
    if (!isCallerAuthorizedForOrg(caller, replayLedger)) {
      return response(emptyLedger, null, 'FORBIDDEN', 'Cross-organization replay denied.')
    }
    return response(replayLedger, caller, receipt.code ?? 'OK', receipt.message ?? '')
  }
  const prior = await replay()
  if (prior) return prior

  if (current.version !== version) {
    return await replay() ?? response(current, caller, 'CONFLICT', 'The run changed. Review the latest stock and try again.')
  }
  const at = new Date().toISOString()
  const result = applyCommand(current, caller, name, target, at,
    requestedTotal, destination, returnReason, returnedQuantity, {
      requestedTotal, destinationShelterId: destination, returnReason, returnedQuantity,
      item, quantity, urgency, hubName, distanceKm, managerGroup, splitQuantity, claimId,
      acceptingUntil, temporarilyClosed, reason, acceptedQuantity, discrepancyStatus, exceptionKey,
      pickupHours, landmark, gateNotes, lotId, memberId, displayName,
      memberRole: memberRole as 'Coordinator' | 'Volunteer' | 'ShelterManager' | undefined,
      assignedHubIds: assignedHubIds?.filter((v): v is string => typeof v === 'string'),
      assignedShelterIds: assignedShelterIds?.filter((v): v is string => typeof v === 'string'),
      shiftId: nextShiftId ?? undefined,
      shiftLabel,
      physicalCount,
      pilotMode,
      entrancePin,
      handoffCode,
      dockSlotId,
      pledgeId,
    })
  if (!result.ok) return response(current, caller, result.code, result.message)
  const next = result.ledger
  const outcomeCode = result.code ?? 'OK'
  const outcomeMessage = result.message ?? ''
  const targetScope = name === 'openNextShift' ? resolveScope(scope.orgId, next.shiftId) : scope
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: { pk: targetScope.runKey, ...next },
            ...(name === 'openNextShift'
              ? { ConditionExpression: 'attribute_not_exists(pk)' }
              : version === 0
                ? {
                    ConditionExpression: 'attribute_not_exists(pk) OR #version = :expected',
                    ExpressionAttributeNames: { '#version': 'version' },
                    ExpressionAttributeValues: { ':expected': 0 },
                  }
                : {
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
              orgId: targetScope.orgId,
              shiftId: targetScope.shiftId,
              fingerprint,
              resultingVersion: next.version,
              committedAt: at,
              expiresAt,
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
    const latest = await readLedger(scope.orgId, scope.shiftId)
    const committed = await replay()
    if (committed) return committed
    if (latest.version !== version) {
      return response(latest, caller, 'CONFLICT', 'Another session updated the run. Review the latest state.')
    }
    console.error(JSON.stringify({
      metric: 'RunWriteFailure',
      orgId: scope.orgId,
      shiftId: scope.shiftId,
      action: name,
      error: error instanceof Error ? error.name : 'UnknownError',
    }))
    return response(latest, caller, 'RETRY', 'The outcome could not be confirmed. Retry the same action.')
  }
}) satisfies CommandHandler

type DispatchEvent = (
  | QueryEvent
  | PublicDiscoveryEvent
  | ListRequirementsEvent
  | PublishRequirementEvent
  | ExportEvent
  | RestoreEvent
  | CommandEvent
  | PreviewEvent
  | PreviewCombinedEvent
  | InspectCodeEvent
  | PledgeStatusEvent
) & {
  fieldName?: string
  info?: { fieldName?: string }
}

export async function handler(event: DispatchEvent) {
  const fieldName = event.fieldName ?? event.info?.fieldName
  switch (fieldName) {
    case 'getPublicDiscovery': return getPublicDiscovery()
    case 'listApprovedRequirements': return listApprovedRequirements(event as ListRequirementsEvent)
    case 'publishApprovedRequirement': return publishApprovedRequirement(event as PublishRequirementEvent)
    case 'getRun': return getRun(event as QueryEvent)
    case 'exportShift': return exportShift(event as ExportEvent)
    case 'restoreShift': return restoreShift(event as RestoreEvent)
    case 'previewSplit': return previewSplit(event as PreviewEvent)
    case 'previewCombinedPlan': return previewCombinedPlan(event as PreviewCombinedEvent)
    case 'inspectHandoffCode': return inspectHandoffCodeHandler(event as InspectCodeEvent)
    case 'getDonorPledgeStatus': return getDonorPledgeStatusHandler(event as PledgeStatusEvent)
    case 'runCommand': return runCommand(event as CommandEvent)
    default: throw new Error('Unknown dispatch operation')
  }
}
