import {
  applyAction, computeClaimExpiry, initialState, isReservationExpired, isValidItem, isValidUrgency,
  itemLabel, itemShortLabel, URGENCY_WEIGHT,
  type Action, type DemoState, type Item, type Urgency,
} from '@raahat/workflow'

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
type ScopedEvents = DemoState['events']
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

const splitBundleId = (bundleId: BundleId, shelterId: ShelterId): BundleId => `${bundleId}-${shelterId}`
const relayBundleId = (bundleId: BundleId): BundleId => `${bundleId}-RELAY`
const bufferBundleId = (bundleId: BundleId): BundleId => `${bundleId}-BUFFER`
const repackBundleId = (bundleId: BundleId, part: 1 | 2): BundleId => `${bundleId}-P${part}`

export function allPoints(ledger: Ledger): HubPoint[] {
  return [...points, ...(ledger.extraPoints ?? [])]
}

export function allShelters(ledger: Ledger): ShelterNode[] {
  return [...shelters, ...(ledger.extraShelters ?? [])]
}

function knownBundleIds(ledger: Ledger): BundleId[] {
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

type Bundle = NonNullable<DemoState['bundle']> & {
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

type LegacyRun = { version: number; state: DemoState; owner: string | null }
export type StoredLedger = Ledger | LegacyRun

export const emptyLedger: Ledger = { version: 0, orgId: DEFAULT_ORG_ID, shiftId: DEFAULT_SHIFT_ID, shiftLabel: 'Night Shift 1', shiftStatus: 'open', bundles: {}, requests: {}, events: [] }
export const dispatchGroups = ['Coordinator', 'Volunteer', ...shelters.map(shelter => shelter.group)]

function ledgerMeta(ledger: Ledger) {
  return {
    ...(ledger.orgId ? { orgId: ledger.orgId } : {}),
    ...(ledger.shiftId ? { shiftId: ledger.shiftId } : {}),
    ...(ledger.shiftLabel ? { shiftLabel: ledger.shiftLabel } : {}),
    ...(ledger.shiftStatus ? { shiftStatus: ledger.shiftStatus } : {}),
    ...(ledger.pilotMode ? { pilotMode: ledger.pilotMode } : {}),
    ...(ledger.openedAt ? { openedAt: ledger.openedAt } : {}),
    ...(ledger.closedAt ? { closedAt: ledger.closedAt } : {}),
    ...(ledger.carryForwardFromShiftId ? { carryForwardFromShiftId: ledger.carryForwardFromShiftId } : {}),
    ...(ledger.physicalAudit ? { physicalAudit: ledger.physicalAudit } : {}),
    ...(ledger.itemRequests && Object.keys(ledger.itemRequests).length ? { itemRequests: ledger.itemRequests } : {}),
    ...(ledger.damagedTotal ? { damagedTotal: ledger.damagedTotal } : {}),
    ...(ledger.missingTotal ? { missingTotal: ledger.missingTotal } : {}),
    ...(ledger.disputedTotal ? { disputedTotal: ledger.disputedTotal } : {}),
    ...(ledger.damagedByItem && Object.keys(ledger.damagedByItem).length ? { damagedByItem: ledger.damagedByItem } : {}),
    ...(ledger.missingByItem && Object.keys(ledger.missingByItem).length ? { missingByItem: ledger.missingByItem } : {}),
    ...(ledger.disputedByItem && Object.keys(ledger.disputedByItem).length ? { disputedByItem: ledger.disputedByItem } : {}),
    ...(ledger.extraPoints?.length ? { extraPoints: ledger.extraPoints } : {}),
    ...(ledger.extraShelters?.length ? { extraShelters: ledger.extraShelters } : {}),
    ...(ledger.pointOps && Object.keys(ledger.pointOps).length ? { pointOps: ledger.pointOps } : {}),
    ...(ledger.shelterOps && Object.keys(ledger.shelterOps).length ? { shelterOps: ledger.shelterOps } : {}),
    ...(ledger.detourOffers && Object.keys(ledger.detourOffers).length ? { detourOffers: ledger.detourOffers } : {}),
    ...(ledger.exceptionStates && Object.keys(ledger.exceptionStates).length ? { exceptionStates: ledger.exceptionStates } : {}),
    ...(ledger.members && Object.keys(ledger.members).length ? { members: ledger.members } : {}),
    ...(ledger.dockLeases && Object.keys(ledger.dockLeases).length ? { dockLeases: ledger.dockLeases } : {}),
    ...(ledger.pledges && Object.keys(ledger.pledges).length ? { pledges: ledger.pledges } : {}),
    ...(ledger.handover ? { handover: ledger.handover } : {}),
    ...(ledger.linkedResolution ? { linkedResolution: ledger.linkedResolution } : {}),
  }
}

export function normalizeLedger(stored: StoredLedger | undefined): Ledger {
  if (!stored) return emptyLedger
  if ('bundles' in stored) {
    const { pk: _pk, ...rest } = stored as Ledger & { pk?: string }
    return rest
  }
  const { version, state, owner } = stored
  return {
    version,
    bundles: state.bundle ? {
      'BR-001': { ...state.bundle, owner, shelterId: state.bundle.status === 'available' ? null : 'A' },
    } : {},
    requests: state.request ? { A: state.request } : {},
    events: state.events.map(event => event.actor === 'Coordinator'
      ? { bundleId: 'BR-001', event }
      : event.label === 'Shelter request opened'
        ? { shelterId: 'A', event }
        : { bundleId: 'BR-001', shelterId: 'A', event }),
  }
}

export function findTarget(bundleId: string, shelterId: string, ledger: Ledger = emptyLedger): Target | undefined {
  const bundle = knownBundleIds(ledger).find(id => id === bundleId)
  const shelter = findShelter(shelterId, ledger)
  return bundle && shelter ? { bundleId: bundle, shelterId: shelter } : undefined
}

export function findShelter(shelterId: string, ledger: Ledger = emptyLedger) {
  return allShelters(ledger).find(shelter => shelter.id === shelterId)?.id
}

function memberFor(caller: Identity | null | undefined, ledger: Ledger): OrgMember | null {
  if (!caller) return null
  const direct = ledger.members?.[caller.sub]
  if (!direct) return null
  return direct
}

export function isCallerAuthorizedForOrg(caller: Identity | null | undefined, ledger: Ledger): boolean {
  if (!caller) return false
  const orgId = ledger.orgId ?? DEFAULT_ORG_ID
  const member = memberFor(caller, ledger)
  if (member) {
    return member.status !== 'revoked' && member.orgId === orgId
  }
  if (orgId !== DEFAULT_ORG_ID && ledger.members && Object.keys(ledger.members).length > 0) {
    return false
  }
  return caller.groups.some(group => dispatchGroups.includes(group))
}

function hasEffectiveRole(caller: Identity, role: 'Coordinator' | 'Volunteer', ledger: Ledger): boolean {
  const member = memberFor(caller, ledger)
  if (member) {
    return member.status !== 'revoked' && member.orgId === (ledger.orgId ?? DEFAULT_ORG_ID) && member.role === role
  }
  if ((ledger.orgId ?? DEFAULT_ORG_ID) !== DEFAULT_ORG_ID && ledger.members && Object.keys(ledger.members).length > 0) {
    return false
  }
  return caller.groups.includes(role)
}

function canViewShelter(caller: Identity, shelterId: ShelterId, ledger: Ledger) {
  if (!isCallerAuthorizedForOrg(caller, ledger)) return false
  const member = memberFor(caller, ledger)
  if (member) {
    if (member.role === 'Coordinator' || member.role === 'Volunteer') {
      return member.assignedShelterIds.length === 0 || member.assignedShelterIds.includes(shelterId)
    }
    return member.assignedShelterIds.includes(shelterId)
  }
  return caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer')
    || manages(caller, shelterId, ledger)
}

function manages(caller: Identity, shelterId: ShelterId, ledger: Ledger) {
  if (!isCallerAuthorizedForOrg(caller, ledger)) return false
  const member = memberFor(caller, ledger)
  if (member) {
    return member.role === 'ShelterManager' && member.assignedShelterIds.includes(shelterId)
  }
  return allShelters(ledger).some(shelter => shelter.id === shelterId && caller.groups.includes(shelter.group))
}

function canAccessHub(caller: Identity, hubId: string, ledger: Ledger): boolean {
  const member = memberFor(caller, ledger)
  if (!member) return true
  if (member.role === 'Coordinator') return true
  return member.assignedHubIds.length === 0 || member.assignedHubIds.includes(hubId)
}

function configuredTtlMinutes(): number {
  const raw = Number(process.env.RESERVATION_TTL_MINUTES)
  return Number.isFinite(raw) && raw > 0 ? Math.min(24 * 60, Math.round(raw)) : 45
}

function isLateInTransit(inTransitSince: string | undefined, nowIso: string, ttlMinutes = configuredTtlMinutes()): boolean {
  if (!inTransitSince) return false
  const start = Date.parse(inTransitSince)
  const now = Date.parse(nowIso)
  return Number.isFinite(start) && Number.isFinite(now) && now - start >= ttlMinutes * 60_000
}

export function canCommand(caller: Identity, action: CommandName, shelterId: ShelterId, ledger: Ledger = emptyLedger) {
  if (!isCallerAuthorizedForOrg(caller, ledger)) return false
  switch (action) {
    case 'register':
    case 'registerLot':
    case 'verifyReturn':
    case 'addPoint':
    case 'addShelter':
    case 'overridePriority':
    case 'routeToBuffer':
    case 'repackBundle':
    case 'inviteMember':
    case 'revokeMember':
    case 'closeShift':
    case 'openNextShift':
    case 'setPilotMode':
    case 'acceptPledgeIntake':
    case 'expirePledge':
    case 'acceptShiftHandover':
    case 'escalateShiftHandover':
    case 'recordUnverifiedPhoneReport':
    case 'updatePointInstructions': return hasEffectiveRole(caller, 'Coordinator', ledger)
    case 'pledgeDonation': return hasEffectiveRole(caller, 'Volunteer', ledger) || hasEffectiveRole(caller, 'Coordinator', ledger)
    case 'request':
    case 'reviseRequest':
    case 'confirmRelay':
    case 'refuseRelay':
    case 'confirmDetour':
    case 'declineDetour':
    case 'receive': return manages(caller, shelterId, ledger)
    case 'updateShelterStatus': return manages(caller, shelterId, ledger) || hasEffectiveRole(caller, 'Coordinator', ledger)
    case 'claim':
    case 'release':
    case 'pickup':
    case 'requestRelay':
    case 'requestDetourConfirm':
    case 'acknowledgePartialRemaining':
    case 'reportFailedHandoff':
    case 'acceptCombinedPlan':
    case 'acceptSplit': return hasEffectiveRole(caller, 'Volunteer', ledger)
    case 'expireReservation':
    case 'acquireDockLease':
    case 'renewDockLease':
    case 'releaseDockLease':
    case 'escalateLateTransit': return hasEffectiveRole(caller, 'Coordinator', ledger) || hasEffectiveRole(caller, 'Volunteer', ledger)
    case 'resolveDiscrepancy':
    case 'acknowledgeException':
    case 'declineException':
    case 'escalateException':
      return hasEffectiveRole(caller, 'Coordinator', ledger) || hasEffectiveRole(caller, 'Volunteer', ledger) || manages(caller, shelterId, ledger)
    default: return false
  }
}

function activeBundles(ledger: Ledger) {
  return knownBundleIds(ledger).flatMap(id => {
    const bundle = ledger.bundles[id]
    return bundle && !bundle.childIds ? [{ id, bundle }] : []
  })
}

function shelterItemRequests(ledger: Ledger, shelterId: ShelterId): ShelterRequestRecord[] {
  const mapEntries = Object.values(ledger.itemRequests?.[shelterId] ?? {}).filter((r): r is ShelterRequestRecord => Boolean(r))
  const legacy = ledger.requests[shelterId]
  if (mapEntries.length <= 1 && legacy) {
    return [{ requestId: `REQ#${ledger.shiftId ?? DEFAULT_SHIFT_ID}#${shelterId}#${legacy.item}`, ...legacy }]
  }
  if (legacy && !mapEntries.some(r => r.item === legacy.item)) {
    return [{ requestId: `REQ#${ledger.shiftId ?? DEFAULT_SHIFT_ID}#${shelterId}#${legacy.item}`, ...legacy }, ...mapEntries]
  }
  return mapEntries
}

function findRequestFor(ledger: Ledger, shelterId: ShelterId, item?: Item): ShelterRequestRecord | undefined {
  const mapEntries = Object.values(ledger.itemRequests?.[shelterId] ?? {}).filter((r): r is ShelterRequestRecord => Boolean(r))
  const legacy = ledger.requests[shelterId]
  if (mapEntries.length <= 1 && legacy) {
    if (!item || legacy.item === item) return legacy
    return undefined
  }
  if (item) {
    return ledger.itemRequests?.[shelterId]?.[item]
      ?? (legacy?.item === item ? legacy : undefined)
  }
  return legacy ?? mapEntries[0]
}

function demandFor(ledger: Ledger, shelterId: ShelterId, item?: Item) {
  const request = findRequestFor(ledger, shelterId, item)
  let incoming = 0
  let received = 0
  for (const { bundle } of activeBundles(ledger)) {
    if (bundle.shelterId !== shelterId || !request || bundle.item !== request.item) continue
    if (bundle.status === 'delivered') received += bundle.quantity
    else if (bundle.status === 'reserved' || bundle.status === 'in transit') incoming += bundle.quantity
  }
  const requested = request?.requested ?? 0
  return { incoming, received, requested, needed: Math.max(0, requested - incoming - received) }
}

function urgencyTag(urgency: Urgency) {
  return urgency === 'CRITICAL' ? 'Critical urgency' : urgency === 'HIGH' ? 'High urgency' : 'Normal urgency'
}

function formatHandoffCode(bundleId: string, revision = 1): string {
  const clean = bundleId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8)
  const suffix = String(Math.max(1, revision)).padStart(2, '0')
  return `RHT-${clean}-${suffix}`
}

function pointInstructionsFor(ledger: Ledger, bundleId: BundleId): { pickupHours: string; landmark: string; gateNotes: string; entrancePin: string | null } {
  const rootId = bundleId.split('-')[0] === 'BR' ? bundleId.split('-').slice(0, 2).join('-') : bundleId
  const custom = ledger.pointOps?.[rootId] ?? ledger.pointOps?.[bundleId]
  const defaultPin = rootId === 'BR-002' ? '28.6289,77.2167' : '28.6139,77.2090'
  return {
    pickupHours: custom?.pickupHours?.trim() || '18:00–02:00 IST',
    landmark: custom?.landmark?.trim() || 'Main community yard gate',
    gateNotes: custom?.gateNotes?.trim() || 'Count sealed bundles before pickup',
    entrancePin: custom?.entrancePin === undefined ? defaultPin : (custom.entrancePin?.trim() || null),
  }
}

function assessCutoffWindow(ledger: Ledger, shelterId: ShelterId, nowIso: string): CutoffAssessment | null {
  const ops = ledger.shelterOps?.[shelterId]
  if (!ops?.acceptingUntil) return null
  const untilMs = Date.parse(ops.acceptingUntil)
  if (!Number.isFinite(untilMs)) return null
  const shelter = allShelters(ledger).find(s => s.id === shelterId)
  const distanceKm = shelter?.distanceKm
  const estimateKnown = typeof distanceKm === 'number' && Number.isFinite(distanceKm) && distanceKm > 0
  const travelMinutes = estimateKnown
    ? (Math.abs(distanceKm - 2.8) < 0.05 ? 15 : Math.max(4, Math.round(distanceKm * 5.36)))
    : null
  const handoffMinutes = 5
  const delayMinutes = 5
  const bufferMinutes = travelMinutes !== null ? travelMinutes + handoffMinutes + delayMinutes : null
  const leaveByIso = bufferMinutes !== null ? new Date(untilMs - bufferMinutes * 60_000).toISOString() : null
  const nowMs = Date.parse(nowIso)
  const confirmedBy = ops.confirmedBy?.trim() || 'Shelter manager'
  const estimateSource = ops.windowSource?.trim()
    || (estimateKnown ? `Manual yard distance estimate (${distanceKm} km)` : 'Travel estimate unknown')

  if (ops.temporarilyClosed) {
    return {
      feasible: false,
      estimateKnown,
      travelMinutes,
      handoffMinutes,
      delayMinutes,
      leaveByIso,
      acceptingUntil: ops.acceptingUntil,
      confirmedBy,
      confirmedAt: ops.lastConfirmedAt ?? null,
      estimateSource,
      explanation: `Gate temporarily closed (${ops.closureReason ?? 'needs shelter confirmation'}) — review before dispatch.`,
    }
  }
  if (!estimateKnown || !leaveByIso) {
    return {
      feasible: false,
      estimateKnown: false,
      travelMinutes: null,
      handoffMinutes,
      delayMinutes,
      leaveByIso: null,
      acceptingUntil: ops.acceptingUntil,
      confirmedBy,
      confirmedAt: ops.lastConfirmedAt ?? null,
      estimateSource: 'Travel estimate unknown',
      explanation: 'Travel estimate unknown — requires coordinator review before dispatch.',
    }
  }
  const feasible = Number.isFinite(nowMs) && nowMs <= Date.parse(leaveByIso)
  const hhmm = leaveByIso.slice(11, 16)
  const explanation = feasible
    ? `Leave by ${hhmm} UTC (${travelMinutes}m travel + ${handoffMinutes}m handoff + ${delayMinutes}m delay · ${estimateSource})`
    : `Missed leave-by cutoff (${hhmm} UTC) — review window with ${confirmedBy} (${estimateSource}).`
  return {
    feasible,
    estimateKnown,
    travelMinutes,
    handoffMinutes,
    delayMinutes,
    leaveByIso,
    acceptingUntil: ops.acceptingUntil,
    confirmedBy,
    confirmedAt: ops.lastConfirmedAt ?? null,
    estimateSource,
    explanation,
  }
}

function isShelterWindowClosed(ops: ShelterOps | undefined, nowIso: string): boolean {
  if (!ops?.acceptingUntil) return false
  const untilMs = Date.parse(ops.acceptingUntil)
  const nowMs = Date.parse(nowIso)
  return Number.isFinite(untilMs) && Number.isFinite(nowMs) && nowMs >= untilMs
}

function shelterExclusionReason(ledger: Ledger, shelterId: ShelterId, item: Item, neededMin: number, nowIso: string, bundle?: Bundle): string | null {
  const req = findRequestFor(ledger, shelterId, item) ?? findRequestFor(ledger, shelterId)
  const ops = ledger.shelterOps?.[shelterId]
  if (ops?.temporarilyClosed) {
    return ops.closureReason ? `Excluded · Temporarily closed (${ops.closureReason})` : 'Excluded · Shelter temporarily closed'
  }
  if (isShelterWindowClosed(ops, nowIso)) {
    return 'Excluded · Accepting window closed for tonight'
  }
  if (!req) return 'Excluded · No open request at this shelter'
  if (bundle?.heldAtShelterId === shelterId) return 'Excluded · Relay stock already stored at this shelter'
  if (req.item !== item) return `Excluded · Item/size mismatch: requested ${itemLabel(req.item)} (yard holds ${itemLabel(item)})`
  const demand = demandFor(ledger, shelterId, item)
  if (demand.needed < neededMin) return `Excluded · Remaining need (${demand.needed}) < bundle (${neededMin})`
  return null
}

function computeMatchRankings(
  ledger: Ledger,
  sheltersToCheck: ShelterNode[],
  bundle: Bundle | undefined,
  nowIso: string,
): MatchRanking[] {
  if (!bundle || bundle.status !== 'available') return []
  const entries = sheltersToCheck.map(shelter => {
    const req = findRequestFor(ledger, shelter.id, bundle.item) ?? findRequestFor(ledger, shelter.id)
    const demand = demandFor(ledger, shelter.id, bundle.item)
    const urgency: Urgency = req?.urgency ?? 'NORMAL'
    const overridden = bundle.priorityShelterId === shelter.id
    const exclusion = shelterExclusionReason(ledger, shelter.id, bundle.item, bundle.quantity, nowIso, bundle)
    const estMinutes = Math.max(4, Math.round(shelter.distanceKm * 4))
    const eligible = !exclusion
    const reason = exclusion
      ?? (overridden
        ? `Coordinator override${bundle.priorityReason ? ` (${bundle.priorityReason})` : ''} · Exact match (${itemLabel(bundle.item)}) · ${urgencyTag(urgency)} · ~${estMinutes} min (${shelter.distanceKm} km est.)`
        : `Exact match (${itemLabel(bundle.item)}) · ${urgencyTag(urgency)} · ~${estMinutes} min (${shelter.distanceKm} km est.)`)
    return {
      shelterId: shelter.id,
      shelterName: shelter.name,
      eligible,
      rank: null as number | null,
      urgency,
      distanceKm: shelter.distanceKm,
      estMinutes,
      needed: demand.needed,
      overridden,
      overriddenReason: overridden ? (bundle.priorityReason ?? null) : null,
      reason,
    }
  })

  const eligibleList = entries
    .filter(item => item.eligible)
    .sort((a, b) =>
      Number(b.overridden) - Number(a.overridden)
      || URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency]
      || a.distanceKm - b.distanceKm
      || a.shelterId.localeCompare(b.shelterId))
  eligibleList.forEach((item, index) => {
    item.rank = index + 1
    if (index === 0 && !item.overridden) item.reason = `Top match · ${item.reason}`
  })

  const blockedList = entries
    .filter(item => !item.eligible)
    .sort((a, b) => a.distanceKm - b.distanceKm || a.shelterId.localeCompare(b.shelterId))
  return [...eligibleList, ...blockedList]
}

