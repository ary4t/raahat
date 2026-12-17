export type SupplyCategory = 'Warmth & Bedding' | 'Food & Water' | 'Winter Apparel' | 'Medical & Aid'
export type Item =
  | 'BLANKET'
  | 'SLEEPING_MAT'
  | 'HOT_MEALS'
  | 'RATION_KIT'
  | 'WARM_DRINK'
  | `JACKET:${'CHILD' | 'ADULT'}:${'S' | 'M' | 'L'}`
  | 'MEDICAL_KIT'
type StockState = 'available' | 'reserved' | 'in transit' | 'delivered'
type Actor = 'Coordinator' | 'Shelter manager' | 'Volunteer'

export interface DemoState {
  bundle: { item: Item; quantity: number; status: StockState } | null
  request: { item: Item; requested: number } | null
  events: ReadonlyArray<{ actor: Actor; label: string; at: string }>
}

export const initialState: DemoState = { bundle: null, request: null, events: [] }

export type Action =
  | { type: 'register'; item: Item; quantity: number }
  | { type: 'request'; item: Item; quantity: number }
  | { type: 'claim' | 'release' | 'pickup' | 'receive' }

type Result = { ok: true; state: DemoState } | { ok: false; message: string }

const validQuantity = (quantity: number) => Number.isSafeInteger(quantity) && quantity > 0

export function counts({ bundle, request }: DemoState) {
  const quantityIn = (status: StockState) => bundle?.status === status ? bundle.quantity : 0
  const available = quantityIn('available')
  const reserved = quantityIn('reserved')
  const inTransit = quantityIn('in transit')
  const received = quantityIn('delivered')
  const incoming = reserved + inTransit
  const requested = request?.requested ?? 0
  return { available, reserved, inTransit, received, incoming, requested, needed: Math.max(0, requested - received - incoming) }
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
      return commit({ bundle: { item: action.item, quantity: action.quantity, status: 'available' } }, 'Coordinator', 'Checked stock registered')
    case 'request':
      if (request) return fail('This demo already has a request.')
      if (!validQuantity(action.quantity)) return fail('Enter a positive whole quantity.')
      return commit({ request: { item: action.item, requested: action.quantity } }, 'Shelter manager', 'Shelter request opened')
    case 'claim':
      if (bundle?.status !== 'available') return fail('This bundle is unavailable.')
      if (!request || bundle.item !== request.item) return fail('There is no matching shelter request for this item.')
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
  }
}
