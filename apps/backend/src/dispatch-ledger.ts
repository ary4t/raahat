import {
  applyAction, computeClaimExpiry, computeInTransitElapsedMinutes, initialState, isInTransitLate,
  isReservationExpired, isValidItem, isValidUrgency, itemLabel, itemShortLabel, resolveReservationTtlMs,
  URGENCY_WEIGHT, type Action, type DemoState, type Item, type Urgency,
} from '@raahat/workflow'

export interface HubPoint {
  id: string
  name: string
  pickupHours?: string
  landmark?: string
  gateNotes?: string
}

export interface ShelterNode {
  id: string
  name: string
  group: string
  distanceKm: number
  dynamic?: boolean
  pickupHours?: string
  landmark?: string
  gateNotes?: string
}

export interface ShelterStatusMeta {
  temporarilyClosed?: boolean
  acceptingUntil?: string | null
  lastConfirmedAt?: string | null
  nextConfirmationDue?: string | null
  gateNotes?: string | null
  landmark?: string | null
  pickupHours?: string | null
}

export interface ExceptionAckRecord {
  status: 'acknowledged' | 'declined'
  by: string
  at: string
  note?: string
}

export interface DispatchException {
  id: string
  kind: 'changed_trip' | 'unclaimed_critical' | 'expiring_relay' | 'missed_arrival' | 'pending_return' | 'partial_dispute'
  bundleId: BundleId
  shelterId: ShelterId | null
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

export const points: readonly HubPoint[] = [
  {
    id: 'BR-001',
    name: 'Community collection point',
    pickupHours: '18:00 – 05:30 IST',
    landmark: 'Opposite Gate 2 Night Yard',
    gateNotes: 'Ask yard volunteer at Desk A for sealed bundle tag.',
  },
  {
    id: 'BR-002',
    name: 'Neighbourhood collection point',
    pickupHours: '18:30 – 04:00 IST',
    landmark: 'East Civic Depot Shed',
    gateNotes: 'Side gate stays latched after midnight; ring depot bell.',
  },
]

export const shelters: readonly ShelterNode[] = [
  {
    id: 'A',
    name: 'Community night shelter',
    group: 'ShelterManager',
    distanceKm: 1.4,
    pickupHours: 'Open 24h (night shift 19:00 – 07:00)',
    landmark: 'Near Bus Bay 4 Pavilion',
    gateNotes: 'Use East reception window for blanket handoff.',
  },
  {
    id: 'B',
    name: 'Neighbourhood night shelter',
    group: 'ShelterManagerB',
    distanceKm: 2.8,
    pickupHours: 'Open 19:00 – 06:00',
    landmark: 'Behind Community Clinic Hall',
    gateNotes: 'Confirm gate attendance before detour after 23:00.',
  },
]

export type ShelterId = string
export type BundleId = string
export type CommandName =
  | 'register' | 'request' | 'claim' | 'release' | 'pickup' | 'receive'
  | 'reviseRequest' | 'acceptSplit' | 'requestRelay' | 'confirmRelay' | 'refuseRelay'
  | 'reportFailedHandoff' | 'verifyReturn'
  | 'addPoint' | 'addShelter' | 'overridePriority' | 'routeToBuffer' | 'repackBundle'
  | 'expireReservation'
  | 'updateShelterStatus' | 'ackException' | 'partialReceive' | 'ackPartialCustody'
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
  overridden: boolean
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

type Bundle = Omit<NonNullable<DemoState['bundle']>, 'status'> & {
  status: NonNullable<DemoState['bundle']>['status'] | 'missing'
  shelterId: ShelterId | null
  owner: string | null
  claimVersion?: number
  claimedAt?: string
  claimExpiresAt?: string
  pickedUpAt?: string
  parentId?: BundleId
  childIds?: BundleId[]
  heldAtShelterId?: ShelterId
  originShelterId?: ShelterId
  relayStatus?: RelayStatus
  returnReason?: string
  priorityShelterId?: ShelterId
  priorityReason?: string
  disputedStatus?: 'awaiting_driver_ack' | 'driver_confirmed' | 'disputed'
  bufferPool?: boolean
}

export interface Ledger {
  version: number
  bundles: Partial<Record<BundleId, Bundle>>
  requests: Partial<Record<ShelterId, NonNullable<DemoState['request']>>>
  damagedTotal?: number
  missingTotal?: number
  extraPoints?: HubPoint[]
  extraShelters?: ShelterNode[]
  shelterMeta?: Partial<Record<ShelterId, ShelterStatusMeta>>
  exceptionsAck?: Partial<Record<string, ExceptionAckRecord>>
  events: Array<{ bundleId?: BundleId; shelterId?: ShelterId; event: ScopedEvents[number] }>
}

type LegacyRun = { version: number; state: DemoState; owner: string | null }
export type StoredLedger = Ledger | LegacyRun

export const emptyLedger: Ledger = { version: 0, bundles: {}, requests: {}, events: [] }
export const dispatchGroups = ['Coordinator', 'Volunteer', ...shelters.map(shelter => shelter.group)]

function ledgerMeta(ledger: Ledger) {
  return {
    ...(ledger.damagedTotal ? { damagedTotal: ledger.damagedTotal } : {}),
    ...(ledger.missingTotal ? { missingTotal: ledger.missingTotal } : {}),
    ...(ledger.extraPoints?.length ? { extraPoints: ledger.extraPoints } : {}),
    ...(ledger.extraShelters?.length ? { extraShelters: ledger.extraShelters } : {}),
    ...(ledger.shelterMeta && Object.keys(ledger.shelterMeta).length > 0 ? { shelterMeta: ledger.shelterMeta } : {}),
    ...(ledger.exceptionsAck && Object.keys(ledger.exceptionsAck).length > 0 ? { exceptionsAck: ledger.exceptionsAck } : {}),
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

function canViewShelter(caller: Identity, shelterId: ShelterId, ledger: Ledger) {
  return caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer')
    || manages(caller, shelterId, ledger)
}

function manages(caller: Identity, shelterId: ShelterId, ledger: Ledger) {
  return allShelters(ledger).some(shelter => shelter.id === shelterId && caller.groups.includes(shelter.group))
}

export function canCommand(caller: Identity, action: CommandName, shelterId: ShelterId, ledger: Ledger = emptyLedger) {
  switch (action) {
    case 'register':
    case 'verifyReturn':
    case 'addPoint':
    case 'addShelter':
    case 'overridePriority':
    case 'routeToBuffer':
    case 'repackBundle': return caller.groups.includes('Coordinator')
    case 'request':
    case 'reviseRequest':
    case 'confirmRelay':
    case 'refuseRelay':
    case 'partialReceive':
    case 'receive': return manages(caller, shelterId, ledger)
    case 'updateShelterStatus':
      return caller.groups.includes('Coordinator') || manages(caller, shelterId, ledger)
    case 'claim':
    case 'release':
    case 'pickup':
    case 'requestRelay':
    case 'reportFailedHandoff':
    case 'ackPartialCustody':
    case 'acceptSplit': return caller.groups.includes('Volunteer')
    case 'expireReservation':
    case 'ackException':
      return caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer') || manages(caller, shelterId, ledger)
    default: return false
  }
}

function activeBundles(ledger: Ledger) {
  return knownBundleIds(ledger).flatMap(id => {
    const bundle = ledger.bundles[id]
    return bundle && !bundle.childIds ? [{ id, bundle }] : []
  })
}

function demandFor(ledger: Ledger, shelterId: ShelterId) {
  const request = ledger.requests[shelterId]
  let incoming = 0
  let received = 0
  for (const { bundle } of activeBundles(ledger)) {
    if (bundle.shelterId !== shelterId || bundle.item !== request?.item) continue
    if (bundle.status === 'delivered') received += bundle.quantity
    else if (bundle.status === 'reserved' || bundle.status === 'in transit') incoming += bundle.quantity
  }
  const requested = request?.requested ?? 0
  return { incoming, received, requested, needed: Math.max(0, requested - incoming - received) }
}

function urgencyTag(urgency: Urgency) {
  return urgency === 'CRITICAL' ? 'Critical urgency' : urgency === 'HIGH' ? 'High urgency' : 'Normal urgency'
}

function shelterWindowCheck(ledger: Ledger, shelterId: ShelterId, nowIso: string): { open: true } | { open: false; reason: string } {
  const meta = ledger.shelterMeta?.[shelterId]
  if (meta?.temporarilyClosed) {
    return { open: false, reason: 'Excluded · Shelter temporarily closed' }
  }
  if (meta?.acceptingUntil) {
    const cutoffMs = Date.parse(meta.acceptingUntil)
    const nowMs = Date.parse(nowIso)
    if (Number.isFinite(cutoffMs) && Number.isFinite(nowMs) && nowMs >= cutoffMs) {
      return { open: false, reason: 'Excluded · Accepting window closed' }
    }
  }
  return { open: true }
}

function computeMatchRankings(
  ledger: Ledger,
  sheltersToCheck: ShelterNode[],
  bundle: Bundle | undefined,
  nowIso: string = new Date().toISOString(),
): MatchRanking[] {
  if (!bundle || bundle.status !== 'available') return []
  const entries = sheltersToCheck.map(shelter => {
    const req = ledger.requests[shelter.id]
    const demand = demandFor(ledger, shelter.id)
    const urgency: Urgency = req?.urgency ?? 'NORMAL'
    const overridden = bundle.priorityShelterId === shelter.id
    const windowState = shelterWindowCheck(ledger, shelter.id, nowIso)
    let eligible = false
    let reason = ''
    if (!windowState.open) {
      reason = windowState.reason
    } else if (!req) {
      reason = 'Excluded · No open request at this shelter'
    } else if (bundle.heldAtShelterId === shelter.id) {
      reason = 'Excluded · Relay stock already stored at this shelter'
    } else if (req.item !== bundle.item) {
      reason = `Excluded · Item/size mismatch: requested ${itemLabel(req.item)} (yard holds ${itemLabel(bundle.item)})`
    } else if (demand.needed < bundle.quantity) {
      reason = `Excluded · Remaining need (${demand.needed}) < bundle (${bundle.quantity})`
    } else {
      eligible = true
      reason = overridden
        ? `Coordinator override${bundle.priorityReason ? ` (${bundle.priorityReason})` : ''} · Exact match (${itemLabel(bundle.item)}) · ${urgencyTag(urgency)} · ~${shelter.distanceKm} km est.`
        : `Exact match (${itemLabel(bundle.item)}) · ${urgencyTag(urgency)} · ~${shelter.distanceKm} km est.`
    }
    return {
      shelterId: shelter.id,
      shelterName: shelter.name,
      eligible,
      rank: null as number | null,
      urgency,
      distanceKm: shelter.distanceKm,
      needed: demand.needed,
      overridden,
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
  nowIso: string = new Date().toISOString(),
): ShelterNode | undefined {
  const candidates = allShelters(ledger).filter(({ id }) => {
    if (id === sourceShelterId) return false
    if (!shelterWindowCheck(ledger, id, nowIso).open) return false
    const req = ledger.requests[id]
    return req?.item === item && demandFor(ledger, id).needed >= quantity
  })
  candidates.sort((a, b) => {
    const aPin = Number(priorityShelterId === a.id)
    const bPin = Number(priorityShelterId === b.id)
    const aUrg = URGENCY_WEIGHT[ledger.requests[a.id]?.urgency ?? 'NORMAL']
    const bUrg = URGENCY_WEIGHT[ledger.requests[b.id]?.urgency ?? 'NORMAL']
    return (bPin - aPin) || (bUrg - aUrg) || (a.distanceKm - b.distanceKm) || a.id.localeCompare(b.id)
  })
  return candidates[0]
}

function retainedQuantities(ledger: Ledger, shelterId: ShelterId) {
  const { received, requested } = demandFor(ledger, shelterId)
  const active = activeBundles(ledger).filter(({ bundle }) =>
    bundle.shelterId === shelterId && (bundle.status === 'reserved' || bundle.status === 'in transit'))
  active.sort((a, b) => Number(b.bundle.status === 'in transit') - Number(a.bundle.status === 'in transit')
    || (a.bundle.claimVersion ?? 0) - (b.bundle.claimVersion ?? 0)
    || a.id.localeCompare(b.id))

  const retained: Partial<Record<BundleId, number>> = {}
  let remaining = Math.max(0, requested - received)
  for (const { id, bundle } of active) {
    const quantity = bundle.status === 'reserved' && bundle.quantity > remaining
      ? 0 : Math.min(bundle.quantity, remaining)
    retained[id] = quantity
    remaining -= quantity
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
  const deliveryId = parent?.childIds
    ? ledger.bundles[splitId]
      ? splitId
      : parent.childIds.includes(relayId)
        ? relayId
        : parent.childIds.includes(bufferId)
          ? bufferId
          : splitId
    : bundleId
  const record = ledger.bundles[deliveryId]
  const visible = record && (!record.shelterId || record.shelterId === shelterId)
  const demand = demandFor(ledger, shelterId)
  const retained = visible && record.status === 'in transit' ? retainedQuantities(ledger, shelterId)[deliveryId] : undefined
  const relayHeld = activeBundles(ledger).find(({ id, bundle }) =>
    bundle.heldAtShelterId === shelterId
    && (bundle.status === 'available' || bundle.status === 'reserved')
    && (id === relayId || bundle.parentId === bundleId))
  const surplusInTransit = retained === undefined || !record ? 0 : record.quantity - retained
  const canSplit = surplusInTransit > 0 && !parent?.childIds && record?.status === 'in transit'
    ? Boolean(findBestSplitDestination(ledger, shelterId, record.item, surplusInTransit, record.priorityShelterId))
    : false
  const orphanSurplus = surplusInTransit > 0 && !parent?.childIds && record?.status === 'in transit' && !canSplit
    ? surplusInTransit
    : 0
  const childElsewhere = Boolean(!record && parent?.childIds?.some(cid => {
    const childBundle = ledger.bundles[cid]
    return childBundle?.shelterId && childBundle.shelterId !== shelterId
  }))
  const state: DemoState = {
    bundle: visible
      ? { item: record.item, quantity: record.quantity, status: record.status === 'missing' ? 'damaged' : record.status }
      : null,
    request: ledger.requests[shelterId] ?? null,
    events: ledger.events.filter(entry =>
      (!entry.bundleId || entry.bundleId === bundleId || entry.bundleId === deliveryId)
      && (!entry.shelterId || entry.shelterId === shelterId)
    ).map(entry => entry.event),
  }
  return {
    bundleId,
    shelterId,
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
    disputedStatus: visible ? (record.disputedStatus ?? null) : null,
    bufferPool: visible ? Boolean(record.bufferPool) : false,
    priorityShelterId: visible ? (record.priorityShelterId ?? null) : null,
    priorityReason: visible ? (record.priorityReason ?? null) : null,
    claimExpiresAt: visible && record.status === 'reserved' ? (record.claimExpiresAt ?? null) : null,
    reservationExpired: Boolean(visible && record.status === 'reserved' && isReservationExpired(record.claimExpiresAt, nowIso)),
    pickedUpAt: visible && record.status === 'in transit' ? (record.pickedUpAt ?? null) : null,
    inTransitMinutes: visible && record.status === 'in transit'
      ? computeInTransitElapsedMinutes(record.pickedUpAt, nowIso)
      : 0,
    inTransitLate: Boolean(visible && record.status === 'in transit' && isInTransitLate(record.pickedUpAt, nowIso)),
    matchRankings: visible ? computeMatchRankings(ledger, visibleShelters, record, nowIso) : [],
    assignedToMe: Boolean(visible && record.owner === caller.sub),
    bundleAtAnotherShelter: Boolean(!visible && (record || childElsewhere) && (caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer'))),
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
    item: Item
    requested: number
    incoming: number
    received: number
    needed: number
    urgency: Urgency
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
): ReconciliationSummary {
  if (!caller) return { groups: [], shelterNeeds: [] }
  const sheltersList = allShelters(ledger)
  const isNetworkWide = caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer')
  const groups: ReconciliationGroup[] = []

  for (const point of pointsList) {
    const rootBundle = ledger.bundles[point.id]
    const allLeaves = activeBundles(ledger).filter(({ id, bundle }) =>
      (id === point.id || bundle.parentId === point.id || id.startsWith(`${point.id}-`))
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
        status: bundle.status === 'missing' ? 'damaged' : bundle.status,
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
        const dest = findBestSplitDestination(ledger, bundle.shelterId!, bundle.item, surplus, bundle.priorityShelterId)
        nextAction = dest
          ? (retained === 0 ? `Volunteer: preview full reroute to ${dest.name}` : `Volunteer: preview ${retained} / ${surplus} split or relay`)
          : 'Coordinator: assign supervised yard return (return-pending)'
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
    const req = ledger.requests[shelter.id]
    if (!req) return []
    const demand = demandFor(ledger, shelter.id)
    return [{
      shelterId: shelter.id,
      shelterName: shelter.name,
      distanceKm: shelter.distanceKm,
      item: req.item,
      requested: demand.requested,
      incoming: demand.incoming,
      received: demand.received,
      needed: demand.needed,
      urgency: req.urgency ?? 'NORMAL',
    }]
  })

  return { groups, shelterNeeds }
}

function computeExceptionQueue(
  ledger: Ledger,
  caller: Identity | null,
  nowIso: string,
  escalationMinutesOverride?: string | number | null,
): DispatchException[] {
  if (!caller) return []
  const sheltersList = allShelters(ledger)
  const thresholdMs = resolveDurationMsOrDefault(escalationMinutesOverride, 30)
  const thresholdMin = Math.floor(thresholdMs / 60_000)
  const nowMs = Date.parse(nowIso)
  const seen = new Set<string>()
  const queue: DispatchException[] = []
  const shelterName = (id: ShelterId | null | undefined) =>
    sheltersList.find(s => s.id === id)?.name ?? (id ? `Shelter ${id}` : 'Yard')

  const pushException = (
    kind: DispatchException['kind'],
    bundleId: BundleId,
    shelterId: ShelterId | null,
    revision: number,
    whatChanged: string,
    holder: string,
    sinceIso: string | undefined,
    responsibleActor: DispatchException['responsibleActor'],
    nextAction: string,
    canSee: boolean,
  ) => {
    if (!canSee) return
    const id = `${kind}:${bundleId}:${revision}`
    if (seen.has(id)) return
    seen.add(id)

    const sinceMs = sinceIso ? Date.parse(sinceIso) : nowMs
    const ageMinutes = Number.isFinite(sinceMs) && Number.isFinite(nowMs) && nowMs > sinceMs
      ? Math.floor((nowMs - sinceMs) / 60_000)
      : 0
    const ack = ledger.exceptionsAck?.[id]
    const timedOut = !ack && ageMinutes >= thresholdMin
    const status: DispatchException['status'] = ack
      ? ack.status
      : timedOut
        ? 'escalated'
        : 'open'
    const escalatedToCoordinator = status === 'escalated'
    const effectiveActor: DispatchException['responsibleActor'] = escalatedToCoordinator
      ? 'Coordinator'
      : responsibleActor
    const privacySafeSummary = `[${kind.toUpperCase()}] ${bundleId} · ${whatChanged} · Holder: ${holder} · Action: ${nextAction}`

    queue.push({
      id,
      kind,
      bundleId,
      shelterId,
      revision,
      whatChanged,
      holder,
      ageMinutes,
      responsibleActor: effectiveActor,
      status,
      escalatedToCoordinator,
      nextAction,
      privacySafeSummary,
    })
  }

  const isNet = caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer')
  const latestEventAt = ledger.events.at(-1)?.event.at

  for (const { id, bundle } of activeBundles(ledger)) {
    const canSee = isNet || !bundle.shelterId || manages(caller, bundle.shelterId, ledger)
      || (bundle.heldAtShelterId != null && manages(caller, bundle.heldAtShelterId, ledger))
    if (bundle.status === 'in transit' && bundle.shelterId) {
      const retained = retainedQuantities(ledger, bundle.shelterId)[id] ?? 0
      const surplus = bundle.quantity - retained
      if (surplus > 0) {
        pushException(
          'changed_trip',
          id,
          bundle.shelterId,
          bundle.claimVersion ?? ledger.version,
          `${shelterName(bundle.shelterId)} reduced need; ${surplus} surplus in transit`,
          bundle.owner === caller.sub ? 'Volunteer (you)' : 'Assigned volunteer',
          bundle.pickedUpAt ?? latestEventAt,
          'Volunteer',
          'Preview split, request relay, or report failed handoff',
          canSee,
        )
      }
      if (isInTransitLate(bundle.pickedUpAt, nowIso)) {
        pushException(
          'missed_arrival',
          id,
          bundle.shelterId,
          bundle.claimVersion ?? ledger.version,
          `In transit past arrival check for ${shelterName(bundle.shelterId)}`,
          bundle.owner === caller.sub ? 'Volunteer (you)' : 'Assigned volunteer',
          bundle.pickedUpAt,
          'Volunteer',
          'Confirm receipt at shelter or escalate delay to coordinator',
          canSee,
        )
      }
    }
    if (bundle.heldAtShelterId && (bundle.status === 'available' || bundle.status === 'reserved')) {
      const expired = bundle.status === 'reserved' && isReservationExpired(bundle.claimExpiresAt, nowIso)
      if (expired || bundle.status === 'available') {
        pushException(
          'expiring_relay',
          id,
          bundle.heldAtShelterId,
          bundle.claimVersion ?? ledger.version,
          expired
            ? `Relay reservation expired at ${shelterName(bundle.heldAtShelterId)}`
            : `Relay stock (${bundle.quantity} units) waiting pickup at ${shelterName(bundle.heldAtShelterId)}`,
          `${shelterName(bundle.heldAtShelterId)} (relay storage)`,
          bundle.claimExpiresAt ?? latestEventAt,
          expired ? 'Coordinator' : 'Volunteer',
          expired ? 'Release expired relay hold' : 'Claim transferable relay stock',
          canSee,
        )
      }
    }
    if (bundle.status === 'return-pending') {
      const kind: DispatchException['kind'] = bundle.disputedStatus ? 'partial_dispute' : 'pending_return'
      pushException(
        kind,
        id,
        bundle.originShelterId ?? bundle.shelterId,
        bundle.claimVersion ?? ledger.version,
        bundle.disputedStatus
          ? `Partial receipt left ${bundle.quantity} units awaiting driver/evidence (${bundle.returnReason ?? 'dispute'})`
          : `Pending yard return: ${bundle.quantity} units (${bundle.returnReason ?? 'failed handoff'})`,
        bundle.owner === caller.sub ? 'Volunteer (you)' : 'Assigned volunteer',
        latestEventAt,
        bundle.disputedStatus === 'awaiting_driver_ack' ? 'Volunteer' : 'Coordinator',
        bundle.disputedStatus === 'awaiting_driver_ack'
          ? 'Driver must acknowledge remaining count in hand or flag missing'
          : 'Inspect & verify physical return at collection yard',
        canSee,
      )
    }
  }

  for (const shelter of sheltersList) {
    const req = ledger.requests[shelter.id]
    if (!req || req.urgency !== 'CRITICAL') continue
    const demand = demandFor(ledger, shelter.id)
    if (demand.needed <= 0) continue
    const win = shelterWindowCheck(ledger, shelter.id, nowIso)
    if (!win.open) continue
    const hasReservedOrTransit = activeBundles(ledger).some(({ bundle }) =>
      bundle.shelterId === shelter.id && (bundle.status === 'reserved' || bundle.status === 'in transit'))
    if (!hasReservedOrTransit) {
      const canSee = isNet || manages(caller, shelter.id, ledger)
      pushException(
        'unclaimed_critical',
        `REQ-${shelter.id}`,
        shelter.id,
        ledger.version,
        `Unclaimed CRITICAL need (${demand.needed} ${itemShortLabel(req.item)}) at ${shelter.name}`,
        'No volunteer assigned',
        latestEventAt,
        'Volunteer',
        'Claim matching bundle from collection yard',
        canSee,
      )
    }
  }

  return queue
}

function resolveDurationMsOrDefault(minutesOverride: string | number | null | undefined, fallbackMin: number): number {
  if (minutesOverride == null || minutesOverride === '') return fallbackMin * 60 * 1000
  const parsed = typeof minutesOverride === 'number' ? minutesOverride : Number(String(minutesOverride).trim())
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 24 * 60) return fallbackMin * 60 * 1000
  return parsed * 60 * 1000
}

export function dispatchSnapshot(
  ledger: Ledger,
  caller: Identity | null,
  nowIso = new Date().toISOString(),
  options?: { exceptionEscalationMinutes?: string | number | null },
) {
  const sheltersList = allShelters(ledger)
  const pointsList = allPoints(ledger)
  const visibleShelters = caller ? sheltersList.filter(shelter => canViewShelter(caller, shelter.id, ledger)) : []
  const selectableYardChildren = knownBundleIds(ledger).filter(id => {
    const entry = ledger.bundles[id]
    return entry && !entry.childIds && (id.endsWith('-BUFFER') || id.endsWith('-P1') || id.endsWith('-P2') || id.endsWith('-HOLD'))
  })
  const dispatchBundles = [...pointsList.map(point => point.id), ...selectableYardChildren]
  const routes = caller ? visibleShelters.flatMap(({ id }) =>
    dispatchBundles.map(bundleKey => routeFor(ledger, caller, visibleShelters, bundleKey, id, nowIso))) : []
  const originalRoute = routes.find(route => route.bundleId === 'BR-001' && route.shelterId === 'A')
  return {
    version: ledger.version,
    damagedTotal: ledger.damagedTotal ?? 0,
    missingTotal: ledger.missingTotal ?? 0,
    state: originalRoute?.state ?? initialState,
    assignedToMe: originalRoute?.assignedToMe ?? false,
    canRegister: caller?.groups.includes('Coordinator') ?? false,
    canVolunteer: caller?.groups.includes('Volunteer') ?? false,
    points: pointsList.map(({ id, name, pickupHours, landmark, gateNotes }) => ({
      id,
      name,
      ...(pickupHours ? { pickupHours } : {}),
      ...(landmark ? { landmark } : {}),
      ...(gateNotes ? { gateNotes } : {}),
    })),
    shelters: visibleShelters.map(({ id, name, distanceKm, pickupHours, landmark, gateNotes }) => {
      const meta = ledger.shelterMeta?.[id]
      const win = shelterWindowCheck(ledger, id, nowIso)
      return {
        id,
        name,
        distanceKm,
        canManage: caller ? manages(caller, id, ledger) : false,
        temporarilyClosed: Boolean(meta?.temporarilyClosed),
        windowOpen: win.open,
        acceptingUntil: meta?.acceptingUntil ?? null,
        lastConfirmedAt: meta?.lastConfirmedAt ?? null,
        nextConfirmationDue: meta?.nextConfirmationDue ?? null,
        pickupHours: meta?.pickupHours ?? pickupHours ?? null,
        landmark: meta?.landmark ?? landmark ?? null,
        gateNotes: meta?.gateNotes ?? gateNotes ?? null,
      }
    }),
    routes,
    reconciliation: computeReconciliation(ledger, caller, visibleShelters, pointsList),
    exceptions: computeExceptionQueue(ledger, caller, nowIso, options?.exceptionEscalationMinutes),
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

const MAX_LEDGER_EVENTS = 10_000
function ledgerFull(count: number): boolean {
  return count > MAX_LEDGER_EVENTS
}

function reviseRequest(
  ledger: Ledger,
  shelterId: ShelterId,
  requestedTotal: number | null | undefined,
  at: string,
  urgency?: string | null,
): Result {
  const request = ledger.requests[shelterId]
  if (requestedTotal == null || !Number.isSafeInteger(requestedTotal) || requestedTotal < 0) {
    return reject('INVALID_INPUT', 'Enter a nonnegative whole requested total.')
  }
  if (!request) return reject('INVALID_TRANSITION', 'Open the shelter request before revising it.')
  if (urgency != null && !isValidUrgency(urgency)) {
    return reject('INVALID_INPUT', 'Choose a valid request urgency level.')
  }
  if (requestedTotal < demandFor(ledger, shelterId).received) {
    return reject('INVALID_INPUT', 'The requested total cannot be below confirmed receipts.')
  }
  const nextUrgency: Urgency | undefined = urgency != null ? urgency : request.urgency
  if (requestedTotal === request.requested && (urgency == null || urgency === (request.urgency ?? 'NORMAL'))) {
    return reject('INVALID_TRANSITION', 'The requested total is already set to this quantity.')
  }

  const label = requestedTotal !== request.requested
    ? `Request revised from ${request.requested} to ${requestedTotal}${nextUrgency ? ` (${urgencyTag(nextUrgency)})` : ''}`
    : `Urgency updated to ${urgencyTag(nextUrgency ?? 'NORMAL')}`
  const next: Ledger = {
    version: ledger.version + 1,
    bundles: { ...ledger.bundles },
    requests: {
      ...ledger.requests,
      [shelterId]: {
        item: request.item,
        requested: requestedTotal,
        ...(nextUrgency ? { urgency: nextUrgency } : {}),
      },
    },
    ...ledgerMeta(ledger),
    events: [...ledger.events, {
      shelterId,
      event: { actor: 'Shelter manager', label, at },
    }],
  }
  const retained = retainedQuantities(next, shelterId)
  for (const { id, bundle } of activeBundles(next)) {
    if (bundle.shelterId === shelterId && bundle.status === 'reserved' && retained[id] === 0) {
      next.bundles[id] = {
        item: bundle.item,
        quantity: bundle.quantity,
        status: 'available',
        owner: null,
        shelterId: null,
        ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
        ...(bundle.heldAtShelterId ? { heldAtShelterId: bundle.heldAtShelterId } : {}),
      }
      next.events.push({
        bundleId: id, shelterId,
        event: { actor: 'Shelter manager', label: 'Reservation released after the shelter request changed', at },
      })
    } else if (bundle.shelterId === shelterId && bundle.status === 'in transit' && bundle.relayStatus
      && retained[id] !== undefined && bundle.quantity - retained[id] <= 0) {
      const { relayStatus: _cleared, ...rest } = bundle
      next.bundles[id] = rest
    }
  }
  if (ledgerFull(next.events.length)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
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

export function proposeSplit(ledger: Ledger, caller: Identity, target: Target): { ok: true; plan: SplitPlan } | Rejection {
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
  const destination = findBestSplitDestination(ledger, shelterId, bundle.item, destinationQuantity, bundle.priorityShelterId)
  if (!destination) return reject('NO_MATCH', 'No other shelter can accept the full surplus. Keep the bundle in your custody and contact the coordinator.')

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
  const result = proposeSplit(ledger, caller, target)
  if (!result.ok) return result
  const plan = result.plan
  if (plan.destinationShelterId !== destinationShelterId) {
    return reject('INVALID_INPUT', 'Choose the destination from the split preview.')
  }
  const isFullReroute = plan.sourceQuantity === 0
  const neededEvents = isFullReroute ? 1 : 2
  if (ledgerFull(ledger.events.length + neededEvents)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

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
    ...(parent.pickedUpAt ? { pickedUpAt: parent.pickedUpAt } : {}),
    ...(claimVersion !== undefined ? { claimVersion } : {}),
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
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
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
  if (ledgerFull(ledger.events.length + 2)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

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
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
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
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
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
  ledger: Ledger, target: Target, returnedQuantity: number | null | undefined, at: string, evidenceNote?: string | null,
): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'return-pending') {
    return reject('INVALID_TRANSITION', 'Only return-pending stock can be verified at the yard.')
  }
  if (bundle.disputedStatus === 'awaiting_driver_ack') {
    return reject(
      'INVALID_TRANSITION',
      'The assigned driver must acknowledge the remaining count in hand before closing unresolved units.',
    )
  }
  if (bundle.disputedStatus === 'disputed' && !(evidenceNote ?? '').trim()) {
    return reject(
      'INVALID_INPUT',
      'A verification evidence note is required before closing disputed units.',
    )
  }
  if (returnedQuantity == null || !Number.isSafeInteger(returnedQuantity) || returnedQuantity < 0 || returnedQuantity > bundle.quantity) {
    return reject('INVALID_INPUT', `Enter returned usable units between 0 and ${bundle.quantity}.`)
  }
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

  const damagedDelta = bundle.quantity - returnedQuantity
  const nextBundle: Bundle = returnedQuantity > 0
    ? {
        item: bundle.item,
        quantity: returnedQuantity,
        status: 'available',
        owner: null,
        shelterId: null,
        ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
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
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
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
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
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

function overridePriority(
  ledger: Ledger, target: Target, at: string, priorityReason?: string | null,
): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'available') {
    return reject('INVALID_TRANSITION', 'Priority override only applies to an available bundle.')
  }
  const win = shelterWindowCheck(ledger, target.shelterId, at)
  if (!win.open) {
    return reject('INVALID_TRANSITION', win.reason)
  }
  const req = ledger.requests[target.shelterId]
  if (!req || req.item !== bundle.item || demandFor(ledger, target.shelterId).needed < bundle.quantity) {
    return reject('INVALID_TRANSITION', 'Override requires an eligible shelter request that fits the full bundle.')
  }
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
  const reason = (priorityReason ?? '').trim().slice(0, 120)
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
          ...(reason ? { priorityReason: reason } : {}),
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, {
        bundleId: target.bundleId,
        shelterId: target.shelterId,
        event: {
          actor: 'Coordinator',
          label: reason
            ? `Priority override: ${shelterName} pinned as #1 match (${reason})`
            : `Priority override: ${shelterName} pinned as #1 match`,
          at,
        },
      }],
    },
  }
}

function updateShelterStatus(
  ledger: Ledger,
  shelterId: ShelterId,
  at: string,
  extra?: CommandArgs,
): Result {
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
  const existing = ledger.shelterMeta?.[shelterId] ?? {}
  const nextClosed = extra?.temporarilyClosed !== undefined && extra?.temporarilyClosed !== null
    ? Boolean(extra.temporarilyClosed)
    : existing.temporarilyClosed
  const nextUntil = extra?.acceptingUntil !== undefined ? extra.acceptingUntil : existing.acceptingUntil
  const nextNotes = extra?.gateNotes !== undefined ? extra.gateNotes : existing.gateNotes
  const nextDueMs = Date.parse(at)
  const nextConfirmationDue = Number.isFinite(nextDueMs) ? new Date(nextDueMs + 2 * 60 * 60 * 1000).toISOString() : null
  const shelterName = allShelters(ledger).find(item => item.id === shelterId)?.name ?? shelterId
  const nextMeta: Partial<Record<ShelterId, ShelterStatusMeta>> = {
    ...(ledger.shelterMeta ?? {}),
    [shelterId]: {
      ...existing,
      temporarilyClosed: Boolean(nextClosed),
      acceptingUntil: nextUntil ?? null,
      lastConfirmedAt: at,
      nextConfirmationDue,
      ...(nextNotes !== undefined ? { gateNotes: nextNotes } : {}),
    },
  }
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      shelterMeta: nextMeta,
      events: [...ledger.events, {
        shelterId,
        event: {
          actor: 'Shelter manager',
          label: nextClosed
            ? `${shelterName} marked temporarily closed for night shift`
            : `${shelterName} confirmed readiness${nextUntil ? ` (accepting until ${nextUntil})` : ''}`,
          at,
        },
      }],
    },
  }
}

function ackException(
  ledger: Ledger,
  caller: Identity,
  target: Target,
  at: string,
  extra?: CommandArgs,
): Result {
  const exceptionId = (extra?.exceptionId ?? '').trim()
  const decision = extra?.exceptionDecision === 'declined' ? 'declined' : 'acknowledged'
  if (!exceptionId) return reject('INVALID_INPUT', 'Specify an exception ID to acknowledge.')
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')
  const note = (extra?.returnReason ?? '').trim().slice(0, 120)
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: ledger.bundles,
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      exceptionsAck: {
        ...(ledger.exceptionsAck ?? {}),
        [exceptionId]: {
          status: decision,
          by: caller.sub,
          at,
          ...(note ? { note } : {}),
        },
      },
      events: [...ledger.events, {
        bundleId: target.bundleId,
        shelterId: target.shelterId,
        event: {
          actor: caller.groups.includes('Coordinator') ? 'Coordinator' : caller.groups.includes('Volunteer') ? 'Volunteer' : 'Shelter manager',
          label: `Exception ${decision}: ${exceptionId}${note ? ` (${note})` : ''}`,
          at,
        },
      }],
    },
  }
}

function partialReceive(
  ledger: Ledger,
  target: Target,
  receivedQuantity: number | null | undefined,
  at: string,
): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'in transit' || bundle.shelterId !== target.shelterId) {
    return reject('INVALID_TRANSITION', 'Partial receipt requires an active in-transit bundle for this shelter.')
  }
  if (receivedQuantity == null || !Number.isSafeInteger(receivedQuantity) || receivedQuantity < 1 || receivedQuantity >= bundle.quantity) {
    return reject('INVALID_INPUT', `Enter accepted quantity between 1 and ${bundle.quantity - 1}.`)
  }
  const retained = retainedQuantities(ledger, target.shelterId)[target.bundleId] ?? 0
  if (receivedQuantity > retained) {
    return reject('INVALID_INPUT', `Shelter only needs ${retained} from this delivery.`)
  }
  if (ledgerFull(ledger.events.length + 2)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

  const remainder = bundle.quantity - receivedQuantity
  const recvId = `${target.bundleId}-RECV`
  const holdId = `${target.bundleId}-HOLD`
  const shelterName = allShelters(ledger).find(s => s.id === target.shelterId)?.name ?? target.shelterId
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: { ...bundle, childIds: [recvId, holdId] },
        [recvId]: {
          item: bundle.item,
          quantity: receivedQuantity,
          shelterId: target.shelterId,
          owner: null,
          status: 'delivered',
          parentId: target.bundleId,
        },
        [holdId]: {
          item: bundle.item,
          quantity: remainder,
          shelterId: null,
          originShelterId: target.shelterId,
          owner: bundle.owner,
          status: 'return-pending',
          parentId: target.bundleId,
          disputedStatus: 'awaiting_driver_ack',
          returnReason: `Partial acceptance at ${shelterName}: ${receivedQuantity} received, ${remainder} awaiting driver confirmation`,
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      events: [
        ...ledger.events,
        {
          bundleId: recvId,
          shelterId: target.shelterId,
          event: { actor: 'Shelter manager', label: `Partial receipt confirmed: ${receivedQuantity} of ${bundle.quantity} accepted at ${shelterName}`, at },
        },
        {
          bundleId: holdId,
          event: { actor: 'Shelter manager', label: `Remaining ${remainder} units kept with driver (awaiting acknowledgement)`, at },
        },
      ],
    },
  }
}

function ackPartialCustody(
  ledger: Ledger,
  caller: Identity,
  target: Target,
  at: string,
  extra?: CommandArgs,
): Result {
  const bundle = ledger.bundles[target.bundleId]
  if (!bundle || bundle.childIds || bundle.status !== 'return-pending' || !bundle.disputedStatus) {
    return reject('INVALID_TRANSITION', 'Select an unacknowledged partial-receipt remainder.')
  }
  if (bundle.owner !== caller.sub) {
    return reject('FORBIDDEN', 'A second account cannot close or acknowledge another driver’s unresolved units.')
  }
  const missingQty = extra?.missingQuantity ?? 0
  if (!Number.isSafeInteger(missingQty) || missingQty < 0 || missingQty > bundle.quantity) {
    return reject('INVALID_INPUT', `Missing units must be between 0 and ${bundle.quantity}.`)
  }
  const note = (extra?.returnReason ?? '').trim()
  if (missingQty > 0 && !note) {
    return reject('INVALID_INPUT', 'Provide an evidence note explaining missing or disputed units.')
  }
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

  const remainingInHand = bundle.quantity - missingQty
  const nextStatus = remainingInHand === 0 ? 'missing' : 'return-pending'
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [target.bundleId]: {
          ...bundle,
          quantity: remainingInHand,
          status: nextStatus,
          disputedStatus: missingQty > 0 ? 'disputed' : 'driver_confirmed',
          returnReason: note || `Driver acknowledged ${remainingInHand} units in hand for return`,
          ...(remainingInHand === 0 ? { owner: null } : {}),
        },
      },
      requests: ledger.requests,
      ...ledgerMeta(ledger),
      missingTotal: (ledger.missingTotal ?? 0) + missingQty,
      events: [...ledger.events, {
        bundleId: target.bundleId,
        ...(bundle.originShelterId ? { shelterId: bundle.originShelterId } : {}),
        event: {
          actor: 'Volunteer',
          label: missingQty > 0
            ? `Disputed partial custody: ${remainingInHand} in hand, ${missingQty} recorded as missing (${note})`
            : `Volunteer acknowledged ${remainingInHand} remaining units in hand`,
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
  if (ledgerFull(ledger.events.length + needsEvents)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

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
  if (ledgerFull(ledger.events.length + 2)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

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

function expireReservation(ledger: Ledger, target: Target, at: string): Result {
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
  if (!isReservationExpired(bundle.claimExpiresAt, at)) {
    return reject('INVALID_TRANSITION', 'Reservation is still inside its 45-minute hold window.')
  }
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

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
          label: bundle.heldAtShelterId
            ? `Reservation expired without pickup; relay stock returned to Shelter ${bundle.heldAtShelterId}`
            : 'Reservation expired after hold without pickup; bundle returned to pickup location',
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
  receivedQuantity?: number | null
  missingQuantity?: number | null
  temporarilyClosed?: boolean | null
  acceptingUntil?: string | null
  gateNotes?: string | null
  priorityReason?: string | null
  exceptionId?: string | null
  exceptionDecision?: string | null
  reservationTtlMinutes?: string | number | null
  exceptionEscalationMinutes?: string | number | null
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
  if (action === 'addPoint') return addPoint(ledger, extra?.hubName, at)
  if (action === 'addShelter') return addShelter(ledger, extra?.hubName, extra?.distanceKm, extra?.managerGroup, at)
  if (action === 'overridePriority') return overridePriority(ledger, target, at, extra?.priorityReason)
  if (action === 'updateShelterStatus') return updateShelterStatus(ledger, shelterId, at, extra)
  if (action === 'ackException') return ackException(ledger, caller, target, at, extra)
  if (action === 'partialReceive') return partialReceive(ledger, target, extra?.receivedQuantity, at)
  if (action === 'ackPartialCustody') {
    return ackPartialCustody(ledger, caller, target, at, { ...extra, returnReason: extra?.returnReason ?? returnReason })
  }
  if (action === 'routeToBuffer') return routeToBuffer(ledger, target, at)
  if (action === 'repackBundle') return repackBundle(ledger, target, extra?.splitQuantity, at)
  if (action === 'expireReservation') return expireReservation(ledger, target, at)
  if (action === 'reviseRequest') return reviseRequest(ledger, shelterId, requestedTotal, at, extra?.urgency)
  if (action === 'acceptSplit') {
    if (!destinationShelterId) return reject('INVALID_INPUT', 'Choose the destination from the split preview.')
    if (!shelterWindowCheck(ledger, destinationShelterId, at).open) {
      return reject('INVALID_TRANSITION', 'Destination shelter closed or stopped accepting deliveries.')
    }
    return acceptSplit(ledger, caller, target, destinationShelterId, at)
  }
  if (action === 'requestRelay') return requestRelay(ledger, caller, target, at)
  if (action === 'confirmRelay') return confirmRelay(ledger, target, at)
  if (action === 'refuseRelay') return refuseRelay(ledger, target, at)
  if (action === 'reportFailedHandoff') return reportFailedHandoff(ledger, caller, target, returnReason, at)
  if (action === 'verifyReturn') return verifyReturn(ledger, target, returnedQuantity, at, returnReason)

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
  if (action === 'receive' && bundle?.status === 'in transit'
    && (retainedQuantities(ledger, shelterId)[bundleId] ?? 0) < bundle.quantity) {
    return reject('INVALID_TRANSITION', 'Review the revised delivery quantity before recording receipt.')
  }
  if (ledgerFull(ledger.events.length + 1)) return reject('DEMO_LIMIT', 'Event archive threshold reached.')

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
              actor: 'Coordinator',
              label: bundle.heldAtShelterId
                ? `Reservation expired without pickup; relay pickup released at Shelter ${bundle.heldAtShelterId}`
                : 'Reservation expired without pickup; pickup released to pickup location',
              at,
            },
          }],
        },
      }
    }
    const req = ledger.requests[shelterId]
    const retained = retainedQuantities(ledger, shelterId)[bundleId] ?? 0
    if (!req || req.item !== bundle.item || retained < bundle.quantity) {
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
              ...(bundle.heldAtShelterId ? { heldAtShelterId: bundle.heldAtShelterId } : {}),
              ...(bundle.bufferPool ? { bufferPool: true } : {}),
            },
          },
          requests: ledger.requests,
          ...ledgerMeta(ledger),
          events: [...ledger.events, {
            bundleId,
            shelterId,
            event: { actor: 'Volunteer', label: 'Claim released at pickup because destination demand no longer fits', at },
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
  if (rawUrgency != null && !isValidUrgency(rawUrgency)) {
    return reject('INVALID_INPUT', 'Choose a valid urgency level.')
  }

  const state: DemoState = {
    ...initialState,
    bundle: requestOnly || !bundle ? null : {
      item: bundle.item,
      quantity: bundle.quantity,
      status: bundle.status === 'missing' ? 'damaged' : bundle.status,
    },
    request: stockOnly ? null : ledger.requests[shelterId] ?? null,
  }
  if (action === 'claim') {
    const win = shelterWindowCheck(ledger, shelterId, at)
    if (!win.open) {
      return reject('INVALID_TRANSITION', win.reason)
    }
    if (bundle && state.request && bundle.quantity > demandFor(ledger, shelterId).needed) {
      return reject('INVALID_TRANSITION', 'The whole bundle must fit the shelter’s remaining need.')
    }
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
  const claimVersion = action === 'claim' ? ledger.version + 1 : bundle?.claimVersion
  const reservationTtlMs = resolveReservationTtlMs(extra?.reservationTtlMinutes)
  const claimExpiry = savedBundle?.status === 'reserved'
    ? (action === 'claim' ? computeClaimExpiry(at, reservationTtlMs) : bundle?.claimExpiresAt)
    : undefined
  const claimedAt = savedBundle?.status === 'reserved'
    ? (action === 'claim' ? at : bundle?.claimedAt)
    : undefined
  const pickedUpAt = savedBundle?.status === 'in transit'
    ? (action === 'pickup' ? at : bundle?.pickedUpAt)
    : undefined
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: savedBundle ? {
        ...ledger.bundles,
        [bundleId]: {
          item: savedBundle.item,
          quantity: savedBundle.quantity,
          status: savedBundle.status,
          ...(savedBundle.status !== 'available' && claimVersion !== undefined ? { claimVersion } : {}),
          ...(claimedAt ? { claimedAt } : {}),
          ...(claimExpiry ? { claimExpiresAt: claimExpiry } : {}),
          ...(pickedUpAt ? { pickedUpAt } : {}),
          ...(bundle?.parentId ? { parentId: bundle.parentId } : {}),
          ...(bundle?.heldAtShelterId && (savedBundle.status === 'available' || savedBundle.status === 'reserved')
            ? { heldAtShelterId: bundle.heldAtShelterId }
            : {}),
          ...(bundle?.priorityShelterId && savedBundle.status === 'available' ? { priorityShelterId: bundle.priorityShelterId } : {}),
          ...(bundle?.bufferPool ? { bufferPool: true } : {}),
          owner: action === 'claim' ? caller.sub : action === 'release' ? null : bundle?.owner ?? null,
          shelterId: savedBundle.status === 'available' ? null : shelterId,
        },
      } : ledger.bundles,
      requests: requestOnly && result.state.request
        ? { ...ledger.requests, [shelterId]: result.state.request }
        : ledger.requests,
      ...ledgerMeta(ledger),
      events: [...ledger.events, entry],
    },
  }
}