function findBestSplitDestination(
  ledger: Ledger,
  sourceShelterId: ShelterId,
  item: Item,
  quantity: number,
  priorityShelterId?: ShelterId,
  nowIso = new Date().toISOString(),
  bundleId?: BundleId,
): ShelterNode | undefined {
  const declinedOffer = bundleId ? ledger.detourOffers?.[bundleId] : undefined
  const candidates = allShelters(ledger).filter(({ id }) => {
    if (id === sourceShelterId) return false
    if (declinedOffer?.shelterId === id && declinedOffer.status === 'declined') return false
    return shelterExclusionReason(ledger, id, item, quantity, nowIso) === null
  })
  candidates.sort((a, b) => {
    const aPin = Number(priorityShelterId === a.id)
    const bPin = Number(priorityShelterId === b.id)
    const aUrg = URGENCY_WEIGHT[(findRequestFor(ledger, a.id, item) ?? findRequestFor(ledger, a.id))?.urgency ?? 'NORMAL']
    const bUrg = URGENCY_WEIGHT[(findRequestFor(ledger, b.id, item) ?? findRequestFor(ledger, b.id))?.urgency ?? 'NORMAL']
    return (bPin - aPin) || (bUrg - aUrg) || (a.distanceKm - b.distanceKm) || a.id.localeCompare(b.id)
  })
  return candidates[0]
}

function retainedQuantities(ledger: Ledger, shelterId: ShelterId, filterItem?: Item) {
  const reqs = filterItem
    ? (findRequestFor(ledger, shelterId, filterItem) ? [findRequestFor(ledger, shelterId, filterItem)!] : [])
    : shelterItemRequests(ledger, shelterId)
  const retained: Partial<Record<BundleId, number>> = {}
  for (const req of reqs) {
    const { received, requested } = demandFor(ledger, shelterId, req.item)
    const active = activeBundles(ledger).filter(({ bundle }) =>
      bundle.shelterId === shelterId && bundle.item === req.item
      && (bundle.status === 'reserved' || bundle.status === 'in transit'))
    active.sort((a, b) => Number(b.bundle.status === 'in transit') - Number(a.bundle.status === 'in transit')
      || (a.bundle.claimVersion ?? 0) - (b.bundle.claimVersion ?? 0)
      || a.id.localeCompare(b.id))
    let remaining = Math.max(0, requested - received)
    for (const { id, bundle } of active) {
      const quantity = bundle.status === 'reserved' && bundle.quantity > remaining
        ? 0 : Math.min(bundle.quantity, remaining)
      retained[id] = quantity
      remaining -= quantity
    }
  }
  return retained
}

function routeFor(
  ledger: Ledger,
  caller: Identity,
  visibleShelters: ShelterNode[],
  bundleId: BundleId,
  shelterId: ShelterId,
  nowIso: string,
) {
  const parent = ledger.bundles[bundleId]
  const splitId = splitBundleId(bundleId, shelterId)
  const relayId = relayBundleId(bundleId)
  const bufferId = bufferBundleId(bundleId)
  const rawDeliveryId = parent?.childIds
    ? ledger.bundles[splitId]
      ? splitId
      : parent.childIds.includes(relayId)
        ? relayId
        : parent.childIds.includes(bufferId)
          ? bufferId
          : splitId
    : bundleId
  const rawChild = ledger.bundles[rawDeliveryId]
  const deliveryId = rawChild?.childIds && ledger.bundles[`${rawDeliveryId}-RCV`]
    ? `${rawDeliveryId}-RCV`
    : rawDeliveryId
  const record = ledger.bundles[deliveryId]
  const visible = record && (!record.shelterId || record.shelterId === shelterId)
  const demandItem = visible ? record.item : undefined
  const demand = demandFor(ledger, shelterId, demandItem)
  const retained = visible && record.status === 'in transit' ? retainedQuantities(ledger, shelterId, record.item)[deliveryId] : undefined
  const relayHeld = activeBundles(ledger).find(({ id, bundle }) =>
    bundle.heldAtShelterId === shelterId
    && (bundle.status === 'available' || bundle.status === 'reserved')
    && (id === relayId || bundle.parentId === bundleId))
  const surplusInTransit = retained === undefined || !record ? 0 : record.quantity - retained
  const canSplit = surplusInTransit > 0 && !parent?.childIds && record?.status === 'in transit'
    ? Boolean(findBestSplitDestination(ledger, shelterId, record.item, surplusInTransit, record.priorityShelterId, nowIso, bundleId))
    : false
  const orphanSurplus = surplusInTransit > 0 && !parent?.childIds && record?.status === 'in transit' && !canSplit
    ? surplusInTransit
    : 0
  const childElsewhere = Boolean(!record && parent?.childIds?.some(cid => {
    const childBundle = ledger.bundles[cid]
    return childBundle?.shelterId && childBundle.shelterId !== shelterId
  }))
  const hubLocationId = record?.locationId ?? (bundleId.startsWith('BR-') ? bundleId.split('-').slice(0, 2).join('-') : bundleId)
  const canSeeInstructions = (hasEffectiveRole(caller, 'Coordinator', ledger) || Boolean(visible && record.owner === caller.sub))
    && canAccessHub(caller, hubLocationId, ledger)
  const shelterOps = ledger.shelterOps?.[shelterId]
  const scopedRequest = findRequestFor(ledger, shelterId, demandItem) ?? null
  const state: DemoState = {
    bundle: visible ? { item: record.item, quantity: record.quantity, status: record.status } : null,
    request: scopedRequest ? { item: scopedRequest.item, requested: scopedRequest.requested, ...(scopedRequest.urgency ? { urgency: scopedRequest.urgency } : {}) } : null,
    events: ledger.events.filter(entry =>
      (!entry.bundleId || entry.bundleId === bundleId || entry.bundleId === deliveryId)
      && (!entry.shelterId || entry.shelterId === shelterId)
    ).map(entry => entry.event),
  }
  return {
    bundleId,
    shelterId,
    locationId: hubLocationId,
    lotId: visible ? (record.lotId ?? deliveryId) : bundleId,
    rootLotId: visible ? (record.rootLotId ?? record.parentId ?? bundleId) : bundleId,
    shiftId: ledger.shiftId ?? DEFAULT_SHIFT_ID,
    orgId: ledger.orgId ?? DEFAULT_ORG_ID,
    deliveryBundleId: visible ? deliveryId : null,
    state,
    demand,
    overcommitted: Math.max(0, demand.received + demand.incoming - demand.requested),
    surplusInTransit,
    orphanSurplus,
    heldAtShelterId: visible && (record.status === 'available' || record.status === 'reserved')
      ? record.heldAtShelterId ?? null
      : null,
    relayStatus: visible ? (record.relayStatus ?? parent?.relayStatus ?? null) : (parent?.relayStatus ?? null),
    relayHeldQuantity: relayHeld ? relayHeld.bundle.quantity : 0,
    returnReason: visible ? (record.returnReason ?? null) : null,
    bufferPool: visible ? Boolean(record.bufferPool) : false,
    priorityShelterId: visible ? (record.priorityShelterId ?? null) : null,
    claimId: visible && record.status === 'reserved' ? (record.claimId ?? null) : null,
    claimExpiresAt: visible && record.status === 'reserved' ? (record.claimExpiresAt ?? null) : null,
    reservationExpired: Boolean(visible && record.status === 'reserved' && isReservationExpired(record.claimExpiresAt, nowIso)),
    inTransitSince: visible && record.status === 'in transit' ? (record.inTransitSince ?? null) : null,
    lateInTransit: Boolean(visible && record.status === 'in transit' && isLateInTransit(record.inTransitSince, nowIso)),
    escalatedToHuman: Boolean(visible && record.status === 'in transit' && record.escalatedAt),
    discrepancy: visible ? (record.discrepancy ?? null) : null,
    detourOffer: ledger.detourOffers?.[bundleId] ?? null,
    pickupInstructions: canSeeInstructions ? pointInstructionsFor(ledger, hubLocationId) : null,
    shelterInstructions: canSeeInstructions && (shelterOps?.landmark || shelterOps?.gateNotes || shelterOps?.entrancePin)
      ? { landmark: shelterOps.landmark ?? null, gateNotes: shelterOps.gateNotes ?? null, entrancePin: shelterOps.entrancePin ?? null }
      : null,
    handoffCode: canSeeInstructions && visible && record && (record.status === 'reserved' || record.status === 'in transit' || record.status === 'delivered')
      ? (record.handoffCode ?? formatHandoffCode(deliveryId, record.claimVersion ?? ledger.version))
      : null,
    cutoff: visible ? assessCutoffWindow(ledger, shelterId, nowIso) : null,
    matchRankings: visible ? computeMatchRankings(ledger, visibleShelters, record, nowIso) : [],
    assignedToMe: Boolean(visible && record.owner === caller.sub),
    bundleAtAnotherShelter: Boolean(!visible && (record || childElsewhere) && (hasEffectiveRole(caller, 'Coordinator', ledger) || hasEffectiveRole(caller, 'Volunteer', ledger))),
  }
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
  lastEvent: ScopedEvents[number] | null
  nextAction: string
}

export interface ReconciliationSummary {
  groups: ReconciliationGroup[]
  shelterNeeds: Array<{
    shelterId: string
    shelterName: string
    distanceKm: number
    estMinutes: number
    item: Item
    requested: number
    incoming: number
    received: number
    needed: number
    urgency: Urgency
    temporarilyClosed: boolean
    closureReason: string | null
    acceptingUntil: string | null
    lastConfirmedAt: string | null
    nextConfirmationDue: string | null
  }>
}

function holderLabelForLeaf(
  ledger: Ledger,
  caller: Identity,
  pointName: string,
  bundle: Bundle,
  sheltersList: ShelterNode[],
) {
  const shelterName = (id: ShelterId | null | undefined) =>
    sheltersList.find(item => item.id === id)?.name ?? `Shelter ${id ?? ''}`
  if (bundle.status === 'return-pending') {
    const holder = bundle.owner === caller.sub ? 'Volunteer (you)' : 'Driver in transit'
    return { holder, location: `Returning to ${pointName}` }
  }
  if (bundle.status === 'reserved' || bundle.status === 'in transit') {
    const holder = bundle.owner === caller.sub ? 'Volunteer (you)' : 'Assigned volunteer'
    return { holder, location: shelterName(bundle.shelterId) }
  }
  if (bundle.status === 'delivered') {
    return { holder: shelterName(bundle.shelterId), location: shelterName(bundle.shelterId) }
  }
  if (bundle.status === 'damaged') {
    return { holder: 'Yard write-off', location: pointName }
  }
  if (bundle.heldAtShelterId) {
    const atShelter = shelterName(bundle.heldAtShelterId)
    return { holder: `${atShelter} (relay storage)`, location: atShelter }
  }
  return { holder: pointName, location: pointName }
}

function computeReconciliation(
  ledger: Ledger,
  caller: Identity | null,
  visibleShelters: ShelterNode[],
  pointsList: HubPoint[],
  nowIso: string,
): ReconciliationSummary {
  if (!caller) return { groups: [], shelterNeeds: [] }
  const sheltersList = allShelters(ledger)
  const isNetworkWide = hasEffectiveRole(caller, 'Coordinator', ledger) || hasEffectiveRole(caller, 'Volunteer', ledger)
  const groups: ReconciliationGroup[] = []

  const lotRoots = pointsList.flatMap(point => {
    const extraLotsAtPoint = Object.entries(ledger.bundles)
      .filter(([id, b]) => Boolean(b && b.locationId === point.id && !b.parentId && id !== point.id))
      .map(([id]) => ({ id, name: `${point.name} (${id})` }))
    return [point, ...extraLotsAtPoint]
  })

  for (const point of lotRoots) {
    const rootBundle = ledger.bundles[point.id]
    const allLeaves = activeBundles(ledger).filter(({ id, bundle }) =>
      (id === point.id || bundle.parentId === point.id || bundle.rootLotId === point.id)
      && (isNetworkWide || !bundle.shelterId || manages(caller, bundle.shelterId, ledger)
        || (bundle.heldAtShelterId != null && manages(caller, bundle.heldAtShelterId, ledger))))
    if (!rootBundle && allLeaves.length === 0) continue

    const item = rootBundle?.item ?? allLeaves[0]?.bundle.item
    if (!item) continue
    const states = { available: 0, reserved: 0, inTransit: 0, returnPending: 0, delivered: 0 }
    const leaves: ReconciliationLeaf[] = []

    for (const { id, bundle } of allLeaves) {
      if (bundle.status === 'available') states.available += bundle.quantity
      else if (bundle.status === 'reserved') states.reserved += bundle.quantity
      else if (bundle.status === 'in transit') states.inTransit += bundle.quantity
      else if (bundle.status === 'return-pending') states.returnPending += bundle.quantity
      else if (bundle.status === 'delivered') states.delivered += bundle.quantity
      const { holder, location } = holderLabelForLeaf(ledger, caller, point.name, bundle, sheltersList)
      leaves.push({
        bundleId: id,
        quantity: bundle.quantity,
        status: bundle.status,
        holder,
        location,
        assignedToMe: bundle.owner === caller.sub,
      })
    }

    const matchingEvents = ledger.events.filter(entry => {
      const relevantBundle = entry.bundleId === point.id
        || (entry.bundleId ? allLeaves.some(leaf => leaf.id === entry.bundleId) || entry.bundleId.startsWith(`${point.id}-`) : false)
      const visibleScope = isNetworkWide || !entry.shelterId || manages(caller, entry.shelterId, ledger)
      return relevantBundle && visibleScope
    })
    const lastEvent = matchingEvents.at(-1)?.event ?? null

    let nextAction = 'Standby'
    if (allLeaves.some(l => l.bundle.status === 'return-pending')) {
      nextAction = 'Coordinator: inspect and count pending return at yard'
    } else {
      const transitWithSurplus = allLeaves.find(({ id, bundle }) => {
        if (bundle.status !== 'in transit' || !bundle.shelterId) return false
        const retained = retainedQuantities(ledger, bundle.shelterId)[id] ?? 0
        return bundle.quantity - retained > 0
      })
      if (transitWithSurplus) {
        const { id, bundle } = transitWithSurplus
        const retained = retainedQuantities(ledger, bundle.shelterId!)[id] ?? 0
        const surplus = bundle.quantity - retained
        const dest = findBestSplitDestination(ledger, bundle.shelterId!, bundle.item, surplus, bundle.priorityShelterId, nowIso, id)
        nextAction = dest
          ? (retained === 0 ? `Volunteer: preview full reroute to ${dest.name}` : `Volunteer: preview ${retained} / ${surplus} split or relay`)
          : 'Coordinator: assign supervised yard return (return-pending)'
      } else if (allLeaves.some(l => l.bundle.status === 'in transit' && Boolean(l.bundle.escalatedAt))) {
        nextAction = 'Coordinator: contact assigned volunteer (late trip escalated)'
      } else if (allLeaves.some(l => l.bundle.status === 'in transit' && isLateInTransit(l.bundle.inTransitSince, nowIso))) {
        nextAction = 'Coordinator: escalate late in-transit trip for human review'
      } else if (allLeaves.some(l => l.bundle.status === 'in transit')) {
        nextAction = 'Shelter manager: confirm physical receipt'
      } else if (allLeaves.some(l => l.bundle.status === 'reserved')) {
        nextAction = 'Volunteer: confirm pickup at collection point'
      } else if (allLeaves.some(l => l.bundle.status === 'available')) {
        nextAction = 'Volunteer: claim matching shelter route'
      } else if (allLeaves.length > 0 && allLeaves.every(l => l.bundle.status === 'delivered' || l.bundle.status === 'damaged')) {
        nextAction = 'All units reconciled'
      }
    }

    groups.push({
      rootId: point.id,
      pointName: point.name,
      item,
      states,
      leaves,
      lastEvent,
      nextAction,
    })
  }

  const shelterNeeds = visibleShelters.flatMap(shelter => {
    const reqs = shelterItemRequests(ledger, shelter.id)
    if (reqs.length === 0) return []
    const ops = ledger.shelterOps?.[shelter.id]
    return reqs.map(req => {
      const demand = demandFor(ledger, shelter.id, req.item)
      return {
        requestId: req.requestId ?? `REQ#${ledger.shiftId ?? DEFAULT_SHIFT_ID}#${shelter.id}#${req.item}`,
        shelterId: shelter.id,
        shelterName: shelter.name,
        distanceKm: shelter.distanceKm,
        estMinutes: Math.max(4, Math.round(shelter.distanceKm * 4)),
        item: req.item,
        requested: demand.requested,
        incoming: demand.incoming,
        received: demand.received,
        needed: demand.needed,
        urgency: req.urgency ?? 'NORMAL',
        temporarilyClosed: Boolean(ops?.temporarilyClosed),
        closureReason: ops?.closureReason ?? null,
        acceptingUntil: ops?.acceptingUntil ?? null,
        lastConfirmedAt: ops?.lastConfirmedAt ?? null,
        nextConfirmationDue: ops?.nextConfirmationDue ?? null,
      }
    })
  })

  return { groups, shelterNeeds }
}

function minutesBetween(fromIso: string | undefined, toIso: string): number {
  if (!fromIso) return 0
  const start = Date.parse(fromIso)
  const end = Date.parse(toIso)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0
  return Math.max(0, Math.round((end - start) / 60_000))
}

