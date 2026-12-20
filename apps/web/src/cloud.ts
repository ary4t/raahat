import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/api'
import { fetchAuthSession } from 'aws-amplify/auth'
import { uploadData } from 'aws-amplify/storage'
import type { Action, DemoState, Item, Urgency } from '@raahat/workflow'

const outputs = import.meta.glob('../amplify_outputs.json', { eager: true, import: 'default' })
const rawEnvOutputs = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_AMPLIFY_OUTPUTS_JSON
const envOutputs = rawEnvOutputs
  ? (JSON.parse(rawEnvOutputs) as Parameters<typeof Amplify.configure>[0])
  : undefined
const config = (outputs['../amplify_outputs.json'] as Parameters<typeof Amplify.configure>[0] | undefined) ?? envOutputs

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
      unit?: string
      directDeliveryAllowed?: boolean
      instructions?: string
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
          $description: String, $area: String, $unit: String, $directDeliveryAllowed: Boolean, $instructions: String
        ) {
          publishApprovedRequirement(
            operationId: $operationId, shelterId: $shelterId, category: $category, itemTitle: $itemTitle,
            quantity: $quantity, conditionAccepted: $conditionAccepted, urgency: $urgency,
            deadlineLabel: $deadlineLabel, description: $description, area: $area,
            unit: $unit, directDeliveryAllowed: $directDeliveryAllowed, instructions: $instructions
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
    async listShelterRequirements(shelterId: string): Promise<{
      ok: boolean
      code: string
      message: string
      itemsJson: string
    }> {
      const result = await client.graphql<{
        listShelterRequirements: { ok: boolean; code: string; message: string; itemsJson: string }
      }>({
        query: `query ListShelterRequirements($shelterId: String!) {
          listShelterRequirements(shelterId: $shelterId) { ok code message itemsJson }
        }`,
        variables: { shelterId },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listShelterRequirements) {
        throw new Error('Shelter requirements response missing')
      }
      return result.data.listShelterRequirements
    },
    async uploadVerificationDocument(file: File): Promise<{
      uploaded: boolean
      key: string | null
      reason?: string
    }> {
      const storageConfig = (config as { storage?: { bucket_name?: string } } | undefined)?.storage
      if (!storageConfig?.bucket_name) {
        return { uploaded: false, key: null, reason: 'storage_unconfigured' }
      }
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'document.pdf'
      const suffix = `${Date.now()}-${safeName}`
      const task = uploadData({
        path: ({ identityId }) => `verification-docs/${identityId ?? 'member'}/${suffix}`,
        data: file,
        options: { contentType: file.type || 'application/octet-stream' },
      })
      const result = await task.result
      return { uploaded: true, key: result.path }
    },
    async getMyMembershipStatus(): Promise<{
      ok: boolean
      code: string
      message: string
      membershipJson: string | null
    }> {
      const result = await client.graphql<{
        getMyMembershipStatus: { ok: boolean; code: string; message: string; membershipJson: string | null }
      }>({
        query: `query GetMyMembershipStatus { getMyMembershipStatus { ok code message membershipJson } }`,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getMyMembershipStatus) {
        throw new Error('Membership status response missing')
      }
      return result.data.getMyMembershipStatus
    },
    async submitOrganisationApplication(input: {
      operationId: string
      role: string
      organisationName: string
      registrationNumber?: string
      serviceArea: string
      acceptedCategories: string[]
      addressPrivacy?: string
      representativeName: string
      representativeTitle: string
      contactPhone?: string
      verificationDocumentName: string
      verificationDocKey?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      membershipJson: string | null
    }> {
      const result = await client.graphql<{
        submitOrganisationApplication: { ok: boolean; code: string; message: string; membershipJson: string | null }
      }>({
        query: `mutation SubmitOrganisationApplication(
          $operationId: String!, $role: String!, $organisationName: String!, $registrationNumber: String,
          $serviceArea: String!, $acceptedCategories: [String!]!, $addressPrivacy: String,
          $representativeName: String!, $representativeTitle: String!, $contactPhone: String,
          $verificationDocumentName: String!, $verificationDocKey: String
        ) {
          submitOrganisationApplication(
            operationId: $operationId, role: $role, organisationName: $organisationName,
            registrationNumber: $registrationNumber, serviceArea: $serviceArea,
            acceptedCategories: $acceptedCategories, addressPrivacy: $addressPrivacy,
            representativeName: $representativeName, representativeTitle: $representativeTitle,
            contactPhone: $contactPhone, verificationDocumentName: $verificationDocumentName,
            verificationDocKey: $verificationDocKey
          ) { ok code message membershipJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.submitOrganisationApplication) {
        throw new Error('Organisation application response missing')
      }
      return result.data.submitOrganisationApplication
    },
    async listOrganisationApplications(statusFilter?: string, limit?: number): Promise<{
      ok: boolean
      code: string
      message: string
      applicationsJson: string
    }> {
      const result = await client.graphql<{
        listOrganisationApplications: { ok: boolean; code: string; message: string; applicationsJson: string }
      }>({
        query: `query ListOrganisationApplications($statusFilter: String, $limit: Int) {
          listOrganisationApplications(statusFilter: $statusFilter, limit: $limit) { ok code message applicationsJson }
        }`,
        variables: {
          ...(statusFilter ? { statusFilter } : {}),
          ...(limit != null ? { limit } : {}),
        },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listOrganisationApplications) {
        throw new Error('Verification queue response missing')
      }
      return result.data.listOrganisationApplications
    },
    async reviewOrganisationApplication(input: {
      operationId: string
      applicantSub: string
      decision: string
      expectedVersion: number
      reviewerNote?: string
      approvedShelterIds?: string[]
    }): Promise<{
      ok: boolean
      code: string
      message: string
      membershipJson: string | null
    }> {
      const result = await client.graphql<{
        reviewOrganisationApplication: { ok: boolean; code: string; message: string; membershipJson: string | null }
      }>({
        query: `mutation ReviewOrganisationApplication(
          $operationId: String!, $applicantSub: String!, $decision: String!,
          $expectedVersion: Int!, $reviewerNote: String, $approvedShelterIds: [String!]
        ) {
          reviewOrganisationApplication(
            operationId: $operationId, applicantSub: $applicantSub, decision: $decision,
            expectedVersion: $expectedVersion, reviewerNote: $reviewerNote, approvedShelterIds: $approvedShelterIds
          ) { ok code message membershipJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.reviewOrganisationApplication) {
        throw new Error('Organisation review response missing')
      }
      return result.data.reviewOrganisationApplication
    },
    async submitLiveContribution(input: {
      operationId: string
      requirementId: string
      expectedReqVersion: number
      method: string
      destinationId: string
      condition: string
      quantity: number
      slotDate: string
      slotTime: string
      donorName?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      contributionJson: string | null
      requirementJson: string | null
    }> {
      const result = await client.graphql<{
        submitLiveContribution: {
          ok: boolean
          code: string
          message: string
          contributionJson: string | null
          requirementJson: string | null
        }
      }>({
        query: `mutation SubmitLiveContribution(
          $operationId: String!, $requirementId: String!, $expectedReqVersion: Int!,
          $method: String!, $destinationId: String!, $condition: String!, $quantity: Int!,
          $slotDate: String!, $slotTime: String!, $donorName: String
        ) {
          submitLiveContribution(
            operationId: $operationId, requirementId: $requirementId, expectedReqVersion: $expectedReqVersion,
            method: $method, destinationId: $destinationId, condition: $condition, quantity: $quantity,
            slotDate: $slotDate, slotTime: $slotTime, donorName: $donorName
          ) { ok code message contributionJson requirementJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.submitLiveContribution) {
        throw new Error('Contribution confirmation response missing')
      }
      return result.data.submitLiveContribution
    },
    async listMyContributions(limit?: number): Promise<{
      ok: boolean
      code: string
      message: string
      itemsJson: string
    }> {
      const result = await client.graphql<{
        listMyContributions: { ok: boolean; code: string; message: string; itemsJson: string }
      }>({
        query: `query ListMyContributions($limit: Int) {
          listMyContributions(limit: $limit) { ok code message itemsJson }
        }`,
        variables: limit != null ? { limit } : {},
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listMyContributions) {
        throw new Error('My contributions response missing')
      }
      return result.data.listMyContributions
    },
    async listIncomingContributions(destinationId: string, limit?: number): Promise<{
      ok: boolean
      code: string
      message: string
      itemsJson: string
    }> {
      const result = await client.graphql<{
        listIncomingContributions: { ok: boolean; code: string; message: string; itemsJson: string }
      }>({
        query: `query ListIncomingContributions($destinationId: String!, $limit: Int) {
          listIncomingContributions(destinationId: $destinationId, limit: $limit) { ok code message itemsJson }
        }`,
        variables: { destinationId, ...(limit != null ? { limit } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listIncomingContributions) {
        throw new Error('Incoming contributions response missing')
      }
      return result.data.listIncomingContributions
    },
    async recordContributionIntake(input: {
      operationId: string
      contributionId: string
      expectedVersion: number
      acceptedQuantity: number
      shortfallReason?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        recordContributionIntake: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation RecordContributionIntake(
          $operationId: String!, $contributionId: String!, $expectedVersion: Int!,
          $acceptedQuantity: Int!, $shortfallReason: String
        ) {
          recordContributionIntake(
            operationId: $operationId, contributionId: $contributionId, expectedVersion: $expectedVersion,
            acceptedQuantity: $acceptedQuantity, shortfallReason: $shortfallReason
          ) { ok code message batchJson requirementJson contributionJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.recordContributionIntake) {
        throw new Error('Contribution intake response missing')
      }
      return result.data.recordContributionIntake
    },
    async listOrgInventoryBatches(orgId: string, limit?: number): Promise<{
      ok: boolean
      code: string
      message: string
      batchesJson: string
    }> {
      const result = await client.graphql<{
        listOrgInventoryBatches: { ok: boolean; code: string; message: string; batchesJson: string }
      }>({
        query: `query ListOrgInventoryBatches($orgId: String!, $limit: Int) {
          listOrgInventoryBatches(orgId: $orgId, limit: $limit) { ok code message batchesJson }
        }`,
        variables: { orgId, ...(limit != null ? { limit } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listOrgInventoryBatches) {
        throw new Error('Inventory batches response missing')
      }
      return result.data.listOrgInventoryBatches
    },
    async deliverAllocatedBatch(input: {
      operationId: string
      batchId: string
      expectedVersion: number
      action: string
      deliveredQuantity?: number
      disputedQuantity?: number
      note?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        deliverAllocatedBatch: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation DeliverAllocatedBatch(
          $operationId: String!, $batchId: String!, $expectedVersion: Int!,
          $action: String!, $deliveredQuantity: Int, $disputedQuantity: Int, $note: String
        ) {
          deliverAllocatedBatch(
            operationId: $operationId, batchId: $batchId, expectedVersion: $expectedVersion,
            action: $action, deliveredQuantity: $deliveredQuantity, disputedQuantity: $disputedQuantity, note: $note
          ) { ok code message batchJson requirementJson contributionJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.deliverAllocatedBatch) {
        throw new Error('Batch delivery response missing')
      }
      return result.data.deliverAllocatedBatch
    },
    async getSlotAvailability(destinationId: string, dayCount?: number): Promise<{
      ok: boolean
      code: string
      message: string
      scheduleJson: string
    }> {
      const result = await client.graphql<{
        getSlotAvailability: { ok: boolean; code: string; message: string; scheduleJson: string }
      }>({
        query: `query GetSlotAvailability($destinationId: String!, $dayCount: Int) {
          getSlotAvailability(destinationId: $destinationId, dayCount: $dayCount) { ok code message scheduleJson }
        }`,
        variables: { destinationId, ...(dayCount != null ? { dayCount } : {}) },
        authMode: await resolvePublicAuthMode(),
      })
      if (!('data' in result) || !result.data.getSlotAvailability) {
        throw new Error('Appointment schedule response missing')
      }
      return result.data.getSlotAvailability
    },
    async updateLiveContribution(input: {
      operationId: string
      contributionId: string
      expectedVersion: number
      action: string
      newSlotDate?: string
      newSlotTime?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      contributionJson: string | null
      requirementJson: string | null
    }> {
      const result = await client.graphql<{
        updateLiveContribution: {
          ok: boolean
          code: string
          message: string
          contributionJson: string | null
          requirementJson: string | null
        }
      }>({
        query: `mutation UpdateLiveContribution(
          $operationId: String!, $contributionId: String!, $expectedVersion: Int!,
          $action: String!, $newSlotDate: String, $newSlotTime: String
        ) {
          updateLiveContribution(
            operationId: $operationId, contributionId: $contributionId, expectedVersion: $expectedVersion,
            action: $action, newSlotDate: $newSlotDate, newSlotTime: $newSlotTime
          ) { ok code message contributionJson requirementJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.updateLiveContribution) {
        throw new Error('Contribution update response missing')
      }
      return result.data.updateLiveContribution
    },
    async assignHubStockToRequirement(input: {
      operationId: string
      orgId: string
      requirementId: string
      expectedReqVersion: number
      quantity: number
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        assignHubStockToRequirement: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation AssignHubStockToRequirement(
          $operationId: String!, $orgId: String!, $requirementId: String!, $expectedReqVersion: Int!, $quantity: Int!
        ) {
          assignHubStockToRequirement(
            operationId: $operationId, orgId: $orgId, requirementId: $requirementId,
            expectedReqVersion: $expectedReqVersion, quantity: $quantity
          ) { ok code message batchJson requirementJson contributionJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.assignHubStockToRequirement) {
        throw new Error('Stock assignment response missing')
      }
      return result.data.assignHubStockToRequirement
    },
    async resolveBatchDispute(input: {
      operationId: string
      batchId: string
      expectedVersion: number
      resolution: string
      note?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        resolveBatchDispute: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation ResolveBatchDispute(
          $operationId: String!, $batchId: String!, $expectedVersion: Int!, $resolution: String!, $note: String
        ) {
          resolveBatchDispute(
            operationId: $operationId, batchId: $batchId, expectedVersion: $expectedVersion,
            resolution: $resolution, note: $note
          ) { ok code message batchJson requirementJson contributionJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.resolveBatchDispute) {
        throw new Error('Dispute resolution response missing')
      }
      return result.data.resolveBatchDispute
    },
    async reviseRequirementDemand(input: {
      operationId: string
      requirementId: string
      expectedVersion: number
      requested?: number
      status?: string
      category?: string
      itemTitle?: string
      unit?: string
      conditionAccepted?: string
      urgency?: string
      deadlineLabel?: string
      directDeliveryAllowed?: boolean
      instructions?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      requirementJson: string | null
    }> {
      const result = await client.graphql<{
        reviseRequirementDemand: { ok: boolean; code: string; message: string; requirementJson: string | null }
      }>({
        query: `mutation ReviseRequirementDemand(
          $operationId: String!, $requirementId: String!, $expectedVersion: Int!, $requested: Int, $status: String,
          $category: String, $itemTitle: String, $unit: String, $conditionAccepted: String, $urgency: String,
          $deadlineLabel: String, $directDeliveryAllowed: Boolean, $instructions: String
        ) {
          reviseRequirementDemand(
            operationId: $operationId, requirementId: $requirementId, expectedVersion: $expectedVersion,
            requested: $requested, status: $status, category: $category, itemTitle: $itemTitle, $unit: $unit,
            conditionAccepted: $conditionAccepted, urgency: $urgency, deadlineLabel: $deadlineLabel,
            directDeliveryAllowed: $directDeliveryAllowed, instructions: $instructions
          ) { ok code message requirementJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.reviseRequirementDemand) {
        throw new Error('Demand revision response missing')
      }
      return result.data.reviseRequirementDemand
    },
    async recordExternalDonation(input: {
      operationId: string
      requirementId: string
      expectedVersion: number
      sourceLabel: string
      quantity: number
      note?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      donationJson: string | null
      requirementJson: string | null
    }> {
      const result = await client.graphql<{
        recordExternalDonation: {
          ok: boolean
          code: string
          message: string
          donationJson: string | null
          requirementJson: string | null
        }
      }>({
        query: `mutation RecordExternalDonation(
          $operationId: String!, $requirementId: String!, $expectedVersion: Int!,
          $sourceLabel: String!, $quantity: Int!, $note: String
        ) {
          recordExternalDonation(
            operationId: $operationId, requirementId: $requirementId, expectedVersion: $expectedVersion,
            sourceLabel: $sourceLabel, quantity: $quantity, note: $note
          ) { ok code message donationJson requirementJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.recordExternalDonation) {
        throw new Error('External donation response missing')
      }
      return result.data.recordExternalDonation
    },
    async listShelterExternalDonations(shelterId: string, limit?: number): Promise<{
      ok: boolean
      code: string
      message: string
      itemsJson: string
    }> {
      const result = await client.graphql<{
        listShelterExternalDonations: { ok: boolean; code: string; message: string; itemsJson: string }
      }>({
        query: `query ListShelterExternalDonations($shelterId: String!, $limit: Int) {
          listShelterExternalDonations(shelterId: $shelterId, limit: $limit) { ok code message itemsJson }
        }`,
        variables: { shelterId, ...(limit != null ? { limit } : {}) },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listShelterExternalDonations) {
        throw new Error('External donation history response missing')
      }
      return result.data.listShelterExternalDonations
    },
    async rerouteBatchToRequirement(input: {
      operationId: string
      batchId: string
      expectedBatchVersion: number
      targetRequirementId: string
      expectedTargetVersion: number
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        rerouteBatchToRequirement: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation RerouteBatchToRequirement(
          $operationId: String!, $batchId: String!, $expectedBatchVersion: Int!,
          $targetRequirementId: String!, $expectedTargetVersion: Int!
        ) {
          rerouteBatchToRequirement(
            operationId: $operationId, batchId: $batchId, expectedBatchVersion: $expectedBatchVersion,
            targetRequirementId: $targetRequirementId, expectedTargetVersion: $expectedTargetVersion
          ) { ok code message batchJson requirementJson contributionJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.rerouteBatchToRequirement) {
        throw new Error('Batch reroute response missing')
      }
      return result.data.rerouteBatchToRequirement
    },
    async issueHandoverCredential(input: {
      operationId: string
      targetKind: string
      targetId: string
      ttlSeconds?: number
    }): Promise<{
      ok: boolean
      code: string
      message: string
      handoverCode: string | null
      expiresAtIso: string | null
      operationKind: string | null
      recipientName: string | null
    }> {
      const result = await client.graphql<{
        issueHandoverCredential: {
          ok: boolean
          code: string
          message: string
          handoverCode: string | null
          expiresAtIso: string | null
          operationKind: string | null
          recipientName: string | null
        }
      }>({
        query: `mutation IssueHandoverCredential(
          $operationId: String!, $targetKind: String!, $targetId: String!, $ttlSeconds: Int
        ) {
          issueHandoverCredential(
            operationId: $operationId, targetKind: $targetKind, targetId: $targetId, ttlSeconds: $ttlSeconds
          ) { ok code message handoverCode expiresAtIso operationKind recipientName }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.issueHandoverCredential) {
        throw new Error('Handover credential response missing')
      }
      return result.data.issueHandoverCredential
    },
    async inspectHandoverCredential(input: {
      code: string
      expectedRecipientId?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      operationKind: string | null
      targetKind: string | null
      targetId: string | null
      referenceNumber: string | null
      expectedItem: string | null
      expectedQuantity: number | null
      sendingParty: string | null
      recipient: string | null
      intendedRecipientId: string | null
      expiresAtIso: string | null
    }> {
      const result = await client.graphql<{
        inspectHandoverCredential: {
          ok: boolean
          code: string
          message: string
          operationKind: string | null
          targetKind: string | null
          targetId: string | null
          referenceNumber: string | null
          expectedItem: string | null
          expectedQuantity: number | null
          sendingParty: string | null
          recipient: string | null
          intendedRecipientId: string | null
          expiresAtIso: string | null
        }
      }>({
        query: `query InspectHandoverCredential($code: String!, $expectedRecipientId: String) {
          inspectHandoverCredential(code: $code, expectedRecipientId: $expectedRecipientId) {
            ok code message operationKind targetKind targetId referenceNumber expectedItem expectedQuantity sendingParty recipient intendedRecipientId expiresAtIso
          }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.inspectHandoverCredential) {
        throw new Error('Handover inspection response missing')
      }
      return result.data.inspectHandoverCredential
    },
    async commitVerifiedHandover(input: {
      operationId: string
      targetKind: string
      targetId: string
      expectedVersion: number
      verificationMode: string
      handoverCode?: string
      manualFallbackReason?: string
      expectedRecipientId?: string
      acceptedQuantity: number
      disputedQuantity?: number
      shortfallReason?: string
      note?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      contributionJson: string | null
      auditJson: string | null
    }> {
      const result = await client.graphql<{
        commitVerifiedHandover: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          contributionJson: string | null
          auditJson: string | null
        }
      }>({
        query: `mutation CommitVerifiedHandover(
          $operationId: String!, $targetKind: String!, $targetId: String!, $expectedVersion: Int!,
          $verificationMode: String!, $handoverCode: String, $manualFallbackReason: String,
          $expectedRecipientId: String, $acceptedQuantity: Int!, $disputedQuantity: Int,
          $shortfallReason: String, $note: String
        ) {
          commitVerifiedHandover(
            operationId: $operationId, targetKind: $targetKind, targetId: $targetId, expectedVersion: $expectedVersion,
            verificationMode: $verificationMode, handoverCode: $handoverCode, manualFallbackReason: $manualFallbackReason,
            expectedRecipientId: $expectedRecipientId, acceptedQuantity: $acceptedQuantity, disputedQuantity: $disputedQuantity,
            shortfallReason: $shortfallReason, note: $note
          ) { ok code message batchJson requirementJson contributionJson auditJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.commitVerifiedHandover) {
        throw new Error('Verified handover commit response missing')
      }
      return result.data.commitVerifiedHandover
    },
    async getContributionTracking(contributionId: string): Promise<{
      ok: boolean
      code: string
      message: string
      contributionJson: string | null
      requirementJson: string | null
    }> {
      const result = await client.graphql<{
        getContributionTracking: {
          ok: boolean
          code: string
          message: string
          contributionJson: string | null
          requirementJson: string | null
        }
      }>({
        query: `query GetContributionTracking($contributionId: String!) {
          getContributionTracking(contributionId: $contributionId) {
            ok code message contributionJson requirementJson
          }
        }`,
        variables: { contributionId },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getContributionTracking) {
        throw new Error('Contribution tracking response missing')
      }
      return result.data.getContributionTracking
    },
    async explainSupplyMatching(input: {
      orgId: string
      category: string
      availableUnits: number
      condition?: string
      itemSize?: string
      transportMode?: string
      earliestArrivalHours?: number
      weightsJson?: string
    }): Promise<{ ok: boolean; code: string; message: string; planJson: string | null }> {
      const result = await client.graphql<{
        explainSupplyMatching: { ok: boolean; code: string; message: string; planJson: string | null }
      }>({
        query: `query ExplainSupplyMatching(
          $orgId: String!, $category: String!, $availableUnits: Int!,
          $condition: String, $itemSize: String, $transportMode: String,
          $earliestArrivalHours: Int, $weightsJson: String
        ) {
          explainSupplyMatching(
            orgId: $orgId, category: $category, availableUnits: $availableUnits,
            condition: $condition, itemSize: $itemSize, transportMode: $transportMode,
            earliestArrivalHours: $earliestArrivalHours, weightsJson: $weightsJson
          ) { ok code message planJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.explainSupplyMatching) {
        throw new Error('Supply matching response missing')
      }
      return result.data.explainSupplyMatching
    },
    async commitExplainableAllocation(input: {
      operationId: string
      orgId: string
      allocationsJson: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchesJson: string | null
      requirementsJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        commitExplainableAllocation: {
          ok: boolean
          code: string
          message: string
          batchesJson: string | null
          requirementsJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation CommitExplainableAllocation($operationId: String!, $orgId: String!, $allocationsJson: String!) {
          commitExplainableAllocation(operationId: $operationId, orgId: $orgId, allocationsJson: $allocationsJson) {
            ok code message batchesJson requirementsJson contributionJson
          }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.commitExplainableAllocation) {
        throw new Error('Allocation commit response missing')
      }
      return result.data.commitExplainableAllocation
    },
    async previewMidRouteReplan(input: {
      batchId: string
      condition?: string
      itemSize?: string
      transportMode?: string
    }): Promise<{ ok: boolean; code: string; message: string; previewJson: string | null }> {
      const result = await client.graphql<{
        previewMidRouteReplan: { ok: boolean; code: string; message: string; previewJson: string | null }
      }>({
        query: `query PreviewMidRouteReplan($batchId: String!, $condition: String, $itemSize: String, $transportMode: String) {
          previewMidRouteReplan(batchId: $batchId, condition: $condition, itemSize: $itemSize, transportMode: $transportMode) {
            ok code message previewJson
          }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.previewMidRouteReplan) {
        throw new Error('Mid-route replan preview missing')
      }
      return result.data.previewMidRouteReplan
    },
    async commitMidRouteReplan(input: {
      operationId: string
      batchId: string
      expectedBatchVersion: number
      sourceRequirementId: string
      expectedSourceVersion: number
      allocationsJson: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchesJson: string | null
      requirementsJson: string | null
      contributionJson: string | null
    }> {
      const result = await client.graphql<{
        commitMidRouteReplan: {
          ok: boolean
          code: string
          message: string
          batchesJson: string | null
          requirementsJson: string | null
          contributionJson: string | null
        }
      }>({
        query: `mutation CommitMidRouteReplan(
          $operationId: String!, $batchId: String!, $expectedBatchVersion: Int!,
          $sourceRequirementId: String!, $expectedSourceVersion: Int!, $allocationsJson: String!
        ) {
          commitMidRouteReplan(
            operationId: $operationId, batchId: $batchId, expectedBatchVersion: $expectedBatchVersion,
            sourceRequirementId: $sourceRequirementId, expectedSourceVersion: $expectedSourceVersion,
            allocationsJson: $allocationsJson
          ) { ok code message batchesJson requirementsJson contributionJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.commitMidRouteReplan) {
        throw new Error('Mid-route replan commit missing')
      }
      return result.data.commitMidRouteReplan
    },
    async getOpsReliabilitySummary(orgId?: string): Promise<{
      ok: boolean
      code: string
      message: string
      summaryJson: string | null
    }> {
      const result = await client.graphql<{
        getOpsReliabilitySummary: { ok: boolean; code: string; message: string; summaryJson: string | null }
      }>({
        query: `query GetOpsReliabilitySummary($orgId: String) {
          getOpsReliabilitySummary(orgId: $orgId) { ok code message summaryJson }
        }`,
        variables: orgId ? { orgId } : {},
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getOpsReliabilitySummary) {
        throw new Error('Ops reliability summary response missing')
      }
      return result.data.getOpsReliabilitySummary
    },
    async listMyNotifications(limit = 40): Promise<{
      ok: boolean
      code: string
      message: string
      itemsJson: string
      unreadCount: number
    }> {
      const result = await client.graphql<{
        listMyNotifications: { ok: boolean; code: string; message: string; itemsJson: string; unreadCount: number }
      }>({
        query: `query ListMyNotifications($limit: Int) {
          listMyNotifications(limit: $limit) { ok code message itemsJson unreadCount }
        }`,
        variables: { limit },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.listMyNotifications) {
        throw new Error('Notifications response missing')
      }
      return result.data.listMyNotifications
    },
    async markNotificationRead(notificationId: string): Promise<{
      ok: boolean
      code: string
      message: string
      id?: string | null
      read?: boolean | null
      readAtIso?: string | null
      version?: number | null
    }> {
      const result = await client.graphql<{
        markNotificationRead: {
          ok: boolean
          code: string
          message: string
          id?: string | null
          read?: boolean | null
          readAtIso?: string | null
          version?: number | null
        }
      }>({
        query: `mutation MarkNotificationRead($notificationId: String!) {
          markNotificationRead(notificationId: $notificationId) {
            ok code message id read readAtIso version
          }
        }`,
        variables: { notificationId },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.markNotificationRead) {
        throw new Error('Mark notification response missing')
      }
      return result.data.markNotificationRead
    },
    async markAllNotificationsRead(): Promise<{
      ok: boolean
      code: string
      message: string
      updatedCount: number
    }> {
      const result = await client.graphql<{
        markAllNotificationsRead: { ok: boolean; code: string; message: string; updatedCount: number }
      }>({
        query: `mutation MarkAllNotificationsRead {
          markAllNotificationsRead { ok code message updatedCount }
        }`,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.markAllNotificationsRead) {
        throw new Error('Mark all notifications response missing')
      }
      return result.data.markAllNotificationsRead
    },
    subscribePrivateNotifications(
      recipientSub: string,
      onEvent: (item: import('./services/aws-platform.ts').PrivateNotificationDTO) => void,
    ): { unsubscribe: () => void } {
      try {
        const observable = client.graphql({
          query: `subscription OnPrivateNotification($recipientSub: String!) {
            onPrivateNotification(recipientSub: $recipientSub) {
              id eventId recipientSub kind category referenceNumber title body createdAtIso read readAtIso destinationPath version
            }
          }`,
          variables: { recipientSub },
          authMode: 'userPool',
        }) as unknown as {
          subscribe?: (observer: {
            next?: (msg: { data?: { onPrivateNotification?: import('./services/aws-platform.ts').PrivateNotificationDTO | null } }) => void
            error?: () => void
          }) => { unsubscribe: () => void }
        }
        if (typeof observable?.subscribe === 'function') {
          const sub = observable.subscribe({
            next: msg => {
              const payload = msg?.data?.onPrivateNotification
              if (payload?.id && payload.recipientSub === recipientSub) {
                onEvent(payload)
              }
            },
            error: () => {
              // Ignore disconnected live subscription when schema is un-deployed or offline.
            },
          })
          return { unsubscribe: () => sub.unsubscribe() }
        }
      } catch {
        // Subscription setup is optional when offline.
      }
      return { unsubscribe: () => {} }
    },
    async reportOperationalRecovery(input: {
      operationId: string
      action: string
      batchId?: string
      expectedVersion?: number
      reason?: string
      usableQuantity?: number
      damagedQuantity?: number
      reopensAtIso?: string
      departureCutoffIso?: string
      reportId?: string
      orgId?: string
      targetName?: string
      referenceId?: string
    }): Promise<{
      ok: boolean
      code: string
      message: string
      batchJson: string | null
      requirementJson: string | null
      recoveryPlanJson: string | null
      reportJson: string | null
    }> {
      const result = await client.graphql<{
        reportOperationalRecovery: {
          ok: boolean
          code: string
          message: string
          batchJson: string | null
          requirementJson: string | null
          recoveryPlanJson: string | null
          reportJson: string | null
        }
      }>({
        query: `mutation ReportOperationalRecovery(
          $operationId: String!, $action: String!, $batchId: String, $expectedVersion: Int,
          $reason: String, $usableQuantity: Int, $damagedQuantity: Int, $reopensAtIso: String,
          $departureCutoffIso: String, $reportId: String, $orgId: String, $targetName: String, $referenceId: String
        ) {
          reportOperationalRecovery(
            operationId: $operationId, action: $action, batchId: $batchId, expectedVersion: $expectedVersion,
            reason: $reason, usableQuantity: $usableQuantity, damagedQuantity: $damagedQuantity, reopensAtIso: $reopensAtIso,
            departureCutoffIso: $departureCutoffIso, reportId: $reportId, orgId: $orgId, targetName: $targetName, referenceId: $referenceId
          ) { ok code message batchJson requirementJson recoveryPlanJson reportJson }
        }`,
        variables: input,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.reportOperationalRecovery) {
        throw new Error('Operational recovery response missing')
      }
      return result.data.reportOperationalRecovery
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
