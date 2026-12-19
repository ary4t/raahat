import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/api'
import { fetchAuthSession } from 'aws-amplify/auth'
import type { Action, DemoState, Item, Urgency } from '@raahat/workflow'

const outputs = import.meta.glob('../amplify_outputs.json', { eager: true, import: 'default' })
const config = outputs['../amplify_outputs.json'] as Parameters<typeof Amplify.configure>[0] | undefined

export interface MatchRanking {
  shelterId: string
  shelterName: string
  eligible: boolean
  rank: number | null
  urgency: Urgency
  distanceKm: number
  estMinutes?: number
  needed: number
  overridden: boolean
  overriddenReason?: string | null
  reason: string
}

export interface CutoffAssessment {
  feasible: boolean
  estimateKnown: boolean
  travelMinutes: number | null
  handoffMinutes: number
  delayMinutes: number
  leaveByIso: string | null
  acceptingUntil: string
  confirmedBy: string
  confirmedAt: string | null
  estimateSource: string
  explanation: string
}

export interface ExceptionItem {
  key: string
  kind: 'changed-trip' | 'unclaimed-critical' | 'expiring-relay' | 'late-transit' | 'pending-return' | 'disputed-receipt' | 'missed-cutoff' | 'reopen-window'
  whatChanged: string
  holder: string
  responsibleRole: 'Coordinator' | 'Volunteer' | 'Shelter manager'
  nextAction: string
  sinceAt: string
  ageMinutes: number
  revision: number
  status: 'open' | 'acknowledged' | 'declined' | 'escalated'
  acknowledgedBy: string | null
  escalatedAt: string | null
  bundleId?: string
  shelterId?: string
  cutoff?: CutoffAssessment | null
}

export interface BundleDiscrepancy {
  kind: 'in-hand' | 'disputed' | 'missing'
  sourceShelterId: string
  acceptedQuantity: number
  unresolvedQuantity: number
  reportedBy: string
  reportedAt: string
  driverAcknowledged: boolean
  note?: string
  evidence?: string
}

export interface DetourOffer {
  shelterId: string
  quantity: number
  status: 'requested' | 'accepted' | 'declined'
  requestedAt: string
  decidedAt?: string
  reason?: string
}

export interface ReconciliationLeaf {
  bundleId: string
  quantity: number
  status: NonNullable<DemoState['bundle']>['status']
  holder: string
  location: string
  assignedToMe: boolean
}

export interface ReconciliationGroup {
  rootId: string
  pointName: string
  item: Item
  states: {
    available: number
    reserved: number
    inTransit: number
    returnPending: number
    delivered: number
  }
  leaves: ReconciliationLeaf[]
  lastEvent: DemoState['events'][number] | null
  nextAction: string
}

export interface ReconciliationSummary {
  groups: ReconciliationGroup[]
  shelterNeeds: Array<{
    shelterId: string
    shelterName: string
    distanceKm: number
    estMinutes?: number
    item: Item
    requested: number
    incoming: number
    received: number
    needed: number
    urgency: Urgency
    temporarilyClosed?: boolean
    closureReason?: string | null
    acceptingUntil?: string | null
    lastConfirmedAt?: string | null
    nextConfirmationDue?: string | null
  }>
}

export interface PublicDiscoverySnapshot {
  version: number
  points: Array<{ id: string; name: string }>
  shelterNeeds: Array<{
    shelterId: string
    shelterName: string
    distanceKm: number
    item: Item
    itemLabel: string
    urgency: Urgency
    requested: number
    promised: number
    reserved: number
    inTransit: number
    received: number
    needed: number
  }>
  availableByItem: Partial<Record<Item, number>>
}

export interface OrgMemberSummary {
  memberId: string
  displayName: string
  orgId: string
  role: 'Coordinator' | 'Volunteer' | 'ShelterManager'
  assignedHubIds: string[]
  assignedShelterIds: string[]
  status: 'invited' | 'active' | 'revoked'
  invitedAt: string
  invitedBy: string
}

export interface ShiftExportResult {
  ok: boolean
  code: string
  message: string
  json: string
  csv: string
  summary: string
  redactedReport?: string
}

