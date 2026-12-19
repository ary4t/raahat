import { computeDemandAccounting } from '@raahat/workflow'

export interface RequirementCounters {
  id: string
  version: number
  requested: number
  promised: number
  reserved: number
  inTransit: number
  disputed?: number
  received: number
  status: 'active' | 'paused' | 'closed'
}

export interface CommitmentCounters {
  id: string
  needId: string
  quantity: number
  status: 'promised' | 'received_by_ngo' | 'received' | 'expired' | 'cancelled'
  handoffOtp: string
  otpConsumed: boolean
  expiresAt: string
}

export function computeRemainingOpen(
  req: Pick<RequirementCounters, 'requested' | 'received' | 'promised' | 'reserved' | 'inTransit' | 'disputed'>,
): number {
  return computeDemandAccounting(req).openContributionCapacity
}

export function applyDonorPromise(
  req: RequirementCounters,
  quantity: number,
  expectedVersion: number,
): { ok: true; req: RequirementCounters } | { ok: false; code: 'CONFLICT' | 'INVALID_INPUT' } {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  if (req.status !== 'active' || req.version !== expectedVersion) {
    return { ok: false, code: 'CONFLICT' }
  }
  if (quantity > computeRemainingOpen(req)) {
    return { ok: false, code: 'CONFLICT' }
  }
  return {
    ok: true,
    req: { ...req, promised: req.promised + quantity, version: req.version + 1 },
  }
}

export function applyCommitmentCancellationOrExpiry(
  req: RequirementCounters,
  commitment: CommitmentCounters,
  nextStatus: 'cancelled' | 'expired',
): { ok: true; req: RequirementCounters; commitment: CommitmentCounters } | { ok: false; code: 'CONFLICT' } {
  if (commitment.status !== 'promised') {
    return { ok: false, code: 'CONFLICT' }
  }
  return {
    ok: true,
    commitment: { ...commitment, status: nextStatus },
    req: {
      ...req,
      promised: Math.max(0, req.promised - commitment.quantity),
      version: req.version + 1,
    },
  }
}

export function applyPartialReceipt(
  req: RequirementCounters,
  expectedDeliveryQty: number,
  usableReceived: number,
  damagedUnits: number,
  otpExpected: string,
  otpEntered: string,
  otpConsumed: boolean,
): { ok: true; req: RequirementCounters; damagedRecorded: number } | { ok: false; code: 'CONFLICT' | 'INVALID_INPUT' } {
  if (otpConsumed) return { ok: false, code: 'CONFLICT' }
  if (otpEntered.trim() !== otpExpected) return { ok: false, code: 'INVALID_INPUT' }
  if (usableReceived < 0 || damagedUnits < 0 || usableReceived + damagedUnits > expectedDeliveryQty) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  return {
    ok: true,
    damagedRecorded: damagedUnits,
    req: {
      ...req,
      inTransit: Math.max(0, req.inTransit - expectedDeliveryQty),
      received: req.received + usableReceived,
      version: req.version + 1,
    },
  }
}

export function applyShelterRevision(
  req: RequirementCounters,
  nextRequested: number,
): { ok: true; req: RequirementCounters } | { ok: false; code: 'INVALID_INPUT' } {
  if (!Number.isSafeInteger(nextRequested) || nextRequested < req.received) {
    return { ok: false, code: 'INVALID_INPUT' }
  }
  return {
    ok: true,
    req: { ...req, requested: nextRequested, version: req.version + 1 },
  }
}
