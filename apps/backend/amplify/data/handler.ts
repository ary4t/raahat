import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Schema } from './resource'
import { evaluateDestinationSchedule, slotIdFromLabel, slotKey } from '@raahat/workflow'
import {
  applyCommand, canCommand, DEFAULT_ORG_ID, DEFAULT_SHIFT_ID, dispatchGroups, dispatchSnapshot,
  emptyLedger, exportShiftCloseout, findShelter, findTarget, getDonorPledgeStatus,
  inspectHandoffCode, isCallerAuthorizedForOrg, normalizeLedger, proposeCombinedPlan, proposeSplit,
  publicDiscoverySnapshot, restoreShiftBackup,
  type CombinedPlan, type CommandName, type Identity, type Ledger, type SplitPlan, type StoredLedger,
} from '../../src/dispatch-ledger.ts'
import {
  APPROVED_REQ_GSI_PK,
  authorizePublisherForShelter,
  externalDonationGsiPk,
  toSafeExternalDonation,
  filterAndSortPublicRequirementsByOrigin,
  toSafePublicRequirement,
  toSafeShelterRequirement,
  validateAndBuildDemandRevision,
  validateAndBuildExternalDonation,
  validateAndBuildRequirementRecord,
  type SafeExternalDonation,
  type SafePublicRequirement,
  type SafeShelterRequirement,
  type StoredApprovedRequirement,
  type StoredExternalDonation,
} from '../../src/unified-requirements.ts'
import {
  isAuthorisedReviewer,
  ORG_APP_GSI_PK,
  orgMembershipKey,
  resolveEffectiveMembership,
  validateAndApplyOrgReview,
  validateAndBuildOrgApplication,
  type SafeMembershipSummary,
  type StoredOrganisationMembership,
} from '../../src/memberships.ts'
import {
  batchPk,
  canAcceptNgoIntake,
  contributionPk,
  destinationContributionGsiPk,
  EXPIRY_QUEUE_GSI_PK,
  expiryPk,
  orgBatchGsiPk,
  phoneReportPk,
  slotDestGsiPk,
  slotPk,
  toSafeContribution,
  userContributionGsiPk,
  validateAndBuildBatchDelivery,
  validateAndBuildBatchRecovery,
  validateAndBuildBatchReroute,
  validateAndBuildContribution,
  validateAndBuildContributionExpiry,
  validateAndBuildContributionUpdate,
  validateAndBuildDisputeResolution,
  validateAndBuildGeneralStockAssign,
  validateAndBuildIntake,
  validateAndBuildPhoneReport,
  type ExpiryQueueEntry,
  type SafeLiveContribution,
  type StoredAppointmentSlot,
  type StoredContribution,
  type StoredInventoryBatch,
  type StoredPhoneReport,
  type UserContributionPointer,
} from '../../src/contributions.ts'
import {
  handoverTokenPk,
  inspectHandoverCredentialRecord,
  validateAndBuildHandoverCredential,
  validateAndVerifyCommitHandover,
  type StoredHandoverToken,
} from '../../src/handovers.ts'
import {
  buildLiveAllocationPlan,
  buildLiveMidRouteReplanPreview,
  validateAndBuildBatchAllocationCommit,
  validateAndBuildMidRouteReplanCommit,
  type AllocationApprovalLeg,
} from '../../src/matching.ts'
import { emitStructuredOperationLog } from '../../src/observability.ts'
import {
  buildBatchDeliveryNotifications,
  buildBatchReturnPendingNotifications,
  buildContributionSubmittedNotifications,
  buildContributionUpdatedNotifications,
  buildDeterministicNotificationRecord,
  buildExternalExcessNotification,
  buildIntakeRecordedNotifications,
  buildOverdueContributionNotification,
  buildOverdueSweepSummaryNotification,
  notificationUserGsiPk,
  resolveNotificationRecipientKeys,
  toSafePrivateNotification,
  validateMarkNotificationRead,
  type PrivateNotificationKind,
  type SafePrivateNotification,
  type StoredPrivateNotification,
} from '../../src/notifications.ts'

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
type ListShelterRequirementsHandler = Schema['listShelterRequirements']['functionHandler']
type RecordExternalDonationHandler = Schema['recordExternalDonation']['functionHandler']
type ListShelterExternalHandler = Schema['listShelterExternalDonations']['functionHandler']
type GetMyMembershipHandler = Schema['getMyMembershipStatus']['functionHandler']
type SubmitOrgAppHandler = Schema['submitOrganisationApplication']['functionHandler']
type ListOrgAppsHandler = Schema['listOrganisationApplications']['functionHandler']
type ReviewOrgAppHandler = Schema['reviewOrganisationApplication']['functionHandler']
type SubmitContributionHandler = Schema['submitLiveContribution']['functionHandler']
type ListMyContributionsHandler = Schema['listMyContributions']['functionHandler']
type ListIncomingContributionsHandler = Schema['listIncomingContributions']['functionHandler']
type RecordIntakeHandler = Schema['recordContributionIntake']['functionHandler']
type ListOrgBatchesHandler = Schema['listOrgInventoryBatches']['functionHandler']
type DeliverBatchHandler = Schema['deliverAllocatedBatch']['functionHandler']
type GetSlotAvailabilityHandler = Schema['getSlotAvailability']['functionHandler']
type UpdateContributionHandler = Schema['updateLiveContribution']['functionHandler']
type AssignHubStockHandler = Schema['assignHubStockToRequirement']['functionHandler']
type ResolveDisputeHandler = Schema['resolveBatchDispute']['functionHandler']
type ReviseDemandHandler = Schema['reviseRequirementDemand']['functionHandler']
type RerouteBatchHandler = Schema['rerouteBatchToRequirement']['functionHandler']
type ExpireWorkHandler = Schema['expireOverdueWork']['functionHandler']
type IssueHandoverCredentialHandler = Schema['issueHandoverCredential']['functionHandler']
type InspectHandoverCredentialHandler = Schema['inspectHandoverCredential']['functionHandler']
type CommitVerifiedHandoverHandler = Schema['commitVerifiedHandover']['functionHandler']
type GetContributionTrackingHandler = Schema['getContributionTracking']['functionHandler']
type ExplainSupplyMatchingHandler = Schema['explainSupplyMatching']['functionHandler']
type CommitExplainableAllocationHandler = Schema['commitExplainableAllocation']['functionHandler']
type PreviewMidRouteReplanHandler = Schema['previewMidRouteReplan']['functionHandler']
type CommitMidRouteReplanHandler = Schema['commitMidRouteReplan']['functionHandler']
type GetOpsReliabilitySummaryHandler = Schema['getOpsReliabilitySummary']['functionHandler']
type ListMyNotificationsHandler = Schema['listMyNotifications']['functionHandler']
type MarkNotificationReadHandler = Schema['markNotificationRead']['functionHandler']
type MarkAllNotificationsReadHandler = Schema['markAllNotificationsRead']['functionHandler']
type PublishPrivateNotificationHandler = Schema['publishPrivateNotification']['functionHandler']
type ReportOperationalRecoveryHandler = Schema['reportOperationalRecovery']['functionHandler']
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
type ListShelterRequirementsEvent = Parameters<ListShelterRequirementsHandler>[0]
type RecordExternalDonationEvent = Parameters<RecordExternalDonationHandler>[0]
type ListShelterExternalEvent = Parameters<ListShelterExternalHandler>[0]
type GetMyMembershipEvent = Parameters<GetMyMembershipHandler>[0]
type SubmitOrgAppEvent = Parameters<SubmitOrgAppHandler>[0]
type ListOrgAppsEvent = Parameters<ListOrgAppsHandler>[0]
type ReviewOrgAppEvent = Parameters<ReviewOrgAppHandler>[0]
type SubmitContributionEvent = Parameters<SubmitContributionHandler>[0]
type ListMyContributionsEvent = Parameters<ListMyContributionsHandler>[0]
type ListIncomingContributionsEvent = Parameters<ListIncomingContributionsHandler>[0]
type RecordIntakeEvent = Parameters<RecordIntakeHandler>[0]
type ListOrgBatchesEvent = Parameters<ListOrgBatchesHandler>[0]
type DeliverBatchEvent = Parameters<DeliverBatchHandler>[0]
type GetSlotAvailabilityEvent = Parameters<GetSlotAvailabilityHandler>[0]
type UpdateContributionEvent = Parameters<UpdateContributionHandler>[0]
type AssignHubStockEvent = Parameters<AssignHubStockHandler>[0]
type ResolveDisputeEvent = Parameters<ResolveDisputeHandler>[0]
type ReviseDemandEvent = Parameters<ReviseDemandHandler>[0]
type RerouteBatchEvent = Parameters<RerouteBatchHandler>[0]
type ExpireWorkEvent = Parameters<ExpireWorkHandler>[0]
type IssueHandoverCredentialEvent = Parameters<IssueHandoverCredentialHandler>[0]
type InspectHandoverCredentialEvent = Parameters<InspectHandoverCredentialHandler>[0]
type CommitVerifiedHandoverEvent = Parameters<CommitVerifiedHandoverHandler>[0]
type GetContributionTrackingEvent = Parameters<GetContributionTrackingHandler>[0]
type ExplainSupplyMatchingEvent = Parameters<ExplainSupplyMatchingHandler>[0]
type CommitExplainableAllocationEvent = Parameters<CommitExplainableAllocationHandler>[0]
type PreviewMidRouteReplanEvent = Parameters<PreviewMidRouteReplanHandler>[0]
type CommitMidRouteReplanEvent = Parameters<CommitMidRouteReplanHandler>[0]
type GetOpsReliabilitySummaryEvent = Parameters<GetOpsReliabilitySummaryHandler>[0]
type ListMyNotificationsEvent = Parameters<ListMyNotificationsHandler>[0]
type MarkNotificationReadEvent = Parameters<MarkNotificationReadHandler>[0]
type MarkAllNotificationsReadEvent = Parameters<MarkAllNotificationsReadHandler>[0]
type PublishPrivateNotificationEvent = Parameters<PublishPrivateNotificationHandler>[0]
type ReportOperationalRecoveryEvent = Parameters<ReportOperationalRecoveryHandler>[0]
type ExportEvent = Parameters<ExportHandler>[0]
type RestoreEvent = Parameters<RestoreHandler>[0]
type CommandEvent = Parameters<CommandHandler>[0]
type PreviewEvent = Parameters<PreviewHandler>[0]
type PreviewCombinedEvent = Parameters<PreviewCombinedHandler>[0]
type InspectCodeEvent = Parameters<InspectCodeHandler>[0]
type PledgeStatusEvent = Parameters<PledgeStatusHandler>[0]

const table = process.env.RUN_TABLE!
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
})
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