function buildExceptions(
  ledger: Ledger,
  caller: Identity | null,
  visibleShelters: ShelterNode[],
  nowIso: string,
): ExceptionItem[] {
  if (!caller) return []
  const items: ExceptionItem[] = []
  const sheltersList = allShelters(ledger)
  const isNetworkWide = caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer')
  const latestEventAt = ledger.events.at(-1)?.event.at ?? nowIso
  const decorate = (
    base: Omit<ExceptionItem, 'status' | 'acknowledgedBy' | 'escalatedAt'>,
  ): ExceptionItem => {
    const saved = ledger.exceptionStates?.[base.key]
    const sameRev = saved && saved.revision === base.revision
    return {
      ...base,
      status: sameRev ? saved.status : 'open',
      acknowledgedBy: sameRev ? (saved.actor ?? null) : null,
      escalatedAt: sameRev ? (saved.escalatedAt ?? null) : null,
    }
  }

  for (const { id, bundle } of activeBundles(ledger)) {
    const visibleToCaller = isNetworkWide || (bundle.shelterId != null && manages(caller, bundle.shelterId, ledger))
    if (!visibleToCaller) continue
    const holder = bundle.owner ? (bundle.owner === caller.sub ? 'Assigned volunteer (you)' : 'Assigned volunteer') : 'Yard / Shelter'
    const shelterName = bundle.shelterId ? (sheltersList.find(s => s.id === bundle.shelterId)?.name ?? bundle.shelterId) : 'Yard'

    if (bundle.status === 'in transit' && bundle.shelterId) {
      const retained = retainedQuantities(ledger, bundle.shelterId)[id] ?? 0
      const surplus = bundle.quantity - retained
      if (surplus > 0) {
        items.push(decorate({
          key: `changed-trip:${id}`,
          kind: 'changed-trip',
          whatChanged: `${id} has ${surplus} unallocated surplus ${itemShortLabel(bundle.item)} after ${shelterName} demand change`,
          holder,
          responsibleRole: 'Volunteer',
          nextAction: 'Split, detour, relay, or route surplus to yard',
          sinceAt: latestEventAt,
          ageMinutes: minutesBetween(latestEventAt, nowIso),
          revision: bundle.claimVersion ?? ledger.version,
          bundleId: id,
          shelterId: bundle.shelterId,
        }))
      }
      if (isLateInTransit(bundle.inTransitSince, nowIso)) {
        items.push(decorate({
          key: `late-transit:${id}`,
          kind: 'late-transit',
          whatChanged: `${id} (${bundle.quantity} ${itemShortLabel(bundle.item)}) overdue in transit`,
          holder,
          responsibleRole: bundle.escalatedAt ? 'Coordinator' : 'Volunteer',
          nextAction: 'Confirm volunteer status without releasing stock',
          sinceAt: bundle.inTransitSince ?? latestEventAt,
          ageMinutes: minutesBetween(bundle.inTransitSince ?? latestEventAt, nowIso),
          revision: bundle.claimVersion ?? ledger.version,
          bundleId: id,
          shelterId: bundle.shelterId,
        }))
      }
      const inTransitCutoff = assessCutoffWindow(ledger, bundle.shelterId, nowIso)
      if (inTransitCutoff && !inTransitCutoff.feasible) {
        items.push(decorate({
          key: `missed-cutoff:${id}`,
          kind: 'missed-cutoff',
          whatChanged: `${id} (${bundle.quantity} ${itemShortLabel(bundle.item)}) missed gate cutoff while in transit to ${shelterName}`,
          holder,
          responsibleRole: 'Coordinator',
          nextAction: `${inTransitCutoff.explanation} Stock stays with driver.`,
          sinceAt: inTransitCutoff.leaveByIso ?? latestEventAt,
          ageMinutes: minutesBetween(inTransitCutoff.leaveByIso ?? latestEventAt, nowIso),
          revision: bundle.claimVersion ?? ledger.version,
          bundleId: id,
          shelterId: bundle.shelterId,
          cutoff: inTransitCutoff,
        }))
      }
    }

    if (bundle.status === 'in transit' && bundle.relayStatus === 'requested' && bundle.shelterId) {
      items.push(decorate({
        key: `expiring-relay:${id}`,
        kind: 'expiring-relay',
        whatChanged: `${shelterName} requested to review temporary relay storage for ${id}`,
        holder,
        responsibleRole: 'Shelter manager',
        nextAction: 'Confirm or decline relay storage',
        sinceAt: latestEventAt,
        ageMinutes: minutesBetween(latestEventAt, nowIso),
        revision: bundle.claimVersion ?? ledger.version,
        bundleId: id,
        shelterId: bundle.shelterId,
      }))
    }

    if (id.endsWith('-RELAY') && (bundle.status === 'available' || (bundle.status === 'reserved' && isReservationExpired(bundle.claimExpiresAt, nowIso)))) {
      items.push(decorate({
        key: `expiring-relay:${id}`,
        kind: 'expiring-relay',
        whatChanged: `${id} (${bundle.quantity} ${itemShortLabel(bundle.item)}) awaiting next-hop relay pickup`,
        holder,
        responsibleRole: 'Volunteer',
        nextAction: bundle.status === 'reserved' ? 'Release expired relay claim or confirm pickup' : 'Claim relay hop to matching shelter',
        sinceAt: bundle.claimedAt ?? latestEventAt,
        ageMinutes: minutesBetween(bundle.claimedAt ?? latestEventAt, nowIso),
        revision: bundle.claimVersion ?? ledger.version,
        bundleId: id,
      }))
    }

    if (bundle.status === 'return-pending' && bundle.discrepancy) {
      items.push(decorate({
        key: `disputed-receipt:${id}`,
        kind: 'disputed-receipt',
        whatChanged: `${bundle.discrepancy.unresolvedQuantity} ${itemShortLabel(bundle.item)} unresolved after partial receipt (${bundle.discrepancy.kind})`,
        holder: 'Assigned volunteer',
        responsibleRole: bundle.discrepancy.driverAcknowledged ? 'Coordinator' : 'Volunteer',
        nextAction: bundle.discrepancy.driverAcknowledged ? 'Resolve with physical evidence at yard' : 'Volunteer: acknowledge units in hand',
        sinceAt: bundle.discrepancy.reportedAt,
        ageMinutes: minutesBetween(bundle.discrepancy.reportedAt, nowIso),
        revision: bundle.claimVersion ?? ledger.version,
        bundleId: id,
        shelterId: bundle.discrepancy.sourceShelterId,
      }))
    } else if (bundle.status === 'return-pending') {
      items.push(decorate({
        key: `pending-return:${id}`,
        kind: 'pending-return',
        whatChanged: `${id} (${bundle.quantity} ${itemShortLabel(bundle.item)}) awaiting physical return count`,
        holder: 'Assigned volunteer',
        responsibleRole: 'Coordinator',
        nextAction: 'Verify usable vs damaged count at yard',
        sinceAt: latestEventAt,
        ageMinutes: minutesBetween(latestEventAt, nowIso),
        revision: bundle.claimVersion ?? ledger.version,
        bundleId: id,
      }))
    }
  }

  for (const shelter of visibleShelters) {
    const ops = ledger.shelterOps?.[shelter.id]
    const cutoff = assessCutoffWindow(ledger, shelter.id, nowIso)
    const inspectedUsable = activeBundles(ledger).find(({ bundle }) => bundle.status === 'available' && bundle.verifiedReturn)
    for (const req of shelterItemRequests(ledger, shelter.id)) {
      const demand = demandFor(ledger, shelter.id, req.item)
      if (demand.needed <= 0 || demand.incoming > 0) continue
      if (cutoff && !ops?.temporarilyClosed && !isShelterWindowClosed(ops, nowIso) && inspectedUsable) {
        items.push(decorate({
          key: `reopen-window:${shelter.id}:${req.item}`,
          kind: 'reopen-window',
          whatChanged: `${shelter.name} reopened until ${ops?.acceptingUntil ?? ''} (${demand.needed} needed · ${inspectedUsable.bundle.quantity} inspected usable at yard)`,
          holder: 'Collection yard',
          responsibleRole: cutoff.feasible ? 'Volunteer' : 'Coordinator',
          nextAction: cutoff.feasible
            ? `${cutoff.explanation} · Confirm capacity & claim ${inspectedUsable.id}`
            : cutoff.explanation,
          sinceAt: ops?.lastConfirmedAt ?? latestEventAt,
          ageMinutes: minutesBetween(ops?.lastConfirmedAt ?? latestEventAt, nowIso),
          revision: ledger.version,
          bundleId: inspectedUsable.id,
          shelterId: shelter.id,
          cutoff,
        }))
        continue
      }
      if (req.urgency !== 'CRITICAL') continue
      if (ops?.temporarilyClosed || isShelterWindowClosed(ops, nowIso)) continue
      items.push(decorate({
        key: `unclaimed-critical:${shelter.id}:${req.item}`,
        kind: 'unclaimed-critical',
        whatChanged: `${shelter.name} has ${demand.needed} unclaimed CRITICAL ${itemShortLabel(req.item)}`,
        holder: 'Unassigned',
        responsibleRole: 'Coordinator',
        nextAction: 'Assign available matching bundle or split surplus',
        sinceAt: ops?.lastConfirmedAt ?? latestEventAt,
        ageMinutes: minutesBetween(ops?.lastConfirmedAt ?? latestEventAt, nowIso),
        revision: ledger.version,
        shelterId: shelter.id,
        cutoff,
      }))
    }
  }

  return items
}

function buildHandoffSummary(
  ledger: Ledger,
  reconciliation: ReconciliationSummary,
  exceptions: ExceptionItem[],
): string {
  const groupLines = reconciliation.groups.map(group =>
    `${group.rootId} (${itemShortLabel(group.item)}): avail ${group.states.available}, res ${group.states.reserved}, transit ${group.states.inTransit}, pending ${group.states.returnPending}, rcv ${group.states.delivered} · Next: ${group.nextAction}`)
  const needLines = reconciliation.shelterNeeds.map(need =>
    `${need.shelterName} [${need.urgency}${need.temporarilyClosed ? ' · CLOSED' : ''}]: need ${need.needed}/${need.requested}`)
  const exceptionLines = exceptions.map(ex => `- [${ex.status}] ${ex.whatChanged} -> ${ex.responsibleRole}`)
  return [
    `Raahat Shift Handoff · v${ledger.version}`,
    `Damaged: ${ledger.damagedTotal ?? 0} · Missing: ${ledger.missingTotal ?? 0} · Disputed: ${ledger.disputedTotal ?? 0}`,
    ...(groupLines.length ? ['Stock:', ...groupLines] : []),
    ...(needLines.length ? ['Shelters:', ...needLines] : []),
    ...(exceptionLines.length ? ['Open exceptions:', ...exceptionLines] : ['Open exceptions: None']),
  ].join('\n')
}

export function dispatchSnapshot(
  ledger: Ledger,
  caller: Identity | null,
  nowIso = new Date().toISOString(),
  options: { eventOffset?: number; eventLimit?: number } = {},
) {
  const authorized = isCallerAuthorizedForOrg(caller, ledger)
  const sheltersList = allShelters(ledger)
  const pointsList = allPoints(ledger)
  const visibleShelters = authorized && caller ? sheltersList.filter(shelter => canViewShelter(caller, shelter.id, ledger)) : []
  const selectableYardChildren = knownBundleIds(ledger).filter(id => {
    const entry = ledger.bundles[id]
    return entry && !entry.childIds && (
      id.endsWith('-BUFFER') || id.endsWith('-P1') || id.endsWith('-P2') || id.endsWith('-REM')
      || Boolean(entry.locationId && !pointsList.some(p => p.id === id))
    )
  })
  const dispatchBundles = [...pointsList.map(point => point.id), ...selectableYardChildren]
  const routes = authorized && caller ? visibleShelters.flatMap(({ id }) =>
    dispatchBundles.map(bundleKey => routeFor(ledger, caller, visibleShelters, bundleKey, id, nowIso))) : []
  const originalRoute = routes.find(route => route.bundleId === 'BR-001' && route.shelterId === 'A')
  const reconciliation = authorized ? computeReconciliation(ledger, caller, visibleShelters, pointsList, nowIso) : { groups: [], shelterNeeds: [] }
  const exceptions = authorized ? buildExceptions(ledger, caller, visibleShelters, nowIso) : []
  const handoffSummary = authorized && caller ? buildHandoffSummary(ledger, reconciliation, exceptions) : ''

  const itemTotals: Partial<Record<Item, { available: number; reserved: number; inTransit: number; returnPending: number; delivered: number; damaged: number; missing: number; disputed: number }>> = {}
  for (const { bundle } of activeBundles(ledger)) {
    if (!authorized) break
    const bucket = itemTotals[bundle.item] ?? { available: 0, reserved: 0, inTransit: 0, returnPending: 0, delivered: 0, damaged: ledger.damagedByItem?.[bundle.item] ?? 0, missing: ledger.missingByItem?.[bundle.item] ?? 0, disputed: ledger.disputedByItem?.[bundle.item] ?? 0 }
    if (bundle.status === 'available') bucket.available += bundle.quantity
    else if (bundle.status === 'reserved') bucket.reserved += bundle.quantity
    else if (bundle.status === 'in transit') bucket.inTransit += bundle.quantity
    else if (bundle.status === 'return-pending') bucket.returnPending += bundle.quantity
    else if (bundle.status === 'delivered') bucket.delivered += bundle.quantity
    itemTotals[bundle.item] = bucket
  }

  const pageSize = Math.max(1, Math.min(100, options.eventLimit ?? EVENT_PAGE_SIZE))
  const totalEvents = authorized ? ledger.events.length : 0
  const offset = Math.max(0, Math.min(totalEvents, options.eventOffset ?? 0))
  const paginatedEvents = authorized
    ? ledger.events.slice(offset, offset + pageSize).map(entry => ({
        bundleId: entry.bundleId ?? null,
        shelterId: entry.shelterId ?? null,
        ...entry.event,
      }))
    : []

  const ttlMinutes = configuredTtlMinutes()
  const stuckReturnsCount = authorized
    ? activeBundles(ledger).filter(({ bundle }) => bundle.status === 'return-pending'
        && minutesBetween(bundle.discrepancy?.reportedAt ?? ledger.events.at(-1)?.event.at, nowIso) >= ttlMinutes).length
    : 0
  const unacknowledgedOverdueCount = exceptions.filter(ex => ex.status === 'open' && ex.ageMinutes >= ttlMinutes).length

  const visiblePledges = authorized && caller
    ? Object.values(ledger.pledges ?? {})
        .filter(p => hasEffectiveRole(caller, 'Coordinator', ledger) || p.ownerSub === caller.sub)
        .map(p => ({
          pledgeId: p.pledgeId,
          shelterId: p.shelterId,
          pointId: p.pointId,
          item: p.item,
          promisedQuantity: p.promisedQuantity,
          acceptedQuantity: p.acceptedQuantity,
          unusedClosedQuantity: p.unusedClosedQuantity,
          closeReason: p.closeReason ?? null,
          lotId: p.lotId ?? null,
          status: p.status,
          createdAt: p.createdAt,
          expiresAt: p.expiresAt,
        }))
    : []

  const openAllocationByShelter: Record<string, number> = {}
  if (authorized) {
    for (const s of visibleShelters) {
      for (const req of shelterItemRequests(ledger, s.id)) {
        openAllocationByShelter[`${s.id}:${req.item}`] = openAllocationFor(ledger, s.id, req.item, nowIso)
      }
    }
  }

  return {
    version: ledger.version,
    orgId: ledger.orgId ?? DEFAULT_ORG_ID,
    shiftId: ledger.shiftId ?? DEFAULT_SHIFT_ID,
    shiftLabel: ledger.shiftLabel ?? 'Night Shift 1',
    shiftStatus: ledger.shiftStatus ?? 'open',
    pilotMode: ledger.pilotMode ?? 'all',
    carryForwardFromShiftId: ledger.carryForwardFromShiftId ?? null,
    physicalAudit: ledger.physicalAudit ?? null,
    authorized,
    damagedTotal: ledger.damagedTotal ?? 0,
    missingTotal: ledger.missingTotal ?? 0,
    disputedTotal: ledger.disputedTotal ?? 0,
    damagedByItem: ledger.damagedByItem ?? {},
    missingByItem: ledger.missingByItem ?? {},
    disputedByItem: ledger.disputedByItem ?? {},
    itemTotals,
    reservationTtlMinutes: ttlMinutes,
    state: originalRoute?.state ?? initialState,
    assignedToMe: originalRoute?.assignedToMe ?? false,
    canRegister: authorized && caller ? hasEffectiveRole(caller, 'Coordinator', ledger) : false,
    canVolunteer: authorized && caller ? hasEffectiveRole(caller, 'Volunteer', ledger) : false,
    points: authorized ? pointsList.map(({ id, name }) => ({ id, name })) : [],
    shelters: visibleShelters.map(({ id, name, distanceKm }) => {
      const ops = ledger.shelterOps?.[id]
      return {
        id,
        name,
        distanceKm,
        estMinutes: Math.max(4, Math.round(distanceKm * 4)),
        canManage: caller ? manages(caller, id, ledger) : false,
        temporarilyClosed: Boolean(ops?.temporarilyClosed),
        closureReason: ops?.closureReason ?? null,
        acceptingUntil: ops?.acceptingUntil ?? null,
        lastConfirmedAt: ops?.lastConfirmedAt ?? null,
        nextConfirmationDue: ops?.nextConfirmationDue ?? null,
      }
    }),
    members: authorized ? Object.values(ledger.members ?? {}) : [],
    pledges: visiblePledges,
    openAllocationByShelter,
    handover: authorized ? (ledger.handover ?? null) : null,
    linkedResolution: authorized ? (ledger.linkedResolution ?? ledger.handover?.resolutionSummary ?? null) : null,
    dockLeases: authorized ? Object.values(ledger.dockLeases ?? {}).filter(l => !isReservationExpired(l.expiresAt, nowIso)) : [],
    routes,
    reconciliation,
    exceptions,
    handoffSummary,
    eventPagination: {
      totalEvents,
      pageSize,
      offset,
      hasMore: offset + pageSize < totalEvents,
      nextOffset: offset + pageSize < totalEvents ? offset + pageSize : null,
    },
    paginatedEvents,
    monitoring: {
      stuckReturnsCount,
      openExceptionsCount: exceptions.length,
      unacknowledgedOverdueCount,
      compactReceiptsEnabled: true,
    },
  }
}

export type DispatchSnapshot = ReturnType<typeof dispatchSnapshot>

export interface PublicShelterNeedSummary {
  shelterId: ShelterId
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
}

export interface PublicDiscoverySnapshot {
  version: number
  points: Array<{ id: string; name: string }>
  shelterNeeds: PublicShelterNeedSummary[]
  availableByItem: Partial<Record<Item, number>>
}

/**
 * Builds a public-only discovery summary that excludes private volunteer IDs,
 * operational event logs, failed-handoff reasons, and internal claim metadata.
 */
export function publicDiscoverySnapshot(ledger: Ledger): PublicDiscoverySnapshot {
  const sheltersList = allShelters(ledger)
  const pointsList = allPoints(ledger)
  const leaves = activeBundles(ledger)

  const availableByItem: Partial<Record<Item, number>> = {}
  for (const { bundle } of leaves) {
    if (bundle.status === 'available') {
      availableByItem[bundle.item] = (availableByItem[bundle.item] ?? 0) + bundle.quantity
    }
  }

  const shelterNeeds: PublicShelterNeedSummary[] = sheltersList.flatMap(shelter => {
    const req = ledger.requests[shelter.id]
    if (!req) return []
    const demand = demandFor(ledger, shelter.id)
    let reserved = 0
    let inTransit = 0
    for (const { bundle } of leaves) {
      if (bundle.shelterId !== shelter.id || bundle.item !== req.item) continue
      if (bundle.status === 'reserved') reserved += bundle.quantity
      else if (bundle.status === 'in transit') inTransit += bundle.quantity
    }
    return [{
      shelterId: shelter.id,
      shelterName: shelter.name,
      distanceKm: shelter.distanceKm,
      item: req.item,
      itemLabel: itemLabel(req.item),
      urgency: req.urgency ?? 'NORMAL',
      requested: demand.requested,
      promised: 0,
      reserved,
      inTransit,
      received: demand.received,
      needed: demand.needed,
    }]
  })

  return {
    version: ledger.version,
    points: pointsList.map(({ id, name }) => ({ id, name })),
    shelterNeeds,
    availableByItem,
  }
}

type Rejection = { ok: false; code: string; message: string }
type Result = { ok: true; ledger: Ledger; code?: string; message?: string } | Rejection

function reject(code: string, message: string): Rejection {
  return { ok: false, code, message }
}

function reviseRequest(
  ledger: Ledger,
  shelterId: ShelterId,
  requestedTotal: number | null | undefined,
  at: string,
  urgency?: string | null,
  targetItem?: string | null,
): Result {
  const explicitItem = targetItem != null && isValidItem(targetItem) ? targetItem : undefined
  const request = findRequestFor(ledger, shelterId, explicitItem)
  if (requestedTotal == null || !Number.isSafeInteger(requestedTotal) || requestedTotal < 0) {
    return reject('INVALID_INPUT', 'Enter a nonnegative whole requested total.')
  }
  if (!request) return reject('INVALID_TRANSITION', 'Open the shelter request before revising it.')
  const pilotBlocked = enforcePilotBoundary(ledger, request.item)
  if (pilotBlocked) return pilotBlocked
  if (urgency != null && !isValidUrgency(urgency)) {
    return reject('INVALID_INPUT', 'Choose a valid request urgency level.')
  }
  if (requestedTotal < demandFor(ledger, shelterId, request.item).received) {
    return reject('INVALID_INPUT', 'The requested total cannot be below confirmed receipts.')
  }
  const nextUrgency: Urgency | undefined = urgency != null ? urgency : request.urgency
  if (requestedTotal === request.requested && (urgency == null || urgency === (request.urgency ?? 'NORMAL'))) {
    return reject('INVALID_TRANSITION', 'The requested total is already set to this quantity.')
  }

  const label = requestedTotal !== request.requested
    ? `Request revised from ${request.requested} to ${requestedTotal}${nextUrgency ? ` (${urgencyTag(nextUrgency)})` : ''}`
    : `Urgency updated to ${urgencyTag(nextUrgency ?? 'NORMAL')}`
  const shelterOpsMap = {
    ...(ledger.shelterOps ?? {}),
    [shelterId]: {
      ...(ledger.shelterOps?.[shelterId] ?? {}),
      lastConfirmedAt: at,
      nextConfirmationDue: computeClaimExpiry(at, 120) ?? null,
    },
  }
  const requestId = request.requestId ?? `REQ#${ledger.shiftId ?? DEFAULT_SHIFT_ID}#${shelterId}#${request.item}`
  const updatedRecord: ShelterRequestRecord = {
    requestId,
    item: request.item,
    requested: requestedTotal,
    ...(nextUrgency ? { urgency: nextUrgency } : {}),
  }
  const primaryMatch = !ledger.requests[shelterId] || ledger.requests[shelterId]!.item === request.item
  const nextItemRequests = {
    ...(ledger.itemRequests ?? {}),
    [shelterId]: {
      ...(ledger.itemRequests?.[shelterId] ?? {}),
      [request.item]: updatedRecord,
    },
  }
  const next: Ledger = {
    version: ledger.version + 1,
    bundles: { ...ledger.bundles },
    requests: primaryMatch ? {
      ...ledger.requests,
      [shelterId]: {
        item: request.item,
        requested: requestedTotal,
        ...(nextUrgency ? { urgency: nextUrgency } : {}),
      },
    } : ledger.requests,
    ...ledgerMeta(ledger),
    itemRequests: nextItemRequests,
    shelterOps: shelterOpsMap,
    events: [...ledger.events, {
      shelterId,
      event: { actor: 'Shelter manager', label, at },
    }],
  }
  const retained = retainedQuantities(next, shelterId, request.item)
  for (const { id, bundle } of activeBundles(next)) {
    if (bundle.shelterId === shelterId && bundle.item === request.item && bundle.status === 'reserved' && retained[id] === 0) {
      next.bundles[id] = {
        item: bundle.item,
        quantity: bundle.quantity,
        status: 'available',
        owner: null,
        shelterId: null,
        ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
        ...(bundle.rootLotId ? { rootLotId: bundle.rootLotId } : {}),
        ...(bundle.locationId ? { locationId: bundle.locationId } : {}),
        ...(bundle.heldAtShelterId ? { heldAtShelterId: bundle.heldAtShelterId } : {}),
      }
      next.events.push({
        bundleId: id, shelterId,
        event: { actor: 'Shelter manager', label: 'Reservation released after the shelter request changed', at },
      })
    } else if (bundle.shelterId === shelterId && bundle.item === request.item && bundle.status === 'in transit' && bundle.relayStatus
      && retained[id] !== undefined && bundle.quantity - retained[id] <= 0) {
      const { relayStatus: _cleared, ...rest } = bundle
      next.bundles[id] = rest
    }
  }
  return { ok: true, ledger: next }
}