export interface Snapshot {
  version: number
  orgId?: string
  shiftId?: string
  shiftLabel?: string
  shiftStatus?: 'open' | 'closed'
  pilotMode?: 'all' | 'blanket-only'
  carryForwardFromShiftId?: string | null
  physicalAudit?: {
    expectedYardUnits: number
    observedPhysicalUnits: number
    variance: number
    verifiedBy: string
    at: string
    note?: string
  } | null
  damagedTotal?: number
  missingTotal?: number
  disputedTotal?: number
  damagedByItem?: Partial<Record<Item, number>>
  missingByItem?: Partial<Record<Item, number>>
  disputedByItem?: Partial<Record<Item, number>>
  itemTotals?: Partial<Record<Item, {
    available: number
    reserved: number
    inTransit: number
    returnPending: number
    delivered: number
    damaged: number
    missing: number
    disputed: number
  }>>
  reservationTtlMinutes?: number
  canRegister: boolean
  canVolunteer: boolean
  points?: Array<{ id: string; name: string }>
  shelters: Array<{
    id: string
    name: string
    distanceKm?: number
    estMinutes?: number
    canManage: boolean
    temporarilyClosed?: boolean
    closureReason?: string | null
    acceptingUntil?: string | null
    lastConfirmedAt?: string | null
    nextConfirmationDue?: string | null
  }>
  routes: DispatchRoute[]
  reconciliation?: ReconciliationSummary
  exceptions?: ExceptionItem[]
  handoffSummary?: string
  members?: OrgMemberSummary[]
  pledges?: DonorPledgeSummary[]
  openAllocationByShelter?: Record<string, number>
  handover?: {
    fromShiftId: string
    outgoingCoordinator: string
    incomingCoordinator: string | null
    acceptedAt: string | null
    status: 'pending-acceptance' | 'accepted' | 'escalated'
    responsibleOwner: string
    lastVerifiedHolder: string
    lastContactAt: string | null
    unresolvedCount: number
    nextCheckAt: string
    escalatedAt: string | null
    supervisorOwner: string | null
    unverifiedReports: Array<{ reportedAt: string; recordedBy: string; summary: string; bundleId?: string | null; status: string }>
    resolutionSummary: string | null
  } | null
  linkedResolution?: string | null
  dockLeases?: Array<{ slotId: string; holder: string; leasedAt: string; expiresAt: string }>
  eventPagination?: {
    totalEvents: number
    pageSize: number
    offset: number
    hasMore: boolean
    nextOffset: number | null
  }
  paginatedEvents?: Array<{ bundleId: string | null; shelterId: string | null; actor: string; label: string; at: string }>
  monitoring?: {
    stuckReturnsCount: number
    openExceptionsCount: number
    unacknowledgedOverdueCount: number
    compactReceiptsEnabled: boolean
  }
}

export interface DonorPledgeSummary {
  pledgeId: string
  shelterId: string
  pointId: string
  item: Item
  promisedQuantity: number
  acceptedQuantity: number
  unusedClosedQuantity: number
  closeReason?: string | null
  lotId?: string | null
  status: 'promised' | 'checked-in' | 'expired' | 'closed'
  createdAt: string
  expiresAt: string
}

export interface DonorPledgeStatusResult {
  ok: boolean
  code: string
  message: string
  pledgeId?: string | null
  pointId?: string | null
  shelterId?: string | null
  item?: string | null
  status?: string | null
  promisedQuantity?: number | null
  acceptedQuantity?: number | null
  unusedClosedQuantity?: number | null
  lotId?: string | null
  lotStatus?: string | null
  deliveredQuantity?: number | null
  historyJson?: string | null
}