async function persistPrivateNotifications(items: StoredPrivateNotification[]): Promise<void> {
  for (const item of items) {
    try {
      await db.send(new PutCommand({
        TableName: table,
        Item: item,
        ConditionExpression: 'attribute_not_exists(pk)',
      }))
    } catch {
      // Idempotent deduplication: duplicate eventId/recipientSub is safely skipped.
    }
  }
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
  const rawToken = event.arguments?.nextToken
  let exclusiveStartKey: Record<string, unknown> | undefined
  if (typeof rawToken === 'string' && rawToken.trim()) {
    try {
      const decoded = JSON.parse(Buffer.from(rawToken, 'base64url').toString('utf8')) as unknown
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        exclusiveStartKey = decoded as Record<string, unknown>
      }
    } catch {
      exclusiveStartKey = undefined
    }
  }
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': APPROVED_REQ_GSI_PK },
      ScanIndexForward: true,
      Limit: limit,
      ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
    }))
    const nowIso = new Date().toISOString()
    const rawItems = (queryResult.Items ?? []) as Partial<StoredApprovedRequirement>[]
    const items: SafePublicRequirement[] = []
    for (const raw of rawItems) {
      const safe = toSafePublicRequirement(raw, nowIso)
      if (!safe) continue
      if (categoryFilter && categoryFilter !== 'All' && safe.category !== categoryFilter) continue
      items.push(safe)
    }
    const geoFiltered = filterAndSortPublicRequirementsByOrigin(items, {
      originLat: event.arguments?.originLat,
      originLng: event.arguments?.originLng,
      originQuery: event.arguments?.originQuery,
      radiusKm: event.arguments?.radiusKm,
    })
    const nextToken = queryResult.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(queryResult.LastEvaluatedKey), 'utf8').toString('base64url')
      : null
    return {
      ok: true,
      code: 'OK',
      message: '',
      itemsJson: JSON.stringify(geoFiltered),
      nextToken,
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
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const nowIso = new Date().toISOString()
  const built = validateAndBuildRequirementRecord(caller, event.arguments, nowIso, membership)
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

export const getMyMembershipStatus = (async (event: GetMyMembershipEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Sign in required to read membership status.',
      membershipJson: null,
    }
  }
  try {
    const stored = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
    const summary = resolveEffectiveMembership(caller, stored)
    return {
      ok: true,
      code: 'OK',
      message: '',
      membershipJson: JSON.stringify(summary),
    }
  } catch {
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Could not load organisation verification status from AWS.',
      membershipJson: null,
    }
  }
}) satisfies GetMyMembershipHandler

export const submitOrganisationApplication = (async (event: SubmitOrgAppEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Sign in required before submitting an organisation application.',
      membershipJson: null,
    }
  }

  const existing = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const receiptKey = `OP#ORGAPP#${caller.sub}#${event.arguments.operationId}`
  const existingReceipt = await read<{
    fingerprint: string
    membership?: SafeMembershipSummary
    code?: string
    message?: string
  }>(receiptKey)
  const nowIso = new Date().toISOString()
  const built = validateAndBuildOrgApplication(
    caller,
    {
      operationId: event.arguments.operationId,
      role: event.arguments.role,
      organisationName: event.arguments.organisationName,
      registrationNumber: event.arguments.registrationNumber,
      serviceArea: event.arguments.serviceArea,
      acceptedCategories: (event.arguments.acceptedCategories ?? []).filter((c): c is string => typeof c === 'string'),
      addressPrivacy: event.arguments.addressPrivacy,
      representativeName: event.arguments.representativeName,
      representativeTitle: event.arguments.representativeTitle,
      contactPhone: event.arguments.contactPhone,
      verificationDocumentName: event.arguments.verificationDocumentName,
      verificationDocKey: event.arguments.verificationDocKey,
    },
    existing,
    nowIso,
  )

  if (existingReceipt && built.ok) {
    if (existingReceipt.fingerprint !== built.fingerprint) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Reuse a new operationId when changing organisation verification details.',
        membershipJson: null,
      }
    }
    return {
      ok: true,
      code: existingReceipt.code ?? 'OK',
      message: existingReceipt.message ?? 'Organisation verification request already recorded.',
      membershipJson: existingReceipt.membership ? JSON.stringify(existingReceipt.membership) : null,
    }
  }

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      membershipJson: null,
    }
  }

  const summary = resolveEffectiveMembership(caller, built.record)!
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.record,
            ...(existing
              ? {
                  ConditionExpression: '#version = :expected',
                  ExpressionAttributeNames: { '#version': 'version' },
                  ExpressionAttributeValues: { ':expected': existing.version },
                }
              : { ConditionExpression: 'attribute_not_exists(pk)' }),
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              membership: summary,
              code: 'OK',
              message: 'Organisation verification submitted and set to Pending Verification.',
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
      message: 'Organisation verification submitted and set to Pending Verification.',
      membershipJson: JSON.stringify(summary),
    }
  } catch {
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Could not save organisation application to AWS right now. Retry safely.',
      membershipJson: null,
    }
  }
}) satisfies SubmitOrgAppHandler

export const listOrganisationApplications = (async (event: ListOrgAppsEvent) => {
  const caller = identityOf(event.identity)
  const callerStored = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const callerMembership = resolveEffectiveMembership(caller, callerStored)
  if (!isAuthorisedReviewer(caller, callerMembership)) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Only authorised Raahat reviewers can view verification applications.',
      applicationsJson: '[]',
    }
  }
  const statusFilter = event.arguments?.statusFilter?.trim()
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 50
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': ORG_APP_GSI_PK },
      ScanIndexForward: true,
      Limit: limit,
    }))
    const rows = ((queryResult.Items ?? []) as Partial<StoredOrganisationMembership>[])
      .filter(item => item.applicantSub && item.status)
      .filter(item => !statusFilter || statusFilter === 'all' || item.status === statusFilter)
      .map(item => resolveEffectiveMembership({ sub: item.applicantSub!, groups: [] }, item))
      .filter((s): s is SafeMembershipSummary => Boolean(s))
    return {
      ok: true,
      code: 'OK',
      message: '',
      applicationsJson: JSON.stringify(rows),
    }
  } catch {
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Verification queue is temporarily unavailable.',
      applicationsJson: '[]',
    }
  }
}) satisfies ListOrgAppsHandler

export const reviewOrganisationApplication = (async (event: ReviewOrgAppEvent) => {
  const reviewer = identityOf(event.identity)
  const reviewerStored = reviewer ? await read<StoredOrganisationMembership>(orgMembershipKey(reviewer.sub)) : undefined
  const reviewerMembership = resolveEffectiveMembership(reviewer, reviewerStored)
  const applicantKey = orgMembershipKey(event.arguments.applicantSub.trim())
  const existing = event.arguments.applicantSub.trim()
    ? await read<StoredOrganisationMembership>(applicantKey)
    : undefined

  const nowIso = new Date().toISOString()
  const built = validateAndApplyOrgReview(
    reviewer,
    reviewerMembership,
    existing,
    {
      operationId: event.arguments.operationId,
      applicantSub: event.arguments.applicantSub,
      decision: event.arguments.decision,
      expectedVersion: event.arguments.expectedVersion,
      reviewerNote: event.arguments.reviewerNote,
      approvedShelterIds: event.arguments.approvedShelterIds?.filter((s): s is string => typeof s === 'string'),
    },
    nowIso,
  )

  if (reviewer) {
    const receiptKey = `OP#ORGREV#${reviewer.sub}#${event.arguments.operationId}`
    const existingReceipt = await read<{
      fingerprint: string
      membership?: SafeMembershipSummary
      code?: string
      message?: string
    }>(receiptKey)
    if (existingReceipt && built.ok && existingReceipt.fingerprint === built.fingerprint) {
      return {
        ok: true,
        code: existingReceipt.code ?? 'OK',
        message: existingReceipt.message ?? 'Review decision already recorded.',
        membershipJson: existingReceipt.membership ? JSON.stringify(existingReceipt.membership) : null,
      }
    }
  }

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      membershipJson: null,
    }
  }

  const summary = resolveEffectiveMembership({ sub: built.record.applicantSub, groups: [] }, built.record)!
  const receiptKey = `OP#ORGREV#${reviewer!.sub}#${event.arguments.operationId}`
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.record,
            ConditionExpression: 'attribute_exists(pk) AND #version = :expected',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expected': event.arguments.expectedVersion },
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              membership: summary,
              code: 'OK',
              message: `Application updated to ${summary.status}.`,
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
      message: `Application updated to ${summary.status}.`,
      membershipJson: JSON.stringify(summary),
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Review could not be committed because the application changed. Refresh and retry.',
      membershipJson: null,
    }
  }
}) satisfies ReviewOrgAppHandler

async function loadBookedSlotCounts(destinationId: string): Promise<{
  bookedBySlotKey: Record<string, number>
  slotsByKey: Record<string, StoredAppointmentSlot>
}> {
  const queryResult = await db.send(new QueryCommand({
    TableName: table,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: { ':pk': slotDestGsiPk(destinationId) },
    ScanIndexForward: true,
    Limit: 60,
  }))
  const bookedBySlotKey: Record<string, number> = {}
  const slotsByKey: Record<string, StoredAppointmentSlot> = {}
  for (const item of (queryResult.Items ?? []) as Partial<StoredAppointmentSlot>[]) {
    if (item.dateIso && item.slotId && typeof item.bookedCount === 'number') {
      const k = slotKey(item.dateIso, item.slotId as 'morning' | 'afternoon' | 'evening')
      bookedBySlotKey[k] = item.bookedCount
      slotsByKey[k] = item as StoredAppointmentSlot
    }
  }
  return { bookedBySlotKey, slotsByKey }
}

export const submitLiveContribution = (async (event: SubmitContributionEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Sign in before confirming your supply contribution.',
      contributionJson: null,
      requirementJson: null,
    }
  }
  const receiptKey = `OP#CMT#${caller.sub}#${event.arguments.operationId}`
  const existingReceipt = await read<{
    fingerprint: string
    contribution?: SafeLiveContribution
    requirement?: SafePublicRequirement
    code?: string
    message?: string
  }>(receiptKey)

  if (existingReceipt) {
    return {
      ok: true,
      code: existingReceipt.code ?? 'OK',
      message: existingReceipt.message ?? 'Contribution already recorded.',
      contributionJson: existingReceipt.contribution ? JSON.stringify(existingReceipt.contribution) : null,
      requirementJson: existingReceipt.requirement ? JSON.stringify(existingReceipt.requirement) : null,
    }
  }

  const req = await read<StoredApprovedRequirement>(`REQ#${event.arguments.requirementId.trim()}`)
  const nowIso = new Date().toISOString()
  const slotData = await loadBookedSlotCounts(event.arguments.destinationId.trim())
  const parsedSlotId = slotIdFromLabel(event.arguments.slotTime)
  const existingSlot =
    parsedSlotId && /^\d{4}-\d{2}-\d{2}$/.test(event.arguments.slotDate.trim())
      ? slotData.slotsByKey[slotKey(event.arguments.slotDate.trim(), parsedSlotId)]
      : undefined
  const built = validateAndBuildContribution(
    caller,
    {
      operationId: event.arguments.operationId,
      requirementId: event.arguments.requirementId,
      expectedReqVersion: event.arguments.expectedReqVersion,
      method: event.arguments.method,
      destinationId: event.arguments.destinationId,
      condition: event.arguments.condition,
      quantity: event.arguments.quantity,
      slotDate: event.arguments.slotDate,
      slotTime: event.arguments.slotTime,
      donorName: event.arguments.donorName,
    },
    req,
    nowIso,
    {
      bookedBySlotKey: slotData.bookedBySlotKey,
      existingSlot: existingSlot ?? (
        parsedSlotId
          ? Object.values(slotData.slotsByKey).find(s => s.slotId === parsedSlotId && event.arguments.slotDate.includes(s.dateIso.slice(8, 10)))
          : undefined
      ),
    },
  )

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      contributionJson: null,
      requirementJson: null,
    }
  }

  const exactSlot = await read<StoredAppointmentSlot>(built.updatedSlot.pk)
  if (exactSlot && exactSlot.bookedCount >= built.updatedSlot.maxCapacity) {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'That appointment slot just filled. Choose another available window.',
      contributionJson: null,
      requirementJson: null,
    }
  }
  const slotToWrite = exactSlot
    ? { ...built.updatedSlot, bookedCount: exactSlot.bookedCount + 1, version: exactSlot.version + 1 }
    : built.updatedSlot

  const safeContribution = toSafeContribution(built.contribution)!
  const safeReq = toSafePublicRequirement(built.updatedReq)!
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.contribution,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.pointer,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq AND #status = :active',
            ExpressionAttributeNames: { '#version': 'version', '#status': 'status' },
            ExpressionAttributeValues: { ':expectedReq': req!.version, ':active': 'active' },
          },
        },
        {
          Put: {
            TableName: table,
            Item: slotToWrite,
            ...(exactSlot
              ? {
                  ConditionExpression: '#version = :expectedSlot AND #booked < #maxCap',
                  ExpressionAttributeNames: { '#version': 'version', '#booked': 'bookedCount', '#maxCap': 'maxCapacity' },
                  ExpressionAttributeValues: { ':expectedSlot': exactSlot.version },
                }
              : { ConditionExpression: 'attribute_not_exists(pk)' }),
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: expiryPk(built.contribution.pk),
              gsi1pk: EXPIRY_QUEUE_GSI_PK,
              gsi1sk: `${built.contribution.graceDeadlineIso ?? nowIso}#${built.contribution.pk}`,
              entityKind: 'contribution',
              targetPk: built.contribution.pk,
              deadlineIso: built.contribution.graceDeadlineIso ?? nowIso,
            } satisfies ExpiryQueueEntry,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              contribution: safeContribution,
              requirement: safeReq,
              code: 'OK',
              message: 'Contribution promise confirmed.',
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    await persistPrivateNotifications(
      buildContributionSubmittedNotifications(built.contribution, req, nowIso),
    )
    return {
      ok: true,
      code: 'OK',
      message: 'Contribution promise confirmed.',
      contributionJson: JSON.stringify(safeContribution),
      requirementJson: JSON.stringify(safeReq),
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Available units or appointment capacity changed while confirming. Review updated slots and retry.',
      contributionJson: null,
      requirementJson: null,
    }
  }
}) satisfies SubmitContributionHandler

