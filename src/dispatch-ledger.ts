import { applyAction, initialState, type Action, type DemoState } from './workflow.ts'

export const points = [
  { id: 'BR-001', name: 'Community collection point' },
  { id: 'BR-002', name: 'Neighbourhood collection point' },
] as const

export const shelters = [
  { id: 'A', name: 'Community night shelter', group: 'ShelterManager' },
  { id: 'B', name: 'Neighbourhood night shelter', group: 'ShelterManagerB' },
] as const

export type BundleId = typeof points[number]['id']
export type ShelterId = typeof shelters[number]['id']
export type CommandName = Action['type']
export type Identity = { sub: string; groups: string[] }
export type Target = { bundleId: BundleId; shelterId: ShelterId }
type ScopedEvents = DemoState['events']

type Bundle = NonNullable<DemoState['bundle']> & {
  shelterId: ShelterId | null
  owner: string | null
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
  const point = points.find(point => point.id === bundleId)
  const shelter = shelters.find(shelter => shelter.id === shelterId)
  return point && shelter ? { bundleId: point.id, shelterId: shelter.id } : undefined
}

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
    case 'receive': return manages(caller, shelterId)
    case 'claim':
    case 'release':
    case 'pickup': return caller.groups.includes('Volunteer')
    default: return false
  }
}

function demandFor(ledger: Ledger, shelterId: ShelterId) {
  const request = ledger.requests[shelterId]
  let incoming = 0
  let received = 0
  for (const bundle of Object.values(ledger.bundles)) {
    if (bundle.shelterId !== shelterId || bundle.item !== request?.item) continue
    if (bundle.status === 'delivered') received += bundle.quantity
    else incoming += bundle.quantity
  }
  const requested = request?.requested ?? 0
  return { incoming, received, requested, needed: Math.max(0, requested - incoming - received) }
}

function routeFor(ledger: Ledger, caller: Identity, target: Target) {
  const { bundleId, shelterId } = target
  const record = ledger.bundles[bundleId]
  const visible = record && (!record.shelterId || record.shelterId === shelterId)
  const state: DemoState = {
    bundle: visible ? { item: record.item, quantity: record.quantity, status: record.status } : null,
    request: ledger.requests[shelterId] ?? null,
    events: ledger.events.filter(entry =>
      (!entry.bundleId || entry.bundleId === bundleId) && (!entry.shelterId || entry.shelterId === shelterId)
    ).map(entry => entry.event),
  }
  return {
    ...target,
    state,
    demand: demandFor(ledger, shelterId),
    assignedToMe: Boolean(visible && record.owner === caller.sub),
    bundleAtAnotherShelter: Boolean(!visible && record && (caller.groups.includes('Coordinator') || caller.groups.includes('Volunteer'))),
  }
}

export function dispatchSnapshot(ledger: Ledger, caller: Identity | null) {
  const visibleShelters = caller ? shelters.filter(shelter => canViewShelter(caller, shelter.id)) : []
  const routes = caller ? visibleShelters.flatMap(({ id }) =>
    points.map(point => routeFor(ledger, caller, { bundleId: point.id, shelterId: id }))) : []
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

type Result = { ok: true; ledger: Ledger } | { ok: false; code: string; message: string }

export function applyCommand(ledger: Ledger, caller: Identity, action: CommandName, target: Target, at: string): Result {
  const { bundleId, shelterId } = target
  const reject = (code: string, message: string): Result => ({ ok: false, code, message })
  if (!canCommand(caller, action, shelterId)) return reject('FORBIDDEN', 'This action requires the assigned demo role.')

  const bundle = ledger.bundles[bundleId]
  const requestOnly = action === 'request'
  const stockOnly = action === 'register'
  if (!requestOnly && !stockOnly && bundle?.shelterId && bundle.shelterId !== shelterId) {
    return reject('INVALID_TRANSITION', action === 'receive'
      ? 'Confirm pickup before recording receipt.'
      : 'This bundle is assigned to another shelter.')
  }
  if ((action === 'pickup' || action === 'release') && bundle?.owner !== caller.sub) {
    return reject('FORBIDDEN', 'Only the assigned volunteer can do this.')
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
  return {
    ok: true,
    ledger: {
      version: ledger.version + 1,
      bundles: savedBundle ? {
        ...ledger.bundles,
        [bundleId]: {
          ...savedBundle,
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
