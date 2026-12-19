import { DEFAULT_DESTINATION_TIMEZONE } from './scheduling.ts'

export const VOLUNTEER_RESERVATION_HOLD_MINUTES = 45
export const VOLUNTEER_RESERVATION_GRACE_MINUTES = 15
export const DONOR_APPOINTMENT_GRACE_MINUTES = 60

export interface DemandStageCounts {
  requested: number
  received: number
  promised: number
  reserved: number
  inTransit: number
  disputed?: number
}

export interface DemandAccountingSummary {
  outstandingPhysicalNeed: number
  incomingCoverage: number
  disputedCoverage: number
  activeCoverage: number
  openContributionCapacity: number
  surplusCoverage: number
  summaryTuple: {
    received: number
    incoming: number
    open: number
    disputed: number
    surplus: number
  }
}

/**
 * Single authoritative M26 demand accounting equation shared by frontend & Lambda:
 * - outstandingPhysicalNeed = max(0, requested - received)
 * - incomingCoverage = promised + reserved (allocated to request) + inTransit
 * - disputedCoverage is tracked separately; coverage holds until explicitly released or accepted
 * - openContributionCapacity = max(0, outstandingPhysicalNeed - activeCoverage)
 * - unassigned general NGO inventory is excluded until earmarked (`reserved`) for this request
 */
export function computeDemandAccounting(counts: DemandStageCounts): DemandAccountingSummary {
  const requested = Math.max(0, counts.requested)
  const received = Math.max(0, counts.received)
  const promised = Math.max(0, counts.promised)
  const reserved = Math.max(0, counts.reserved)
  const inTransit = Math.max(0, counts.inTransit)
  const disputedCoverage = Math.max(0, counts.disputed ?? 0)

  const outstandingPhysicalNeed = Math.max(0, requested - received)
  const incomingCoverage = promised + reserved + inTransit
  const activeCoverage = incomingCoverage + disputedCoverage
  const openContributionCapacity = Math.max(0, outstandingPhysicalNeed - activeCoverage)
  const surplusCoverage = Math.max(0, activeCoverage - outstandingPhysicalNeed)

  return {
    outstandingPhysicalNeed,
    incomingCoverage,
    disputedCoverage,
    activeCoverage,
    openContributionCapacity,
    surplusCoverage,
    summaryTuple: {
      received,
      incoming: incomingCoverage,
      open: openContributionCapacity,
      disputed: disputedCoverage,
      surplus: surplusCoverage,
    },
  }
}

export function computeDonorAppointmentDeadline(
  dateIso: string,
  slotEndMinutes: number,
  graceMinutes = DONOR_APPOINTMENT_GRACE_MINUTES,
  timeZone = DEFAULT_DESTINATION_TIMEZONE,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso)
  const baseUtc = match
    ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0)
    : Date.now()
  // Asia/Kolkata is fixed UTC+05:30; adjust for generic zones cleanly via offset estimate.
  const tzOffsetMinutes = timeZone === 'Asia/Kolkata' ? 330 : 0
  const targetUtcMs = baseUtc + (slotEndMinutes + graceMinutes - tzOffsetMinutes) * 60_000
  return new Date(targetUtcMs).toISOString()
}

export function computeVolunteerPickupDeadline(
  assignedAtIso: string,
  holdMinutes = VOLUNTEER_RESERVATION_HOLD_MINUTES,
  graceMinutes = VOLUNTEER_RESERVATION_GRACE_MINUTES,
): { holdExpiresAt: string; graceExpiresAt: string } {
  const baseMs = Date.parse(assignedAtIso)
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now()
  return {
    holdExpiresAt: new Date(safeBase + holdMinutes * 60_000).toISOString(),
    graceExpiresAt: new Date(safeBase + (holdMinutes + graceMinutes) * 60_000).toISOString(),
  }
}

export function isDeadlineExpired(deadlineIso: string | null | undefined, nowIso: string): boolean {
  if (!deadlineIso) return false
  const dl = Date.parse(deadlineIso)
  const now = Date.parse(nowIso)
  if (!Number.isFinite(dl) || !Number.isFinite(now)) return false
  return now >= dl
}
