import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/api'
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

export interface ExceptionItem {
  key: string
  kind: 'changed-trip' | 'unclaimed-critical' | 'expiring-relay' | 'late-transit' | 'pending-return' | 'disputed-receipt'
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

export interface Snapshot {
  version: number
  damagedTotal?: number
  missingTotal?: number
  disputedTotal?: number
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
  pickupInstructions?: { pickupHours: string; landmark: string; gateNotes: string } | null
  shelterInstructions?: { landmark: string | null; gateNotes: string | null } | null
  matchRankings?: MatchRanking[]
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
} & (
  | { action: 'register'; item?: Item; quantity?: number }
  | { action: 'request'; item?: Item; quantity?: number; urgency?: Urgency }
  | { action: Exclude<Action['type'], 'register' | 'request'> }
  | { action: 'reviseRequest'; requestedTotal: number; urgency?: Urgency }
  | { action: 'acceptSplit'; destinationShelterId: string }
  | { action: 'requestRelay' | 'confirmRelay' | 'refuseRelay' | 'routeToBuffer' | 'escalateLateTransit' | 'requestDetourConfirm' | 'confirmDetour' }
  | { action: 'overridePriority'; reason?: string }
  | { action: 'expireReservation'; claimId?: string | null }
  | { action: 'receive'; acceptedQuantity?: number; reason?: string }
  | { action: 'reportFailedHandoff'; returnReason: string }
  | { action: 'verifyReturn'; returnedQuantity: number }
  | { action: 'addPoint'; hubName: string }
  | { action: 'addShelter'; hubName: string; distanceKm: number; managerGroup: 'ShelterManager' | 'ShelterManagerB' }
  | { action: 'repackBundle'; splitQuantity: number }
  | { action: 'updateShelterStatus'; temporarilyClosed: boolean; acceptingUntil?: string | null; reason?: string | null; landmark?: string | null; gateNotes?: string | null }
  | { action: 'updatePointInstructions'; pickupHours?: string; landmark?: string; gateNotes?: string }
  | { action: 'declineDetour'; reason?: string }
  | { action: 'acknowledgePartialRemaining'; discrepancyStatus?: 'in-hand' | 'disputed'; reason?: string }
  | { action: 'resolveDiscrepancy'; discrepancyStatus: 'available' | 'damaged' | 'missing'; reason?: string }
  | { action: 'acknowledgeException' | 'declineException' | 'escalateException'; exceptionKey: string; reason?: string }
)

export type CloudCommand = CloudIntent & { operationId: string }

type WireResult = { ok: boolean; code: string; message: string; snapshot: string }
type WirePublicResult = { ok: boolean; version: number; snapshot: string }
type WirePreview = WireResult & { plan: SplitPlan | null }
export type SplitPreviewResult = Omit<WirePreview, 'snapshot'> & { snapshot: Snapshot }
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

  return {
    async readPublicDiscovery(): Promise<PublicDiscoverySnapshot | null> {
      try {
        const result = await client.graphql<{ getPublicDiscovery: WirePublicResult }>({
          query: `query GetPublicDiscovery { getPublicDiscovery { ok version snapshot } }`,
          authMode: 'identityPool',
        })
        if (!('data' in result) || !result.data.getPublicDiscovery?.ok) return null
        return JSON.parse(result.data.getPublicDiscovery.snapshot) as PublicDiscoverySnapshot
      } catch {
        return null
      }
    },
    async read(): Promise<Snapshot> {
      const result = await client.graphql<{ getRun: WireResult }>({
        query: `query GetRun { getRun { ${fields} } }`,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getRun?.ok) throw new Error('Run unavailable')
      return parseSnapshot(result.data.getRun.snapshot)
    },
    async previewSplit(bundleId: string, shelterId: string): Promise<SplitPreviewResult> {
      const result = await client.graphql<{ previewSplit: WirePreview }>({
        query: `query PreviewSplit($bundleId: String!, $shelterId: String!) {
          previewSplit(bundleId: $bundleId, shelterId: $shelterId) {
            ${fields}
            plan { version bundleId sourceShelterId sourceQuantity destinationShelterId destinationQuantity }
          }
        }`,
        variables: { bundleId, shelterId },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.previewSplit) throw new Error('Split preview unavailable')
      const { snapshot, ...outcome } = result.data.previewSplit
      return { ...outcome, snapshot: parseSnapshot(snapshot) }
    },
    async send(command: CloudCommand) {
      const result = await client.graphql<{ runCommand: WireResult }>({
        query: `mutation RunCommand($operationId: String!, $version: Int!, $action: String!, $bundleId: String!,
          $shelterId: String!, $requestedTotal: Int, $destinationShelterId: String, $returnReason: String,
          $returnedQuantity: Int, $item: String, $quantity: Int, $urgency: String, $hubName: String,
          $distanceKm: Float, $managerGroup: String, $splitQuantity: Int, $claimId: String,
          $acceptingUntil: String, $temporarilyClosed: Boolean, $reason: String,
          $acceptedQuantity: Int, $discrepancyStatus: String, $exceptionKey: String,
          $pickupHours: String, $landmark: String, $gateNotes: String) {
          runCommand(operationId: $operationId, version: $version, action: $action, bundleId: $bundleId,
            shelterId: $shelterId, requestedTotal: $requestedTotal, destinationShelterId: $destinationShelterId,
            returnReason: $returnReason, returnedQuantity: $returnedQuantity, item: $item, quantity: $quantity,
            urgency: $urgency, hubName: $hubName, distanceKm: $distanceKm, managerGroup: $managerGroup,
            splitQuantity: $splitQuantity, claimId: $claimId, acceptingUntil: $acceptingUntil,
            temporarilyClosed: $temporarilyClosed, reason: $reason, acceptedQuantity: $acceptedQuantity,
            discrepancyStatus: $discrepancyStatus, exceptionKey: $exceptionKey, pickupHours: $pickupHours,
            landmark: $landmark, gateNotes: $gateNotes) { ${fields} }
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
