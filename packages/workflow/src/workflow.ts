export type SupplyCategory = 'Warmth & Bedding' | 'Food & Water' | 'Winter Apparel' | 'Medical & Aid'
export type Urgency = 'CRITICAL' | 'HIGH' | 'NORMAL'
export type Item =
  | 'BLANKET'
  | 'SLEEPING_MAT'
  | 'HOT_MEALS'
  | 'RATION_KIT'
  | 'WARM_DRINK'
  | `JACKET:${'CHILD' | 'ADULT'}:${'S' | 'M' | 'L'}`
  | 'MEDICAL_KIT'

export const ITEM_CATALOG: ReadonlyArray<{
  value: Item
  category: SupplyCategory
  label: string
  shortLabel: string
}> = [
  { value: 'BLANKET', category: 'Warmth & Bedding', label: 'Woolen blankets', shortLabel: 'blankets' },
  { value: 'SLEEPING_MAT', category: 'Warmth & Bedding', label: 'Thermal mats', shortLabel: 'thermal mats' },
  { value: 'HOT_MEALS', category: 'Food & Water', label: 'Hot meal packs', shortLabel: 'meal packs' },
  { value: 'RATION_KIT', category: 'Food & Water', label: 'Dry ration kits', shortLabel: 'ration kits' },
  { value: 'WARM_DRINK', category: 'Food & Water', label: 'Warm soup flasks', shortLabel: 'warm flasks' },
  { value: 'JACKET:CHILD:S', category: 'Winter Apparel', label: 'Child jackets (S)', shortLabel: 'child jackets (S)' },
  { value: 'JACKET:ADULT:M', category: 'Winter Apparel', label: 'Adult jackets (M)', shortLabel: 'adult jackets (M)' },
  { value: 'JACKET:ADULT:L', category: 'Winter Apparel', label: 'Adult jackets (L)', shortLabel: 'adult jackets (L)' },
  { value: 'MEDICAL_KIT', category: 'Medical & Aid', label: 'First-aid kits', shortLabel: 'first-aid kits' },
]

export const URGENCY_WEIGHT: Record<Urgency, number> = { CRITICAL: 3, HIGH: 2, NORMAL: 1 }
export const DEFAULT_RESERVATION_MINUTES = 45
export const RESERVATION_TTL_MS = DEFAULT_RESERVATION_MINUTES * 60 * 1000
export const IN_TRANSIT_ESCALATION_MS = 45 * 60 * 1000

export function resolveReservationTtlMs(minutesOverride?: string | number | null): number {
  if (minutesOverride == null || minutesOverride === '') return RESERVATION_TTL_MS
  const parsed = typeof minutesOverride === 'number' ? minutesOverride : Number(String(minutesOverride).trim())
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 24 * 60) return RESERVATION_TTL_MS
  return parsed * 60 * 1000
}

export function computeClaimExpiry(claimedAtIso: string, ttlMs: number = RESERVATION_TTL_MS): string | undefined {
  const claimedMs = Date.parse(claimedAtIso)
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : RESERVATION_TTL_MS
  return Number.isFinite(claimedMs) ? new Date(claimedMs + effectiveTtl).toISOString() : undefined
}

export function isReservationExpired(expiresAtIso: string | undefined, nowIso: string): boolean {
  if (!expiresAtIso) return false
  const expiresMs = Date.parse(expiresAtIso)
  const nowMs = Date.parse(nowIso)
  return Number.isFinite(expiresMs) && Number.isFinite(nowMs) && nowMs >= expiresMs
}

export function computeInTransitElapsedMinutes(pickedUpAtIso: string | undefined, nowIso: string): number {
  if (!pickedUpAtIso) return 0
  const pickedMs = Date.parse(pickedUpAtIso)
  const nowMs = Date.parse(nowIso)
  if (!Number.isFinite(pickedMs) || !Number.isFinite(nowMs) || nowMs <= pickedMs) return 0
  return Math.floor((nowMs - pickedMs) / 60_000)
}

export function isInTransitLate(
  pickedUpAtIso: string | undefined,
  nowIso: string,
  thresholdMs: number = IN_TRANSIT_ESCALATION_MS,
): boolean {
  if (!pickedUpAtIso) return false
  const pickedMs = Date.parse(pickedUpAtIso)
  const nowMs = Date.parse(nowIso)
  const limit = Number.isFinite(thresholdMs) && thresholdMs > 0 ? thresholdMs : IN_TRANSIT_ESCALATION_MS
  return Number.isFinite(pickedMs) && Number.isFinite(nowMs) && nowMs - pickedMs >= limit
}

export function isValidItem(value: string): value is Item {
  return ITEM_CATALOG.some(entry => entry.value === value)
}

export function isValidUrgency(value: string): value is Urgency {
  return value === 'CRITICAL' || value === 'HIGH' || value === 'NORMAL'
}

export function itemLabel(item: Item | undefined): string {
  return ITEM_CATALOG.find(entry => entry.value === item)?.label ?? String(item ?? 'supplies')
}

export function itemShortLabel(item: Item | undefined): string {
  return ITEM_CATALOG.find(entry => entry.value === item)?.shortLabel ?? 'units'
}