export const listMyContributions = (async (event: ListMyContributionsEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.', itemsJson: '[]' }
  }
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 50
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': userContributionGsiPk(caller.sub) },
      ScanIndexForward: false,
      Limit: limit,
    }))
    const pointers = (queryResult.Items ?? []) as Partial<UserContributionPointer>[]
    const items: SafeLiveContribution[] = []
    for (const ptr of pointers) {
      if (!ptr.contributionPk) continue
      const cmt = await read<StoredContribution>(ptr.contributionPk)
      const safe = cmt ? toSafeContribution(cmt) : null
      if (safe) items.push(safe)
    }
    return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify(items) }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not load your contributions from AWS.', itemsJson: '[]' }
  }
}) satisfies ListMyContributionsHandler

export const listIncomingContributions = (async (event: ListIncomingContributionsEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const destId = event.arguments.destinationId.trim()
  const isNgoAllowed = canAcceptNgoIntake(caller, membership).ok
  const isShelterAllowed = authorizePublisherForShelter(caller, membership, destId).ok
  if (!isNgoAllowed && !isShelterAllowed) {
    return { ok: false, code: 'FORBIDDEN', message: 'Authorised shelter or NGO role required.', itemsJson: '[]' }
  }
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 50
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': destinationContributionGsiPk(destId) },
      ScanIndexForward: false,
      Limit: limit,
    }))
    const items = ((queryResult.Items ?? []) as Partial<StoredContribution>[])
      .map(toSafeContribution)
      .filter((item): item is SafeLiveContribution => Boolean(item))
    return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify(items) }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not load incoming donations.', itemsJson: '[]' }
  }
}) satisfies ListIncomingContributionsHandler

export const recordContributionIntake = (async (event: RecordIntakeEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)

  const cmtId = event.arguments.contributionId.trim()
  const cmt = cmtId ? await read<StoredContribution>(contributionPk(cmtId)) : undefined
  const req = cmt ? await read<StoredApprovedRequirement>(`REQ#${cmt.requirementId}`) : undefined

  if (caller) {
    const receiptKey = `OP#INTK#${caller.sub}#${event.arguments.operationId}`
    const existingReceipt = await read<{
      batch?: StoredInventoryBatch | null
      requirement?: SafePublicRequirement
      contribution?: SafeLiveContribution
      code?: string
      message?: string
    }>(receiptKey)
    if (existingReceipt) {
      return {
        ok: true,
        code: existingReceipt.code ?? 'OK',
        message: existingReceipt.message ?? 'Intake confirmation already recorded.',
        batchJson: existingReceipt.batch ? JSON.stringify(existingReceipt.batch) : null,
        requirementJson: existingReceipt.requirement ? JSON.stringify(existingReceipt.requirement) : null,
        contributionJson: existingReceipt.contribution ? JSON.stringify(existingReceipt.contribution) : null,
      }
    }
  }

  const nowIso = new Date().toISOString()
  const built = validateAndBuildIntake(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      contributionId: cmtId,
      expectedVersion: event.arguments.expectedVersion,
      acceptedQuantity: event.arguments.acceptedQuantity,
      shortfallReason: event.arguments.shortfallReason,
    },
    cmt,
    req,
    nowIso,
  )

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
    }
  }

  const safeContribution = toSafeContribution(built.updatedContribution)!
  const safeReq = toSafePublicRequirement(built.updatedReq)!
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  const receiptKey = `OP#INTK#${caller!.sub}#${event.arguments.operationId}`
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedContribution,
            ConditionExpression: '#version = :expectedCmt AND #status = :promised',
            ExpressionAttributeNames: { '#version': 'version', '#status': 'status' },
            ExpressionAttributeValues: { ':expectedCmt': cmt!.version, ':promised': 'promised' },
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        ...(built.createdBatch
          ? [{
              Put: {
                TableName: table,
                Item: built.createdBatch,
                ConditionExpression: 'attribute_not_exists(pk)',
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              batch: built.createdBatch,
              requirement: safeReq,
              contribution: safeContribution,
              code: 'OK',
              message: 'Physical check-in recorded.',
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    await persistPrivateNotifications(
      buildIntakeRecordedNotifications(built.updatedContribution, built.updatedReq, built.createdBatch, nowIso),
    )
    return {
      ok: true,
      code: 'OK',
      message: 'Physical check-in recorded.',
      batchJson: built.createdBatch ? JSON.stringify(built.createdBatch) : null,
      requirementJson: JSON.stringify(safeReq),
      contributionJson: JSON.stringify(safeContribution),
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Contribution intake conflicted with another update. Refresh and retry.',
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
    }
  }
}) satisfies RecordIntakeHandler

export const listOrgInventoryBatches = (async (event: ListOrgBatchesEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const orgId = event.arguments.orgId.trim()
  if (!canAcceptNgoIntake(caller, membership).ok && !authorizePublisherForShelter(caller, membership, orgId).ok) {
    return { ok: false, code: 'FORBIDDEN', message: 'Authorised coordinator or shelter role required.', batchesJson: '[]' }
  }
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 50
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': orgBatchGsiPk(orgId) },
      ScanIndexForward: false,
      Limit: limit,
    }))
    return {
      ok: true,
      code: 'OK',
      message: '',
      batchesJson: JSON.stringify(queryResult.Items ?? []),
    }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not load NGO inventory batches.', batchesJson: '[]' }
  }
}) satisfies ListOrgBatchesHandler

export const deliverAllocatedBatch = (async (event: DeliverBatchEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)

  const batchId = event.arguments.batchId.trim()
  const batch = batchId ? await read<StoredInventoryBatch>(batchPk(batchId)) : undefined
  const req = batch ? await read<StoredApprovedRequirement>(`REQ#${batch.requirementId}`) : undefined
  const cmt = batch ? await read<StoredContribution>(contributionPk(batch.contributionId)) : undefined

  if (caller) {
    const receiptKey = `OP#BAT#${caller.sub}#${event.arguments.operationId}`
    const existingReceipt = await read<{
      batch?: StoredInventoryBatch
      requirement?: SafePublicRequirement
      contribution?: SafeLiveContribution | null
      code?: string
      message?: string
    }>(receiptKey)
    if (existingReceipt) {
      return {
        ok: true,
        code: existingReceipt.code ?? 'OK',
        message: existingReceipt.message ?? 'Batch update already recorded.',
        batchJson: existingReceipt.batch ? JSON.stringify(existingReceipt.batch) : null,
        requirementJson: existingReceipt.requirement ? JSON.stringify(existingReceipt.requirement) : null,
        contributionJson: existingReceipt.contribution ? JSON.stringify(existingReceipt.contribution) : null,
      }
    }
  }

  const nowIso = new Date().toISOString()
  const built = validateAndBuildBatchDelivery(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      batchId,
      expectedVersion: event.arguments.expectedVersion,
      action: event.arguments.action,
      deliveredQuantity: event.arguments.deliveredQuantity,
      disputedQuantity: event.arguments.disputedQuantity,
      note: event.arguments.note,
    },
    batch,
    req,
    cmt,
    nowIso,
  )

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
    }
  }

  const safeReq = toSafePublicRequirement(built.updatedReq)!
  const safeContribution = built.updatedContribution ? toSafeContribution(built.updatedContribution) : null
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  const receiptKey = `OP#BAT#${caller!.sub}#${event.arguments.operationId}`
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedBatch,
            ConditionExpression: '#version = :expectedBatch',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedBatch': batch!.version },
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        ...(built.updatedContribution
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedContribution,
                ConditionExpression: '#version = :expectedCmt',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedCmt': cmt!.version },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              batch: built.updatedBatch,
              requirement: safeReq,
              contribution: safeContribution,
              code: 'OK',
              message: event.arguments.action === 'confirm_delivery' ? 'Shelter delivery confirmed.' : 'Batch moved to in transit.',
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    await persistPrivateNotifications(
      buildBatchDeliveryNotifications(
        built.updatedBatch,
        built.updatedReq,
        built.updatedContribution ?? cmt,
        event.arguments.action === 'confirm_delivery' ? 'confirm_delivery' : 'start_transit',
        nowIso,
      ),
    )
    return {
      ok: true,
      code: 'OK',
      message: event.arguments.action === 'confirm_delivery' ? 'Shelter delivery confirmed.' : 'Batch moved to in transit.',
      batchJson: JSON.stringify(built.updatedBatch),
      requirementJson: JSON.stringify(safeReq),
      contributionJson: safeContribution ? JSON.stringify(safeContribution) : null,
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Batch update conflicted with another session. Refresh and retry.',
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
    }
  }
}) satisfies DeliverBatchHandler

export const getSlotAvailability = (async (event: GetSlotAvailabilityEvent) => {
  const destinationId = event.arguments.destinationId.trim()
  if (!destinationId) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Destination identifier is required.', scheduleJson: '{}' }
  }
  try {
    const slotData = await loadBookedSlotCounts(destinationId)
    const schedule = evaluateDestinationSchedule({
      destinationId,
      nowIso: new Date().toISOString(),
      dayCount: event.arguments.dayCount ?? 4,
      bookedBySlotKey: slotData.bookedBySlotKey,
    })
    return {
      ok: true,
      code: 'OK',
      message: '',
      scheduleJson: JSON.stringify(schedule),
    }
  } catch {
    return {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'Could not read appointment availability from AWS right now.',
      scheduleJson: '{}',
    }
  }
}) satisfies GetSlotAvailabilityHandler