export interface SplitPlan {
  version: number
  bundleId: BundleId
  sourceShelterId: ShelterId
  sourceQuantity: number
  destinationShelterId: ShelterId
  destinationQuantity: number
}

export function proposeSplit(
  ledger: Ledger,
  caller: Identity,
  target: Target,
  nowIso = new Date().toISOString(),
): { ok: true; plan: SplitPlan } | Rejection {
  const { bundleId, shelterId } = target
  if (!canCommand(caller, 'acceptSplit', shelterId, ledger)) return reject('FORBIDDEN', 'Only the assigned volunteer can plan a split.')
  const root = allPoints(ledger).find(point => point.id === bundleId)
  const bundle = ledger.bundles[bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== shelterId || bundle.status !== 'in transit') {
    return reject('INVALID_TRANSITION', 'Select an unsplit bundle in transit to this shelter.')
  }
  if (bundle.owner !== caller.sub) return reject('FORBIDDEN', 'Only the assigned volunteer can plan a split.')

  const sourceQuantity = retainedQuantities(ledger, shelterId)[bundleId] ?? 0
  const destinationQuantity = bundle.quantity - sourceQuantity
  if (sourceQuantity < 0 || destinationQuantity <= 0) {
    return reject('INVALID_TRANSITION', 'A split or reroute requires a positive surplus at the current shelter.')
  }
  const destination = findBestSplitDestination(ledger, shelterId, bundle.item, destinationQuantity, bundle.priorityShelterId, nowIso, bundleId)
  if (!destination) return reject('NO_MATCH', 'No other open shelter can accept the full surplus. Keep the bundle in your custody and contact the coordinator.')

  return {
    ok: true,
    plan: {
      version: ledger.version,
      bundleId: root.id,
      sourceShelterId: shelterId,
      sourceQuantity,
      destinationShelterId: destination.id,
      destinationQuantity,
    },
  }
}

function acceptSplit(ledger: Ledger, caller: Identity, target: Target, destinationShelterId: ShelterId, at: string): Result {
  const result = proposeSplit(ledger, caller, target, at)
  if (!result.ok) return result
  const plan = result.plan
  if (plan.destinationShelterId !== destinationShelterId) {
    return reject('INVALID_INPUT', 'Destination availability changed. Review the updated split preview.')
  }
  const offer = ledger.detourOffers?.[plan.bundleId]
  if (offer?.shelterId === destinationShelterId && offer.status === 'declined') {
    return reject('CONFLICT', 'Destination shelter declined this detour.')
  }
  const isFullReroute = plan.sourceQuantity === 0
  const neededEvents = isFullReroute ? 1 : 2

  const parent = ledger.bundles[plan.bundleId]!
  const sourceId = splitBundleId(plan.bundleId, plan.sourceShelterId)
  const destinationId = splitBundleId(plan.bundleId, plan.destinationShelterId)
  const child = (quantity: number, shelterId: ShelterId, claimVersion?: number): Bundle => ({
    item: parent.item,
    quantity,
    shelterId,
    owner: parent.owner,
    status: 'in transit',
    parentId: plan.bundleId,
    rootLotId: parent.rootLotId ?? parent.lotId ?? plan.bundleId,
    handoffCode: formatHandoffCode(shelterId === plan.sourceShelterId ? sourceId : destinationId, claimVersion ?? ledger.version + 1),
    ...(parent.locationId ? { locationId: parent.locationId } : {}),
    ...(claimVersion !== undefined ? { claimVersion } : {}),
    ...(parent.inTransitSince ? { inTransitSince: parent.inTransitSince } : {}),
    ...(parent.escalatedAt ? { escalatedAt: parent.escalatedAt } : {}),
  })
  if (isFullReroute) {
    return {
      ok: true,
      ledger: {
        version: ledger.version + 1,
        bundles: {
          ...ledger.bundles,
          [plan.bundleId]: { ...parent, childIds: [destinationId] },
          [destinationId]: child(plan.destinationQuantity, plan.destinationShelterId, ledger.version + 1),
        },
        requests: ledger.requests,
        ...ledgerMeta(ledger),
        events: [...ledger.events, {
          bundleId: destinationId,
          shelterId: plan.destinationShelterId,
          event: { actor: 'Volunteer', label: `Full reroute accepted: ${plan.destinationQuantity} units redirected`, at },
        }],
      },
    }
  }
  const splitEvents = ([
    [sourceId, plan.sourceShelterId, plan.sourceQuantity],
    [destinationId, plan.destinationShelterId, plan.destinationQuantity],
  ] as const).map(([bundleId, shelterId, quantity]) => ({
    bundleId, shelterId,
    event: { actor: 'Volunteer' as const, label: `Split accepted: ${quantity} units allocated`, at },
  }))
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [plan.bundleId]: { ...parent, childIds: [sourceId, destinationId] },
        [sourceId]: child(plan.sourceQuantity, plan.sourceShelterId, parent.claimVersion),
        [destinationId]: child(plan.destinationQuantity, plan.destinationShelterId, ledger.version + 1),
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, ...splitEvents],
    },
  }
}

function requestRelay(ledger: Ledger, caller: Identity, target: Target, at: string): Result {
  const root = allPoints(ledger).find(point => point.id === target.bundleId)
  const bundle = ledger.bundles[target.bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== target.shelterId || bundle.status !== 'in transit') {
    return reject('INVALID_TRANSITION', 'Select an unsplit bundle in transit to this shelter.')
  }
  if (bundle.owner !== caller.sub) return reject('FORBIDDEN', 'Only the assigned volunteer can request a relay.')
  if (bundle.relayStatus === 'requested') {
    return reject('INVALID_TRANSITION', 'Relay storage is already awaiting review at this shelter.')
  }
  const sourceQuantity = retainedQuantities(ledger, target.shelterId)[root.id] ?? 0
  const surplus = bundle.quantity - sourceQuantity
  if (sourceQuantity <= 0 || surplus <= 0) {
    return reject('INVALID_TRANSITION', 'A relay requires retained shelter demand and surplus stock in transit.')
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [root.id]: { ...bundle, relayStatus: 'requested' },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: root.id,
        shelterId: target.shelterId,
        event: { actor: 'Volunteer', label: `Relay requested: ${sourceQuantity} for shelter + ${surplus} temporary storage`, at },
      }],
    },
  }
}

function confirmRelay(ledger: Ledger, target: Target, at: string): Result {
  const root = allPoints(ledger).find(point => point.id === target.bundleId)
  const bundle = ledger.bundles[target.bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== target.shelterId
    || bundle.status !== 'in transit' || bundle.relayStatus !== 'requested') {
    return reject('INVALID_TRANSITION', 'No relay storage request is waiting at this shelter.')
  }
  const sourceQuantity = retainedQuantities(ledger, target.shelterId)[root.id] ?? 0
  const surplus = bundle.quantity - sourceQuantity
  if (sourceQuantity <= 0 || surplus <= 0) {
    return reject('INVALID_TRANSITION', 'Relay quantities changed. Review demand before confirming storage.')
  }

  const sourceId = splitBundleId(root.id, target.shelterId)
  const relayId = relayBundleId(root.id)
  const shelterName = allShelters(ledger).find(item => item.id === target.shelterId)?.name ?? target.shelterId
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [root.id]: { ...bundle, childIds: [sourceId, relayId], relayStatus: 'stored' },
        [sourceId]: {
          item: bundle.item,
          quantity: sourceQuantity,
          shelterId: target.shelterId,
          owner: null,
          status: 'delivered',
          parentId: root.id,
        },
        [relayId]: {
          item: bundle.item,
          quantity: surplus,
          shelterId: null,
          owner: null,
          status: 'available',
          parentId: root.id,
          heldAtShelterId: target.shelterId,
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [
        ...ledger.events,
        {
          bundleId: sourceId,
          shelterId: target.shelterId,
          event: { actor: 'Shelter manager', label: `Relay confirmed: ${sourceQuantity} received at shelter`, at },
        },
        {
          bundleId: relayId,
          event: { actor: 'Shelter manager', label: `Transferable relay stock: ${surplus} held at ${shelterName}`, at },
        },
      ],
    },
  }
}

function refuseRelay(ledger: Ledger, target: Target, at: string): Result {
  const root = allPoints(ledger).find(point => point.id === target.bundleId)
  const bundle = ledger.bundles[target.bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== target.shelterId
    || bundle.status !== 'in transit' || bundle.relayStatus !== 'requested') {
    return reject('INVALID_TRANSITION', 'No relay storage request is waiting at this shelter.')
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [root.id]: { ...bundle, relayStatus: 'refused' },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: root.id,
        shelterId: target.shelterId,
        event: { actor: 'Shelter manager', label: 'Temporary storage declined; surplus kept in volunteer custody', at },
      }],
    },
  }
}

function reportFailedHandoff(
  ledger: Ledger, caller: Identity, target: Target, returnReason: string | null | undefined, at: string,
): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'in transit' || bundle.shelterId !== target.shelterId) {
    return reject('INVALID_TRANSITION', 'Report a failed handoff only for an active bundle in transit.')
  }
  if (bundle.owner !== caller.sub) return reject('FORBIDDEN', 'Only the assigned volunteer can report a failed handoff.')
  const reason = (returnReason ?? '').trim()
  if (!reason || reason.length > 120) {
    return reject('INVALID_INPUT', 'Enter a short reason for the failed handoff.')
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: {
          ...bundle,
          status: 'return-pending',
          returnReason: reason,
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: target.bundleId,
        shelterId: target.shelterId,
        event: { actor: 'Volunteer', label: `Failed handoff reported: ${reason} (${bundle.quantity} return-pending)`, at },
      }],
    },
  }
}

function verifyReturn(
  ledger: Ledger, target: Target, returnedQuantity: number | null | undefined, at: string,
): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'return-pending') {
    return reject('INVALID_TRANSITION', 'Only return-pending stock can be verified at the yard.')
  }
  if (bundle.discrepancy?.kind === 'missing') {
    return reject('INVALID_TRANSITION', 'Missing units cannot be returned directly to available stock; resolve with physical evidence.')
  }
  if (returnedQuantity == null || !Number.isSafeInteger(returnedQuantity) || returnedQuantity < 0 || returnedQuantity > bundle.quantity) {
    return reject('INVALID_INPUT', `Enter returned usable units between 0 and ${bundle.quantity}.`)
  }

  const damagedDelta = bundle.quantity - returnedQuantity
  const nextBundle: Bundle = returnedQuantity > 0
    ? {
        item: bundle.item,
        quantity: returnedQuantity,
        status: 'available',
        owner: null,
        shelterId: null,
        verifiedReturn: true,
        ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
        ...(bundle.rootLotId ? { rootLotId: bundle.rootLotId } : {}),
        ...(bundle.locationId ? { locationId: bundle.locationId } : {}),
        ...(bundle.bufferPool ? { bufferPool: true } : {}),
      }
    : {
        item: bundle.item,
        quantity: 0,
        status: 'damaged',
        owner: null,
        shelterId: null,
        ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
      }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: nextBundle,
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      damagedTotal: (ledger.damagedTotal ?? 0) + damagedDelta,
      ...(damagedDelta > 0 ? {
        damagedByItem: {
          ...(ledger.damagedByItem ?? {}),
          [bundle.item]: ((ledger.damagedByItem?.[bundle.item] ?? 0) + damagedDelta),
        },
      } : {}),
      events: [...ledger.events, {
        bundleId: target.bundleId,
        ...(bundle.shelterId ? { shelterId: bundle.shelterId } : {}),
        event: {
          actor: 'Coordinator',
          label: damagedDelta > 0
            ? `Return verified: ${returnedQuantity} usable returned, ${damagedDelta} damaged`
            : `Return verified: all ${returnedQuantity} returned to available stock`,
          at,
        },
      }],
    },
  }
}

function addPoint(ledger: Ledger, hubName: string | null | undefined, at: string): Result {
  const name = (hubName ?? '').trim()
  if (name.length < 2 || name.length > 60) {
    return reject('INVALID_INPUT', 'Enter a collection hub name between 2 and 60 characters.')
  }
  const existing = allPoints(ledger)
  if (existing.length >= 8) {
    return reject('DEMO_LIMIT', 'Maximum of 8 collection points supported in this run.')
  }
  const nextNum = existing.length + 1
  const nextId = `BR-${String(nextNum).padStart(3, '0')}`
  const extraPoints = [...(ledger.extraPoints ?? []), { id: nextId, name }]
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      extraPoints,
      events: [...ledger.events, {
        bundleId: nextId,
        event: { actor: 'Coordinator', label: `Collection hub added: ${name} (${nextId})`, at },
      }],
    },
  }
}

function addShelter(
  ledger: Ledger,
  hubName: string | null | undefined,
  distanceKm: number | null | undefined,
  managerGroup: string | null | undefined,
  at: string,
): Result {
  const name = (hubName ?? '').trim()
  if (name.length < 2 || name.length > 60) {
    return reject('INVALID_INPUT', 'Enter a shelter name between 2 and 60 characters.')
  }
  const dist = distanceKm ?? 1.8
  if (typeof dist !== 'number' || !Number.isFinite(dist) || dist < 0.1 || dist > 100) {
    return reject('INVALID_INPUT', 'Enter a valid shelter distance between 0.1 and 100 km.')
  }
  const group = managerGroup ?? 'ShelterManager'
  if (group !== 'ShelterManager' && group !== 'ShelterManagerB') {
    return reject('INVALID_INPUT', 'Choose a valid manager authorization group.')
  }
  const existing = allShelters(ledger)
  if (existing.length >= 8) {
    return reject('DEMO_LIMIT', 'Maximum of 8 shelters supported in this run.')
  }
  const nextId = String.fromCharCode(65 + existing.length)
  const roundedDist = Math.round(dist * 10) / 10
  const extraShelters: ShelterNode[] = [
    ...(ledger.extraShelters ?? []),
    { id: nextId, name, group, distanceKm: roundedDist, dynamic: true },
  ]
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      extraShelters,
      events: [...ledger.events, {
        shelterId: nextId,
        event: { actor: 'Coordinator', label: `Shelter authorized: ${name} (${nextId}, ${roundedDist} km)`, at },
      }],
    },
  }
}

function overridePriority(ledger: Ledger, target: Target, at: string, reason?: string | null): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'available') {
    return reject('INVALID_TRANSITION', 'Priority override only applies to an available bundle.')
  }
  const exclusion = shelterExclusionReason(ledger, target.shelterId, bundle.item, bundle.quantity, at, bundle)
  if (exclusion) {
    return reject('INVALID_TRANSITION', 'Override requires an open, eligible shelter request that fits the full bundle.')
  }
  const trimmedReason = reason?.trim() || undefined
  const shelterName = allShelters(ledger).find(item => item.id === target.shelterId)?.name ?? target.shelterId
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: {
          ...bundle,
          priorityShelterId: target.shelterId,
          ...(trimmedReason ? { priorityReason: trimmedReason } : {}),
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: target.bundleId,
        shelterId: target.shelterId,
        event: {
          actor: 'Coordinator',
          label: `Priority override: ${shelterName} pinned as #1 match${trimmedReason ? ` (${trimmedReason})` : ''}`,
          at,
        },
      }],
    },
  }
}

function routeToBuffer(ledger: Ledger, target: Target, at: string): Result {
  const root = allPoints(ledger).find(point => point.id === target.bundleId)
  const bundle = ledger.bundles[target.bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== target.shelterId || bundle.status !== 'in transit') {
    return reject('INVALID_TRANSITION', 'Select an unsplit in-transit bundle with orphan surplus.')
  }
  const sourceQuantity = retainedQuantities(ledger, target.shelterId)[root.id] ?? 0
  const surplus = bundle.quantity - sourceQuantity
  if (sourceQuantity < 0 || surplus <= 0) {
    return reject('INVALID_TRANSITION', 'This run does not have unallocated surplus in transit.')
  }
  if (findBestSplitDestination(ledger, target.shelterId, bundle.item, surplus, bundle.priorityShelterId)) {
    return reject('INVALID_TRANSITION', 'A compatible shelter can absorb this surplus via direct split, reroute, or relay.')
  }
  const needsEvents = sourceQuantity > 0 ? 2 : 1

  const sourceId = splitBundleId(root.id, target.shelterId)
  const bufferId = bufferBundleId(root.id)
  const returnReason = `Supervised return to ${root.name} (${root.id})`
  const pendingBufferBundle: Bundle = {
    item: bundle.item,
    quantity: surplus,
    shelterId: null,
    owner: bundle.owner,
    status: 'return-pending',
    parentId: root.id,
    returnReason,
    bufferPool: true,
  }

  if (sourceQuantity === 0) {
    return {
      ok: true,
      ledger: {
        version: ledger.version + 1,
        bundles: {
          ...ledger.bundles,
          [root.id]: { ...bundle, childIds: [bufferId] },
          [bufferId]: pendingBufferBundle,
        },
        requests: ledger.requests,
        ...ledgerMeta(ledger),
        events: [
          ...ledger.events,
          {
            bundleId: bufferId,
            event: {
              actor: 'Coordinator',
              label: `Supervised return assigned: ${surplus} ${itemShortLabel(bundle.item)} kept in driver custody (return-pending) for ${root.name}`,
              at,
            },
          },
        ],
      },
    }
  }

  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [root.id]: { ...bundle, childIds: [sourceId, bufferId] },
        [sourceId]: {
          item: bundle.item,
          quantity: sourceQuantity,
          shelterId: target.shelterId,
          owner: bundle.owner,
          status: 'in transit',
          parentId: root.id,
          ...(bundle.claimVersion !== undefined ? { claimVersion: bundle.claimVersion } : {}),
        },
        [bufferId]: pendingBufferBundle,
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [
        ...ledger.events,
        {
          bundleId: sourceId,
          shelterId: target.shelterId,
          event: { actor: 'Coordinator', label: `Orphan surplus routed: kept ${sourceQuantity} in transit to shelter`, at },
        },
        {
          bundleId: bufferId,
          event: {
            actor: 'Coordinator',
            label: `Supervised return assigned: ${surplus} ${itemShortLabel(bundle.item)} kept in driver custody (return-pending) for ${root.name}`,
            at,
          },
        },
      ],
    },
  }
}

