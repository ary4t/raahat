import type { DemoState, Item, Urgency } from '@raahat/workflow'

export interface HubPoint {
  id: string
  name: string
}

export interface ShelterNode {
  id: string
  name: string
  group: string
  distanceKm: number
  dynamic?: boolean
}

export const points: readonly HubPoint[] = [
  { id: 'BR-001', name: 'Community collection point' },
  { id: 'BR-002', name: 'Neighbourhood collection point' },
]

export const shelters: readonly ShelterNode[] = [
  { id: 'A', name: 'Community night shelter', group: 'ShelterManager', distanceKm: 1.4 },
  { id: 'B', name: 'Neighbourhood night shelter', group: 'ShelterManagerB', distanceKm: 2.8 },
]

export type ShelterId = string
export type BundleId = string

export interface PointOps {
  pickupHours?: string | null
  landmark?: string | null
  gateNotes?: string | null
  entrancePin?: string | null
}

export interface ShelterOps {
  acceptingUntil?: string | null
  lastConfirmedAt?: string | null
  nextConfirmationDue?: string | null
  temporarilyClosed?: boolean
  closureReason?: string | null
  landmark?: string | null
  gateNotes?: string | null
  entrancePin?: string | null
  confirmedBy?: string | null
  windowSource?: string | null
}

export interface DetourOffer {
  shelterId: ShelterId
  quantity: number
  status: 'requested' | 'accepted' | 'declined'
  requestedAt: string
  decidedAt?: string
  reason?: string
}

export interface ExceptionStateEntry {
  revision: number
  status: 'open' | 'acknowledged' | 'declined' | 'escalated'
  actor?: string
  updatedAt: string
  reason?: string
  escalatedAt?: string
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
  bundleId?: BundleId
  shelterId?: ShelterId
  cutoff?: CutoffAssessment | null
}

export interface BundleDiscrepancy {
  kind: 'in-hand' | 'disputed' | 'missing'
  sourceShelterId: ShelterId
  acceptedQuantity: number
  unresolvedQuantity: number
  reportedBy: string
  reportedAt: string
  driverAcknowledged: boolean
  note?: string
  evidence?: string
}