export const updateLiveContribution = (async (event: UpdateContributionEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.', contributionJson: null, requirementJson: null }
  }

  const receiptKey = `OP#UPD#${caller.sub}#${event.arguments.operationId}`
  const existingReceipt = await read<{
    contribution?: SafeLiveContribution
    requirement?: SafePublicRequirement | null
    code?: string
    message?: string
  }>(receiptKey)
  if (existingReceipt) {
    return {
      ok: true,
      code: existingReceipt.code ?? 'OK',
      message: existingReceipt.message ?? 'Update already recorded.',
      contributionJson: existingReceipt.contribution ? JSON.stringify(existingReceipt.contribution) : null,
      requirementJson: existingReceipt.requirement ? JSON.stringify(existingReceipt.requirement) : null,
    }
  }

  const cmt = await read<StoredContribution>(contributionPk(event.arguments.contributionId.trim()))
  const req = cmt ? await read<StoredApprovedRequirement>(`REQ#${cmt.requirementId}`) : undefined
  const nowIso = new Date().toISOString()
  const slotData = cmt ? await loadBookedSlotCounts(cmt.intendedDestinationId) : { bookedBySlotKey: {}, slotsByKey: {} }

  const oldSlotId = cmt ? slotIdFromLabel(cmt.slotTime) : null
  const oldSlot =
    cmt && oldSlotId ? await read<StoredAppointmentSlot>(slotPk(cmt.intendedDestinationId, cmt.slotDate, oldSlotId)) : undefined

  const newSlotId = event.arguments.newSlotTime ? slotIdFromLabel(event.arguments.newSlotTime) : null
  const newDateIso = event.arguments.newSlotDate?.trim() || ''
  const newSlot =
    cmt && newSlotId && /^\d{4}-\d{2}-\d{2}$/.test(newDateIso)
      ? await read<StoredAppointmentSlot>(slotPk(cmt.intendedDestinationId, newDateIso, newSlotId))
      : undefined

  const built = validateAndBuildContributionUpdate(
    caller,
    {
      operationId: event.arguments.operationId,
      contributionId: event.arguments.contributionId,
      expectedVersion: event.arguments.expectedVersion,
      action: event.arguments.action,
      newSlotDate: event.arguments.newSlotDate,
      newSlotTime: event.arguments.newSlotTime,
    },
    cmt,
    req,
    nowIso,
    {
      oldSlot,
      newSlot,
      bookedBySlotKey: slotData.bookedBySlotKey,
    },
  )

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      contributionJson: null,
      requirementJson: null,
    }
  }

  const safeContribution = toSafeContribution(built.updatedContribution)!
  const safeReq = built.updatedReq ? toSafePublicRequirement(built.updatedReq) : toSafePublicRequirement(req!)
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  const msg = event.arguments.action === 'cancel' ? 'Contribution cancelled and demand released.' : 'Appointment updated.'

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedContribution,
            ConditionExpression: '#version = :expectedCmt AND #status = :promised',
            ExpressionAttributeNames: { '#version': 'version', '#status': 'status' },
            ExpressionAttributeValues: { ':expectedCmt': cmt!.version, ':promised': 'promised' },
          },
        },
        ...(built.updatedReq
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedReq,
                ConditionExpression: '#version = :expectedReq',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedReq': req!.version },
              },
            }]
          : []),
        ...(built.releasedOldSlot
          ? [{
              Put: {
                TableName: table,
                Item: built.releasedOldSlot,
                ConditionExpression: '#version = :expectedOldSlot',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedOldSlot': built.oldSlotExpectedVersion! },
              },
            }]
          : []),
        ...(built.reservedNewSlot
          ? [{
              Put: {
                TableName: table,
                Item: built.reservedNewSlot,
                ...(built.newSlotExpectedVersion != null
                  ? {
                      ConditionExpression: '#version = :expectedNewSlot AND #booked < #maxCap',
                      ExpressionAttributeNames: { '#version': 'version', '#booked': 'bookedCount', '#maxCap': 'maxCapacity' },
                      ExpressionAttributeValues: { ':expectedNewSlot': built.newSlotExpectedVersion },
                    }
                  : { ConditionExpression: 'attribute_not_exists(pk)' }),
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              contribution: safeContribution,
              requirement: safeReq,
              code: 'OK',
              message: msg,
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    if (event.arguments.action === 'cancel' || event.arguments.action === 'reschedule') {
      await persistPrivateNotifications(
        buildContributionUpdatedNotifications(
          built.updatedContribution,
          built.updatedReq ?? req,
          event.arguments.action,
          nowIso,
        ),
      )
    }
    return {
      ok: true,
      code: 'OK',
      message: msg,
      contributionJson: JSON.stringify(safeContribution),
      requirementJson: safeReq ? JSON.stringify(safeReq) : null,
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Appointment slot or contribution changed concurrently. Refresh and try again.',
      contributionJson: null,
      requirementJson: null,
    }
  }
}) satisfies UpdateContributionHandler

export const assignHubStockToRequirement = (async (event: AssignHubStockEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)

  const req = await read<StoredApprovedRequirement>(`REQ#${event.arguments.requirementId.trim()}`)
  const nowIso = new Date().toISOString()

  if (caller) {
    const receiptKey = `OP#ASGN#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{ batch?: StoredInventoryBatch; requirement?: SafePublicRequirement }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'General inventory already allocated to requirement.',
        batchJson: prior.batch ? JSON.stringify(prior.batch) : null,
        requirementJson: prior.requirement ? JSON.stringify(prior.requirement) : null,
        contributionJson: null,
      }
    }
  }

  const built = validateAndBuildGeneralStockAssign(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      orgId: event.arguments.orgId,
      requirementId: event.arguments.requirementId,
      expectedReqVersion: event.arguments.expectedReqVersion,
      quantity: event.arguments.quantity,
    },
    req,
    nowIso,
  )

  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
    }
  }

  const safeReq = toSafePublicRequirement(built.updatedReq)!
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  const receiptKey = `OP#ASGN#${caller!.sub}#${event.arguments.operationId}`
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: table, Item: built.createdBatch, ConditionExpression: 'attribute_not_exists(pk)' } },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq AND #status = :active',
            ExpressionAttributeNames: { '#version': 'version', '#status': 'status' },
            ExpressionAttributeValues: { ':expectedReq': req!.version, ':active': 'active' },
          },
        },
        {
          Put: {
            TableName: table,
            Item: { pk: receiptKey, batch: built.createdBatch, requirement: safeReq, expiresAt },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return {
      ok: true,
      code: 'OK',
      message: 'General stock allocated to requirement.',
      batchJson: JSON.stringify(built.createdBatch),
      requirementJson: JSON.stringify(safeReq),
      contributionJson: null,
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Requirement changed concurrently during stock assignment.',
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
    }
  }
}) satisfies AssignHubStockHandler

export const resolveBatchDispute = (async (event: ResolveDisputeEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)

  const batch = await read<StoredInventoryBatch>(batchPk(event.arguments.batchId.trim()))
  const req = batch ? await read<StoredApprovedRequirement>(`REQ#${batch.requirementId}`) : undefined
  const cmt =
    batch && batch.contributionId !== 'GENERAL-POOL'
      ? await read<StoredContribution>(contributionPk(batch.contributionId))
      : undefined

  if (caller) {
    const receiptKey = `OP#DISP#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{ batch?: StoredInventoryBatch; requirement?: SafePublicRequirement; contribution?: SafeLiveContribution | null }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'Dispute resolution already recorded.',
        batchJson: prior.batch ? JSON.stringify(prior.batch) : null,
        requirementJson: prior.requirement ? JSON.stringify(prior.requirement) : null,
        contributionJson: prior.contribution ? JSON.stringify(prior.contribution) : null,
      }
    }
  }

  const nowIso = new Date().toISOString()
  const built = validateAndBuildDisputeResolution(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      batchId: event.arguments.batchId,
      expectedVersion: event.arguments.expectedVersion,
      resolution: event.arguments.resolution,
      note: event.arguments.note,
    },
    batch,
    req,
    cmt,
    nowIso,
  )

  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, batchJson: null, requirementJson: null, contributionJson: null }
  }

  const safeReq = toSafePublicRequirement(built.updatedReq)!
  const safeCmt = built.updatedContribution ? toSafeContribution(built.updatedContribution) : null
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  const receiptKey = `OP#DISP#${caller!.sub}#${event.arguments.operationId}`
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedBatch,
            ConditionExpression: '#version = :expectedBatch',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedBatch': batch!.version },
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        ...(built.updatedContribution
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedContribution,
                ConditionExpression: '#version = :expectedCmt',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedCmt': cmt!.version },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: { pk: receiptKey, batch: built.updatedBatch, requirement: safeReq, contribution: safeCmt, expiresAt },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return {
      ok: true,
      code: 'OK',
      message: 'Dispute resolved.',
      batchJson: JSON.stringify(built.updatedBatch),
      requirementJson: JSON.stringify(safeReq),
      contributionJson: safeCmt ? JSON.stringify(safeCmt) : null,
    }
  } catch {
    return { ok: false, code: 'CONFLICT', message: 'Dispute changed concurrently. Refresh and retry.', batchJson: null, requirementJson: null, contributionJson: null }
  }
}) satisfies ResolveDisputeHandler

export const reviseRequirementDemand = (async (event: ReviseDemandEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const req = await read<StoredApprovedRequirement>(`REQ#${event.arguments.requirementId.trim()}`)
  const nowIso = new Date().toISOString()

  if (caller) {
    const receiptKey = `OP#REV#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{ requirement?: SafePublicRequirement | null; surplusUnits?: number }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'Demand revision already applied.',
        requirementJson: prior.requirement ? JSON.stringify(prior.requirement) : null,
      }
    }
  }

  const built = validateAndBuildDemandRevision(
    caller,
    membership,
    req,
    {
      operationId: event.arguments.operationId,
      expectedVersion: event.arguments.expectedVersion,
      requested: event.arguments.requested,
      status: event.arguments.status,
      category: event.arguments.category,
      itemTitle: event.arguments.itemTitle,
      unit: event.arguments.unit,
      conditionAccepted: event.arguments.conditionAccepted,
      urgency: event.arguments.urgency,
      deadlineLabel: event.arguments.deadlineLabel,
      directDeliveryAllowed: event.arguments.directDeliveryAllowed,
      instructions: event.arguments.instructions,
    },
    nowIso,
  )
  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, requirementJson: null }
  }

  const safeReq = toSafeShelterRequirement(built.updatedReq)!
  const publicPayload = JSON.stringify(safeReq)
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  const receiptKey = `OP#REV#${caller!.sub}#${event.arguments.operationId}`
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        {
          Put: {
            TableName: table,
            Item: { pk: receiptKey, requirement: JSON.parse(publicPayload), expiresAt },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    return {
      ok: true,
      code: 'OK',
      message: built.surplusUnits > 0
        ? `Demand revised. ${built.surplusUnits} surplus units preserved for rerouting.`
        : 'Requirement updated.',
      requirementJson: publicPayload,
    }
  } catch {
    return { ok: false, code: 'CONFLICT', message: 'Requirement updated concurrently. Refresh and retry.', requirementJson: null }
  }
}) satisfies ReviseDemandHandler

export const listShelterRequirements = (async (event: ListShelterRequirementsEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const shelterId = event.arguments.shelterId.trim()
  const auth = authorizePublisherForShelter(caller, membership, shelterId)
  if (!auth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: auth.message, itemsJson: '[]' }
  }
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': APPROVED_REQ_GSI_PK },
      ScanIndexForward: true,
      Limit: 100,
    }))
    const items = (queryResult.Items ?? [])
      .filter((item): item is StoredApprovedRequirement => item?.shelterId === shelterId)
      .map(toSafeShelterRequirement)
      .filter((item): item is SafeShelterRequirement => item !== null)
    return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify(items) }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not load shelter requirements.', itemsJson: '[]' }
  }
}) satisfies ListShelterRequirementsHandler

