import { applyAction, initialState, type Action, type DemoState } from '@raahat/workflow'

export const points = [
  { id: 'BR-001', name: 'Community collection point' },
  { id: 'BR-002', name: 'Neighbourhood collection point' },
] as const

export const shelters = [
  { id: 'A', name: 'Community night shelter', group: 'ShelterManager' },
  { id: 'B', name: 'Neighbourhood night shelter', group: 'ShelterManagerB' },
] as const

type RootBundleId = typeof points[number]['id']
export type ShelterId = typeof shelters[number]['id']
type SplitBundleId = `${RootBundleId}-${ShelterId}`
type RelayBundleId = `${RootBundleId}-RELAY`
export type BundleId = RootBundleId | SplitBundleId | RelayBundleId
export type CommandName =
  | 'register' | 'request' | 'claim' | 'release' | 'pickup' | 'receive'
  | 'reviseRequest' | 'acceptSplit' | 'requestRelay' | 'confirmRelay' | 'refuseRelay'
  | 'reportFailedHandoff' | 'verifyReturn'
export type Identity = { sub: string; groups: string[] }
export type Target = { bundleId: BundleId; shelterId: ShelterId }
type ScopedEvents = DemoState['events']
export type RelayStatus = 'requested' | 'refused' | 'stored'

const splitBundleId = (bundleId: RootBundleId, shelterId: ShelterId): SplitBundleId => `${bundleId}-${shelterId}`
const relayBundleId = (bundleId: RootBundleId): RelayBundleId => `${bundleId}-RELAY`
const bundleIds: readonly BundleId[] = points.flatMap(({ id }) => [
  id, ...shelters.map(shelter => splitBundleId(id, shelter.id)), relayBundleId(id),
])

type Bundle = NonNullable<DemoState['bundle']> & {
  shelterId: ShelterId | null
  owner: string | null
  claimVersion?: number
  parentId?: RootBundleId
  childIds?: [SplitBundleId, SplitBundleId | RelayBundleId]
  heldAtShelterId?: ShelterId
  relayStatus?: RelayStatus
  returnReason?: string
}

export interface Ledger {
  version: number
  bundles: Partial<Record<BundleId, Bundle>>
  requests: Partial<Record<ShelterId, NonNullable<DemoState['request']>>>
  damagedTotal?: number
  events: Array<{ bundleId?: BundleId; shelterId?: ShelterId; event: ScopedEvents[number] }>
}

type LegacyRun = { version: number; state: DemoState; owner: string | null }
export type StoredLedger = Ledger | LegacyRun

export const emptyLedger: Ledger = { version: 0, bundles: {}, requests: {}, events: [] }
export const dispatchGroups = ['Coordinator', 'Volunteer', ...shelters.map(shelter => shelter.group)]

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

export function findTarget(bundleId: string, shelterId: string): Target | undefined {
  const bundle = bundleIds.find(id => id === bundleId)
  const shelter = findShelter(shelterId)
  return bundle && shelter ? { bundleId: bundle, shelterId: shelter } : undefined
}

export const findShelter = (shelterId: string) => shelters.find(shelter => shelter.id === shelterId)?.id

function canViewShelter(caller: Identity, shelterId: ShelterId) {
  return caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer')
    || manages(caller, shelterId)
}

function manages(caller: Identity, shelterId: ShelterId) {
  return shelters.some(shelter => shelter.id === shelterId && caller.groups.includes(shelter.group))
}

export function canCommand(caller: Identity, action: CommandName, shelterId: ShelterId) {
  switch (action) {
    case 'register':
    case 'verifyReturn': return caller.groups.includes('Coordinator')
    case 'request':
    case 'reviseRequest':
    case 'confirmRelay':
    case 'refuseRelay':
    case 'receive': return manages(caller, shelterId)
    case 'claim':
    case 'release':
    case 'pickup':
    case 'requestRelay':
    case 'reportFailedHandoff':
    case 'acceptSplit': return caller.groups.includes('Volunteer')
    default: return false
  }
}

