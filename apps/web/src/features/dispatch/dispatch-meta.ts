import {
  ITEM_CATALOG,
  applyAction,
  initialState,
  itemShortLabel,
  type Action,
  type DemoState,
  type Item,
  type SupplyCategory,
  type Urgency,
} from '@raahat/workflow'
import type { CloudCommand } from '../../cloud.ts'

export type DemoAction = { action: Action; at: string } | { reset: true } | { error: string }

export function dispatchDemoReducer(model: { state: DemoState; error: string }, input: DemoAction) {
  if ('reset' in input) return { state: initialState, error: '' }
  if ('error' in input) return { ...model, error: input.error }
  const result = applyAction(model.state, input.action, input.at)
  return result.ok ? { state: result.state, error: '' } : { ...model, error: result.message }
}

export const ACTION_TOAST: Record<CloudCommand['action'], string> = {
  register: 'Checked stock registered at collection point',
  request: 'Night shelter request opened',
  claim: 'Bundle pickup claimed',
  release: 'Claim released back to available stock',
  pickup: 'Pickup confirmed · Bundle is now in transit',
  receive: 'Shelter receipt confirmed',
  reviseRequest: 'Shelter request updated',
  acceptSplit: 'Split accepted · Both deliveries are in transit',
  requestRelay: 'Relay storage requested at original shelter',
  confirmRelay: 'Shelter confirmed delivery and relay storage',
  refuseRelay: 'Temporary storage declined · Stock stays in volunteer custody',
  reportFailedHandoff: 'Failed handoff reported · Return pending at yard',
  verifyReturn: 'Physical return verified at collection yard',
  addPoint: 'New collection hub added to network',
  addShelter: 'Night shelter authorized and added to network',
  overridePriority: 'Coordinator pinned manual priority destination',
  routeToBuffer: 'Supervised return assigned · Count physical stock at collection point',
  repackBundle: 'Yard bundle split for smaller shelter requests',
  expireReservation: 'Expired hold released back to available stock',
  escalateLateTransit: 'Late transit escalated to coordinator · Stock stays in volunteer custody',
  updateShelterStatus: 'Shelter open/closed status updated',
  updatePointInstructions: 'Pickup hours and gate instructions saved',
  requestDetourConfirm: 'Asked destination shelter to confirm capacity',
  confirmDetour: 'Detour capacity confirmed by destination shelter',
  declineDetour: 'Detour declined by destination shelter',
  acknowledgePartialRemaining: 'Remaining units acknowledged in volunteer custody',
  resolveDiscrepancy: 'Discrepancy resolved with linked ledger event',
  acknowledgeException: 'Exception acknowledged',
  declineException: 'Exception declined and flagged for coordinator',
  escalateException: 'Exception escalated to coordinator',
  registerLot: 'New stock lot registered at collection yard',
  inviteMember: 'Partner member invited with scoped permissions',
  revokeMember: 'Member access revoked cleanly',
  closeShift: 'Shift closed with verified physical count',
  openNextShift: 'Next night shift opened with carried-forward stock and unmet needs',
  setPilotMode: 'Shift pilot supply boundary updated',
  acceptCombinedPlan: '2-stop combined claim reserved across both shelters',
  acquireDockLease: 'Dock slot leased for 10 minutes',
  renewDockLease: 'Dock slot lease renewed',
  releaseDockLease: 'Dock slot lease released',
  pledgeDonation: 'Server-linked donor promise recorded awaiting yard intake',
  acceptPledgeIntake: 'Donor drop-off checked into yard stock and unused commitment closed',
  expirePledge: 'Expired no-show pledge released back to open shelter demand',
  acceptShiftHandover: 'Incoming coordinator accepted shift carry-forward responsibility',
  escalateShiftHandover: 'Unanswered shift handover escalated once to supervisor',
  recordUnverifiedPhoneReport: 'Unverified phone report logged without moving physical inventory',
}

export type StageTab = 'Live Dispatch' | 'Field Ledger' | 'Custody Rules'
export type WorkspaceRole = 'Collection point' | 'Shelter' | 'Volunteer'

export const WORKSPACE_ROLES: Array<{ role: WorkspaceRole; step: string; hint: string }> = [
  { role: 'Collection point', step: '01', hint: 'Register stock' },
  { role: 'Shelter', step: '02', hint: 'Request & receive' },
  { role: 'Volunteer', step: '03', hint: 'Claim & carry' },
]

export const SUPPLY_CATEGORIES: Array<{ id: 'All' | SupplyCategory; label: string }> = [
  { id: 'All', label: 'All supplies' },
  { id: 'Warmth & Bedding', label: 'Warmth' },
  { id: 'Food & Water', label: 'Food' },
  { id: 'Winter Apparel', label: 'Apparel' },
  { id: 'Medical & Aid', label: 'Medical' },
]

export const ITEM_OPTIONS = ITEM_CATALOG
export const QUANTITY_OPTIONS = [10, 20, 25, 30] as const
export const URGENCY_CHOICES: Array<{ value: Urgency; label: string }> = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
]

export function itemShortName(item: Item | undefined) {
  return itemShortLabel(item)
}

export function itemCategoryName(item: Item | undefined) {
  return ITEM_OPTIONS.find(opt => opt.value === item)?.category ?? 'Relief Supplies'
}

export const INVARIANTS = [
  {
    title: 'Unit conservation',
    desc: 'Every unit sits in exactly one bucket: available, reserved, in transit, or received.',
  },
  {
    title: 'Item and capacity match',
    desc: 'Claims succeed only when the bundle item matches the shelter request and fits remaining need.',
  },
  {
    title: 'Reversible reservations',
    desc: 'Volunteers can release a reservation before pickup, returning the bundle to available stock.',
  },
  {
    title: 'Idempotent cloud commits',
    desc: 'AWS commands include a ledger version and operationId UUID so retries never double-write.',
  },
]

export const timeFormat = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Kolkata',
})

export function formatSyncAge(savedAt: number | null | undefined, nowMs: number) {
  if (!savedAt) return 'Not synced yet'
  const diffSec = Math.max(0, Math.floor((nowMs - savedAt) / 1000))
  if (diffSec < 15) return 'Last synced just now'
  if (diffSec < 60) return `Last synced ${diffSec}s ago`
  const mins = Math.floor(diffSec / 60)
  return `Last synced ${mins}m ago`
}