export const recordExternalDonation = (async (event: RecordExternalDonationEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const req = await read<StoredApprovedRequirement>(`REQ#${event.arguments.requirementId.trim()}`)
  const nowIso = new Date().toISOString()

  if (caller) {
    const receiptKey = `OP#EXT#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{
      fingerprint: string
      donation?: SafeExternalDonation
      requirement?: SafeShelterRequirement
    }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'External donation already recorded.',
        donationJson: prior.donation ? JSON.stringify(prior.donation) : null,
        requirementJson: prior.requirement ? JSON.stringify(prior.requirement) : null,
      }
    }
  }

  const built = validateAndBuildExternalDonation(
    caller,
    membership,
    req,
    {
      operationId: event.arguments.operationId,
      expectedVersion: event.arguments.expectedVersion,
      sourceLabel: event.arguments.sourceLabel,
      quantity: event.arguments.quantity,
      note: event.arguments.note,
    },
    nowIso,
  )
  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, donationJson: null, requirementJson: null }
  }

  const safeDonation = toSafeExternalDonation(built.donation)!
  const safeReq = toSafeShelterRequirement(built.updatedReq)!
  const receiptKey = `OP#EXT#${caller!.sub}#${event.arguments.operationId}`
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.donation,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        {
          Put: {
            TableName: table,
            Item: { pk: receiptKey, fingerprint: built.fingerprint, donation: safeDonation, requirement: safeReq, expiresAt },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    if (built.surplusUnits > 0) {
      await persistPrivateNotifications([
        buildExternalExcessNotification(built.updatedReq, safeDonation.sourceLabel, built.surplusUnits, nowIso),
      ])
    }
    return {
      ok: true,
      code: 'OK',
      message:
        built.surplusUnits > 0
          ? `Recorded ${safeDonation.quantity} off-platform units. Reassess ${built.surplusUnits} covered surplus units.`
          : `Recorded ${safeDonation.quantity} off-platform units from ${safeDonation.sourceLabel}.`,
      donationJson: JSON.stringify(safeDonation),
      requirementJson: JSON.stringify(safeReq),
    }
  } catch {
    return { ok: false, code: 'CONFLICT', message: 'Requirement updated concurrently. Refresh and retry.', donationJson: null, requirementJson: null }
  }
}) satisfies RecordExternalDonationHandler

export const listShelterExternalDonations = (async (event: ListShelterExternalEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const shelterId = event.arguments.shelterId.trim()
  const auth = authorizePublisherForShelter(caller, membership, shelterId)
  if (!auth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: auth.message, itemsJson: '[]' }
  }
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 50
  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': externalDonationGsiPk(shelterId) },
      ScanIndexForward: false,
      Limit: limit,
    }))
    const items = (queryResult.Items ?? [])
      .map(item => toSafeExternalDonation(item as StoredExternalDonation))
      .filter((item): item is SafeExternalDonation => item !== null)
    return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify(items) }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not load off-platform donation history.', itemsJson: '[]' }
  }
}) satisfies ListShelterExternalHandler

export const issueHandoverCredential = (async (event: IssueHandoverCredentialEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const targetKind = event.arguments.targetKind.trim()
  const targetId = event.arguments.targetId.trim()
  const nowIso = new Date().toISOString()

  if (caller) {
    const receiptKey = `OP#ISS#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{
      code?: string
      expiresAtIso?: string
      operationKind?: string
      recipientName?: string
    }>(receiptKey)
    if (prior?.code) {
      return {
        ok: true,
        code: 'OK',
        message: 'Single-use handover credential issued.',
        handoverCode: prior.code,
        expiresAtIso: prior.expiresAtIso ?? null,
        operationKind: prior.operationKind ?? null,
        recipientName: prior.recipientName ?? null,
      }
    }
  }

  const cmt = targetKind === 'contribution' ? await read<StoredContribution>(contributionPk(targetId)) : undefined
  const batch = targetKind === 'batch' ? await read<StoredInventoryBatch>(batchPk(targetId)) : undefined
  const built = validateAndBuildHandoverCredential(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      targetKind,
      targetId,
      ttlSeconds: event.arguments.ttlSeconds,
    },
    cmt,
    batch,
    nowIso,
  )
  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      handoverCode: null,
      expiresAtIso: null,
      operationKind: null,
      recipientName: null,
    }
  }

  const receiptKey = `OP#ISS#${caller!.sub}#${event.arguments.operationId}`
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.token,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              code: built.token.code,
              expiresAtIso: built.token.expiresAtIso,
              operationKind: built.token.operationKind,
              recipientName: built.token.intendedRecipientName,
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
      message: 'Short-lived, single-use handover credential created.',
      handoverCode: built.token.code,
      expiresAtIso: built.token.expiresAtIso,
      operationKind: built.token.operationKind,
      recipientName: built.token.intendedRecipientName,
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Could not issue handover credential cleanly. Retry with a fresh operation.',
      handoverCode: null,
      expiresAtIso: null,
      operationKind: null,
      recipientName: null,
    }
  }
}) satisfies IssueHandoverCredentialHandler

export const inspectHandoverCredential = (async (event: InspectHandoverCredentialEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const token = await read<StoredHandoverToken>(handoverTokenPk(event.arguments.code))
  const cmt =
    token?.targetKind === 'contribution'
      ? await read<StoredContribution>(contributionPk(token.targetId))
      : undefined
  const batch =
    token?.targetKind === 'batch'
      ? await read<StoredInventoryBatch>(batchPk(token.targetId))
      : undefined

  const res = inspectHandoverCredentialRecord(
    caller,
    membership,
    event.arguments.code,
    token,
    event.arguments.expectedRecipientId,
    cmt,
    batch,
    new Date().toISOString(),
  )
  return {
    ok: res.ok,
    code: res.code,
    message: res.message,
    operationKind: res.operationKind ?? null,
    targetKind: res.targetKind ?? null,
    targetId: res.targetId ?? null,
    referenceNumber: res.referenceNumber ?? null,
    expectedItem: res.expectedItem ?? null,
    expectedQuantity: res.expectedQuantity ?? null,
    sendingParty: res.sendingParty ?? null,
    recipient: res.recipient ?? null,
    intendedRecipientId: res.intendedRecipientId ?? null,
    expiresAtIso: res.expiresAtIso ?? null,
  }
}) satisfies InspectHandoverCredentialHandler

export const commitVerifiedHandover = (async (event: CommitVerifiedHandoverEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const targetKind = event.arguments.targetKind.trim() as 'contribution' | 'batch'
  const targetId = event.arguments.targetId.trim()
  const nowIso = new Date().toISOString()

  if (caller) {
    const receiptKey = `OP#VHND#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{
      batch?: StoredInventoryBatch | null
      requirement?: SafeShelterRequirement
      contribution?: SafeLiveContribution | null
      audit?: unknown
    }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'Verified handover already applied.',
        batchJson: prior.batch ? JSON.stringify(prior.batch) : null,
        requirementJson: prior.requirement ? JSON.stringify(prior.requirement) : null,
        contributionJson: prior.contribution ? JSON.stringify(prior.contribution) : null,
        auditJson: prior.audit ? JSON.stringify(prior.audit) : null,
      }
    }
  }

  const token =
    event.arguments.verificationMode === 'credential' && event.arguments.handoverCode
      ? await read<StoredHandoverToken>(handoverTokenPk(event.arguments.handoverCode))
      : undefined
  const cmt =
    targetKind === 'contribution'
      ? await read<StoredContribution>(contributionPk(targetId))
      : undefined
  const batch =
    targetKind === 'batch'
      ? await read<StoredInventoryBatch>(batchPk(targetId))
      : undefined
  const linkedCmt =
    targetKind === 'batch' && batch?.contributionId
      ? await read<StoredContribution>(contributionPk(batch.contributionId))
      : cmt
  const reqId = targetKind === 'contribution' ? cmt?.requirementId : batch?.requirementId
  const req = reqId ? await read<StoredApprovedRequirement>(`REQ#${reqId}`) : undefined

  const built = validateAndVerifyCommitHandover(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      targetKind,
      targetId,
      expectedVersion: event.arguments.expectedVersion,
      verificationMode: event.arguments.verificationMode as 'credential' | 'manual_fallback',
      handoverCode: event.arguments.handoverCode,
      manualFallbackReason: event.arguments.manualFallbackReason,
      expectedRecipientId: event.arguments.expectedRecipientId,
      acceptedQuantity: event.arguments.acceptedQuantity,
      disputedQuantity: event.arguments.disputedQuantity,
      shortfallReason: event.arguments.shortfallReason,
      note: event.arguments.note,
    },
    token,
    linkedCmt,
    batch,
    req,
    nowIso,
  )
  if (!built.ok) {
    return {
      ok: false,
      code: built.code,
      message: built.message,
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
      auditJson: null,
    }
  }

  const safeReq = toSafeShelterRequirement(built.updatedReq)!
  const safeContribution = built.updatedContribution ? toSafeContribution(built.updatedContribution) : null
  const resultBatch = built.updatedBatch ?? built.createdBatch
  const receiptKey = `OP#VHND#${caller!.sub}#${event.arguments.operationId}`
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        ...(built.updatedToken
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedToken,
                ConditionExpression: '#status = :active',
                ExpressionAttributeNames: { '#status': 'status' },
                ExpressionAttributeValues: { ':active': 'active' },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        ...(built.updatedContribution
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedContribution,
                ConditionExpression: '#version = :expectedCmt',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedCmt': linkedCmt!.version },
              },
            }]
          : []),
        ...(built.createdBatch
          ? [{
              Put: {
                TableName: table,
                Item: built.createdBatch,
                ConditionExpression: 'attribute_not_exists(pk)',
              },
            }]
          : []),
        ...(built.updatedBatch
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedBatch,
                ConditionExpression: '#version = :expectedBatch',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedBatch': batch!.version },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: built.audit,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              batch: resultBatch,
              requirement: safeReq,
              contribution: safeContribution,
              audit: built.audit,
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))
    if (
      event.arguments.targetKind === 'contribution' &&
      built.updatedContribution
    ) {
      await persistPrivateNotifications(
        buildIntakeRecordedNotifications(built.updatedContribution, built.updatedReq, built.createdBatch, nowIso),
      )
    } else if (built.updatedBatch) {
      await persistPrivateNotifications(
        buildBatchDeliveryNotifications(
          built.updatedBatch,
          built.updatedReq,
          built.updatedContribution ?? linkedCmt,
          built.updatedBatch.status === 'in_transit' ? 'start_transit' : 'confirm_delivery',
          nowIso,
        ),
      )
    }
    return {
      ok: true,
      code: 'OK',
      message:
        built.updatedToken
          ? 'Single-use credential verified and physical handover committed.'
          : 'Authorised manual handover fallback committed with audit trail.',
      batchJson: resultBatch ? JSON.stringify(resultBatch) : null,
      requirementJson: JSON.stringify(safeReq),
      contributionJson: safeContribution ? JSON.stringify(safeContribution) : null,
      auditJson: JSON.stringify(built.audit),
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Handover credential or record changed concurrently. Refresh and inspect again.',
      batchJson: null,
      requirementJson: null,
      contributionJson: null,
      auditJson: null,
    }
  }
}) satisfies CommitVerifiedHandoverHandler

export const getContributionTracking = (async (event: GetContributionTrackingEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.', contributionJson: null, requirementJson: null }
  }
  const cmt = await read<StoredContribution>(contributionPk(event.arguments.contributionId.trim()))
  if (!cmt) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Contribution record not found.', contributionJson: null, requirementJson: null }
  }
  const storedMembership = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const isOwner = cmt.donorSub === caller.sub
  const isAuthorisedStaff =
    canAcceptNgoIntake(caller, membership).ok ||
    authorizePublisherForShelter(caller, membership, cmt.shelterId).ok
  if (!isOwner && !isAuthorisedStaff) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'You are only authorised to view your own donation tracking timeline.',
      contributionJson: null,
      requirementJson: null,
    }
  }
  const req = await read<StoredApprovedRequirement>(`REQ#${cmt.requirementId}`)
  return {
    ok: true,
    code: 'OK',
    message: '',
    contributionJson: JSON.stringify(toSafeContribution(cmt)),
    requirementJson: req ? JSON.stringify(toSafeShelterRequirement(req)) : null,
  }
}) satisfies GetContributionTrackingHandler

