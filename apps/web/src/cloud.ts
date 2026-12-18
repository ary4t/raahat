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

export interface Snapshot {
  version: number
  damagedTotal?: number
  reservationTtlMinutes?: number
  canRegister: boolean
  canVolunteer: boolean
  points?: Array<{ id: string; name: string }>
  shelters: Array<{ id: string; name: string; distanceKm?: number; canManage: boolean }>
  routes: DispatchRoute[]
  reconciliation?: ReconciliationSummary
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
  | { action: 'requestRelay' | 'confirmRelay' | 'refuseRelay' | 'overridePriority' | 'routeToBuffer' | 'escalateLateTransit' }
  | { action: 'expireReservation'; claimId?: string | null }
  | { action: 'reportFailedHandoff'; returnReason: string }
  | { action: 'verifyReturn'; returnedQuantity: number }
  | { action: 'addPoint'; hubName: string }
  | { action: 'addShelter'; hubName: string; distanceKm: number; managerGroup: 'ShelterManager' | 'ShelterManagerB' }
  | { action: 'repackBundle'; splitQuantity: number }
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
          $distanceKm: Float, $managerGroup: String, $splitQuantity: Int, $claimId: String) {
          runCommand(operationId: $operationId, version: $version, action: $action, bundleId: $bundleId,
            shelterId: $shelterId, requestedTotal: $requestedTotal, destinationShelterId: $destinationShelterId,
            returnReason: $returnReason, returnedQuantity: $returnedQuantity, item: $item, quantity: $quantity,
            urgency: $urgency, hubName: $hubName, distanceKm: $distanceKm, managerGroup: $managerGroup,
            splitQuantity: $splitQuantity, claimId: $claimId) { ${fields} }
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