function repackBundle(ledger: Ledger, target: Target, splitQuantity: number | null | undefined, at: string): Result {
  const bundle = ledger.bundles[target.bundleId]
  const isRootPoint = allPoints(ledger).some(point => point.id === target.bundleId)
  if (!isRootPoint || !bundle || bundle.childIds || bundle.status !== 'available' || bundle.heldAtShelterId) {
    return reject('INVALID_TRANSITION', 'Only an available yard bundle can be split before pickup.')
  }
  if (splitQuantity == null || !Number.isSafeInteger(splitQuantity) || splitQuantity <= 0 || splitQuantity >= bundle.quantity) {
    return reject('INVALID_INPUT', `Enter a split quantity between 1 and ${bundle.quantity - 1}.`)
  }

  const remainder = bundle.quantity - splitQuantity
  const firstId = repackBundleId(target.bundleId, 1)
  const secondId = repackBundleId(target.bundleId, 2)
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: { ...bundle, childIds: [firstId, secondId] },
        [firstId]: {
          item: bundle.item,
          quantity: splitQuantity,
          status: 'available',
          owner: null,
          shelterId: null,
          parentId: target.bundleId,
        },
        [secondId]: {
          item: bundle.item,
          quantity: remainder,
          status: 'available',
          owner: null,
          shelterId: null,
          parentId: target.bundleId,
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [
        ...ledger.events,
        {
          bundleId: firstId,
          event: { actor: 'Coordinator', label: `Yard repack: packed ${splitQuantity} ${itemShortLabel(bundle.item)} (${firstId})`, at },
        },
        {
          bundleId: secondId,
          event: { actor: 'Coordinator', label: `Yard repack: packed ${remainder} ${itemShortLabel(bundle.item)} (${secondId})`, at },
        },
      ],
    },
  }
}

function expireReservation(ledger: Ledger, target: Target, at: string, claimId?: string | null): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds) {
    return reject('INVALID_TRANSITION', 'Select an active reserved bundle to expire.')
  }
  if (bundle.status === 'in transit') {
    return reject('INVALID_TRANSITION', 'Picked-up stock in transit stays in volunteer custody and never auto-expires.')
  }
  if (bundle.status !== 'reserved') {
    return reject('INVALID_TRANSITION', 'Only an uncollected reservation can expire.')
  }
  if (claimId != null && bundle.claimId && claimId !== bundle.claimId) {
    return reject('CONFLICT', 'Reservation changed before expiry ran. Review the latest state.')
  }
  const ttlMinutes = configuredTtlMinutes()
  if (!isReservationExpired(bundle.claimExpiresAt, at)) {
    return reject('INVALID_TRANSITION', `Reservation is still inside its ${ttlMinutes}-minute hold window.`)
  }

  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: {
          item: bundle.item,
          quantity: bundle.quantity,
          status: 'available',
          owner: null,
          shelterId: null,
          ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
          ...(bundle.heldAtShelterId ? { heldAtShelterId: bundle.heldAtShelterId } : {}),
          ...(bundle.priorityShelterId ? { priorityShelterId: bundle.priorityShelterId } : {}),
          ...(bundle.bufferPool ? { bufferPool: true } : {}),
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: target.bundleId,
        ...(bundle.shelterId ? { shelterId: bundle.shelterId } : {}),
        event: {
          actor: 'Coordinator',
          label: `Reservation expired after ${ttlMinutes}m hold without pickup; bundle returned to available stock`,
          at,
        },
      }],
    },
  }
}

function escalateLateTransit(ledger: Ledger, target: Target, at: string): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'in transit') {
    return reject('INVALID_TRANSITION', 'Only collected stock in transit can be escalated to a coordinator.')
  }
  const ttlMinutes = configuredTtlMinutes()
  if (!isLateInTransit(bundle.inTransitSince, at, ttlMinutes)) {
    return reject('INVALID_TRANSITION', `Trip is still within the ${ttlMinutes}-minute transit window.`)
  }
  if (bundle.escalatedAt) {
    return reject('INVALID_TRANSITION', 'This late trip is already escalated for human follow-up.')
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: {
          ...bundle,
          escalatedAt: at,
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: target.bundleId,
        ...(bundle.shelterId ? { shelterId: bundle.shelterId } : {}),
        event: {
          actor: 'Coordinator',
          label: `Late trip escalated for human follow-up after ${ttlMinutes}m in transit; stock remains in volunteer custody`,
          at,
        },
      }],
    },
  }
}

export interface CommandArgs {
  requestedTotal?: number | null
  destinationShelterId?: ShelterId
  returnReason?: string | null
  returnedQuantity?: number | null
  item?: string | null
  quantity?: number | null
  urgency?: string | null
  hubName?: string | null
  distanceKm?: number | null
  managerGroup?: string | null
  splitQuantity?: number | null
  claimId?: string | null
  acceptingUntil?: string | null
  temporarilyClosed?: boolean | null
  reason?: string | null
  acceptedQuantity?: number | null
  discrepancyStatus?: string | null
  exceptionKey?: string | null
  pickupHours?: string | null
  landmark?: string | null
  gateNotes?: string | null
  lotId?: string | null
  memberId?: string | null
  displayName?: string | null
  memberRole?: 'Coordinator' | 'Volunteer' | 'ShelterManager' | null
  assignedHubIds?: string[] | null
  assignedShelterIds?: string[] | null
  shiftId?: string | null
  shiftLabel?: string | null
  physicalCount?: number | null
  pilotMode?: string | null
  entrancePin?: string | null
  handoffCode?: string | null
  dockSlotId?: string | null
  pledgeId?: string | null
}

function updateShelterStatus(ledger: Ledger, shelterId: ShelterId, extra: CommandArgs | undefined, at: string, caller?: Identity): Result {
  const prev = ledger.shelterOps?.[shelterId] ?? {}
  if (extra?.acceptingUntil && Number.isNaN(Date.parse(extra.acceptingUntil))) {
    return reject('INVALID_INPUT', 'Enter a valid accepting-until time.')
  }
  const temporarilyClosed = extra?.temporarilyClosed ?? prev.temporarilyClosed ?? false
  const closureReason = extra?.reason?.trim() ?? prev.closureReason ?? null
  const shelterNode = allShelters(ledger).find(s => s.id === shelterId)
  const confirmedBy = caller && hasEffectiveRole(caller, 'Coordinator', ledger)
    ? `Coordinator (${caller.sub})`
    : `Shelter ${shelterId} manager`
  const windowSource = shelterNode && shelterNode.distanceKm > 0
    ? `Manual yard distance estimate (${shelterNode.distanceKm} km)`
    : 'Unknown travel estimate'
  const nextOps: ShelterOps = {
    ...prev,
    ...(extra?.acceptingUntil !== undefined ? { acceptingUntil: extra.acceptingUntil } : {}),
    temporarilyClosed,
    closureReason: temporarilyClosed ? closureReason : null,
    ...(extra?.landmark !== undefined ? { landmark: extra.landmark?.trim() || null } : {}),
    ...(extra?.gateNotes !== undefined ? { gateNotes: extra.gateNotes?.trim() || null } : {}),
    ...(extra?.entrancePin !== undefined ? { entrancePin: extra.entrancePin?.trim() || null } : {}),
    confirmedBy,
    windowSource,
    lastConfirmedAt: at,
    nextConfirmationDue: computeClaimExpiry(at, 120) ?? null,
  }
  const shelterName = shelterNode?.name ?? shelterId
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      shelterOps: { ...(ledger.shelterOps ?? {}), [shelterId]: nextOps },
      events: [...ledger.events, {
        shelterId,
        event: {
          actor: 'Shelter manager',
          label: temporarilyClosed
            ? `${shelterName} temporarily closed${closureReason ? `: ${closureReason}` : ''}`
            : `${shelterName} status confirmed open`,
          at,
        },
      }],
    },
  }
}

function updatePointInstructions(ledger: Ledger, bundleId: BundleId, extra: CommandArgs | undefined, at: string): Result {
  const prev = ledger.pointOps?.[bundleId] ?? {}
  const nextOps: PointOps = {
    pickupHours: extra?.pickupHours?.trim() || prev.pickupHours || '18:00–02:00 IST',
    landmark: extra?.landmark?.trim() || prev.landmark || null,
    gateNotes: extra?.gateNotes?.trim() || prev.gateNotes || null,
    entrancePin: extra?.entrancePin !== undefined ? (extra.entrancePin?.trim() || null) : (prev.entrancePin ?? null),
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      pointOps: { ...(ledger.pointOps ?? {}), [bundleId]: nextOps },
      events: [...ledger.events, {
        bundleId,
        event: { actor: 'Coordinator', label: `Pickup hours & gate instructions updated for ${bundleId}`, at },
      }],
    },
  }
}

function requestDetourConfirm(ledger: Ledger, caller: Identity, target: Target, at: string): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'in transit' || bundle.owner !== caller.sub) {
    return reject('INVALID_TRANSITION', 'Select an active bundle in transit in your custody.')
  }
  if (!bundle.shelterId) return reject('INVALID_TRANSITION', 'No active delivery route found.')
  const retained = retainedQuantities(ledger, bundle.shelterId)[target.bundleId] ?? 0
  const surplus = bundle.quantity - retained
  if (surplus <= 0 || target.shelterId === bundle.shelterId) {
    return reject('INVALID_TRANSITION', 'Choose a different shelter when asking to confirm a detour.')
  }
  if (shelterExclusionReason(ledger, target.shelterId, bundle.item, surplus, at) !== null) {
    return reject('INVALID_TRANSITION', 'Target shelter is closed or cannot absorb the surplus quantity.')
  }
  const shelterName = allShelters(ledger).find(s => s.id === target.shelterId)?.name ?? target.shelterId
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      detourOffers: {
        ...(ledger.detourOffers ?? {}),
        [target.bundleId]: { shelterId: target.shelterId, quantity: surplus, status: 'requested', requestedAt: at },
      },
      events: [...ledger.events, {
        bundleId: target.bundleId,
        shelterId: target.shelterId,
        event: { actor: 'Volunteer', label: `Asked ${shelterName} to confirm capacity for ${surplus} ${itemShortLabel(bundle.item)} detour`, at },
      }],
    },
  }
}

function decideDetour(ledger: Ledger, target: Target, accept: boolean, reason: string | null | undefined, at: string): Result {
  const offer = ledger.detourOffers?.[target.bundleId]
  if (!offer || offer.shelterId !== target.shelterId || offer.status !== 'requested') {
    return reject('INVALID_TRANSITION', 'No detour confirmation is waiting for this shelter.')
  }
  const shelterName = allShelters(ledger).find(s => s.id === target.shelterId)?.name ?? target.shelterId
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      detourOffers: {
        ...(ledger.detourOffers ?? {}),
        [target.bundleId]: {
          ...offer,
          status: accept ? 'accepted' : 'declined',
          decidedAt: at,
          ...(reason?.trim() ? { reason: reason.trim() } : {}),
        },
      },
      shelterOps: {
        ...(ledger.shelterOps ?? {}),
        [target.shelterId]: { ...(ledger.shelterOps?.[target.shelterId] ?? {}), lastConfirmedAt: at },
      },
      events: [...ledger.events, {
        bundleId: target.bundleId,
        shelterId: target.shelterId,
        event: {
          actor: 'Shelter manager',
          label: accept
            ? `${shelterName} confirmed detour acceptance for ${offer.quantity} units`
            : `${shelterName} declined detour${reason?.trim() ? `: ${reason.trim()}` : ''}`,
          at,
        },
      }],
    },
  }
}

function partialReceive(
  ledger: Ledger,
  caller: Identity,
  bundleId: BundleId,
  shelterId: ShelterId,
  acceptedQuantity: number,
  reason: string | null | undefined,
  at: string,
): Result {
  const bundle = ledger.bundles[bundleId]!
  if (!Number.isSafeInteger(acceptedQuantity) || acceptedQuantity < 1 || acceptedQuantity >= bundle.quantity) {
    return reject('INVALID_INPUT', `Enter partial accepted units between 1 and ${bundle.quantity - 1}.`)
  }
  const remaining = bundle.quantity - acceptedQuantity
  const rcvId = `${bundleId}-RCV`
  const remId = `${bundleId}-REM`
  const rootParentId = bundle.parentId ?? bundleId
  const note = reason?.trim() || undefined
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [bundleId]: { ...bundle, childIds: [rcvId, remId] },
        [rcvId]: {
          item: bundle.item,
          quantity: acceptedQuantity,
          status: 'delivered',
          shelterId,
          owner: null,
          parentId: rootParentId,
        },
        [remId]: {
          item: bundle.item,
          quantity: remaining,
          status: 'return-pending',
          shelterId: null,
          owner: bundle.owner,
          parentId: rootParentId,
          returnReason: note ?? `Partial receipt (${acceptedQuantity}/${bundle.quantity}); ${remaining} still with driver`,
          discrepancy: {
            kind: 'in-hand',
            sourceShelterId: shelterId,
            acceptedQuantity,
            unresolvedQuantity: remaining,
            reportedBy: caller.sub,
            reportedAt: at,
            driverAcknowledged: false,
            ...(note ? { note } : {}),
          },
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      shelterOps: {
        ...(ledger.shelterOps ?? {}),
        [shelterId]: {
          ...(ledger.shelterOps?.[shelterId] ?? {}),
          lastConfirmedAt: at,
          nextConfirmationDue: computeClaimExpiry(at, 120) ?? null,
        },
      },
      events: [...ledger.events, {
        bundleId: rcvId,
        shelterId,
        event: {
          actor: 'Shelter manager',
          label: `Partial receipt: ${acceptedQuantity} received; ${remaining} remain in volunteer custody`,
          at,
        },
      }],
    },
  }
}

function acknowledgePartialRemaining(
  ledger: Ledger,
  caller: Identity,
  bundleId: BundleId,
  discrepancyStatus: string | null | undefined,
  reason: string | null | undefined,
  at: string,
): Result {
  const bundle = ledger.bundles[bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'return-pending' || !bundle.discrepancy) {
    return reject('INVALID_TRANSITION', 'No partial-receipt remainder found on this bundle.')
  }
  if (bundle.owner !== caller.sub) {
    return reject('FORBIDDEN', 'Only the assigned volunteer holding these units can acknowledge them.')
  }
  const isDisputed = discrepancyStatus === 'disputed'
  const note = reason?.trim() || undefined
  const nextKind = isDisputed ? 'disputed' : 'in-hand'
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [bundleId]: {
          ...bundle,
          discrepancy: {
            ...bundle.discrepancy,
            kind: nextKind,
            driverAcknowledged: true,
            ...(note ? { note } : {}),
          },
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      disputedTotal: isDisputed ? (ledger.disputedTotal ?? 0) + bundle.quantity : (ledger.disputedTotal ?? 0),
      events: [...ledger.events, {
        bundleId,
        event: {
          actor: 'Volunteer',
          label: isDisputed
            ? `Volunteer flagged disagreement on ${bundle.quantity} unresolved units${note ? `: ${note}` : ''}`
            : `Volunteer acknowledged ${bundle.quantity} remaining units still in hand`,
          at,
        },
      }],
    },
  }
}

function resolveDiscrepancy(
  ledger: Ledger,
  caller: Identity,
  bundleId: BundleId,
  discrepancyStatus: string | null | undefined,
  reason: string | null | undefined,
  at: string,
): Result {
  const bundle = ledger.bundles[bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'return-pending' || !bundle.discrepancy) {
    return reject('INVALID_TRANSITION', 'Select an unresolved partial-receipt remainder to resolve.')
  }
  const evidence = (reason ?? '').trim()
  const isDriver = bundle.owner === caller.sub
  if (!isDriver && evidence.length < 5) {
    return reject('FORBIDDEN', 'A second account cannot close unresolved units without physical evidence.')
  }
  if (bundle.discrepancy.kind === 'missing' && discrepancyStatus === 'available') {
    return reject('INVALID_TRANSITION', 'Missing items cannot be marked available without a physical return event.')
  }
  if (discrepancyStatus !== 'available' && discrepancyStatus !== 'damaged' && discrepancyStatus !== 'missing') {
    return reject('INVALID_INPUT', 'Choose available, damaged, or missing when resolving discrepancy.')
  }

  const qty = bundle.quantity
  const wasDisputed = bundle.discrepancy.kind === 'disputed'
  const nextBundle: Bundle = discrepancyStatus === 'available'
    ? {
        item: bundle.item,
        quantity: qty,
        status: 'available',
        owner: null,
        shelterId: null,
        parentId: bundle.parentId,
        returnReason: evidence ? `Resolved to available: ${evidence}` : undefined,
      }
    : {
        item: bundle.item,
        quantity: 0,
        status: 'damaged',
        owner: null,
        shelterId: null,
        parentId: bundle.parentId,
        discrepancy: { ...bundle.discrepancy, kind: discrepancyStatus === 'missing' ? 'missing' : bundle.discrepancy.kind, evidence },
      }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: { ...ledger.bundles, [bundleId]: nextBundle },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      damagedTotal: discrepancyStatus === 'damaged' ? (ledger.damagedTotal ?? 0) + qty : (ledger.damagedTotal ?? 0),
      missingTotal: discrepancyStatus === 'missing' ? (ledger.missingTotal ?? 0) + qty : (ledger.missingTotal ?? 0),
      disputedTotal: wasDisputed ? Math.max(0, (ledger.disputedTotal ?? 0) - qty) : (ledger.disputedTotal ?? 0),
      ...(discrepancyStatus === 'damaged' ? {
        damagedByItem: { ...(ledger.damagedByItem ?? {}), [bundle.item]: (ledger.damagedByItem?.[bundle.item] ?? 0) + qty },
      } : {}),
      ...(discrepancyStatus === 'missing' ? {
        missingByItem: { ...(ledger.missingByItem ?? {}), [bundle.item]: (ledger.missingByItem?.[bundle.item] ?? 0) + qty },
      } : {}),
      events: [...ledger.events, {
        bundleId,
        event: {
          actor: isDriver ? 'Volunteer' : 'Coordinator',
          label: `Discrepancy linked resolution (${qty} ${discrepancyStatus})${evidence ? `: ${evidence}` : ''}`,
          at,
        },
      }],
    },
  }
}

function handleExceptionCommand(
  ledger: Ledger,
  caller: Identity,
  mode: 'acknowledge' | 'decline' | 'escalate',
  exceptionKey: string | null | undefined,
  reason: string | null | undefined,
  at: string,
): Result {
  const key = (exceptionKey ?? '').trim()
  if (!key) return reject('INVALID_INPUT', 'Choose a valid exception item.')
  const visibleShelters = allShelters(ledger)
  const items = buildExceptions(ledger, caller, visibleShelters, at)
  const item = items.find(ex => ex.key === key)
  if (!item) return reject('INVALID_TRANSITION', 'This exception is no longer active.')

  const prev = ledger.exceptionStates?.[key]
  if (mode === 'escalate' && prev?.revision === item.revision && prev.escalatedAt) {
    return reject('INVALID_TRANSITION', 'This exception has already been escalated once for this revision.')
  }
  const nextEntry: ExceptionStateEntry = {
    revision: item.revision,
    status: mode === 'acknowledge' ? 'acknowledged' : mode === 'decline' ? 'declined' : 'escalated',
    actor: caller.sub,
    updatedAt: at,
    ...(reason?.trim() ? { reason: reason.trim() } : {}),
    ...(mode === 'escalate' ? { escalatedAt: at } : prev?.escalatedAt && prev.revision === item.revision ? { escalatedAt: prev.escalatedAt } : {}),
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      exceptionStates: { ...(ledger.exceptionStates ?? {}), [key]: nextEntry },
      events: [...ledger.events, {
        ...(item.bundleId ? { bundleId: item.bundleId } : {}),
        ...(item.shelterId ? { shelterId: item.shelterId } : {}),
        event: {
          actor: caller.groups.includes('Coordinator') ? 'Coordinator' : caller.groups.includes('Volunteer') ? 'Volunteer' : 'Shelter manager',
          label: mode === 'acknowledge'
            ? `Exception acknowledged (${key} · rev ${item.revision})`
            : mode === 'decline'
              ? `Exception declined (${key})${reason?.trim() ? `: ${reason.trim()}` : ''}`
              : `Exception escalated once to coordinator (${key} · rev ${item.revision})`,
          at,
        },
      }],
    },
  }
}

function enforcePilotBoundary(ledger: Ledger, item: Item): Rejection | null {
  if (ledger.pilotMode !== 'blanket-only') return null
  if (item !== 'BLANKET') {
    return reject(
      'PILOT_SCOPE_BLOCKED',
      'Shadow pilot is restricted to BLANKET only; keep food and medical supplies outside the pilot pending category-specific handling procedures.',
    )
  }
  return null
}

function setPilotMode(ledger: Ledger, modeRaw: string | null | undefined, at: string): Result {
  if (modeRaw !== 'all' && modeRaw !== 'blanket-only') {
    return reject('INVALID_INPUT', 'Choose either all supplies or blanket-only shadow pilot mode.')
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      pilotMode: modeRaw,
      events: [...ledger.events, {
        event: {
          actor: 'Coordinator',
          label: modeRaw === 'blanket-only'
            ? 'Shadow pilot boundary enabled: BLANKET only (food and medical supplies excluded)'
            : 'Supply scope switched to all categories',
          at,
        },
      }],
    },
  }
}