export const rerouteBatchToRequirement = (async (event: RerouteBatchEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)

  const batch = await read<StoredInventoryBatch>(batchPk(event.arguments.batchId.trim()))
  const sourceReq = batch ? await read<StoredApprovedRequirement>(`REQ#${batch.requirementId}`) : undefined
  const targetReq = await read<StoredApprovedRequirement>(`REQ#${event.arguments.targetRequirementId.trim()}`)
  const nowIso = new Date().toISOString()

  const built = validateAndBuildBatchReroute(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      batchId: event.arguments.batchId,
      expectedBatchVersion: event.arguments.expectedBatchVersion,
      targetRequirementId: event.arguments.targetRequirementId,
      expectedTargetVersion: event.arguments.expectedTargetVersion,
    },
    batch,
    sourceReq,
    targetReq,
    nowIso,
  )
  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, batchJson: null, requirementJson: null, contributionJson: null }
  }

  const safeTarget = toSafePublicRequirement(built.updatedTargetReq)!
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedBatch,
            ConditionExpression: '#version = :expectedBatch',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedBatch': batch!.version },
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedSourceReq,
            ConditionExpression: '#version = :expectedSource',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedSource': sourceReq!.version },
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedTargetReq,
            ConditionExpression: '#version = :expectedTarget',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedTarget': targetReq!.version },
          },
        },
      ],
    }))
    return {
      ok: true,
      code: 'OK',
      message: 'Surplus batch rerouted safely.',
      batchJson: JSON.stringify(built.updatedBatch),
      requirementJson: JSON.stringify(safeTarget),
      contributionJson: null,
    }
  } catch {
    return { ok: false, code: 'CONFLICT', message: 'Reroute conflicted with another update.', batchJson: null, requirementJson: null, contributionJson: null }
  }
}) satisfies RerouteBatchHandler

async function expireSingleContributionById(contributionId: string, nowIso: string) {
  const cmt = await read<StoredContribution>(contributionPk(contributionId))
  const req = cmt ? await read<StoredApprovedRequirement>(`REQ#${cmt.requirementId}`) : undefined
  const slotId = cmt ? slotIdFromLabel(cmt.slotTime) : null
  const slot = cmt && slotId ? await read<StoredAppointmentSlot>(slotPk(cmt.intendedDestinationId, cmt.slotDate, slotId)) : undefined

  const built = validateAndBuildContributionExpiry(cmt, req, slot, nowIso)
  if (!built.ok) return { ok: false as const, code: built.code, message: built.message }

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedContribution,
            ConditionExpression: '#version = :expectedCmt AND #status = :promised',
            ExpressionAttributeNames: { '#version': 'version', '#status': 'status' },
            ExpressionAttributeValues: { ':expectedCmt': cmt!.version, ':promised': 'promised' },
          },
        },
        {
          Put: {
            TableName: table,
            Item: built.updatedReq,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': req!.version },
          },
        },
        ...(built.updatedSlot
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedSlot,
                ConditionExpression: '#version = :expectedSlot',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedSlot': slot!.version },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: {
              pk: expiryPk(cmt!.pk),
              gsi1pk: 'EXP#DONE',
              gsi1sk: nowIso,
              entityKind: 'contribution',
              targetPk: cmt!.pk,
              deadlineIso: cmt!.graceDeadlineIso ?? nowIso,
            } satisfies ExpiryQueueEntry,
          },
        },
      ],
    }))
    await persistPrivateNotifications(
      buildOverdueContributionNotification(built.updatedContribution, built.updatedReq, nowIso),
    )
    return {
      ok: true as const,
      contribution: toSafeContribution(built.updatedContribution)!,
      requirement: toSafePublicRequirement(built.updatedReq),
    }
  } catch {
    return { ok: false as const, code: 'CONFLICT' as const, message: 'Expiry lost race with intake or cancellation.' }
  }
}

export const expireOverdueWork = (async (event: ExpireWorkEvent) => {
  const caller = identityOf(event.identity)
  if (!caller || !caller.groups.includes('Coordinator')) {
    return { ok: false, code: 'FORBIDDEN', message: 'Coordinator permission required to run manual expiry.', contributionJson: null, requirementJson: null }
  }
  const nowIso = event.arguments.nowIsoOverride?.trim() || new Date().toISOString()
  const res = await expireSingleContributionById(event.arguments.contributionId.trim(), nowIso)
  if (!res.ok) {
    return { ok: false, code: res.code, message: res.message, contributionJson: null, requirementJson: null }
  }
  return {
    ok: true,
    code: 'OK',
    message: 'Overdue contribution expired and coverage released.',
    contributionJson: JSON.stringify(res.contribution),
    requirementJson: res.requirement ? JSON.stringify(res.requirement) : null,
  }
}) satisfies ExpireWorkHandler

export const explainSupplyMatching = (async (event: ExplainSupplyMatchingEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)

  let parsedWeights: Record<string, number> | undefined
  if (event.arguments.weightsJson) {
    try {
      parsedWeights = JSON.parse(event.arguments.weightsJson) as Record<string, number>
    } catch {
      return { ok: false, code: 'INVALID_INPUT', message: 'Invalid weightsJson format.', planJson: null }
    }
  }

  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': APPROVED_REQ_GSI_PK },
      ScanIndexForward: true,
      Limit: 100,
    }))
    const candidates = (queryResult.Items ?? []) as StoredApprovedRequirement[]
    const built = buildLiveAllocationPlan(
      caller,
      membership,
      {
        orgId: event.arguments.orgId,
        category: event.arguments.category,
        availableUnits: event.arguments.availableUnits,
        condition: event.arguments.condition,
        itemSize: event.arguments.itemSize,
        transportMode: event.arguments.transportMode,
        earliestArrivalHours: event.arguments.earliestArrivalHours,
        weights: parsedWeights,
      },
      candidates,
    )
    if (!built.ok) {
      return { ok: false, code: built.code, message: built.message, planJson: null }
    }
    return {
      ok: true,
      code: 'OK',
      message: built.plan.summarySentence,
      planJson: JSON.stringify(built.plan),
    }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not rank supply matches right now.', planJson: null }
  }
}) satisfies ExplainSupplyMatchingHandler

export const commitExplainableAllocation = (async (event: CommitExplainableAllocationEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const nowIso = new Date().toISOString()

  let allocations: AllocationApprovalLeg[]
  try {
    allocations = JSON.parse(event.arguments.allocationsJson) as AllocationApprovalLeg[]
  } catch {
    return { ok: false, code: 'INVALID_INPUT', message: 'Invalid allocations payload.', batchesJson: null, requirementsJson: null, contributionJson: null }
  }

  if (caller) {
    const receiptKey = `OP#MALLOC#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{
      batches?: StoredInventoryBatch[]
      requirements?: SafeShelterRequirement[]
    }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'Approved allocation plan already committed.',
        batchesJson: prior.batches ? JSON.stringify(prior.batches) : null,
        requirementsJson: prior.requirements ? JSON.stringify(prior.requirements) : null,
        contributionJson: null,
      }
    }
  }

  const reqById = new Map<string, StoredApprovedRequirement>()
  for (const leg of Array.isArray(allocations) ? allocations : []) {
    const id = leg.requirementId?.trim()
    if (id && !reqById.has(id)) {
      const req = await read<StoredApprovedRequirement>(`REQ#${id}`)
      if (req) reqById.set(id, req)
    }
  }

  const built = validateAndBuildBatchAllocationCommit(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      orgId: event.arguments.orgId,
      allocations,
    },
    reqById,
    nowIso,
  )
  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, batchesJson: null, requirementsJson: null, contributionJson: null }
  }

  const safeReqs = built.updatedReqs.map(u => toSafeShelterRequirement(u.record)!)
  const receiptKey = `OP#MALLOC#${caller!.sub}#${event.arguments.operationId}`
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        ...built.updatedReqs.map(u => ({
          Put: {
            TableName: table,
            Item: u.record,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': u.expectedVersion },
          },
        })),
        ...built.createdBatches.map(b => ({
          Put: {
            TableName: table,
            Item: b,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        })),
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              batches: built.createdBatches,
              requirements: safeReqs,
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
      message: `Committed ${built.createdBatches.length} approved supply allocation(s).`,
      batchesJson: JSON.stringify(built.createdBatches),
      requirementsJson: JSON.stringify(safeReqs),
      contributionJson: null,
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Shelter demand changed while approving allocation. Refresh recommendations and review again.',
      batchesJson: null,
      requirementsJson: null,
      contributionJson: null,
    }
  }
}) satisfies CommitExplainableAllocationHandler

export const previewMidRouteReplan = (async (event: PreviewMidRouteReplanEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const batch = await read<StoredInventoryBatch>(batchPk(event.arguments.batchId.trim()))
  const sourceReq = batch ? await read<StoredApprovedRequirement>(`REQ#${batch.requirementId}`) : undefined

  try {
    const queryResult = await db.send(new QueryCommand({
      TableName: table,
      IndexName: 'gsi1',
      KeyConditionExpression: 'gsi1pk = :pk',
      ExpressionAttributeValues: { ':pk': APPROVED_REQ_GSI_PK },
      ScanIndexForward: true,
      Limit: 100,
    }))
    const allReqs = (queryResult.Items ?? []) as StoredApprovedRequirement[]
    const built = buildLiveMidRouteReplanPreview(
      caller,
      membership,
      batch,
      sourceReq,
      allReqs,
      {
        condition: event.arguments.condition,
        itemSize: event.arguments.itemSize,
        transportMode: event.arguments.transportMode,
      },
    )
    if (!built.ok) {
      return { ok: false, code: built.code, message: built.message, previewJson: null }
    }
    return {
      ok: true,
      code: 'OK',
      message: built.preview.feasible
        ? `Mid-route split preview ready: keep ${built.preview.retainedAtSource}, reroute ${built.preview.surplusUnits}.`
        : built.preview.declineOutcome,
      previewJson: JSON.stringify(built.preview),
    }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not compute mid-route replan preview.', previewJson: null }
  }
}) satisfies PreviewMidRouteReplanHandler