type StockState = 'available' | 'reserved' | 'in transit' | 'return-pending' | 'damaged' | 'delivered'
type Actor = 'Coordinator' | 'Shelter manager' | 'Volunteer'

export interface DemoState {
  bundle: { item: Item; quantity: number; status: StockState } | null
  request: { item: Item; requested: number; urgency?: Urgency } | null
  damaged?: number
  events: ReadonlyArray<{ actor: Actor; label: string; at: string }>
}

export const initialState: DemoState = { bundle: null, request: null, damaged: 0, events: [] }

export type Action =
  | { type: 'register'; item: Item; quantity: number }
  | { type: 'request'; item: Item; quantity: number; urgency?: Urgency }
  | { type: 'claim' | 'release' | 'pickup' | 'receive' }
  | { type: 'reportFailedHandoff'; reason?: string }
  | { type: 'verifyReturn'; returnedQuantity?: number }

type Result = { ok: true; state: DemoState } | { ok: false; message: string }

const validQuantity = (quantity: number) => Number.isSafeInteger(quantity) && quantity > 0

export function counts({ bundle, request, damaged = 0 }: DemoState) {
  const quantityIn = (status: StockState) => bundle?.status === status ? bundle.quantity : 0
  const available = quantityIn('available')
  const reserved = quantityIn('reserved')
  const inTransit = quantityIn('in transit')
  const returnPending = quantityIn('return-pending')
  const received = quantityIn('delivered')
  const incoming = reserved + inTransit
  const requested = request?.requested ?? 0
  return {
    available,
    reserved,
    inTransit,
    returnPending,
    damaged,
    received,
    incoming,
    requested,
    needed: Math.max(0, requested - received - incoming),
  }
}

export function applyAction(state: DemoState, action: Action, at: string): Result {
  const { bundle, request } = state
  const fail = (message: string): Result => ({ ok: false, message })
  const commit = (change: Partial<DemoState>, actor: Actor, label: string): Result => ({
    ok: true,
    state: { ...state, ...change, events: [...state.events, { actor, label, at }] },
  })

  switch (action.type) {
    case 'register':
      if (bundle) return fail('This demo already has a bundle.')
      if (!validQuantity(action.quantity)) return fail('Enter a positive whole quantity.')
      return commit({ bundle: { item: action.item, quantity: action.quantity, status: 'available' }, damaged: 0 }, 'Coordinator', 'Checked stock registered')
    case 'request':
      if (request) return fail('This demo already has a request.')
      if (!validQuantity(action.quantity)) return fail('Enter a positive whole quantity.')
      return commit({
        request: {
          item: action.item,
          requested: action.quantity,
          ...(action.urgency ? { urgency: action.urgency } : {}),
        },
      }, 'Shelter manager', 'Shelter request opened')
    case 'claim':
      if (bundle?.status !== 'available') return fail('This bundle is unavailable.')
      if (!request) return fail('There is no matching shelter request for this item.')
      if (bundle.item !== request.item) {
        return fail(`Item mismatch: yard holds ${itemLabel(bundle.item)} while shelter requested ${itemLabel(request.item)}.`)
      }
      if (bundle.quantity > counts(state).needed) return fail('The whole bundle must fit the shelter’s remaining need.')
      return commit({ bundle: { ...bundle, status: 'reserved' } }, 'Volunteer', 'Volunteer claimed the pickup')
    case 'release':
      if (bundle?.status !== 'reserved') return fail('Only a reservation can be released.')
      return commit({ bundle: { ...bundle, status: 'available' } }, 'Volunteer', 'Volunteer released the pickup')
    case 'pickup':
      if (bundle?.status !== 'reserved') return fail('Claim the bundle before confirming pickup.')
      return commit({ bundle: { ...bundle, status: 'in transit' } }, 'Volunteer', 'Volunteer collected the bundle')
    case 'receive':
      if (bundle?.status !== 'in transit') return fail('Confirm pickup before recording receipt.')
      return commit({ bundle: { ...bundle, status: 'delivered' } }, 'Shelter manager', 'Shelter confirmed receipt')
    case 'reportFailedHandoff': {
      if (bundle?.status !== 'in transit') return fail('Only an in-transit bundle can report a failed handoff.')
      const reason = (action.reason ?? 'Shelter closed').trim()
      if (!reason) return fail('Enter a short reason for the failed handoff.')
      return commit({ bundle: { ...bundle, status: 'return-pending' } }, 'Volunteer', `Failed handoff reported: ${reason}`)
    }
    case 'verifyReturn': {
      if (bundle?.status !== 'return-pending') return fail('Only a return-pending bundle can be verified.')
      const usable = action.returnedQuantity ?? bundle.quantity
      if (!Number.isSafeInteger(usable) || usable < 0 || usable > bundle.quantity) {
        return fail(`Enter returned usable units between 0 and ${bundle.quantity}.`)
      }
      const lost = bundle.quantity - usable
      return commit(
        {
          bundle: usable > 0
            ? { ...bundle, quantity: usable, status: 'available' }
            : { ...bundle, quantity: 0, status: 'damaged' },
          damaged: (state.damaged ?? 0) + lost,
        },
        'Coordinator',
        lost > 0
          ? `Return verified: ${usable} usable returned, ${lost} damaged`
          : `Return verified: ${usable} returned to available stock`,
      )
    }
  }
}