export interface OrgMember {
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

export interface ShelterRequestRecord {
  requestId?: string
  item: Item
  requested: number
  urgency?: Urgency
}

export interface PhysicalAudit {
  expectedYardUnits: number
  observedPhysicalUnits: number
  variance: number
  verifiedBy: string
  at: string
  note?: string
}

export interface DockLease {
  slotId: string
  holder: string
  leasedAt: string
  expiresAt: string
}

export interface DonorPledge {
  pledgeId: string
  ownerSub: string
  shelterId: ShelterId
  pointId: BundleId
  item: Item
  promisedQuantity: number
  acceptedQuantity: number
  unusedClosedQuantity: number
  closeReason?: string | null
  lotId?: BundleId | null
  status: 'promised' | 'checked-in' | 'expired' | 'closed'
  createdAt: string
  expiresAt: string
  intakeAt?: string | null
  history: Array<{ at: string; label: string; count: number }>
}

export interface UnverifiedPhoneReport {
  reportedAt: string
  recordedBy: string
  summary: string
  bundleId?: BundleId | null
  status: 'unverified-phone-report'
}

export interface ShiftHandoverRecord {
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
  unverifiedReports: UnverifiedPhoneReport[]
  resolutionSummary: string | null
}

export interface CombinedStop {
  shelterId: ShelterId
  shelterName: string
  quantity: number
  distanceKm: number
}

export interface CombinedPlan {
  version: number
  bundleId: BundleId
  totalQuantity: number
  totalDistanceKm: number
  stops: CombinedStop[]
}

export const DEFAULT_ORG_ID = 'ORG#DEFAULT'
export const DEFAULT_SHIFT_ID = 'SHIFT#1'
export const EVENT_PAGE_SIZE = 50
export const DOCK_LEASE_MINUTES = 10
export const MAX_COMBINED_DISTANCE_KM = 12
export type PilotMode = 'all' | 'blanket-only'

export type CommandName =
  | 'register' | 'request' | 'claim' | 'release' | 'pickup' | 'receive'
  | 'reviseRequest' | 'acceptSplit' | 'requestRelay' | 'confirmRelay' | 'refuseRelay'
  | 'reportFailedHandoff' | 'verifyReturn'
  | 'addPoint' | 'addShelter' | 'overridePriority' | 'routeToBuffer' | 'repackBundle'
  | 'expireReservation' | 'escalateLateTransit'
  | 'updateShelterStatus' | 'updatePointInstructions' | 'requestDetourConfirm' | 'confirmDetour' | 'declineDetour'
  | 'acknowledgePartialRemaining' | 'resolveDiscrepancy'
  | 'acknowledgeException' | 'declineException' | 'escalateException'
  | 'registerLot' | 'inviteMember' | 'revokeMember' | 'closeShift' | 'openNextShift' | 'setPilotMode'
  | 'acceptCombinedPlan' | 'acquireDockLease' | 'renewDockLease' | 'releaseDockLease'
  | 'pledgeDonation' | 'acceptPledgeIntake' | 'expirePledge'
  | 'acceptShiftHandover' | 'escalateShiftHandover' | 'recordUnverifiedPhoneReport'

export type Identity = { sub: string; groups: string[] }
export type Target = { bundleId: BundleId; shelterId: ShelterId }
export type ScopedEvents = DemoState['events']
export type RelayStatus = 'requested' | 'refused' | 'stored'

export interface MatchRanking {
  shelterId: ShelterId
  shelterName: string
  eligible: boolean
  rank: number | null
  urgency: Urgency
  distanceKm: number
  needed: number
  urgentWeight?: number
  overridden: boolean
  overriddenReason?: string | null
  estMinutes?: number
  reason: string
}

export const splitBundleId = (bundleId: BundleId, shelterId: ShelterId): BundleId => `${bundleId}-${shelterId}`
export const relayBundleId = (bundleId: BundleId): BundleId => `${bundleId}-RELAY`
export const bufferBundleId = (bundleId: BundleId): BundleId => `${bundleId}-BUFFER`
export const repackBundleId = (bundleId: BundleId, part: 1 | 2): BundleId => `${bundleId}-P${part}`

export function allPoints(ledger: Ledger): HubPoint[] {
  return [...points, ...(ledger.extraPoints ?? [])]
}

export function allShelters(ledger: Ledger): ShelterNode[] {
  return [...shelters, ...(ledger.extraShelters ?? [])]
}

export function knownBundleIds(ledger: Ledger): BundleId[] {
  const list = allPoints(ledger).flatMap(({ id }) => [
    id,
    ...allShelters(ledger).map(shelter => splitBundleId(id, shelter.id)),
    relayBundleId(id),
    bufferBundleId(id),
    repackBundleId(id, 1),
    repackBundleId(id, 2),
  ])
  for (const key of Object.keys(ledger.bundles)) {
    if (!list.includes(key)) list.push(key)
  }
  return list
}

export type Bundle = NonNullable<DemoState['bundle']> & {
  shelterId: ShelterId | null
  owner: string | null
  claimId?: string
  claimVersion?: number
  claimedAt?: string
  claimExpiresAt?: string
  inTransitSince?: string
  escalatedAt?: string
  parentId?: BundleId
  childIds?: BundleId[]
  heldAtShelterId?: ShelterId
  relayStatus?: RelayStatus
  returnReason?: string
  priorityShelterId?: ShelterId
  priorityReason?: string
  bufferPool?: boolean
  discrepancy?: BundleDiscrepancy
  orgId?: string
  shiftId?: string
  locationId?: string
  lotId?: string
  rootLotId?: string
  requestId?: string
  deliveryId?: string
  handoffCode?: string
  verifiedReturn?: boolean
  pledgeId?: string
  allocatedShelterId?: ShelterId
}

export interface Ledger {
  version: number
  orgId?: string
  shiftId?: string
  shiftLabel?: string
  shiftStatus?: 'open' | 'closed'
  pilotMode?: PilotMode
  openedAt?: string
  closedAt?: string
  carryForwardFromShiftId?: string
  physicalAudit?: PhysicalAudit
  bundles: Partial<Record<BundleId, Bundle>>
  requests: Partial<Record<ShelterId, NonNullable<DemoState['request']>>>
  itemRequests?: Partial<Record<ShelterId, Partial<Record<Item, ShelterRequestRecord>>>>
  damagedTotal?: number
  missingTotal?: number
  disputedTotal?: number
  damagedByItem?: Partial<Record<Item, number>>
  missingByItem?: Partial<Record<Item, number>>
  disputedByItem?: Partial<Record<Item, number>>
  extraPoints?: HubPoint[]
  extraShelters?: ShelterNode[]
  pointOps?: Partial<Record<BundleId, PointOps>>
  shelterOps?: Partial<Record<ShelterId, ShelterOps>>
  detourOffers?: Partial<Record<BundleId, DetourOffer>>
  exceptionStates?: Record<string, ExceptionStateEntry>
  members?: Record<string, OrgMember>
  dockLeases?: Record<string, DockLease>
  pledges?: Record<string, DonorPledge>
  handover?: ShiftHandoverRecord
  linkedResolution?: string
  events: Array<{ bundleId?: BundleId; shelterId?: ShelterId; event: ScopedEvents[number] }>
}

export type LegacyRun = { version: number; state: DemoState; owner: string | null }
export type StoredLedger = Ledger | LegacyRun

export const emptyLedger: Ledger = {
  version: 0,
  orgId: DEFAULT_ORG_ID,
  shiftId: DEFAULT_SHIFT_ID,
  shiftLabel: 'Night Shift 1',
  shiftStatus: 'open',
  bundles: {},
  requests: {},
  events: [],
}

export const dispatchGroups = ['Coordinator', 'Volunteer', ...shelters.map(shelter => shelter.group)]
