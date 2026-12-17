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
export type BundleId = RootBundleId | SplitBundleId
export type CommandName = Action['type'] | 'reviseRequest' | 'acceptSplit'
export type Identity = { sub: string; groups: string[] }
export type Target = { bundleId: BundleId; shelterId: ShelterId }
type ScopedEvents = DemoState['events']

const splitBundleId = (bundleId: RootBundleId, shelterId: ShelterId): SplitBundleId => `${bundleId}-${shelterId}`
const bundleIds: readonly BundleId[] = points.flatMap(({ id }) => [
  id, ...shelters.map(shelter => splitBundleId(id, shelter.id)),
])

type Bundle = NonNullable<DemoState['bundle']> & {
  shelterId: ShelterId | null
  owner: string | null
  claimVersion?: number
  parentId?: RootBundleId
  childIds?: [SplitBundleId, SplitBundleId]
}

export interface Ledger {
  version: number
  bundles: Partial<Record<BundleId, Bundle>>
  requests: Partial<Record<ShelterId, NonNullable<DemoState['request']>>>
  events: Array<{ bundleId?: BundleId; shelterId?: ShelterId; event: ScopedEvents[number] }>
}

type LegacyRun = { version: number; state: DemoState; owner: string | null }
export type StoredLedger = Ledger | LegacyRun

export const emptyLedger: Ledger = { version: 0, bundles: {}, requests: {}, events: [] }
export const dispatchGroups = ['Coordinator', 'Volunteer', ...shelters.map(shelter => shelter.group)]

export function normalizeLedger(stored: StoredLedger | undefined): Ledger {
  if (!stored) return emptyLedger
  if ('bundles' in stored) return stored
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
    case 'register': return caller.groups.includes('Coordinator')
    case 'request':
    case 'reviseRequest':
    case 'receive': return manages(caller, shelterId)
    case 'claim':
    case 'release':
    case 'pickup':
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
    else incoming += bundle.quantity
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
  const deliveryId = parent?.childIds ? splitBundleId(bundleId, shelterId) : bundleId
  const record = ledger.bundles[deliveryId]
  const visible = record && (!record.shelterId || record.shelterId === shelterId)
  const demand = demandFor(ledger, shelterId)
  const retained = visible && record.status === 'in transit' ? retainedQuantities(ledger, shelterId)[deliveryId] : undefined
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
  for (const { id } of points) {
    const bundle = next.bundles[id]
    if (bundle?.status !== 'reserved' || retained[id] !== 0) continue
    next.bundles[id] = { item: bundle.item, quantity: bundle.quantity, status: 'available', owner: null, shelterId: null }
    next.events.push({
      bundleId: id, shelterId,
      event: { actor: 'Shelter manager', label: 'Reservation released after the shelter request changed', at },
    })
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
    event: { actor: 'Volunteer' as const, label: `Split accepted: ${quantity} blankets allocated`, at },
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

export function applyCommand(
  ledger: Ledger, caller: Identity, action: CommandName, target: Target, at: string,
  requestedTotal?: number | null, destinationShelterId?: ShelterId,
): Result {
  const { bundleId, shelterId } = target
  if (!canCommand(caller, action, shelterId)) return reject('FORBIDDEN', 'This action requires the assigned demo role.')
  if (action === 'reviseRequest') return reviseRequest(ledger, shelterId, requestedTotal, at)
  if (action === 'acceptSplit') {
    if (!destinationShelterId) return reject('INVALID_INPUT', 'Choose the destination from the split preview.')
    return acceptSplit(ledger, caller, target, destinationShelterId, at)
  }

  const bundle = ledger.bundles[bundleId]
  const requestOnly = action === 'request'
  const stockOnly = action === 'register'
  if (!requestOnly && !stockOnly && bundle?.childIds) {
    return reject('INVALID_TRANSITION', 'This bundle was split. Select its delivery bundle.')
  }
  if (action !== 'receive' && !points.some(({ id }) => id === bundleId)) {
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
  if (action === 'receive' && bundle?.status === 'in transit'
    && (retainedQuantities(ledger, shelterId)[bundleId] ?? 0) < bundle.quantity) {
    return reject('INVALID_TRANSITION', 'Review the revised delivery quantity before recording receipt.')
  }
  if (ledger.events.length >= 100) return reject('DEMO_LIMIT', 'The demo ledger has reached 100 events.')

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
          owner: action === 'claim' ? caller.sub : action === 'release' ? null : bundle?.owner ?? null,
          shelterId: savedBundle.status === 'available' ? null : shelterId,
        },
      } : ledger.bundles,
      requests: requestOnly && result.state.request
        ? { ...ledger.requests, [shelterId]: result.state.request }
        : ledger.requests,
      events: [...ledger.events, entry],
    },
  }
}