function activeBundles(ledger: Ledger) {
  return bundleIds.flatMap(id => {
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

function routeFor(ledger: Ledger, caller: Identity, bundleId: RootBundleId, shelterId: ShelterId) {
  const parent = ledger.bundles[bundleId]
  const splitId = splitBundleId(bundleId, shelterId)
  const relayId = relayBundleId(bundleId)
  const deliveryId = parent?.childIds
    ? ledger.bundles[splitId]
      ? splitId
      : parent.childIds.includes(relayId)
        ? relayId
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
  const state: DemoState = {
    bundle: visible ? { item: record.item, quantity: record.quantity, status: record.status } : null,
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
    surplusInTransit: retained === undefined || !record ? 0 : record.quantity - retained,
    heldAtShelterId: visible && (record.status === 'available' || record.status === 'reserved')
      ? record.heldAtShelterId ?? null
      : null,
    relayStatus: visible ? (record.relayStatus ?? parent?.relayStatus ?? null) : (parent?.relayStatus ?? null),
    relayHeldQuantity: relayHeld ? relayHeld.bundle.quantity : 0,
    returnReason: visible ? (record.returnReason ?? null) : null,
    assignedToMe: Boolean(visible && record.owner === caller.sub),
    bundleAtAnotherShelter: Boolean(!visible && record && (caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer'))),
  }
}

export function dispatchSnapshot(ledger: Ledger, caller: Identity | null) {
  const visibleShelters = caller ? shelters.filter(shelter => canViewShelter(caller, shelter.id)) : []
  const routes = caller ? visibleShelters.flatMap(({ id }) =>
    points.map(point => routeFor(ledger, caller, point.id, id))) : []
  const originalRoute = routes.find(route => route.bundleId === 'BR-001' && route.shelterId === 'A')
  return {
    version: ledger.version,
    damagedTotal: ledger.damagedTotal ?? 0,
    state: originalRoute?.state ?? initialState,
    assignedToMe: originalRoute?.assignedToMe ?? false,
    canRegister: caller?.groups.includes('Coordinator') ?? false,
    canVolunteer: caller?.groups.includes('Volunteer') ?? false,
    shelters: visibleShelters.map(({ id, name }) => ({ id, name, canManage: caller ? manages(caller, id) : false })),
    routes,
  }
}

export type DispatchSnapshot = ReturnType<typeof dispatchSnapshot>

type Rejection = { ok: false; code: string; message: string }
type Result = { ok: true; ledger: Ledger } | Rejection

function reject(code: string, message: string): Rejection {
  return { ok: false, code, message }
}

function reviseRequest(ledger: Ledger, shelterId: ShelterId, requestedTotal: number | null | undefined, at: string): Result {
  const request = ledger.requests[shelterId]
  if (requestedTotal == null || !Number.isSafeInteger(requestedTotal) || requestedTotal < 0) {
    return reject('INVALID_INPUT', 'Enter a nonnegative whole requested total.')
  }
  if (!request) return reject('INVALID_TRANSITION', 'Open the shelter request before revising it.')
  if (requestedTotal < demandFor(ledger, shelterId).received) {
    return reject('INVALID_INPUT', 'The requested total cannot be below confirmed receipts.')
  }
  if (requestedTotal === request.requested) {
    return reject('INVALID_TRANSITION', 'The requested total is already set to this quantity.')
  }

  const next: Ledger = {
    version: ledger.version + 1,
    bundles: { ...ledger.bundles },
    requests: { ...ledger.requests, [shelterId]: { ...request, requested: requestedTotal } },
    events: [...ledger.events, {
      shelterId,
      event: { actor: 'Shelter manager', label: `Request revised from ${request.requested} to ${requestedTotal}`, at },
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
  if (next.events.length > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')
  return { ok: true, ledger: next }
}

export interface SplitPlan {
  version: number
  bundleId: RootBundleId
  sourceShelterId: ShelterId
  sourceQuantity: number
  destinationShelterId: ShelterId
  destinationQuantity: number
}

export function proposeSplit(ledger: Ledger, caller: Identity, target: Target): { ok: true; plan: SplitPlan } | Rejection {
  const { bundleId, shelterId } = target
  if (!canCommand(caller, 'acceptSplit', shelterId)) return reject('FORBIDDEN', 'Only the assigned volunteer can plan a split.')
  const root = points.find(point => point.id === bundleId)
  const bundle = ledger.bundles[bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== shelterId || bundle.status !== 'in transit') {
    return reject('INVALID_TRANSITION', 'Select an unsplit bundle in transit to this shelter.')
  }
  if (bundle.owner !== caller.sub) return reject('FORBIDDEN', 'Only the assigned volunteer can plan a split.')

  const sourceQuantity = retainedQuantities(ledger, shelterId)[bundleId] ?? 0
  const destinationQuantity = bundle.quantity - sourceQuantity
  if (sourceQuantity <= 0 || destinationQuantity <= 0) {
    return reject('INVALID_TRANSITION', 'A split requires a positive quantity at the current shelter and a surplus.')
  }
  const destination = shelters.find(({ id }) => id !== shelterId && ledger.requests[id]?.item === bundle.item
    && demandFor(ledger, id).needed >= destinationQuantity)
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
  if (ledger.events.length + 2 > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')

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
    ...(claimVersion !== undefined ? { claimVersion } : {}),
  })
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
      events: [...ledger.events, ...splitEvents],
    },
  }
}

function requestRelay(ledger: Ledger, caller: Identity, target: Target, at: string): Result {
  const root = points.find(point => point.id === target.bundleId)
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
  if (ledger.events.length + 1 > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [root.id]: { ...bundle, relayStatus: 'requested' },
      },
      requests: ledger.requests,
      events: [...ledger.events, {
        bundleId: root.id,
        shelterId: target.shelterId,
        event: { actor: 'Volunteer', label: `Relay requested: ${sourceQuantity} for shelter + ${surplus} temporary storage`, at },
      }],
    },
  }
}

function confirmRelay(ledger: Ledger, target: Target, at: string): Result {
  const root = points.find(point => point.id === target.bundleId)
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
  if (ledger.events.length + 2 > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')

  const sourceId = splitBundleId(root.id, target.shelterId)
  const relayId = relayBundleId(root.id)
  const shelterName = shelters.find(item => item.id === target.shelterId)?.name ?? target.shelterId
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
  const root = points.find(point => point.id === target.bundleId)
  const bundle = ledger.bundles[target.bundleId]
  if (!root || !bundle || bundle.childIds || bundle.shelterId !== target.shelterId
    || bundle.status !== 'in transit' || bundle.relayStatus !== 'requested') {
    return reject('INVALID_TRANSITION', 'No relay storage request is waiting at this shelter.')
  }
  if (ledger.events.length + 1 > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: {
        ...ledger.bundles,
        [root.id]: { ...bundle, relayStatus: 'refused' },
      },
      requests: ledger.requests,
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
  if (ledger.events.length + 1 > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')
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
      ...(ledger.damagedTotal ? { damagedTotal: ledger.damagedTotal } : {}),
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
  if (returnedQuantity == null || !Number.isSafeInteger(returnedQuantity) || returnedQuantity < 0 || returnedQuantity > bundle.quantity) {
    return reject('INVALID_INPUT', `Enter returned usable units between 0 and ${bundle.quantity}.`)
  }
  if (ledger.events.length + 1 > 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')

  const damagedDelta = bundle.quantity - returnedQuantity
  const nextBundle: Bundle = returnedQuantity > 0
    ? {
        item: bundle.item,
        quantity: returnedQuantity,
        status: 'available',
        owner: null,
        shelterId: null,
        ...(bundle.parentId ? { parentId: bundle.parentId } : {}),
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

export function applyCommand(
  ledger: Ledger, caller: Identity, action: CommandName, target: Target, at: string,
  requestedTotal?: number | null, destinationShelterId?: ShelterId,
  returnReason?: string | null, returnedQuantity?: number | null,
): Result {
  const { bundleId, shelterId } = target
  if (!canCommand(caller, action, shelterId)) return reject('FORBIDDEN', 'This action requires the assigned demo role.')
  if (action === 'reviseRequest') return reviseRequest(ledger, shelterId, requestedTotal, at)
  if (action === 'acceptSplit') {
    if (!destinationShelterId) return reject('INVALID_INPUT', 'Choose the destination from the split preview.')
    return acceptSplit(ledger, caller, target, destinationShelterId, at)
  }
  if (action === 'requestRelay') return requestRelay(ledger, caller, target, at)
  if (action === 'confirmRelay') return confirmRelay(ledger, target, at)
  if (action === 'refuseRelay') return refuseRelay(ledger, target, at)
  if (action === 'reportFailedHandoff') return reportFailedHandoff(ledger, caller, target, returnReason, at)
  if (action === 'verifyReturn') return verifyReturn(ledger, target, returnedQuantity, at)

  const bundle = ledger.bundles[bundleId]
  const requestOnly = action === 'request'
  const stockOnly = action === 'register'
  if (!requestOnly && !stockOnly && bundle?.childIds) {
    return reject('INVALID_TRANSITION', 'This bundle was split. Select its delivery bundle.')
  }
  if ((requestOnly || stockOnly) && !points.some(({ id }) => id === bundleId)) {
    return reject('INVALID_TRANSITION', 'This action requires an original bundle.')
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
  if (ledger.events.length >= 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')

  if (action === 'pickup' && bundle?.status === 'reserved') {
    const req = ledger.requests[shelterId]
    const retained = retainedQuantities(ledger, shelterId)[bundleId] ?? 0
    if (!req || req.item !== bundle.item || retained < bundle.quantity) {
      return {
        ok: true,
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
            },
          },
          requests: ledger.requests,
          events: [...ledger.events, {
            bundleId,
            shelterId,
            event: { actor: 'Volunteer', label: 'Claim released at pickup because destination demand no longer fits', at },
          }],
        },
      }
    }
  }

  const state: DemoState = {
    ...initialState,
    bundle: requestOnly ? null : bundle ?? null,
    request: stockOnly ? null : ledger.requests[shelterId] ?? null,
  }
  if (action === 'claim' && bundle && state.request && bundle.quantity > demandFor(ledger, shelterId).needed) {
    return reject('INVALID_TRANSITION', 'The whole bundle must fit the shelter’s remaining need.')
  }
  const command: Action = action === 'register' || action === 'request'
    ? { type: action, item: 'BLANKET', quantity: 20 }
    : { type: action }
  const result = applyAction(state, command, at)
  if (!result.ok) return reject('INVALID_TRANSITION', result.message)

  const event = result.state.events[0]
  const entry = requestOnly ? { shelterId, event } : stockOnly ? { bundleId, event } : { bundleId, shelterId, event }
  const savedBundle = result.state.bundle
  const claimVersion = action === 'claim' ? ledger.version + 1 : bundle?.claimVersion
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: savedBundle ? {
        ...ledger.bundles,
        [bundleId]: {
          ...savedBundle,
          ...(savedBundle.status !== 'available' && claimVersion !== undefined ? { claimVersion } : {}),
          ...(bundle?.parentId ? { parentId: bundle.parentId } : {}),
          ...(bundle?.heldAtShelterId && (savedBundle.status === 'available' || savedBundle.status === 'reserved')
            ? { heldAtShelterId: bundle.heldAtShelterId }
            : {}),
          owner: action === 'claim' ? caller.sub : action === 'release' ? null : bundle?.owner ?? null,
          shelterId: savedBundle.status === 'available' ? null : shelterId,
        },
      } : ledger.bundles,
      requests: requestOnly && result.state.request
        ? { ...ledger.requests, [shelterId]: result.state.request }
        : ledger.requests,
      ...(ledger.damagedTotal ? { damagedTotal: ledger.damagedTotal } : {}),
      events: [...ledger.events, entry],
    },
  }
}