export const commitMidRouteReplan = (async (event: CommitMidRouteReplanEvent) => {
  const caller = identityOf(event.identity)
  const storedMembership = caller ? await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub)) : undefined
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const nowIso = new Date().toISOString()

  let allocations: AllocationApprovalLeg[]
  try {
    allocations = JSON.parse(event.arguments.allocationsJson) as AllocationApprovalLeg[]
  } catch {
    return { ok: false, code: 'INVALID_INPUT', message: 'Invalid allocationsJson payload.', batchesJson: null, requirementsJson: null, contributionJson: null }
  }

  if (caller) {
    const receiptKey = `OP#MREPLAN#${caller.sub}#${event.arguments.operationId}`
    const prior = await read<{
      batches?: StoredInventoryBatch[]
      requirements?: SafeShelterRequirement[]
      contribution?: SafeLiveContribution | null
    }>(receiptKey)
    if (prior) {
      return {
        ok: true,
        code: 'OK',
        message: 'Mid-route replan already applied.',
        batchesJson: prior.batches ? JSON.stringify(prior.batches) : null,
        requirementsJson: prior.requirements ? JSON.stringify(prior.requirements) : null,
        contributionJson: prior.contribution ? JSON.stringify(prior.contribution) : null,
      }
    }
  }

  const batch = await read<StoredInventoryBatch>(batchPk(event.arguments.batchId.trim()))
  const sourceReq = await read<StoredApprovedRequirement>(`REQ#${event.arguments.sourceRequirementId.trim()}`)
  const linkedCmt = batch?.contributionId ? await read<StoredContribution>(contributionPk(batch.contributionId)) : undefined

  const targetReqById = new Map<string, StoredApprovedRequirement>()
  for (const leg of Array.isArray(allocations) ? allocations : []) {
    const id = leg.requirementId?.trim()
    if (id && !targetReqById.has(id)) {
      const targetReq = await read<StoredApprovedRequirement>(`REQ#${id}`)
      if (targetReq) targetReqById.set(id, targetReq)
    }
  }

  const built = validateAndBuildMidRouteReplanCommit(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      expectedBatchVersion: event.arguments.expectedBatchVersion,
      expectedSourceVersion: event.arguments.expectedSourceVersion,
      allocations,
    },
    batch,
    sourceReq,
    targetReqById,
    linkedCmt,
    nowIso,
  )
  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, batchesJson: null, requirementsJson: null, contributionJson: null }
  }

  const safeReqs = built.updatedReqs.map(u => toSafeShelterRequirement(u.record)!)
  const safeCmt = built.updatedContribution ? toSafeContribution(built.updatedContribution) : null
  const receiptKey = `OP#MREPLAN#${caller!.sub}#${event.arguments.operationId}`
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.closedParentBatch,
            ConditionExpression: '#version = :expectedParent',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedParent': batch!.version },
          },
        },
        ...built.childBatches.map(child => ({
          Put: {
            TableName: table,
            Item: child,
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        })),
        ...built.updatedReqs.map(u => ({
          Put: {
            TableName: table,
            Item: u.record,
            ConditionExpression: '#version = :expectedReq',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedReq': u.expectedVersion },
          },
        })),
        ...(built.updatedContribution
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedContribution,
                ConditionExpression: '#version = :expectedCmt',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedCmt': linkedCmt!.version },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              batches: built.childBatches,
              requirements: safeReqs,
              contribution: safeCmt,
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
      message: 'Mid-route split and reroute committed atomically.',
      batchesJson: JSON.stringify(built.childBatches),
      requirementsJson: JSON.stringify(safeReqs),
      contributionJson: safeCmt ? JSON.stringify(safeCmt) : null,
    }
  } catch {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Destination demand or batch changed before commit. Refresh preview and verify counts.',
      batchesJson: null,
      requirementsJson: null,
      contributionJson: null,
    }
  }
}) satisfies CommitMidRouteReplanHandler

export async function runExpirySweep(nowIsoOverride?: string) {
  const nowIso = nowIsoOverride || new Date().toISOString()
  const queryResult = await db.send(new QueryCommand({
    TableName: table,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk AND gsi1sk <= :now',
    ExpressionAttributeValues: { ':pk': EXPIRY_QUEUE_GSI_PK, ':now': `${nowIso}~` },
    ScanIndexForward: true,
    Limit: 50,
  }))
  const entries = (queryResult.Items ?? []) as Partial<ExpiryQueueEntry>[]
  let expiredCount = 0
  let skippedCount = 0
  for (const entry of entries) {
    if (entry.entityKind === 'contribution' && entry.targetPk?.startsWith('CMT#')) {
      const id = entry.targetPk.slice(4)
      const outcome = await expireSingleContributionById(id, nowIso)
      if (outcome.ok) expiredCount += 1
      else skippedCount += 1
    }
  }
  const overdueSweepNotice = buildOverdueSweepSummaryNotification('ngo-saanjh', entries, nowIso)
  if (overdueSweepNotice) {
    await persistPrivateNotifications([overdueSweepNotice])
  }
  return { ok: true, code: 'OK', expiredCount, skippedCount, ranAt: nowIso }
}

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
  | GetMyMembershipEvent
  | SubmitOrgAppEvent
  | ListOrgAppsEvent
  | ReviewOrgAppEvent
  | SubmitContributionEvent
  | ListMyContributionsEvent
  | ListIncomingContributionsEvent
  | RecordIntakeEvent
  | ListOrgBatchesEvent
  | DeliverBatchEvent
  | GetSlotAvailabilityEvent
  | UpdateContributionEvent
  | AssignHubStockEvent
  | ResolveDisputeEvent
  | ReviseDemandEvent
  | RerouteBatchEvent
  | ExpireWorkEvent
  | IssueHandoverCredentialEvent
  | InspectHandoverCredentialEvent
  | CommitVerifiedHandoverEvent
  | GetContributionTrackingEvent
  | ExplainSupplyMatchingEvent
  | CommitExplainableAllocationEvent
  | PreviewMidRouteReplanEvent
  | CommitMidRouteReplanEvent
  | GetOpsReliabilitySummaryEvent
  | ExportEvent
  | RestoreEvent
  | CommandEvent
  | PreviewEvent
  | PreviewCombinedEvent
  | InspectCodeEvent
  | PledgeStatusEvent
) & {
  fieldName?: string
  source?: string
  nowIso?: string
  info?: { fieldName?: string }
}

export const getOpsReliabilitySummary = (async (event: GetOpsReliabilitySummaryEvent) => {
  const caller = identityOf(event.identity)
  if (!caller || !caller.groups.includes('Coordinator')) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Coordinator permission required to inspect reliability summary.',
      summaryJson: null,
    }
  }
  const orgId = event.arguments?.orgId?.trim() || 'ngo-saanjh'
  const nowIso = new Date().toISOString()
  try {
    const [expiryRes, batchesRes] = await Promise.all([
      db.send(new QueryCommand({
        TableName: table,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :pk',
        ExpressionAttributeValues: { ':pk': EXPIRY_QUEUE_GSI_PK },
        ScanIndexForward: true,
        Limit: 100,
      })),
      db.send(new QueryCommand({
        TableName: table,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :pk',
        ExpressionAttributeValues: { ':pk': orgBatchGsiPk(orgId) },
        ScanIndexForward: false,
        Limit: 100,
      })),
    ])
    const queueItems = (expiryRes.Items ?? []) as Partial<ExpiryQueueEntry>[]
    const overdueEntries = queueItems.filter(item => item.deadlineIso && item.deadlineIso <= nowIso)
    const batches = (batchesRes.Items ?? []) as Partial<StoredInventoryBatch>[]
    const unresolvedDeliveries = batches.filter(
      b => b.status === 'allocated' || b.status === 'in_transit' || b.status === 'disputed',
    ).length
    const disputedBatches = batches.filter(b => b.status === 'disputed').length
    const summary = {
      orgId,
      overdueAppointments: overdueEntries.length,
      overdueRefs: overdueEntries.slice(0, 10).map(e => ({
        entityKind: e.entityKind ?? 'contribution',
        deadlineIso: e.deadlineIso ?? '',
      })),
      expiryQueueDepth: queueItems.length,
      unresolvedDeliveries,
      disputedBatches,
      checkedAtIso: nowIso,
    }
    return { ok: true, code: 'OK', message: '', summaryJson: JSON.stringify(summary) }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not read reliability summary.', summaryJson: null }
  }
}) satisfies GetOpsReliabilitySummaryHandler

export const listMyNotifications = (async (event: ListMyNotificationsEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required to view notifications.', itemsJson: '[]', unreadCount: 0 }
  }
  const storedMembership = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const recipientKeys = resolveNotificationRecipientKeys(caller, membership)
  const rawLimit = event.arguments?.limit
  const limit = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 40
  try {
    const queryResults = await Promise.all(
      recipientKeys.map(key =>
        db.send(new QueryCommand({
          TableName: table,
          IndexName: 'gsi1',
          KeyConditionExpression: 'gsi1pk = :pk',
          ExpressionAttributeValues: { ':pk': notificationUserGsiPk(key) },
          ScanIndexForward: false,
          Limit: limit,
        })),
      ),
    )
    const deduped = new Map<string, SafePrivateNotification>()
    for (const res of queryResults) {
      for (const rawItem of res.Items ?? []) {
        const safe = toSafePrivateNotification(rawItem as Partial<StoredPrivateNotification>)
        if (safe && !deduped.has(safe.id)) {
          deduped.set(safe.id, safe)
        }
      }
    }
    const items = Array.from(deduped.values())
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
      .slice(0, limit)
    const unreadCount = items.filter(item => !item.read).length
    return {
      ok: true,
      code: 'OK',
      message: '',
      itemsJson: JSON.stringify(items),
      unreadCount,
    }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not load private notifications.', itemsJson: '[]', unreadCount: 0 }
  }
}) satisfies ListMyNotificationsHandler

export const markNotificationRead = (async (event: MarkNotificationReadEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  const notificationId = event.arguments.notificationId.trim()
  const existing = notificationId ? await read<StoredPrivateNotification>(notificationId) : undefined
  const storedMembership = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const nowIso = new Date().toISOString()
  const validated = validateMarkNotificationRead(caller, membership, existing, nowIso)
  if (!validated.ok) {
    return { ok: false, code: validated.code, message: validated.message }
  }
  try {
    if (!existing?.read) {
      await db.send(new PutCommand({
        TableName: table,
        Item: validated.updated,
        ConditionExpression: '#version = :expectedVersion',
        ExpressionAttributeNames: { '#version': 'version' },
        ExpressionAttributeValues: { ':expectedVersion': existing!.version },
      }))
    }
    const safe = toSafePrivateNotification(validated.updated)!
    return {
      ok: true,
      code: 'OK',
      message: 'Notification marked read.',
      ...safe,
    }
  } catch {
    return { ok: false, code: 'CONFLICT', message: 'Notification updated concurrently. Refresh and retry.' }
  }
}) satisfies MarkNotificationReadHandler

export const markAllNotificationsRead = (async (event: MarkAllNotificationsReadEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.', updatedCount: 0 }
  }
  const storedMembership = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const recipientKeys = resolveNotificationRecipientKeys(caller, membership)
  const nowIso = new Date().toISOString()
  try {
    let updatedCount = 0
    for (const key of recipientKeys) {
      const res = await db.send(new QueryCommand({
        TableName: table,
        IndexName: 'gsi1',
        KeyConditionExpression: 'gsi1pk = :pk',
        ExpressionAttributeValues: { ':pk': notificationUserGsiPk(key) },
        ScanIndexForward: false,
        Limit: 50,
      }))
      for (const item of (res.Items ?? []) as StoredPrivateNotification[]) {
        if (item.read) continue
        const validated = validateMarkNotificationRead(caller, membership, item, nowIso)
        if (!validated.ok) continue
        try {
          await db.send(new PutCommand({
            TableName: table,
            Item: validated.updated,
            ConditionExpression: '#version = :expectedVersion',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedVersion': item.version },
          }))
          updatedCount += 1
        } catch {
          // Ignore concurrent read toggle.
        }
      }
    }
    return { ok: true, code: 'OK', message: 'All notifications marked read.', updatedCount }
  } catch {
    return { ok: false, code: 'UNAVAILABLE', message: 'Could not update notifications.', updatedCount: 0 }
  }
}) satisfies MarkAllNotificationsReadHandler

export const publishPrivateNotification = (async (event: PublishPrivateNotificationEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  const storedMembership = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const allowedKeys = resolveNotificationRecipientKeys(caller, membership)
  if (!allowedKeys.includes(event.arguments.recipientSub.trim())) {
    return { ok: false, code: 'FORBIDDEN', message: 'Cannot publish notifications for another account.' }
  }
  const nowIso = new Date().toISOString()
  const record = buildDeterministicNotificationRecord({
    recipientSub: event.arguments.recipientSub,
    eventId: event.arguments.eventId,
    kind: event.arguments.kind as PrivateNotificationKind,
    referenceNumber: event.arguments.referenceNumber,
    title: event.arguments.title,
    body: event.arguments.body,
    createdAtIso: nowIso,
    destinationPath: event.arguments.destinationPath,
  })
  await persistPrivateNotifications([record])
  const safe = toSafePrivateNotification(record)!
  return { ok: true, code: 'OK', message: 'Notification stored.', ...safe }
}) satisfies PublishPrivateNotificationHandler