function registerLot(ledger: Ledger, locationId: BundleId, extra: CommandArgs | undefined, at: string): Result {
  if (!allPoints(ledger).some(p => p.id === locationId)) {
    return reject('INVALID_TRANSITION', 'Choose an existing collection yard to register a lot.')
  }
  const rawItem = extra?.item ?? 'BLANKET'
  const qty = extra?.quantity ?? 20
  if (!isValidItem(rawItem) || !Number.isSafeInteger(qty) || qty <= 0 || qty > 10_000) {
    return reject('INVALID_INPUT', 'Choose a valid supply item and quantity between 1 and 10,000.')
  }
  const pilotBlocked = enforcePilotBoundary(ledger, rawItem)
  if (pilotBlocked) return pilotBlocked
  let lotId = extra?.lotId?.trim()
  if (!lotId) {
    if (!ledger.bundles[locationId]) {
      lotId = locationId
    } else {
      let idx = 2
      while (ledger.bundles[`${locationId}-LOT-${idx}`]) idx += 1
      lotId = `${locationId}-LOT-${idx}`
    }
  }
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(lotId)) {
    return reject('INVALID_INPUT', 'Enter a valid lot ID (letters, numbers, hyphen or underscore).')
  }
  if (ledger.bundles[lotId]) {
    return reject('CONFLICT', `Lot ${lotId} already exists at this yard. Choose a new lot ID.`)
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [lotId]: {
          item: rawItem,
          quantity: qty,
          status: 'available',
          owner: null,
          shelterId: null,
          orgId: ledger.orgId ?? DEFAULT_ORG_ID,
          shiftId: ledger.shiftId ?? DEFAULT_SHIFT_ID,
          locationId,
          lotId,
          rootLotId: lotId,
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: lotId,
        event: { actor: 'Coordinator', label: `Yard lot registered (${lotId} at ${locationId}): ${qty} ${itemShortLabel(rawItem)}`, at },
      }],
    },
  }
}

function inviteMemberCmd(ledger: Ledger, caller: Identity, extra: CommandArgs | undefined, at: string): Result {
  const memberId = (extra?.memberId ?? '').trim()
  const displayName = (extra?.displayName ?? '').trim()
  const role = extra?.memberRole ?? 'Volunteer'
  if (!memberId || memberId.length > 64 || !displayName || displayName.length > 60) {
    return reject('INVALID_INPUT', 'Enter a member ID and display name (max 60 characters).')
  }
  if (/[@+]|\b\d{7,}\b/.test(displayName)) {
    return reject('INVALID_INPUT', 'Minimize contact data: use a display name without email or phone numbers.')
  }
  if (role !== 'Coordinator' && role !== 'Volunteer' && role !== 'ShelterManager') {
    return reject('INVALID_INPUT', 'Choose Coordinator, Volunteer, or ShelterManager role.')
  }
  const assignedHubIds = (extra?.assignedHubIds ?? []).filter(id => allPoints(ledger).some(p => p.id === id))
  const assignedShelterIds = (extra?.assignedShelterIds ?? []).filter(id => allShelters(ledger).some(s => s.id === id))
  if (role === 'ShelterManager' && assignedShelterIds.length === 0) {
    return reject('INVALID_INPUT', 'Assign at least one shelter when inviting a shelter manager.')
  }
  const member: OrgMember = {
    memberId,
    displayName,
    orgId: ledger.orgId ?? DEFAULT_ORG_ID,
    role,
    assignedHubIds,
    assignedShelterIds,
    status: 'active',
    invitedAt: at,
    invitedBy: caller.sub,
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      members: { ...(ledger.members ?? {}), [memberId]: member },
      events: [...ledger.events, {
        event: {
          actor: 'Coordinator',
          label: `Member invited (${displayName}, ${role})`,
          at,
        },
      }],
    },
  }
}

function revokeMemberCmd(ledger: Ledger, extra: CommandArgs | undefined, at: string): Result {
  const memberId = (extra?.memberId ?? '').trim()
  const existing = ledger.members?.[memberId]
  if (!existing) return reject('INVALID_INPUT', 'Member not found in this organization.')
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      members: {
        ...(ledger.members ?? {}),
        [memberId]: { ...existing, status: 'revoked' },
      },
      events: [...ledger.events, {
        event: { actor: 'Coordinator', label: `Member access revoked (${existing.displayName})`, at },
      }],
    },
  }
}

export function closeShift(
  ledger: Ledger,
  caller: Identity,
  observedPhysicalUnits: number | null | undefined,
  note: string | null | undefined,
  at: string,
): Result {
  if (!hasEffectiveRole(caller, 'Coordinator', ledger)) {
    return reject('FORBIDDEN', 'Only a coordinator can close the shift.')
  }
  if (ledger.shiftStatus === 'closed') {
    return reject('INVALID_TRANSITION', 'This shift is already closed.')
  }
  if (observedPhysicalUnits == null || !Number.isSafeInteger(observedPhysicalUnits) || observedPhysicalUnits < 0) {
    return reject('INVALID_INPUT', 'Enter the counted physical units at the yard before closing the shift.')
  }
  const expectedYardUnits = activeBundles(ledger)
    .filter(({ bundle }) => bundle.status === 'available' || bundle.status === 'reserved')
    .reduce((sum, { bundle }) => sum + bundle.quantity, 0)
  const variance = observedPhysicalUnits - expectedYardUnits
  const audit: PhysicalAudit = {
    expectedYardUnits,
    observedPhysicalUnits,
    variance,
    verifiedBy: caller.sub,
    at,
    ...(note?.trim() ? { note: note.trim() } : {}),
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      shiftStatus: 'closed',
      closedAt: at,
      physicalAudit: audit,
      events: [...ledger.events, {
        event: {
          actor: 'Coordinator',
          label: `Shift ${ledger.shiftId ?? DEFAULT_SHIFT_ID} closed · Physical count ${observedPhysicalUnits} vs expected ${expectedYardUnits} (variance ${variance})`,
          at,
        },
      }],
    },
  }
}

export function openNextShift(
  closedLedger: Ledger,
  caller: Identity,
  nextShiftId: string | null | undefined,
  nextLabel: string | null | undefined,
  at: string,
): Result {
  if (!hasEffectiveRole(caller, 'Coordinator', closedLedger ?? emptyLedger)) {
    return reject('FORBIDDEN', 'Only a coordinator can open the next shift.')
  }
  if (closedLedger.shiftStatus !== 'closed') {
    return reject('INVALID_TRANSITION', 'Close the current shift with physical count audit before opening the next shift.')
  }
  const targetShiftId = nextShiftId?.trim() || `SHIFT#${Number((closedLedger.shiftId ?? DEFAULT_SHIFT_ID).split('#')[1] || 1) + 1}`
  const targetLabel = nextLabel?.trim() || `Night Shift ${targetShiftId.split('#')[1] || 'Next'}`

  const carriedBundles: Partial<Record<BundleId, Bundle>> = {}
  for (const { id, bundle } of activeBundles(closedLedger)) {
    if (bundle.status === 'delivered' || bundle.status === 'damaged') continue
    carriedBundles[id] = {
      ...bundle,
      shiftId: targetShiftId,
      rootLotId: bundle.rootLotId ?? bundle.parentId ?? id,
    }
  }

  const carriedRequests: Partial<Record<ShelterId, NonNullable<DemoState['request']>>> = {}
  const carriedItemRequests: Partial<Record<ShelterId, Partial<Record<Item, ShelterRequestRecord>>>> = {}
  for (const shelter of allShelters(closedLedger)) {
    for (const req of shelterItemRequests(closedLedger, shelter.id)) {
      const demand = demandFor(closedLedger, shelter.id, req.item)
      const carryQty = demand.needed + demand.incoming
      if (carryQty <= 0) continue
      const nextReq: ShelterRequestRecord = {
        requestId: `REQ#${targetShiftId}#${shelter.id}#${req.item}`,
        item: req.item,
        requested: carryQty,
        ...(req.urgency ? { urgency: req.urgency } : {}),
      }
      carriedItemRequests[shelter.id] = { ...(carriedItemRequests[shelter.id] ?? {}), [req.item]: nextReq }
      if (!carriedRequests[shelter.id]) {
        carriedRequests[shelter.id] = {
          item: req.item,
          requested: carryQty,
          ...(req.urgency ? { urgency: req.urgency } : {}),
        }
      }
    }
  }

  const carriedUnresolved = Object.values(carriedBundles).filter(
    (b): b is Bundle => Boolean(b && (b.status === 'reserved' || b.status === 'in transit' || b.status === 'return-pending')),
  )
  const unresolvedUnits = carriedUnresolved.reduce((sum, b) => sum + b.quantity, 0)
  const outgoingCoord = closedLedger.physicalAudit?.verifiedBy ?? caller.sub
  const latestContact = closedLedger.events.at(-1)?.event.at ?? at
  const firstUnresolved = carriedUnresolved[0]
  const lastVerifiedHolder = firstUnresolved?.owner
    ? `Driver (${firstUnresolved.owner})`
    : (firstUnresolved?.status === 'return-pending' ? 'Driver (return-pending)' : 'Yard')
  const handoverRecord: ShiftHandoverRecord | undefined = unresolvedUnits > 0
    ? {
        fromShiftId: closedLedger.shiftId ?? DEFAULT_SHIFT_ID,
        outgoingCoordinator: outgoingCoord,
        incomingCoordinator: null,
        acceptedAt: null,
        status: 'pending-acceptance',
        responsibleOwner: outgoingCoord,
        lastVerifiedHolder,
        lastContactAt: latestContact,
        unresolvedCount: unresolvedUnits,
        nextCheckAt: computeClaimExpiry(at, 15) ?? at,
        escalatedAt: null,
        supervisorOwner: null,
        unverifiedReports: [],
        resolutionSummary: null,
      }
    : undefined

  return {
    ok: true,
    ledger: {
      version: 0,
      orgId: closedLedger.orgId ?? DEFAULT_ORG_ID,
      shiftId: targetShiftId,
      shiftLabel: targetLabel,
      shiftStatus: 'open',
      ...(closedLedger.pilotMode ? { pilotMode: closedLedger.pilotMode } : {}),
      openedAt: at,
      carryForwardFromShiftId: closedLedger.shiftId ?? DEFAULT_SHIFT_ID,
      ...(handoverRecord ? { handover: handoverRecord } : {}),
      bundles: carriedBundles,
      requests: carriedRequests,
      ...(Object.keys(carriedItemRequests).length ? { itemRequests: carriedItemRequests } : {}),
      ...(closedLedger.extraPoints?.length ? { extraPoints: closedLedger.extraPoints } : {}),
      ...(closedLedger.extraShelters?.length ? { extraShelters: closedLedger.extraShelters } : {}),
      ...(closedLedger.pointOps ? { pointOps: closedLedger.pointOps } : {}),
      ...(closedLedger.shelterOps ? { shelterOps: closedLedger.shelterOps } : {}),
      ...(closedLedger.members ? { members: closedLedger.members } : {}),
      events: [{
        event: {
          actor: 'Coordinator',
          label: `${targetLabel} (${targetShiftId}) opened from ${closedLedger.shiftId ?? DEFAULT_SHIFT_ID} with ${Object.keys(carriedBundles).length} carried lots`,
          at,
        },
      }],
    },
  }
}

export function reconcileShiftFromEvents(ledger: Ledger) {
  let available = 0
  let reserved = 0
  let inTransit = 0
  let returnPending = 0
  let delivered = 0
  for (const { bundle } of activeBundles(ledger)) {
    if (bundle.status === 'available') available += bundle.quantity
    else if (bundle.status === 'reserved') reserved += bundle.quantity
    else if (bundle.status === 'in transit') inTransit += bundle.quantity
    else if (bundle.status === 'return-pending') returnPending += bundle.quantity
    else if (bundle.status === 'delivered') delivered += bundle.quantity
  }
  const damaged = ledger.damagedTotal ?? 0
  const missing = ledger.missingTotal ?? 0
  const disputed = ledger.disputedTotal ?? 0
  const eventCount = ledger.events.length
  const totalAccounted = available + reserved + inTransit + returnPending + delivered + damaged + missing + disputed
  return {
    available,
    reserved,
    inTransit,
    returnPending,
    delivered,
    damaged,
    missing,
    disputed,
    eventCount,
    totalAccounted,
  }
}

export function exportShiftCloseout(ledger: Ledger, caller: Identity, nowIso = new Date().toISOString()) {
  if (!isCallerAuthorizedForOrg(caller, ledger)) {
    return reject('FORBIDDEN', 'Cross-organization export is denied.')
  }
  const snapshot = dispatchSnapshot(ledger, caller, nowIso)
  const eventRebuiltTotals = reconcileShiftFromEvents(ledger)
  const redactRoleHolder = (holder: string) => {
    if (/Volunteer/i.test(holder)) return 'Assigned Volunteer (redacted)'
    if (/Shelter/i.test(holder)) return 'Shelter Team (redacted)'
    if (/Coordinator/i.test(holder)) return 'Coordinator (redacted)'
    return 'Assigned Partner Role (redacted)'
  }
  const carryForwardOwners = snapshot.reconciliation.groups.flatMap(g =>
    g.leaves
      .filter(l => l.status !== 'delivered' && l.status !== 'damaged')
      .map(l => ({ bundleId: l.bundleId, status: l.status, quantity: l.quantity, holder: redactRoleHolder(l.holder) })))
  const itemLines = Object.entries(snapshot.itemTotals).map(([item, totals]) =>
    `| ${itemShortLabel(item as Item)} | ${totals?.available ?? 0} | ${(totals?.reserved ?? 0) + (totals?.inTransit ?? 0) + (totals?.returnPending ?? 0)} | ${totals?.delivered ?? 0} | ${totals?.damaged ?? 0} | ${(totals?.missing ?? 0) + (totals?.disputed ?? 0)} |`)
  const openNeedLines = snapshot.reconciliation.shelterNeeds
    .filter(n => n.needed > 0 || n.incoming > 0)
    .map(n => `- Shelter ${n.shelterId}: needs ${n.needed} ${itemShortLabel(n.item)} (incoming ${n.incoming}, urgency ${n.urgency})`)
  const redactedReport = [
    `# Raahat M10B Redacted Shift Report`,
    `- Organization scope: \`${snapshot.orgId}\``,
    `- Shift: \`${snapshot.shiftId}\` (${snapshot.shiftLabel}) · Status: **${snapshot.shiftStatus}** · Pilot Mode: **${snapshot.pilotMode}**`,
    `- Exported at: \`${nowIso}\` (zero personal account IDs, phone numbers, or emails exported)`,
    snapshot.physicalAudit
      ? `- Physical Yard Audit: expected \`${snapshot.physicalAudit.expectedYardUnits}\`, observed \`${snapshot.physicalAudit.observedPhysicalUnits}\`, variance \`${snapshot.physicalAudit.variance}\``
      : `- Physical Yard Audit: pending shift closeout count`,
    ``,
    `## Item Accounting`,
    `| Item | Yard | Held / In Transit | Delivered | Damaged | Missing / Disputed |`,
    `| --- | ---: | ---: | ---: | ---: | ---: |`,
    ...(itemLines.length ? itemLines : ['| (none) | 0 | 0 | 0 | 0 | 0 |']),
    ``,
    `## Unmet Shelter Needs (${openNeedLines.length})`,
    ...(openNeedLines.length ? openNeedLines : ['- None open']),
    ``,
    `## Held / Unresolved Custody Owners (${carryForwardOwners.length})`,
    ...(carryForwardOwners.length
      ? carryForwardOwners.map(o => `- \`${o.bundleId}\`: ${o.quantity} units (${o.status}) · Owner: ${o.holder}`)
      : ['- All active lots delivered or verified']),
  ].join('\n')

  const payload = {
    orgId: snapshot.orgId,
    shiftId: snapshot.shiftId,
    shiftLabel: snapshot.shiftLabel,
    shiftStatus: snapshot.shiftStatus,
    pilotMode: snapshot.pilotMode,
    version: snapshot.version,
    exportedAt: nowIso,
    physicalAudit: snapshot.physicalAudit,
    handover: snapshot.handover,
    linkedResolution: snapshot.linkedResolution,
    eventRebuiltTotals,
    itemTotals: snapshot.itemTotals,
    damagedByItem: snapshot.damagedByItem,
    missingByItem: snapshot.missingByItem,
    shelterNeeds: snapshot.reconciliation.shelterNeeds,
    carryForwardOwners,
  }
  const csvRows = [
    'recordType,id,item,statusOrUrgency,quantity,needed,holderOrShelter',
    ...Object.entries(snapshot.itemTotals).map(([item, totals]) =>
      `itemSummary,${item},${item},delivered,${totals?.delivered ?? 0},0,damaged=${totals?.damaged ?? 0}|missing=${totals?.missing ?? 0}`),
    ...snapshot.reconciliation.groups.flatMap(g =>
      g.leaves.map(l => `lotLeaf,${l.bundleId},${g.item},${l.status},${l.quantity},0,${JSON.stringify(redactRoleHolder(l.holder))}`)),
    ...snapshot.reconciliation.shelterNeeds.map(n =>
      `shelterNeed,${n.shelterId},${n.item},${n.urgency},${n.requested},${n.needed},${JSON.stringify(`Shelter ${n.shelterId}`)}`),
  ].join('\n')
  return {
    ok: true as const,
    json: JSON.stringify(payload, null, 2),
    csv: csvRows,
    summary: snapshot.handoffSummary,
    redactedReport,
    payload,
  }
}

export function restoreShiftBackup(
  backupJson: string,
  targetOrgId: string,
  targetShiftId: string,
  caller: Identity,
): { ok: true; ledger: Ledger } | Rejection {
  let parsed: Ledger | null = null
  try {
    parsed = JSON.parse(backupJson) as Ledger
  } catch {
    return reject('INVALID_INPUT', 'Backup payload is not valid JSON.')
  }
  if (!parsed || typeof parsed.version !== 'number' || !parsed.bundles || !parsed.requests || !Array.isArray(parsed.events)) {
    return reject('INVALID_INPUT', 'Backup payload is missing required shift ledger fields.')
  }
  if ((parsed.orgId ?? DEFAULT_ORG_ID) !== targetOrgId) {
    return reject('FORBIDDEN', 'Backup belongs to a different organization.')
  }
  const { pk: _pk, ...cleanParsed } = parsed as Ledger & { pk?: string }
  const restored: Ledger = {
    ...cleanParsed,
    orgId: targetOrgId,
    shiftId: targetShiftId,
  }
  if (!hasEffectiveRole(caller, 'Coordinator', restored)) {
    return reject('FORBIDDEN', 'Only an organization coordinator can restore a shift backup.')
  }
  return { ok: true, ledger: restored }
}

export function inspectHandoffCode(
  ledger: Ledger,
  caller: Identity | null,
  rawCode: string,
  expectedShelterId?: ShelterId | null,
  nowIso = new Date().toISOString(),
) {
  if (!caller || !isCallerAuthorizedForOrg(caller, ledger)) {
    return { ok: false, code: 'FORBIDDEN', message: 'Authorized organization membership required.' }
  }
  const query = rawCode.trim().toUpperCase()
  if (!query) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Enter or scan a handoff code or delivery ID.' }
  }
  const allEntries = Object.entries(ledger.bundles).filter((pair): pair is [string, Bundle] => Boolean(pair[1]))
  const matched = allEntries.find(([id, bundle]) => {
    const code = (bundle.handoffCode ?? formatHandoffCode(id, bundle.claimVersion ?? ledger.version)).toUpperCase()
    return code === query || id.toUpperCase() === query
  })
  if (!matched) {
    return { ok: false, code: 'NOT_FOUND', message: `No active or historical bundle matches code ${query}.` }
  }
  const [bundleId, bundle] = matched
  if (bundle.childIds && bundle.childIds.length > 0) {
    return { ok: false, code: 'INVALID_PARENT_CODE', message: 'Parent bundle was split. Scan the child delivery code instead.' }
  }
  if (bundle.status === 'delivered' || bundle.status === 'damaged') {
    return { ok: false, code: 'DUPLICATE_HANDOFF', message: 'This delivery code has already been confirmed.' }
  }
  if (bundle.status === 'reserved' && isReservationExpired(bundle.claimExpiresAt, nowIso)) {
    return { ok: false, code: 'EXPIRED_CODE', message: 'This reservation hold expired before pickup.' }
  }
  if (!bundle.shelterId) {
    return { ok: false, code: 'INVALID_TRANSITION', message: 'This bundle has not been claimed for a shelter yet.' }
  }
  const shelterTarget = expectedShelterId?.trim() || undefined
  const isNetworkWide = hasEffectiveRole(caller, 'Coordinator', ledger) || hasEffectiveRole(caller, 'Volunteer', ledger)
  if ((shelterTarget && bundle.shelterId !== shelterTarget) || (!isNetworkWide && !manages(caller, bundle.shelterId, ledger))) {
    return {
      ok: false,
      code: 'WRONG_SHELTER',
      message: `Code belongs to shelter ${bundle.shelterId}, not ${shelterTarget ?? 'this shelter'}.`,
    }
  }
  const shelterName = allShelters(ledger).find(s => s.id === bundle.shelterId)?.name ?? bundle.shelterId
  const handoffCode = bundle.handoffCode ?? formatHandoffCode(bundleId, bundle.claimVersion ?? ledger.version)
  return {
    ok: true,
    code: 'OK',
    message: 'Code matches expected shelter and count. Confirm physical handoff to commit.',
    bundleId,
    shelterId: bundle.shelterId,
    shelterName,
    item: bundle.item,
    quantity: bundle.quantity,
    status: bundle.status,
    handoffCode,
  }
}