export interface DispatchRoute {
  bundleId: string
  shelterId: string
  deliveryBundleId: string | null
  state: DemoState
  demand: { requested: number; incoming: number; received: number; needed: number }
  overcommitted: number
  surplusInTransit: number
  orphanSurplus?: number
  assignedToMe: boolean
  bundleAtAnotherShelter: boolean
  heldAtShelterId?: string | null
  relayStatus?: 'requested' | 'refused' | 'stored' | null
  relayHeldQuantity?: number
  returnReason?: string | null
  bufferPool?: boolean
  priorityShelterId?: string | null
  claimId?: string | null
  claimExpiresAt?: string | null
  reservationExpired?: boolean
  inTransitSince?: string | null
  lateInTransit?: boolean
  escalatedToHuman?: boolean
  discrepancy?: BundleDiscrepancy | null
  detourOffer?: DetourOffer | null
  pickupInstructions?: { pickupHours: string; landmark: string; gateNotes: string; entrancePin?: string | null } | null
  shelterInstructions?: { landmark: string | null; gateNotes: string | null; entrancePin?: string | null } | null
  handoffCode?: string | null
  cutoff?: CutoffAssessment | null
  matchRankings?: MatchRanking[]
}

export interface CombinedStop {
  shelterId: string
  shelterName: string
  quantity: number
  distanceKm: number
}

export interface CombinedPlan {
  version: number
  bundleId: string
  totalQuantity: number
  totalDistanceKm: number
  stops: CombinedStop[]
}

export interface HandoffInspection {
  ok: boolean
  code: string
  message: string
  bundleId?: string | null
  shelterId?: string | null
  shelterName?: string | null
  item?: string | null
  quantity?: number | null
  status?: string | null
  handoffCode?: string | null
}

export interface SplitPlan {
  version: number
  bundleId: string
  sourceShelterId: string
  sourceQuantity: number
  destinationShelterId: string
  destinationQuantity: number
}

export type CloudIntent = {
  bundleId: string
  shelterId: string
  version: number
  orgId?: string
  shiftId?: string
} & (
  | { action: 'register'; item?: Item; quantity?: number }
  | { action: 'registerLot'; item?: Item; quantity?: number; lotId?: string }
  | { action: 'request'; item?: Item; quantity?: number; urgency?: Urgency }
  | { action: Exclude<Action['type'], 'register' | 'request'> }
  | { action: 'reviseRequest'; requestedTotal: number; urgency?: Urgency; item?: Item }
  | { action: 'acceptSplit'; destinationShelterId: string }
  | { action: 'acceptCombinedPlan'; destinationShelterId: string }
  | { action: 'acquireDockLease' | 'renewDockLease' | 'releaseDockLease'; dockSlotId: string }
  | { action: 'pledgeDonation'; item?: Item; quantity: number; pledgeId?: string }
  | { action: 'acceptPledgeIntake'; pledgeId: string; acceptedQuantity: number; reason?: string }
  | { action: 'expirePledge'; pledgeId: string }
  | { action: 'acceptShiftHandover' }
  | { action: 'escalateShiftHandover' | 'recordUnverifiedPhoneReport'; reason?: string }
  | { action: 'requestRelay' | 'confirmRelay' | 'refuseRelay' | 'routeToBuffer' | 'escalateLateTransit' | 'requestDetourConfirm' | 'confirmDetour' }
  | { action: 'overridePriority'; reason?: string }
  | { action: 'expireReservation'; claimId?: string | null }
  | { action: 'receive'; acceptedQuantity?: number; reason?: string; handoffCode?: string }
  | { action: 'reportFailedHandoff'; returnReason: string }
  | { action: 'verifyReturn'; returnedQuantity: number }
  | { action: 'addPoint'; hubName: string }
  | { action: 'addShelter'; hubName: string; distanceKm: number; managerGroup: 'ShelterManager' | 'ShelterManagerB' }
  | { action: 'repackBundle'; splitQuantity: number }
  | { action: 'updateShelterStatus'; temporarilyClosed: boolean; acceptingUntil?: string | null; reason?: string | null; landmark?: string | null; gateNotes?: string | null; entrancePin?: string | null }
  | { action: 'updatePointInstructions'; pickupHours?: string; landmark?: string; gateNotes?: string; entrancePin?: string }
  | { action: 'declineDetour'; reason?: string }
  | { action: 'acknowledgePartialRemaining'; discrepancyStatus?: 'in-hand' | 'disputed'; reason?: string }
  | { action: 'resolveDiscrepancy'; discrepancyStatus: 'available' | 'damaged' | 'missing'; reason?: string }
  | { action: 'acknowledgeException' | 'declineException' | 'escalateException'; exceptionKey: string; reason?: string }
  | { action: 'inviteMember'; memberId: string; displayName: string; memberRole: 'Coordinator' | 'Volunteer' | 'ShelterManager'; assignedHubIds?: string[]; assignedShelterIds?: string[] }
  | { action: 'revokeMember'; memberId: string }
  | { action: 'closeShift'; physicalCount: number; reason?: string }
  | { action: 'openNextShift'; nextShiftId?: string; shiftLabel?: string }
  | { action: 'setPilotMode'; pilotMode: 'all' | 'blanket-only' }
)

