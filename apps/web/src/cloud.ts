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
  needed: number
  overridden: boolean
  reason: string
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
    item: Item
    requested: number
    incoming: number
    received: number
    needed: number
    urgency: Urgency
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

export interface DispatchException {
  id: string
  kind: 'changed_trip' | 'unclaimed_critical' | 'expiring_relay' | 'missed_arrival' | 'pending_return' | 'partial_dispute'
  bundleId: string
  shelterId: string | null
  revision: number
  whatChanged: string
  holder: string
  ageMinutes: number
  responsibleActor: 'Volunteer' | 'Shelter manager' | 'Coordinator'
  status: 'open' | 'acknowledged' | 'declined' | 'escalated'
  escalatedToCoordinator: boolean
  nextAction: string
  privacySafeSummary: string
}

export interface Snapshot {
  version: number
  damagedTotal?: number
  missingTotal?: number
  canRegister: boolean
  canVolunteer: boolean
  points?: Array<{
    id: string
    name: string
    pickupHours?: string
    landmark?: string
    gateNotes?: string
  }>
  shelters: Array<{
    id: string
    name: string
    distanceKm?: number
    canManage: boolean
    temporarilyClosed?: boolean
    windowOpen?: boolean
    acceptingUntil?: string | null
    lastConfirmedAt?: string | null
    nextConfirmationDue?: string | null
    pickupHours?: string | null
    landmark?: string | null
    gateNotes?: string | null
  }>
  routes: DispatchRoute[]
  reconciliation?: ReconciliationSummary
  exceptions?: DispatchException[]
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
  disputedStatus?: 'awaiting_driver_ack' | 'driver_confirmed' | 'disputed' | null
  bufferPool?: boolean
  priorityShelterId?: string | null
  priorityReason?: string | null
  claimExpiresAt?: string | null
  reservationExpired?: boolean
  pickedUpAt?: string | null
  inTransitMinutes?: number
  inTransitLate?: boolean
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
  | { action: 'requestRelay' | 'confirmRelay' | 'refuseRelay' | 'routeToBuffer' | 'expireReservation' }
  | { action: 'overridePriority'; priorityReason?: string }
  | { action: 'reportFailedHandoff'; returnReason: string }
  | { action: 'verifyReturn'; returnedQuantity: number; returnReason?: string }
  | { action: 'addPoint'; hubName: string }
  | { action: 'addShelter'; hubName: string; distanceKm: number; managerGroup: 'ShelterManager' | 'ShelterManagerB' }
  | { action: 'repackBundle'; splitQuantity: number }
  | { action: 'updateShelterStatus'; temporarilyClosed?: boolean; acceptingUntil?: string | null; gateNotes?: string | null }
  | { action: 'ackException'; exceptionId: string; exceptionDecision: 'acknowledged' | 'declined'; returnReason?: string }
  | { action: 'partialReceive'; receivedQuantity: number }
  | { action: 'ackPartialCustody'; missingQuantity?: number; returnReason?: string }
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
          $distanceKm: Float, $managerGroup: String, $splitQuantity: Int, $receivedQuantity: Int,
          $missingQuantity: Int, $temporarilyClosed: Boolean, $acceptingUntil: String, $gateNotes: String,
          $priorityReason: String, $exceptionId: String, $exceptionDecision: String) {
          runCommand(operationId: $operationId, version: $version, action: $action, bundleId: $bundleId,
            shelterId: $shelterId, requestedTotal: $requestedTotal, destinationShelterId: $destinationShelterId,
            returnReason: $returnReason, returnedQuantity: $returnedQuantity, item: $item, quantity: $quantity,
            urgency: $urgency, hubName: $hubName, distanceKm: $distanceKm, managerGroup: $managerGroup,
            splitQuantity: $splitQuantity, receivedQuantity: $receivedQuantity, missingQuantity: $missingQuantity,
            temporarilyClosed: $temporarilyClosed, acceptingUntil: $acceptingUntil, gateNotes: $gateNotes,
            priorityReason: $priorityReason, exceptionId: $exceptionId, exceptionDecision: $exceptionDecision) { ${fields} }
        }`,
        variables: { ...command },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.runCommand) throw new Error('Command unavailable')
      const { snapshot, ...outcome } = result.data.runCommand
      return { ...outcome, snapshot: parseSnapshot(snapshot) }
    },
    async readShiftEvents(options: { orgIdHint?: string; shiftId?: string; cursor?: number; limit?: number } = {}) {
      const result = await client.graphql<{
        getShiftEvents: { ok: boolean; code: string; eventsJson: string; nextCursor: number | null; totalCount: number }
      }>({
        query: `query GetShiftEvents($orgIdHint: String, $shiftId: String, $cursor: Int, $limit: Int) {
          getShiftEvents(orgIdHint: $orgIdHint, shiftId: $shiftId, cursor: $cursor, limit: $limit) {
            ok code eventsJson nextCursor totalCount
          }
        }`,
        variables: options,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getShiftEvents) throw new Error('Shift events unavailable')
      return result.data.getShiftEvents
    },
    async sendShiftCommand(payload: {
      operationId: string
      expectedVersion: number
      orgIdHint?: string
      commandJson: string
    }) {
      const result = await client.graphql<{
        runShiftCommand: {
          ok: boolean
          code: string
          message: string
          workspaceJson: string
          receiptJson: string | null
        }
      }>({
        query: `mutation RunShiftCommand($operationId: String!, $expectedVersion: Int!, $orgIdHint: String, $commandJson: String!) {
          runShiftCommand(operationId: $operationId, expectedVersion: $expectedVersion, orgIdHint: $orgIdHint, commandJson: $commandJson) {
            ok code message workspaceJson receiptJson
          }
        }`,
        variables: payload,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.runShiftCommand) throw new Error('Shift command unavailable')
      return result.data.runShiftCommand
    },
  }
}

export const cloud = config ? configureCloud(config) : undefined