export const reportOperationalRecovery = (async (event: ReportOperationalRecoveryEvent) => {
  const caller = identityOf(event.identity)
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.', batchJson: null, requirementJson: null, recoveryPlanJson: null, reportJson: null }
  }
  const storedMembership = await read<StoredOrganisationMembership>(orgMembershipKey(caller.sub))
  const membership = resolveEffectiveMembership(caller, storedMembership)
  const nowIso = new Date().toISOString()
  const action = event.arguments.action.trim()

  if (action === 'record_phone_report' || action === 'confirm_phone_report' || action === 'dismiss_phone_report') {
    const existing = event.arguments.reportId ? await read<StoredPhoneReport>(phoneReportPk(event.arguments.reportId.trim())) : undefined
    const built = validateAndBuildPhoneReport(
      caller,
      membership,
      {
        operationId: event.arguments.operationId,
        action,
        reportId: event.arguments.reportId,
        expectedVersion: event.arguments.expectedVersion,
        orgId: event.arguments.orgId,
        targetName: event.arguments.targetName,
        referenceId: event.arguments.referenceId,
        summary: event.arguments.reason,
      },
      existing,
      nowIso,
    )
    if (!built.ok) {
      return { ok: false, code: built.code, message: built.message, batchJson: null, requirementJson: null, recoveryPlanJson: null, reportJson: null }
    }
    try {
      await db.send(new PutCommand({
        TableName: table,
        Item: built.report,
        ...(existing
          ? {
              ConditionExpression: '#version = :expectedVersion',
              ExpressionAttributeNames: { '#version': 'version' },
              ExpressionAttributeValues: { ':expectedVersion': existing.version },
            }
          : { ConditionExpression: 'attribute_not_exists(pk)' }),
      }))
      return {
        ok: true,
        code: 'OK',
        message:
          built.report.status === 'unverified_phone_report'
            ? 'Unverified phone report logged without changing stock or requirement counts.'
            : `Phone report marked ${built.report.status}.`,
        batchJson: null,
        requirementJson: null,
        recoveryPlanJson: null,
        reportJson: JSON.stringify(built.report),
      }
    } catch {
      return { ok: false, code: 'CONFLICT', message: 'Phone report updated concurrently. Refresh and retry.', batchJson: null, requirementJson: null, recoveryPlanJson: null, reportJson: null }
    }
  }

  const batchId = event.arguments.batchId?.trim() || ''
  const batch = batchId ? await read<StoredInventoryBatch>(batchPk(batchId)) : undefined
  const req = batch ? await read<StoredApprovedRequirement>(`REQ#${batch.requirementId}`) : undefined
  const cmt = batch?.contributionId ? await read<StoredContribution>(contributionPk(batch.contributionId)) : undefined

  const candidatesRes = await db.send(new QueryCommand({
    TableName: table,
    IndexName: 'gsi1',
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: { ':pk': APPROVED_REQ_GSI_PK },
    ScanIndexForward: true,
    Limit: 60,
  }))
  const candidates = (candidatesRes.Items ?? []) as StoredApprovedRequirement[]

  const built = validateAndBuildBatchRecovery(
    caller,
    membership,
    {
      operationId: event.arguments.operationId,
      action,
      batchId,
      expectedVersion: event.arguments.expectedVersion ?? 0,
      reason: event.arguments.reason,
      usableQuantity: event.arguments.usableQuantity,
      damagedQuantity: event.arguments.damagedQuantity,
      reopensAtIso: event.arguments.reopensAtIso,
      departureCutoffIso: event.arguments.departureCutoffIso,
    },
    batch,
    req,
    cmt,
    candidates,
    nowIso,
  )
  if (!built.ok) {
    return { ok: false, code: built.code, message: built.message, batchJson: null, requirementJson: null, recoveryPlanJson: null, reportJson: null }
  }

  const receiptKey = `OP#RCV#${caller.sub}#${event.arguments.operationId}`
  const existingReceipt = await read<{
    batch?: StoredInventoryBatch | null
    requirement?: SafePublicRequirement | null
    recoveryPlan?: unknown
  }>(receiptKey)
  if (existingReceipt) {
    return {
      ok: true,
      code: 'OK',
      message: 'Recovery action already recorded.',
      batchJson: existingReceipt.batch ? JSON.stringify(existingReceipt.batch) : null,
      requirementJson: existingReceipt.requirement ? JSON.stringify(existingReceipt.requirement) : null,
      recoveryPlanJson: existingReceipt.recoveryPlan ? JSON.stringify(existingReceipt.recoveryPlan) : null,
      reportJson: null,
    }
  }

  const safeReq = built.updatedReq ? toSafePublicRequirement(built.updatedReq) : toSafePublicRequirement(req!)
  const expiresAt = Math.floor(Date.now() / 1000) + RECEIPT_TTL_SECONDS
  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: built.updatedBatch,
            ConditionExpression: '#version = :expectedBatch',
            ExpressionAttributeNames: { '#version': 'version' },
            ExpressionAttributeValues: { ':expectedBatch': batch!.version },
          },
        },
        ...(built.updatedReq
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedReq,
                ConditionExpression: '#version = :expectedReq',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedReq': req!.version },
              },
            }]
          : []),
        ...(built.updatedContribution
          ? [{
              Put: {
                TableName: table,
                Item: built.updatedContribution,
                ConditionExpression: '#version = :expectedCmt',
                ExpressionAttributeNames: { '#version': 'version' },
                ExpressionAttributeValues: { ':expectedCmt': cmt!.version },
              },
            }]
          : []),
        {
          Put: {
            TableName: table,
            Item: {
              pk: receiptKey,
              fingerprint: built.fingerprint,
              batch: built.updatedBatch,
              requirement: safeReq,
              recoveryPlan: built.recoveryPlan,
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
    }))

    if (built.recoveryPlan) {
      await persistPrivateNotifications(
        buildBatchReturnPendingNotifications(
          built.updatedBatch,
          built.updatedReq ?? req,
          event.arguments.reason ?? 'Shelter closed or unavailable',
          built.recoveryPlan.plainSummary,
          nowIso,
        ),
      )
    }

    return {
      ok: true,
      code: 'OK',
      message: built.recoveryPlan?.plainSummary ?? 'Supervised return verified and recorded.',
      batchJson: JSON.stringify(built.updatedBatch),
      requirementJson: safeReq ? JSON.stringify(safeReq) : null,
      recoveryPlanJson: built.recoveryPlan ? JSON.stringify(built.recoveryPlan) : null,
      reportJson: null,
    }
  } catch {
    return { ok: false, code: 'CONFLICT', message: 'Recovery update conflicted concurrently. Refresh and retry.', batchJson: null, requirementJson: null, recoveryPlanJson: null, reportJson: null }
  }
}) satisfies ReportOperationalRecoveryHandler

async function dispatchByField(fieldName: string | undefined, event: DispatchEvent) {
  switch (fieldName) {
    case 'getPublicDiscovery': return getPublicDiscovery()
    case 'listApprovedRequirements': return listApprovedRequirements(event as ListRequirementsEvent)
    case 'listShelterRequirements': return listShelterRequirements(event as ListShelterRequirementsEvent)
    case 'publishApprovedRequirement': return publishApprovedRequirement(event as PublishRequirementEvent)
    case 'recordExternalDonation': return recordExternalDonation(event as RecordExternalDonationEvent)
    case 'listShelterExternalDonations': return listShelterExternalDonations(event as ListShelterExternalEvent)
    case 'issueHandoverCredential': return issueHandoverCredential(event as IssueHandoverCredentialEvent)
    case 'inspectHandoverCredential': return inspectHandoverCredential(event as InspectHandoverCredentialEvent)
    case 'commitVerifiedHandover': return commitVerifiedHandover(event as CommitVerifiedHandoverEvent)
    case 'getContributionTracking': return getContributionTracking(event as GetContributionTrackingEvent)
    case 'explainSupplyMatching': return explainSupplyMatching(event as ExplainSupplyMatchingEvent)
    case 'commitExplainableAllocation': return commitExplainableAllocation(event as CommitExplainableAllocationEvent)
    case 'previewMidRouteReplan': return previewMidRouteReplan(event as PreviewMidRouteReplanEvent)
    case 'commitMidRouteReplan': return commitMidRouteReplan(event as CommitMidRouteReplanEvent)
    case 'getOpsReliabilitySummary': return getOpsReliabilitySummary(event as GetOpsReliabilitySummaryEvent)
    case 'listMyNotifications': return listMyNotifications(event as ListMyNotificationsEvent)
    case 'markNotificationRead': return markNotificationRead(event as MarkNotificationReadEvent)
    case 'markAllNotificationsRead': return markAllNotificationsRead(event as MarkAllNotificationsReadEvent)
    case 'publishPrivateNotification': return publishPrivateNotification(event as PublishPrivateNotificationEvent)
    case 'reportOperationalRecovery': return reportOperationalRecovery(event as ReportOperationalRecoveryEvent)
    case 'getMyMembershipStatus': return getMyMembershipStatus(event as GetMyMembershipEvent)
    case 'submitOrganisationApplication': return submitOrganisationApplication(event as SubmitOrgAppEvent)
    case 'listOrganisationApplications': return listOrganisationApplications(event as ListOrgAppsEvent)
    case 'reviewOrganisationApplication': return reviewOrganisationApplication(event as ReviewOrgAppEvent)
    case 'submitLiveContribution': return submitLiveContribution(event as SubmitContributionEvent)
    case 'listMyContributions': return listMyContributions(event as ListMyContributionsEvent)
    case 'listIncomingContributions': return listIncomingContributions(event as ListIncomingContributionsEvent)
    case 'recordContributionIntake': return recordContributionIntake(event as RecordIntakeEvent)
    case 'listOrgInventoryBatches': return listOrgInventoryBatches(event as ListOrgBatchesEvent)
    case 'deliverAllocatedBatch': return deliverAllocatedBatch(event as DeliverBatchEvent)
    case 'getSlotAvailability': return getSlotAvailability(event as GetSlotAvailabilityEvent)
    case 'updateLiveContribution': return updateLiveContribution(event as UpdateContributionEvent)
    case 'assignHubStockToRequirement': return assignHubStockToRequirement(event as AssignHubStockEvent)
    case 'resolveBatchDispute': return resolveBatchDispute(event as ResolveDisputeEvent)
    case 'reviseRequirementDemand': return reviseRequirementDemand(event as ReviseDemandEvent)
    case 'rerouteBatchToRequirement': return rerouteBatchToRequirement(event as RerouteBatchEvent)
    case 'expireOverdueWork': return expireOverdueWork(event as ExpireWorkEvent)
    case 'runExpirySweep': {
      if (event.source !== 'aws.events') {
        throw new Error('Scheduled expiry sweep requires EventBridge aws.events source')
      }
      return runExpirySweep(event.nowIso)
    }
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

export async function handler(event: DispatchEvent) {
  const fieldName = event.fieldName ?? event.info?.fieldName
  const startedAt = Date.now()
  const rawArgs = (event as { arguments?: Record<string, unknown> }).arguments
  const opId = typeof rawArgs?.operationId === 'string' ? rawArgs.operationId : null
  try {
    const result = await dispatchByField(fieldName, event)
    const outcome =
      result && typeof result === 'object' && 'ok' in result && (result as { ok?: boolean }).ok === false
        ? String((result as { code?: string }).code ?? 'ERROR')
        : 'OK'
    emitStructuredOperationLog({
      operationType: fieldName ?? 'unknown',
      operationId: opId,
      durationMs: Date.now() - startedAt,
      outcome,
    })
    return result
  } catch (err) {
    emitStructuredOperationLog({
      operationType: fieldName ?? 'unknown',
      operationId: opId,
      durationMs: Date.now() - startedAt,
      outcome: 'ERROR',
      detail: { errorName: err instanceof Error ? err.name : 'Error' },
    })
    throw err
  }
}