export type CloudCommand = CloudIntent & { operationId: string }

type WireResult = { ok: boolean; code: string; message: string; snapshot: string }
type WirePublicResult = { ok: boolean; version: number; snapshot: string }
type WirePreview = WireResult & { plan: SplitPlan | null }
type WireCombinedPreview = WireResult & { combinedPlan: CombinedPlan | null }
export type SplitPreviewResult = Omit<WirePreview, 'snapshot'> & { snapshot: Snapshot }
export type CombinedPreviewResult = Omit<WireCombinedPreview, 'snapshot'> & { snapshot: Snapshot }
const fields = 'ok code message snapshot'

function parseSnapshot(snapshot: string): Snapshot {
  const value = JSON.parse(snapshot) as Partial<Snapshot> | null
  if (!value || typeof value.version !== 'number' || typeof value.canRegister !== 'boolean'
    || typeof value.canVolunteer !== 'boolean' || !Array.isArray(value.shelters) || !Array.isArray(value.routes)) {
    throw new Error('The sandbox does not expose the current dispatch API.')
  }
  return value as Snapshot
}

function configureCloud(config: Parameters<typeof Amplify.configure>[0]) {
  Amplify.configure(config)
  const client = generateClient()

  async function resolvePublicAuthMode(): Promise<'userPool' | 'identityPool'> {
    try {
      const session = await fetchAuthSession()
      return session.tokens?.accessToken ? 'userPool' : 'identityPool'
    } catch {
      return 'identityPool'
    }
  }

  return {
    async readPublicDiscovery(): Promise<PublicDiscoverySnapshot | null> {
      try {
        const result = await client.graphql<{ getPublicDiscovery: WirePublicResult }>({
          query: `query GetPublicDiscovery { getPublicDiscovery { ok version snapshot } }`,
          authMode: await resolvePublicAuthMode(),
        })
        if (!('data' in result) || !result.data.getPublicDiscovery?.ok) return null
        return JSON.parse(result.data.getPublicDiscovery.snapshot) as PublicDiscoverySnapshot
      } catch {
        return null
      }
    },
    async listApprovedRequirements(category?: string, limit?: number): Promise<{
      ok: boolean
      code: string
      message: string
      itemsJson: string
    }> {
      const result = await client.graphql<{
        listApprovedRequirements: { ok: boolean; code: string; message: string; itemsJson: string }
      }>({
        query: `query ListApprovedRequirements($category: String, $limit: Int) {
          listApprovedRequirements(category: $category, limit: $limit) { ok code message itemsJson }
        }`,
        variables: {
          ...(category ? { category } : {}),
          ...(limit != null ? { limit } : {}),
        },
        authMode: await resolvePublicAuthMode(),
      })
      if (!('data' in result) || !result.data.listApprovedRequirements) {
        throw new Error('Live requirements response missing')
      }
      return result.data.listApprovedRequirements
    },
    async publishApprovedRequirement(input: {
      operationId: string
      shelterId: string
      category: string
      itemTitle: string
      quantity: number
      conditionAccepted: string
      urgency: string
      deadlineLabel: string
      description?: string
      area?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      requirementJson: string | null
    }> {
      const result = await client.graphql<{
        publishApprovedRequirement: { ok: boolean; code: string; message: string; requirementJson: string | null }
      }>({
        query: `mutation PublishApprovedRequirement(
          $operationId: String!, $shelterId: String!, $category: String!, $itemTitle: String!,
          $quantity: Int!, $conditionAccepted: String!, $urgency: String!, $deadlineLabel: String!,
          $description: String, $area: String
        ) {
          publishApprovedRequirement(
            operationId: $operationId, shelterId: $shelterId, category: $category, itemTitle: $itemTitle,
            quantity: $quantity, conditionAccepted: $conditionAccepted, urgency: $urgency,
            deadlineLabel: $deadlineLabel, description: $description, area: $area
          ) { ok code message requirementJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.publishApprovedRequirement) {
        throw new Error('Publish requirement response missing')
      }
      return result.data.publishApprovedRequirement
    },
    async read(orgId?: string, shiftId?: string, eventOffset?: number, eventLimit?: number): Promise<Snapshot> {
      const result = await client.graphql<{ getRun: WireResult }>({
        query: `query GetRun($orgId: String, $shiftId: String, $eventOffset: Int, $eventLimit: Int) {
          getRun(orgId: $orgId, shiftId: $shiftId, eventOffset: $eventOffset, eventLimit: $eventLimit) { ${fields} }
        }`,
        variables: {
          ...(orgId ? { orgId } : {}),
          ...(shiftId ? { shiftId } : {}),
          ...(eventOffset != null ? { eventOffset } : {}),
          ...(eventLimit != null ? { eventLimit } : {}),
        },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getRun?.ok) throw new Error('Run unavailable')
      return parseSnapshot(result.data.getRun.snapshot)
    },
    async exportShift(orgId?: string, shiftId?: string): Promise<ShiftExportResult> {
      const result = await client.graphql<{ exportShift: ShiftExportResult }>({
        query: `query ExportShift($orgId: String, $shiftId: String) {
          exportShift(orgId: $orgId, shiftId: $shiftId) { ok code message json csv summary redactedReport }
        }`,
        variables: {
          ...(orgId ? { orgId } : {}),
          ...(shiftId ? { shiftId } : {}),
        },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.exportShift) throw new Error('Export unavailable')
      return result.data.exportShift
    },
    async previewSplit(bundleId: string, shelterId: string, orgId?: string, shiftId?: string): Promise<SplitPreviewResult> {
      const result = await client.graphql<{ previewSplit: WirePreview }>({
        query: `query PreviewSplit($bundleId: String!, $shelterId: String!, $orgId: String, $shiftId: String) {
          previewSplit(bundleId: $bundleId, shelterId: $shelterId, orgId: $orgId, shiftId: $shiftId) {
            ${fields}
            plan { version bundleId sourceShelterId sourceQuantity destinationShelterId destinationQuantity }
          }
        }`,
        variables: { bundleId, shelterId, ...(orgId ? { orgId } : {}), ...(shiftId ? { shiftId } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.previewSplit) throw new Error('Split preview unavailable')
      const { snapshot, ...outcome } = result.data.previewSplit
      return { ...outcome, snapshot: parseSnapshot(snapshot) }
    },
    async previewCombinedPlan(bundleId: string, shelterId: string, destinationShelterId: string, orgId?: string, shiftId?: string): Promise<CombinedPreviewResult> {
      const result = await client.graphql<{ previewCombinedPlan: WireCombinedPreview }>({
        query: `query PreviewCombinedPlan($bundleId: String!, $shelterId: String!, $destinationShelterId: String!, $orgId: String, $shiftId: String) {
          previewCombinedPlan(bundleId: $bundleId, shelterId: $shelterId, destinationShelterId: $destinationShelterId, orgId: $orgId, shiftId: $shiftId) {
            ${fields}
            combinedPlan { version bundleId totalQuantity totalDistanceKm stops { shelterId shelterName quantity distanceKm } }
          }
        }`,
        variables: { bundleId, shelterId, destinationShelterId, ...(orgId ? { orgId } : {}), ...(shiftId ? { shiftId } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.previewCombinedPlan) throw new Error('Combined preview unavailable')
      const { snapshot, ...outcome } = result.data.previewCombinedPlan
      return { ...outcome, snapshot: parseSnapshot(snapshot) }
    },
    async inspectHandoffCode(code: string, shelterId?: string, orgId?: string, shiftId?: string): Promise<HandoffInspection> {
      const result = await client.graphql<{ inspectHandoffCode: HandoffInspection }>({
        query: `query InspectHandoffCode($code: String!, $shelterId: String, $orgId: String, $shiftId: String) {
          inspectHandoffCode(code: $code, shelterId: $shelterId, orgId: $orgId, shiftId: $shiftId) {
            ok code message bundleId shelterId shelterName item quantity status handoffCode
          }
        }`,
        variables: { code, ...(shelterId ? { shelterId } : {}), ...(orgId ? { orgId } : {}), ...(shiftId ? { shiftId } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.inspectHandoffCode) throw new Error('Code lookup unavailable')
      return result.data.inspectHandoffCode
    },
    async getDonorPledgeStatus(pledgeId: string, orgId?: string, shiftId?: string): Promise<DonorPledgeStatusResult> {
      const result = await client.graphql<{ getDonorPledgeStatus: DonorPledgeStatusResult }>({
        query: `query GetDonorPledgeStatus($pledgeId: String!, $orgId: String, $shiftId: String) {
          getDonorPledgeStatus(pledgeId: $pledgeId, orgId: $orgId, shiftId: $shiftId) {
            ok code message pledgeId pointId shelterId item status promisedQuantity acceptedQuantity unusedClosedQuantity lotId lotStatus deliveredQuantity historyJson
          }
        }`,
        variables: { pledgeId, ...(orgId ? { orgId } : {}), ...(shiftId ? { shiftId } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getDonorPledgeStatus) throw new Error('Pledge status unavailable')
      return result.data.getDonorPledgeStatus
    },
    async send(command: CloudCommand) {
      const result = await client.graphql<{ runCommand: WireResult }>({
        query: `mutation RunCommand($operationId: String!, $version: Int!, $action: String!, $orgId: String, $shiftId: String,
          $bundleId: String!, $shelterId: String!, $requestedTotal: Int, $destinationShelterId: String, $returnReason: String,
          $returnedQuantity: Int, $item: String, $quantity: Int, $urgency: String, $hubName: String,
          $distanceKm: Float, $managerGroup: String, $splitQuantity: Int, $claimId: String,
          $acceptingUntil: String, $temporarilyClosed: Boolean, $reason: String,
          $acceptedQuantity: Int, $discrepancyStatus: String, $exceptionKey: String,
          $pickupHours: String, $landmark: String, $gateNotes: String,
          $lotId: String, $memberId: String, $displayName: String, $memberRole: String,
          $assignedHubIds: [String], $assignedShelterIds: [String], $nextShiftId: String, $shiftLabel: String, $physicalCount: Int, $pilotMode: String,
          $entrancePin: String, $handoffCode: String, $dockSlotId: String, $pledgeId: String) {
          runCommand(operationId: $operationId, version: $version, action: $action, orgId: $orgId, shiftId: $shiftId,
            bundleId: $bundleId, shelterId: $shelterId, requestedTotal: $requestedTotal, destinationShelterId: $destinationShelterId,
            returnReason: $returnReason, returnedQuantity: $returnedQuantity, item: $item, quantity: $quantity,
            urgency: $urgency, hubName: $hubName, distanceKm: $distanceKm, managerGroup: $managerGroup,
            splitQuantity: $splitQuantity, claimId: $claimId, acceptingUntil: $acceptingUntil,
            temporarilyClosed: $temporarilyClosed, reason: $reason, acceptedQuantity: $acceptedQuantity,
            discrepancyStatus: $discrepancyStatus, exceptionKey: $exceptionKey, pickupHours: $pickupHours,
            landmark: $landmark, gateNotes: $gateNotes, lotId: $lotId, memberId: $memberId, displayName: $displayName,
            memberRole: $memberRole, assignedHubIds: $assignedHubIds, assignedShelterIds: $assignedShelterIds,
            nextShiftId: $nextShiftId, shiftLabel: $shiftLabel, physicalCount: $physicalCount, pilotMode: $pilotMode,
            entrancePin: $entrancePin, handoffCode: $handoffCode, dockSlotId: $dockSlotId, pledgeId: $pledgeId) { ${fields} }
        }`,
        variables: { ...command },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.runCommand) throw new Error('Command unavailable')
      const { snapshot, ...outcome } = result.data.runCommand
      return { ...outcome, snapshot: parseSnapshot(snapshot) }
    },
  }
}

export const cloud = config ? configureCloud(config) : undefined