export function proposeCombinedPlan(
  ledger: Ledger,
  caller: Identity,
  bundleId: BundleId,
  shelterId1: ShelterId,
  shelterId2: ShelterId,
  nowIso = new Date().toISOString(),
): { ok: true; plan: CombinedPlan } | Rejection {
  if (!hasEffectiveRole(caller, 'Volunteer', ledger)) {
    return reject('FORBIDDEN', 'Only a volunteer can preview a combined two-stop claim.')
  }
  const bundle = ledger.bundles[bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'available') {
    return reject('INVALID_TRANSITION', 'Choose an available unsplit yard bundle for a combined two-stop claim.')
  }
  if (!shelterId1 || !shelterId2 || shelterId1 === shelterId2) {
    return reject('INVALID_INPUT', 'Select two different night shelters.')
  }
  const s1 = allShelters(ledger).find(s => s.id === shelterId1)
  const s2 = allShelters(ledger).find(s => s.id === shelterId2)
  if (!s1 || !s2) {
    return reject('INVALID_INPUT', 'Both selected shelters must exist in this organization.')
  }
  const r1 = shelterExclusionReason(ledger, s1.id, bundle.item, 1, nowIso, bundle)
  const r2 = shelterExclusionReason(ledger, s2.id, bundle.item, 1, nowIso, bundle)
  if (r1) return reject('CONFLICT', `${s1.name}: ${r1}`)
  if (r2) return reject('CONFLICT', `${s2.name}: ${r2}`)
  const d1 = demandFor(ledger, s1.id, bundle.item).needed
  const d2 = demandFor(ledger, s2.id, bundle.item).needed
  if (d1 + d2 < bundle.quantity || bundle.quantity < 2) {
    return reject('CONFLICT', 'Combined remaining demand across both shelters is smaller than the bundle quantity.')
  }
  const totalDistanceKm = Number((s1.distanceKm + s2.distanceKm).toFixed(2))
  if (totalDistanceKm > MAX_COMBINED_DISTANCE_KM) {
    return reject('INVALID_TRANSITION', `Combined route distance (${totalDistanceKm} km) exceeds the ${MAX_COMBINED_DISTANCE_KM} km route bound.`)
  }
  const qty1 = Math.min(d1, bundle.quantity - 1)
  const qty2 = bundle.quantity - qty1
  if (qty1 <= 0 || qty2 <= 0 || qty2 > d2) {
    return reject('CONFLICT', 'Cannot fit both shelter requests cleanly into this bundle.')
  }
  return {
    ok: true,
    plan: {
      version: ledger.version,
      bundleId,
      totalQuantity: bundle.quantity,
      totalDistanceKm,
      stops: [
        { shelterId: s1.id, shelterName: s1.name, quantity: qty1, distanceKm: s1.distanceKm },
        { shelterId: s2.id, shelterName: s2.name, quantity: qty2, distanceKm: s2.distanceKm },
      ],
    },
  }
}

function acceptCombinedPlan(
  ledger: Ledger,
  caller: Identity,
  target: Target,
  destinationShelterId: ShelterId,
  at: string,
): Result {
  const preview = proposeCombinedPlan(ledger, caller, target.bundleId, target.shelterId, destinationShelterId, at)
  if (!preview.ok) return preview
  const plan = preview.plan
  const parent = ledger.bundles[plan.bundleId]!
  const [stop1, stop2] = plan.stops
  const child1Id = splitBundleId(plan.bundleId, stop1.shelterId)
  const child2Id = splitBundleId(plan.bundleId, stop2.shelterId)
  const ttlMinutes = configuredTtlMinutes()
  const claimExpiry = computeClaimExpiry(at, ttlMinutes)
  const claimVer = ledger.version + 1
  const buildStopBundle = (childId: string, shelterId: string, quantity: number): Bundle => ({
    item: parent.item,
    quantity,
    status: 'reserved',
    owner: caller.sub,
    shelterId,
    parentId: plan.bundleId,
    rootLotId: parent.rootLotId ?? parent.lotId ?? plan.bundleId,
    handoffCode: formatHandoffCode(childId, claimVer),
    claimVersion: claimVer,
    claimId: `CLAIM#${claimVer}#${shelterId}`,
    claimedAt: at,
    ...(claimExpiry ? { claimExpiresAt: claimExpiry } : {}),
    ...(parent.locationId ? { locationId: parent.locationId } : {}),
    ...(ledger.shiftId ? { shiftId: ledger.shiftId } : {}),
    ...(ledger.orgId ? { orgId: ledger.orgId } : {}),
  })
  return {
    ok: true,
    ledger: {
      version: claimVer,
      bundles: {
        ...ledger.bundles,
        [plan.bundleId]: { ...parent, childIds: [child1Id, child2Id] },
        [child1Id]: buildStopBundle(child1Id, stop1.shelterId, stop1.quantity),
        [child2Id]: buildStopBundle(child2Id, stop2.shelterId, stop2.quantity),
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [
        ...ledger.events,
        {
          bundleId: child1Id,
          shelterId: stop1.shelterId,
          event: { actor: 'Volunteer', label: `Combined 2-stop claim: ${stop1.quantity} reserved for ${stop1.shelterName}`, at },
        },
        {
          bundleId: child2Id,
          shelterId: stop2.shelterId,
          event: { actor: 'Volunteer', label: `Combined 2-stop claim: ${stop2.quantity} reserved for ${stop2.shelterName}`, at },
        },
      ],
    },
  }
}

function handleDockLease(
  ledger: Ledger,
  caller: Identity,
  mode: 'acquireDockLease' | 'renewDockLease' | 'releaseDockLease',
  slotRaw: string | null | undefined,
  at: string,
): Result {
  const slotId = (slotRaw?.trim() || 'DOCK#BR-001').toUpperCase()
  const existing = ledger.dockLeases?.[slotId]
  const active = Boolean(existing && !isReservationExpired(existing.expiresAt, at))
  const nextLeases = { ...(ledger.dockLeases ?? {}) }

  if (mode === 'acquireDockLease') {
    if (active && existing && existing.holder !== caller.sub) {
      return reject('CONFLICT', `Handoff dock slot ${slotId} is leased by another volunteer until ${existing.expiresAt}. Read-only views remain open.`)
    }
    const expiresAt = computeClaimExpiry(at, DOCK_LEASE_MINUTES)!
    nextLeases[slotId] = { slotId, holder: caller.sub, leasedAt: at, expiresAt }
    return {
      ok: true,
      ledger: {
        version: ledger.version + 1,
        bundles: ledger.bundles,
        requests: ledger.requests,
        ...ledgerMeta(ledger),
        dockLeases: nextLeases,
        events: [...ledger.events, {
          event: { actor: 'Volunteer', label: `Acquired ${DOCK_LEASE_MINUTES}m handoff dock lease (${slotId}) without locking stock`, at },
        }],
      },
    }
  }
  if (mode === 'renewDockLease') {
    if (!active || !existing || (existing.holder !== caller.sub && !hasEffectiveRole(caller, 'Coordinator', ledger))) {
      return reject('INVALID_TRANSITION', 'Acquire an active dock slot lease before renewing it.')
    }
    nextLeases[slotId] = { ...existing, leasedAt: at, expiresAt: computeClaimExpiry(at, DOCK_LEASE_MINUTES)! }
    return {
      ok: true,
      ledger: {
        version: ledger.version + 1,
        bundles: ledger.bundles,
        requests: ledger.requests,
        ...ledgerMeta(ledger),
        dockLeases: nextLeases,
        events: [...ledger.events, {
          event: { actor: 'Volunteer', label: `Renewed handoff dock lease (${slotId}) for ${DOCK_LEASE_MINUTES}m`, at },
        }],
      },
    }
  }
  if (existing && existing.holder !== caller.sub && !hasEffectiveRole(caller, 'Coordinator', ledger)) {
    return reject('FORBIDDEN', 'Only the dock lease holder or coordinator can release an active dock slot early.')
  }
  delete nextLeases[slotId]
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      dockLeases: nextLeases,
      events: [...ledger.events, {
        event: { actor: 'Volunteer', label: `Released handoff dock lease (${slotId})`, at },
      }],
    },
  }
}

function openAllocationFor(ledger: Ledger, shelterId: ShelterId, item: Item, nowIso: string): number {
  const req = findRequestFor(ledger, shelterId, item)
  if (!req || req.item !== item) return 0
  const demand = demandFor(ledger, shelterId, item)
  const pendingPledgeUnits = Object.values(ledger.pledges ?? {})
    .filter(p => p.shelterId === shelterId && p.item === item && p.status === 'promised' && !isReservationExpired(p.expiresAt, nowIso))
    .reduce((sum, p) => sum + p.promisedQuantity, 0)
  const allocatedYardAvailable = activeBundles(ledger)
    .filter(({ bundle }) => bundle.status === 'available' && bundle.item === item && bundle.allocatedShelterId === shelterId)
    .reduce((sum, { bundle }) => sum + bundle.quantity, 0)
  return Math.max(0, req.requested - demand.received - demand.incoming - allocatedYardAvailable - pendingPledgeUnits)
}

function pledgeDonation(
  ledger: Ledger,
  caller: Identity,
  pointId: BundleId,
  shelterId: ShelterId,
  extra: CommandArgs | undefined,
  at: string,
): Result {
  if (!allPoints(ledger).some(p => p.id === pointId)) {
    return reject('INVALID_INPUT', 'Choose a valid collection drop-off hub for the pledge.')
  }
  const rawItem = extra?.item ?? 'BLANKET'
  const qty = extra?.quantity ?? 0
  if (!isValidItem(rawItem) || !Number.isSafeInteger(qty) || qty <= 0 || qty > 10_000) {
    return reject('INVALID_INPUT', 'Enter a valid item and whole pledged quantity.')
  }
  const pilotBlocked = enforcePilotBoundary(ledger, rawItem)
  if (pilotBlocked) return pilotBlocked
  const ops = ledger.shelterOps?.[shelterId]
  if (ops?.temporarilyClosed || isShelterWindowClosed(ops, at)) {
    return reject('CONFLICT', 'Shelter is temporarily closed or outside accepting window.')
  }
  const openUnits = openAllocationFor(ledger, shelterId, rawItem, at)
  if (openUnits <= 0 || qty > openUnits) {
    return reject('CONFLICT', `Only ${openUnits} remaining requested units are open for a new donor pledge at ${shelterId}.`)
  }
  const count = Object.keys(ledger.pledges ?? {}).length + 1
  const pledgeId = (extra?.pledgeId?.trim() || `PLG-${ledger.version + 1}-${count}`).toUpperCase()
  if (ledger.pledges?.[pledgeId]) {
    return reject('CONFLICT', `Pledge reference ${pledgeId} already exists.`)
  }
  const expiresAt = computeClaimExpiry(at, 120)!
  const nextPledge: DonorPledge = {
    pledgeId,
    ownerSub: caller.sub,
    shelterId,
    pointId,
    item: rawItem,
    promisedQuantity: qty,
    acceptedQuantity: 0,
    unusedClosedQuantity: 0,
    lotId: null,
    status: 'promised',
    createdAt: at,
    expiresAt,
    history: [{ at, label: `Promised ${qty} ${itemShortLabel(rawItem)}`, count: qty }],
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      pledges: { ...(ledger.pledges ?? {}), [pledgeId]: nextPledge },
      events: [...ledger.events, {
        shelterId,
        event: { actor: 'Volunteer', label: `Donor promise ${pledgeId} recorded (${qty} ${itemShortLabel(rawItem)}) awaiting yard check-in`, at },
      }],
    },
  }
}

function acceptPledgeIntake(
  ledger: Ledger,
  extra: CommandArgs | undefined,
  at: string,
): Result {
  const pledgeId = extra?.pledgeId?.trim().toUpperCase()
  const pledge = pledgeId ? ledger.pledges?.[pledgeId] : undefined
  if (!pledge) {
    return reject('INVALID_INPUT', 'Select an existing donor pledge reference.')
  }
  if (pledge.status !== 'promised') {
    return reject('INVALID_TRANSITION', `Pledge ${pledge.pledgeId} is already ${pledge.status}.`)
  }
  if (isReservationExpired(pledge.expiresAt, at)) {
    return reject('CONFLICT', `Pledge ${pledge.pledgeId} expired as a no-show; require a fresh donor capacity check.`)
  }
  const acceptedQty = extra?.acceptedQuantity
  if (acceptedQty == null || !Number.isSafeInteger(acceptedQty) || acceptedQty < 0 || acceptedQty > pledge.promisedQuantity) {
    return reject('INVALID_INPUT', `Accepted physical quantity must be between 0 and ${pledge.promisedQuantity}.`)
  }
  const unusedClosed = pledge.promisedQuantity - acceptedQty
  const reason = extra?.reason?.trim() || ''
  if (unusedClosed > 0 && reason.length < 3) {
    return reject('INVALID_INPUT', `Record a short reason when closing the unused ${unusedClosed} pledged units.`)
  }
  let lotId: BundleId | null = null
  const nextBundles = { ...ledger.bundles }
  if (acceptedQty > 0) {
    let idx = 1
    while (nextBundles[`${pledge.pointId}-PLG-${idx}`]) idx += 1
    lotId = `${pledge.pointId}-PLG-${idx}`
    nextBundles[lotId] = {
      item: pledge.item,
      quantity: acceptedQty,
      status: 'available',
      owner: null,
      shelterId: null,
      orgId: ledger.orgId ?? DEFAULT_ORG_ID,
      shiftId: ledger.shiftId ?? DEFAULT_SHIFT_ID,
      locationId: pledge.pointId,
      lotId,
      rootLotId: lotId,
      pledgeId: pledge.pledgeId,
      allocatedShelterId: pledge.shelterId,
    }
  }
  const updatedPledge: DonorPledge = {
    ...pledge,
    acceptedQuantity: acceptedQty,
    unusedClosedQuantity: unusedClosed,
    closeReason: unusedClosed > 0 ? reason : null,
    lotId,
    status: acceptedQty > 0 ? 'checked-in' : 'closed',
    intakeAt: at,
    history: [
      ...pledge.history,
      { at, label: `Checked in ${acceptedQty} usable at yard${unusedClosed > 0 ? ` (${unusedClosed} unused closed: ${reason})` : ''}`, count: acceptedQty },
    ],
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: nextBundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      pledges: { ...(ledger.pledges ?? {}), [pledge.pledgeId]: updatedPledge },
      events: [...ledger.events, {
        ...(lotId ? { bundleId: lotId } : {}),
        shelterId: pledge.shelterId,
        event: {
          actor: 'Coordinator',
          label: `Yard intake for ${pledge.pledgeId}: ${acceptedQty} checked in${unusedClosed > 0 ? `, ${unusedClosed} unused closed` : ''}`,
          at,
        },
      }],
    },
  }
}

function expirePledgeCmd(ledger: Ledger, extra: CommandArgs | undefined, at: string): Result {
  const pledgeId = extra?.pledgeId?.trim().toUpperCase()
  const pledge = pledgeId ? ledger.pledges?.[pledgeId] : undefined
  if (!pledge) return reject('INVALID_INPUT', 'Specify a valid pledge reference.')
  if (pledge.status === 'checked-in' || pledge.lotId) {
    return reject('INVALID_TRANSITION', 'Stock already checked into yard custody cannot expire as a no-show.')
  }
  if (pledge.status !== 'promised') {
    return reject('INVALID_TRANSITION', `Pledge ${pledge.pledgeId} is already ${pledge.status}.`)
  }
  if (!isReservationExpired(pledge.expiresAt, at)) {
    return reject('INVALID_TRANSITION', 'Pledge no-show expiry window has not elapsed yet.')
  }
  const updated: DonorPledge = {
    ...pledge,
    status: 'expired',
    history: [...pledge.history, { at, label: `No-show expired (${pledge.promisedQuantity} returned to open capacity)`, count: 0 }],
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      pledges: { ...(ledger.pledges ?? {}), [pledge.pledgeId]: updated },
      events: [...ledger.events, {
        shelterId: pledge.shelterId,
        event: { actor: 'Coordinator', label: `Pledge ${pledge.pledgeId} expired (no-show); allocation capacity released`, at },
      }],
    },
  }
}

export function getDonorPledgeStatus(
  ledger: Ledger,
  caller: Identity | null,
  pledgeIdRaw: string,
) {
  if (!caller || !isCallerAuthorizedForOrg(caller, ledger)) {
    return { ok: false, code: 'FORBIDDEN', message: 'Donor pledge history is private to the donor and authorized coordinators.' }
  }
  const pledgeId = pledgeIdRaw.trim().toUpperCase()
  const pledge = ledger.pledges?.[pledgeId]
  if (!pledge) {
    return { ok: false, code: 'NOT_FOUND', message: 'No matching donor pledge reference found.' }
  }
  if (pledge.ownerSub !== caller.sub && !hasEffectiveRole(caller, 'Coordinator', ledger)) {
    return { ok: false, code: 'FORBIDDEN', message: 'Donor pledge history is private to the donor and authorized coordinators.' }
  }
  const lot = pledge.lotId ? ledger.bundles[pledge.lotId] : undefined
  const deliveredQty = lot?.status === 'delivered'
    ? lot.quantity
    : (lot?.childIds?.reduce((sum, cid) => sum + (ledger.bundles[cid]?.status === 'delivered' ? ledger.bundles[cid]!.quantity : 0), 0) ?? 0)
  const history = [
    ...pledge.history,
    ...(lot?.status === 'in transit' ? [{ at: lot.inTransitSince ?? pledge.intakeAt ?? pledge.createdAt, label: 'In transit to shelter', count: lot.quantity }] : []),
    ...(deliveredQty > 0 ? [{ at: ledger.events.at(-1)?.event.at ?? pledge.createdAt, label: 'Physically received at shelter', count: deliveredQty }] : []),
  ]
  return {
    ok: true,
    code: 'OK',
    message: 'Counts-only donor pledge status loaded.',
    pledgeId: pledge.pledgeId,
    pointId: pledge.pointId,
    shelterId: pledge.shelterId,
    item: pledge.item,
    status: pledge.status,
    promisedQuantity: pledge.promisedQuantity,
    acceptedQuantity: pledge.acceptedQuantity,
    unusedClosedQuantity: pledge.unusedClosedQuantity,
    lotId: pledge.lotId ?? null,
    lotStatus: lot?.status ?? null,
    deliveredQuantity: deliveredQty,
    historyJson: JSON.stringify(history),
  }
}

function refreshHandoverProgress(ledger: Ledger, at: string): Ledger {
  if (!ledger.handover) return ledger
  const unresolvedBundles = activeBundles(ledger).filter(
    ({ bundle }) => bundle.status === 'reserved' || bundle.status === 'in transit' || bundle.status === 'return-pending',
  )
  const unresolvedCount = unresolvedBundles.reduce((sum, { bundle }) => sum + bundle.quantity, 0)
  const resolutionSummary = unresolvedCount === 0
    ? (ledger.handover.resolutionSummary
      ?? `Resolved in ${ledger.shiftId ?? DEFAULT_SHIFT_ID} at ${at}: ${reconcileShiftFromEvents(ledger).delivered} delivered, ${ledger.damagedTotal ?? 0} damaged`)
    : null
  return {
    ...ledger,
    handover: {
      ...ledger.handover,
      unresolvedCount,
      resolutionSummary,
    },
    ...(resolutionSummary ? { linkedResolution: resolutionSummary } : {}),
  }
}

function acceptShiftHandover(ledger: Ledger, caller: Identity, at: string): Result {
  if (!ledger.handover) {
    return reject('INVALID_TRANSITION', 'This shift has no pending carry-forward handover record.')
  }
  if (ledger.handover.status === 'accepted') {
    return reject('CONFLICT', `Shift handover already accepted by ${ledger.handover.incomingCoordinator}.`)
  }
  if (ledger.handover.status === 'escalated') {
    return reject('CONFLICT', `Shift handover was escalated to supervisor ${ledger.handover.supervisorOwner}.`)
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      handover: {
        ...ledger.handover,
        status: 'accepted',
        incomingCoordinator: caller.sub,
        acceptedAt: at,
        responsibleOwner: caller.sub,
      },
      events: [...ledger.events, {
        event: {
          actor: 'Coordinator',
          label: `Incoming coordinator (${caller.sub}) accepted shift handover from ${ledger.handover.fromShiftId} (${ledger.handover.unresolvedCount} unresolved units)`,
          at,
        },
      }],
    },
  }
}

function escalateShiftHandover(ledger: Ledger, caller: Identity, reason: string | null | undefined, at: string): Result {
  if (!ledger.handover) {
    return reject('INVALID_TRANSITION', 'No shift handover record exists to escalate.')
  }
  if (ledger.handover.escalatedAt) {
    return reject('CONFLICT', 'Handover escalation already recorded once for this shift changeover.')
  }
  if (ledger.handover.status === 'accepted') {
    return reject('CONFLICT', `Shift handover already accepted by ${ledger.handover.incomingCoordinator}.`)
  }
  const note = reason?.trim() || 'No incoming coordinator accepted handover; supervisor took over follow-up'
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      handover: {
        ...ledger.handover,
        status: 'escalated',
        escalatedAt: at,
        supervisorOwner: caller.sub,
        responsibleOwner: caller.sub,
      },
      events: [...ledger.events, {
        event: { actor: 'Coordinator', label: `Handover escalated once to supervisor (${caller.sub}): ${note}`, at },
      }],
    },
  }
}

function recordUnverifiedPhoneReport(
  ledger: Ledger,
  caller: Identity,
  bundleId: BundleId,
  reason: string | null | undefined,
  at: string,
): Result {
  const summary = (reason ?? '').trim()
  if (summary.length < 4 || summary.length > 240) {
    return reject('INVALID_INPUT', 'Enter a short summary of the phone call (4–240 characters).')
  }
  const baseHandover: ShiftHandoverRecord = ledger.handover ?? {
    fromShiftId: ledger.carryForwardFromShiftId ?? ledger.shiftId ?? DEFAULT_SHIFT_ID,
    outgoingCoordinator: caller.sub,
    incomingCoordinator: caller.sub,
    acceptedAt: at,
    status: 'accepted',
    responsibleOwner: caller.sub,
    lastVerifiedHolder: 'Driver',
    lastContactAt: at,
    unresolvedCount: activeBundles(ledger)
      .filter(({ bundle }) => bundle.status !== 'delivered' && bundle.status !== 'damaged')
      .reduce((s, { bundle }) => s + bundle.quantity, 0),
    nextCheckAt: computeClaimExpiry(at, 15) ?? at,
    escalatedAt: null,
    supervisorOwner: null,
    unverifiedReports: [],
    resolutionSummary: null,
  }
  const report: UnverifiedPhoneReport = {
    reportedAt: at,
    recordedBy: caller.sub,
    summary,
    bundleId,
    status: 'unverified-phone-report',
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      handover: {
        ...baseHandover,
        lastContactAt: at,
        unverifiedReports: [...baseHandover.unverifiedReports, report],
      },
      events: [...ledger.events, {
        bundleId,
        event: {
          actor: 'Coordinator',
          label: `Unverified phone report recorded (no inventory moved until physical check): ${summary}`,
          at,
        },
      }],
    },
  }
}

export function applyCommand(
  ledger: Ledger,
  caller: Identity,
  action: CommandName,
  target: Target,
  at: string,
  requestedTotal?: number | null,
  destinationShelterId?: ShelterId,
  returnReason?: string | null,
  returnedQuantity?: number | null,
  extra?: CommandArgs,
): Result {
  const { bundleId, shelterId } = target
  if (!canCommand(caller, action, shelterId, ledger)) return reject('FORBIDDEN', 'This action requires the assigned demo role.')
  const finishResult = (res: Result): Result => (res.ok ? { ...res, ledger: refreshHandoverProgress(res.ledger, at) } : res)
  if (action === 'openNextShift') return openNextShift(ledger, caller, extra?.shiftId, extra?.shiftLabel, at)
  if (action === 'setPilotMode') return setPilotMode(ledger, extra?.pilotMode, at)
  if (action === 'pledgeDonation') return pledgeDonation(ledger, caller, bundleId, shelterId, extra, at)
  if (action === 'acceptPledgeIntake') return acceptPledgeIntake(ledger, extra, at)
  if (action === 'expirePledge') return expirePledgeCmd(ledger, extra, at)
  if (action === 'acceptShiftHandover') return acceptShiftHandover(ledger, caller, at)
  if (action === 'escalateShiftHandover') return escalateShiftHandover(ledger, caller, extra?.reason, at)
  if (action === 'recordUnverifiedPhoneReport') return recordUnverifiedPhoneReport(ledger, caller, bundleId, extra?.reason, at)
  if (ledger.shiftStatus === 'closed') {
    return reject('INVALID_TRANSITION', 'This shift is closed. Open a new shift before recording changes.')
  }
  if (action === 'closeShift') return closeShift(ledger, caller, extra?.physicalCount ?? returnedQuantity, extra?.reason, at)
  if (action === 'registerLot') return registerLot(ledger, bundleId, extra, at)
  if (action === 'inviteMember') return inviteMemberCmd(ledger, caller, extra, at)
  if (action === 'revokeMember') return revokeMemberCmd(ledger, extra, at)
  if (action === 'addPoint') return addPoint(ledger, extra?.hubName, at)
  if (action === 'addShelter') return addShelter(ledger, extra?.hubName, extra?.distanceKm, extra?.managerGroup, at)
  if (action === 'overridePriority') return overridePriority(ledger, target, at, extra?.reason)
  if (action === 'routeToBuffer') return routeToBuffer(ledger, target, at)
  if (action === 'repackBundle') return repackBundle(ledger, target, extra?.splitQuantity, at)
  if (action === 'expireReservation') return expireReservation(ledger, target, at, extra?.claimId)
  if (action === 'escalateLateTransit') return escalateLateTransit(ledger, target, at)
  if (action === 'updateShelterStatus') return updateShelterStatus(ledger, shelterId, extra, at, caller)
  if (action === 'updatePointInstructions') return updatePointInstructions(ledger, bundleId, extra, at)
  if (action === 'requestDetourConfirm') return requestDetourConfirm(ledger, caller, target, at)
  if (action === 'confirmDetour') return decideDetour(ledger, target, true, extra?.reason, at)
  if (action === 'declineDetour') return decideDetour(ledger, target, false, extra?.reason, at)
  if (action === 'acknowledgePartialRemaining') return acknowledgePartialRemaining(ledger, caller, bundleId, extra?.discrepancyStatus, extra?.reason, at)
  if (action === 'resolveDiscrepancy') return resolveDiscrepancy(ledger, caller, bundleId, extra?.discrepancyStatus, extra?.reason, at)
  if (action === 'acknowledgeException') return handleExceptionCommand(ledger, caller, 'acknowledge', extra?.exceptionKey, extra?.reason, at)
  if (action === 'declineException') return handleExceptionCommand(ledger, caller, 'decline', extra?.exceptionKey, extra?.reason, at)
  if (action === 'escalateException') return handleExceptionCommand(ledger, caller, 'escalate', extra?.exceptionKey, extra?.reason, at)
  if (action === 'reviseRequest') return reviseRequest(ledger, shelterId, requestedTotal, at, extra?.urgency, extra?.item)
  if (action === 'acceptSplit') {
    if (!destinationShelterId) return reject('INVALID_INPUT', 'Choose the destination from the split preview.')
    return acceptSplit(ledger, caller, target, destinationShelterId, at)
  }
  if (action === 'acceptCombinedPlan') {
    if (!destinationShelterId) return reject('INVALID_INPUT', 'Choose the second shelter before confirming a combined two-stop claim.')
    return acceptCombinedPlan(ledger, caller, target, destinationShelterId, at)
  }
  if (action === 'acquireDockLease' || action === 'renewDockLease' || action === 'releaseDockLease') {
    return handleDockLease(ledger, caller, action, extra?.dockSlotId, at)
  }
  if (action === 'requestRelay') return requestRelay(ledger, caller, target, at)
  if (action === 'confirmRelay') return confirmRelay(ledger, target, at)
  if (action === 'refuseRelay') return refuseRelay(ledger, target, at)
  if (action === 'reportFailedHandoff') return reportFailedHandoff(ledger, caller, target, returnReason, at)
  if (action === 'verifyReturn') return finishResult(verifyReturn(ledger, target, returnedQuantity, at))

  const bundle = ledger.bundles[bundleId]
  const requestOnly = action === 'request'
  const stockOnly = action === 'register'
  if (!requestOnly && !stockOnly && bundle?.childIds) {
    return reject('INVALID_TRANSITION', 'This bundle was split. Select its delivery bundle.')
  }
  if (stockOnly && !allPoints(ledger).some(({ id }) => id === bundleId)) {
    return reject('INVALID_TRANSITION', 'This action requires a collection point bundle.')
  }
  if (!requestOnly && !stockOnly && bundle?.shelterId && bundle.shelterId !== shelterId) {
    return reject('INVALID_TRANSITION', action === 'receive'
      ? 'Confirm pickup before recording receipt.'
      : 'This bundle is assigned to another shelter.')
  }
  if ((action === 'pickup' || action === 'release') && bundle?.owner !== caller.sub) {
    return reject('FORBIDDEN', 'Only the assigned volunteer can do this.')
  }
  if (action === 'claim' && bundle?.heldAtShelterId === shelterId) {
    return reject('INVALID_TRANSITION', 'This transferable stock is already stored at this shelter.')
  }
  if (action === 'receive') {
    if (extra?.handoffCode?.trim()) {
      const checked = inspectHandoffCode(ledger, caller, extra.handoffCode, shelterId, at)
      if (!checked.ok) return reject(checked.code as Rejection['code'], checked.message)
      if (checked.bundleId && checked.bundleId !== bundleId) {
        return reject('WRONG_SHELTER', `Code matches delivery ${checked.bundleId}, not ${bundleId}.`)
      }
    }
    if (bundle?.status === 'in transit') {
      const maxRetained = retainedQuantities(ledger, shelterId)[bundleId] ?? 0
      if (extra?.acceptedQuantity != null) {
        if (extra.acceptedQuantity > maxRetained) {
          return reject('INVALID_TRANSITION', 'Accepted partial quantity cannot exceed remaining shelter need.')
        }
        if (extra.acceptedQuantity < bundle.quantity) {
          return partialReceive(ledger, caller, bundleId, shelterId, extra.acceptedQuantity, extra.reason, at)
        }
      }
      if (maxRetained < bundle.quantity) {
        return reject('INVALID_TRANSITION', 'Review the revised delivery quantity before recording receipt.')
      }
    }
  }
  if (action === 'claim' && bundle) {
    if (ledger.shelterOps?.[shelterId]?.temporarilyClosed || isShelterWindowClosed(ledger.shelterOps?.[shelterId], at)) {
      return reject('INVALID_TRANSITION', 'This shelter is temporarily closed or outside its accepting window.')
    }
    const claimCutoff = assessCutoffWindow(ledger, shelterId, at)
    if (claimCutoff && !claimCutoff.feasible) {
      return reject('INVALID_TRANSITION', claimCutoff.explanation)
    }
  }

  if (action === 'pickup' && bundle?.status === 'reserved') {
    if (isReservationExpired(bundle.claimExpiresAt, at)) {
      return {
        ok: true,
        code: 'CLAIM_RELEASED',
        message: 'Claim released. Leave the bundle at the pickup point.',
        ledger: {
          version: ledger.version + 1,
          bundles: {
            ...ledger.bundles,
            [bundleId]: {
              item: bundle.item,
              quantity: bundle.quantity,
              status: 'available',
              owner: null,
              shelterId: null,
              ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
              ...(bundle.rootLotId ? { rootLotId: bundle.rootLotId } : {}),
              ...(bundle.locationId ? { locationId: bundle.locationId } : {}),
              ...(bundle.heldAtShelterId ? { heldAtShelterId: bundle.heldAtShelterId } : {}),
              ...(bundle.priorityShelterId ? { priorityShelterId: bundle.priorityShelterId } : {}),
              ...(bundle.bufferPool ? { bufferPool: true } : {}),
            },
          },
          requests: ledger.requests,
          ...ledgerMeta(ledger),
          events: [...ledger.events, {
            bundleId,
            shelterId,
            event: { actor: 'Coordinator', label: `Reservation expired after ${configuredTtlMinutes()}m hold without pickup; pickup released to available stock`, at },
          }],
        },
      }
    }
    const req = findRequestFor(ledger, shelterId, bundle.item)
    const retained = retainedQuantities(ledger, shelterId, bundle.item)[bundleId] ?? 0
    const pickupCutoff = assessCutoffWindow(ledger, shelterId, at)
    const pickupBlockedByGateOrCutoff = Boolean(
      ledger.shelterOps?.[shelterId]?.temporarilyClosed
      || isShelterWindowClosed(ledger.shelterOps?.[shelterId], at)
      || (pickupCutoff && !pickupCutoff.feasible),
    )
    if (!req || req.item !== bundle.item || retained < bundle.quantity || pickupBlockedByGateOrCutoff) {
      return {
        ok: true,
        code: 'CLAIM_RELEASED',
        message: pickupBlockedByGateOrCutoff && pickupCutoff && !pickupCutoff.feasible
          ? `Claim released at pickup: ${pickupCutoff.explanation}`
          : 'Claim released. Leave the bundle at the pickup point.',
        ledger: {
          version: ledger.version + 1,
          bundles: {
            ...ledger.bundles,
            [bundleId]: {
              item: bundle.item,
              quantity: bundle.quantity,
              status: 'available',
              owner: null,
              shelterId: null,
              ...(bundle.verifiedReturn ? { verifiedReturn: true } : {}),
              ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
              ...(bundle.rootLotId ? { rootLotId: bundle.rootLotId } : {}),
              ...(bundle.locationId ? { locationId: bundle.locationId } : {}),
              ...(bundle.heldAtShelterId ? { heldAtShelterId: bundle.heldAtShelterId } : {}),
              ...(bundle.bufferPool ? { bufferPool: true } : {}),
            },
          },
          requests: ledger.requests,
          ...ledgerMeta(ledger),
          events: [...ledger.events, {
            bundleId,
            shelterId,
            event: {
              actor: 'Volunteer',
              label: pickupBlockedByGateOrCutoff
                ? `Claim released at pickup: ${pickupCutoff?.explanation ?? 'shelter gate changed'}`
                : 'Claim released at pickup because destination demand no longer fits',
              at,
            },
          }],
        },
      }
    }
  }

  const rawItem = extra?.item ?? 'BLANKET'
  const chosenQty = extra?.quantity ?? 20
  const rawUrgency = extra?.urgency
  if (!isValidItem(rawItem) || !Number.isSafeInteger(chosenQty) || chosenQty <= 0 || chosenQty > 10_000) {
    return reject('INVALID_INPUT', 'Choose a valid supply item and quantity between 1 and 10,000.')
  }
  if (requestOnly || stockOnly) {
    const pilotBlocked = enforcePilotBoundary(ledger, rawItem)
    if (pilotBlocked) return pilotBlocked
  }
  if (rawUrgency != null && !isValidUrgency(rawUrgency)) {
    return reject('INVALID_INPUT', 'Choose a valid urgency level.')
  }

  const requestItemToMatch = requestOnly ? rawItem : bundle?.item
  const state: DemoState = {
    ...initialState,
    bundle: requestOnly ? null : bundle ?? null,
    request: stockOnly ? null : (() => {
      const found = findRequestFor(ledger, shelterId, requestItemToMatch)
      return found ? { item: found.item, requested: found.requested, ...(found.urgency ? { urgency: found.urgency } : {}) } : null
    })(),
  }
  if (action === 'claim' && bundle && state.request && bundle.quantity > demandFor(ledger, shelterId, bundle.item).needed) {
    return reject('INVALID_TRANSITION', 'The whole bundle must fit the shelter’s remaining need.')
  }
  const command: Action = requestOnly
    ? { type: 'request', item: rawItem, quantity: chosenQty, ...(rawUrgency ? { urgency: rawUrgency } : {}) }
    : stockOnly
      ? { type: 'register', item: rawItem, quantity: chosenQty }
      : { type: action }
  const result = applyAction(state, command, at)
  if (!result.ok) return reject('INVALID_TRANSITION', result.message)

  const event = result.state.events[0]
  const entry = requestOnly ? { shelterId, event } : stockOnly ? { bundleId, event } : { bundleId, shelterId, event }
  const savedBundle = result.state.bundle
  const ttlMinutes = configuredTtlMinutes()
  const claimVersion = action === 'claim' ? ledger.version + 1 : bundle?.claimVersion
  const claimId = savedBundle?.status === 'reserved'
    ? (action === 'claim' ? `CLAIM#${ledger.version + 1}` : bundle?.claimId)
    : undefined
  const claimExpiry = savedBundle?.status === 'reserved'
    ? (action === 'claim' ? computeClaimExpiry(at, ttlMinutes) : bundle?.claimExpiresAt)
    : undefined
  const claimedAt = savedBundle?.status === 'reserved'
    ? (action === 'claim' ? at : bundle?.claimedAt)
    : undefined
  const inTransitSince = savedBundle?.status === 'in transit'
    ? (action === 'pickup' ? at : bundle?.inTransitSince)
    : undefined
  const escalatedAt = savedBundle?.status === 'in transit'
    ? (action === 'pickup' ? undefined : bundle?.escalatedAt)
    : undefined
  const locationId = stockOnly ? bundleId : bundle?.locationId
  const rootLotId = stockOnly ? bundleId : (bundle?.rootLotId ?? bundle?.parentId)
  const nextItemRequests = requestOnly && result.state.request
    ? {
        ...(ledger.itemRequests ?? {}),
        [shelterId]: {
          ...(ledger.itemRequests?.[shelterId] ?? {}),
          [result.state.request.item]: {
            requestId: `REQ#${ledger.shiftId ?? DEFAULT_SHIFT_ID}#${shelterId}#${result.state.request.item}`,
            ...result.state.request,
          },
        },
      }
    : ledger.itemRequests
  const nextLedgerState: Ledger = {
    version: ledger.version + 1,
      bundles: savedBundle ? {
        ...ledger.bundles,
        [bundleId]: {
          item: savedBundle.item,
          quantity: savedBundle.quantity,
          status: savedBundle.status,
          ...(savedBundle.status !== 'available' && claimVersion !== undefined ? { claimVersion } : {}),
          ...(claimId ? { claimId } : {}),
          ...(claimedAt ? { claimedAt } : {}),
          ...(claimExpiry ? { claimExpiresAt: claimExpiry } : {}),
          ...(inTransitSince ? { inTransitSince } : {}),
          ...(escalatedAt ? { escalatedAt } : {}),
          ...(bundle?.parentId ? { parentId: bundle.parentId } : {}),
          ...(bundle?.pledgeId ? { pledgeId: bundle.pledgeId } : {}),
          ...(bundle?.allocatedShelterId ? { allocatedShelterId: bundle.allocatedShelterId } : {}),
          ...(savedBundle.status !== 'available'
            ? { handoffCode: action === 'claim' ? formatHandoffCode(bundleId, ledger.version + 1) : (bundle?.handoffCode ?? formatHandoffCode(bundleId, claimVersion ?? ledger.version)) }
            : {}),
          ...(locationId ? { locationId } : {}),
          ...(rootLotId ? { rootLotId } : {}),
          ...(ledger.shiftId ? { shiftId: ledger.shiftId } : {}),
          ...(ledger.orgId ? { orgId: ledger.orgId } : {}),
          ...(bundle?.heldAtShelterId && (savedBundle.status === 'available' || savedBundle.status === 'reserved')
            ? { heldAtShelterId: bundle.heldAtShelterId }
            : {}),
          ...(bundle?.priorityShelterId && savedBundle.status === 'available' ? { priorityShelterId: bundle.priorityShelterId } : {}),
          ...(bundle?.bufferPool ? { bufferPool: true } : {}),
          owner: action === 'claim' ? caller.sub : action === 'release' ? null : bundle?.owner ?? null,
          shelterId: savedBundle.status === 'available' ? null : shelterId,
        },
      } : ledger.bundles,
      requests: requestOnly && result.state.request && !ledger.requests[shelterId]
        ? { ...ledger.requests, [shelterId]: result.state.request }
        : ledger.requests,
      ...ledgerMeta(ledger),
      ...(nextItemRequests && Object.keys(nextItemRequests).length ? { itemRequests: nextItemRequests } : {}),
      ...((action === 'request' || action === 'receive') ? {
        shelterOps: {
          ...(ledger.shelterOps ?? {}),
          [shelterId]: {
            ...(ledger.shelterOps?.[shelterId] ?? {}),
            lastConfirmedAt: at,
            nextConfirmationDue: computeClaimExpiry(at, 120) ?? null,
          },
        },
      } : {}),
      events: [...ledger.events, entry],
    }
  return finishResult({ ok: true, ledger: nextLedgerState })
}
