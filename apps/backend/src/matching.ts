import {
  buildCoordinatorAllocationPlan,
  buildMidRouteReplanPreview,
  computeDemandAccounting,
  type CoordinatorAllocationPlan,
  type MatchCandidateNeed,
  type MatchingWeights,
  type MidRouteReplanPreview,
} from '@raahat/workflow'
import type { Identity } from './dispatch-ledger.ts'
import type { SafeMembershipSummary } from './memberships.ts'
import { authorizePublisherForShelter, type StoredApprovedRequirement } from './unified-requirements.ts'
import {
  batchPk,
  canAcceptNgoIntake,
  orgBatchGsiPk,
  type StoredContribution,
  type StoredInventoryBatch,
} from './contributions.ts'

const KNOWN_SHELTER_DISTANCES_KM: Record<string, number> = {
  'shelter-basera': 2.1,
  'shelter-umeed': 4.6,
  'shelter-seva': 5.8,
  A: 1.4,
  B: 2.8,
}

export function toMatchCandidateNeed(req: StoredApprovedRequirement): MatchCandidateNeed {
  const distanceKm = Object.prototype.hasOwnProperty.call(KNOWN_SHELTER_DISTANCES_KM, req.shelterId)
    ? KNOWN_SHELTER_DISTANCES_KM[req.shelterId]
    : null
  const deadlineHours = req.urgency === 'critical' ? 24 : req.urgency === 'urgent' ? 72 : 120
  const historicalServiceGapRatio =
    req.received === 0 && req.promised === 0 && req.reserved === 0 && req.inTransit === 0
      ? 0.4
      : 0
  return {
    requirementId: req.id,
    version: req.version,
    shelterId: req.shelterId,
    shelterName: req.shelterName,
    category: req.category,
    itemTitle: req.itemTitle,
    conditionAccepted: req.conditionAccepted,
    requested: req.requested,
    received: req.received,
    promised: req.promised,
    reserved: req.reserved,
    inTransit: req.inTransit,
    disputed: req.disputed ?? 0,
    urgency: req.urgency,
    status: req.status,
    receiverAvailable: req.status === 'active',
    directDeliveryAllowed: req.directDeliveryAllowed ?? true,
    deadlineHours,
    distanceKm,
    historicalServiceGapRatio,
  }
}

export function buildLiveAllocationPlan(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: {
    orgId: string
    category: string
    availableUnits: number
    condition?: string | null
    itemSize?: string | null
    transportMode?: string | null
    earliestArrivalHours?: number | null
    weights?: Partial<MatchingWeights> | null
  },
  candidates: StoredApprovedRequirement[],
):
  | { ok: true; plan: CoordinatorAllocationPlan }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT'; message: string } {
  const auth = canAcceptNgoIntake(caller, membership)
  if (!auth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: auth.message }
  }
  if (!Number.isSafeInteger(args.availableUnits) || args.availableUnits < 1 || args.availableUnits > 100_000) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Available units must be a whole number between 1 and 100,000.' }
  }
  const condition = args.condition === 'new_sealed' ? 'new_sealed' : 'gently_used_clean'
  const transportMode = args.transportMode === 'foot_only' ? 'foot_only' : 'vehicle'
  const plan = buildCoordinatorAllocationPlan(
    {
      availableUnits: args.availableUnits,
      category: args.category.trim(),
      condition,
      itemSize: args.itemSize?.trim() || undefined,
      transportMode,
      ...(args.earliestArrivalHours != null ? { earliestArrivalHours: args.earliestArrivalHours } : {}),
      ...(args.weights ? { weights: args.weights } : {}),
    },
    candidates.map(toMatchCandidateNeed),
  )
  return { ok: true, plan }
}

export interface AllocationApprovalLeg {
  requirementId: string
  expectedVersion: number
  quantity: number
}

export function validateAndBuildBatchAllocationCommit(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: {
    operationId: string
    orgId: string
    allocations: AllocationApprovalLeg[]
  },
  reqById: Map<string, StoredApprovedRequirement>,
  nowIso: string,
):
  | {
      ok: true
      createdBatches: StoredInventoryBatch[]
      updatedReqs: Array<{ record: StoredApprovedRequirement; expectedVersion: number }>
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  const auth = canAcceptNgoIntake(caller, membership)
  if (!auth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: auth.message }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!Array.isArray(args.allocations) || args.allocations.length === 0 || args.allocations.length > 10) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select between 1 and 10 compatible allocations to commit.' }
  }
  const orgId = args.orgId.trim()
  if (!orgId) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Organisation ID is required.' }
  }

  const seenReqIds = new Set<string>()
  const createdBatches: StoredInventoryBatch[] = []
  const updatedReqs: Array<{ record: StoredApprovedRequirement; expectedVersion: number }> = []

  for (const leg of args.allocations) {
    const id = leg.requirementId.trim()
    if (seenReqIds.has(id)) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Duplicate requirement in allocation plan.' }
    }
    seenReqIds.add(id)
  }

  for (let i = 0; i < args.allocations.length; i += 1) {
    const leg = args.allocations[i]
    const reqId = leg.requirementId.trim()
    const req = reqById.get(reqId)
    if (!req) {
      return { ok: false, code: 'INVALID_INPUT', message: `Requirement ${reqId} not found.` }
    }
    if (req.status !== 'active') {
      return { ok: false, code: 'CONFLICT', message: `Requirement ${req.itemTitle} (${req.shelterName}) is now ${req.status}. Refresh recommendations.` }
    }
    if (req.version !== leg.expectedVersion) {
      return { ok: false, code: 'CONFLICT', message: `Requirement ${req.itemTitle} (${req.shelterName}) changed concurrently. Refresh recommendations.` }
    }
    if (!Number.isSafeInteger(leg.quantity) || leg.quantity < 1) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Each approved allocation quantity must be at least 1.' }
    }
    const acct = computeDemandAccounting({
      requested: req.requested,
      received: req.received,
      promised: req.promised,
      reserved: req.reserved,
      inTransit: req.inTransit,
      disputed: req.disputed ?? 0,
    })
    if (leg.quantity > acct.openContributionCapacity) {
      return {
        ok: false,
        code: 'CONFLICT',
        message: `${req.shelterName} only has ${acct.openContributionCapacity} open units left (requested ${leg.quantity}). Refresh recommendations.`,
      }
    }

    const batchId = `lot-m33-${args.operationId.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14)}-${i + 1}`
    createdBatches.push({
      pk: batchPk(batchId),
      gsi1pk: orgBatchGsiPk(orgId),
      gsi1sk: `${nowIso}#${batchId}`,
      id: batchId,
      orgId,
      contributionId: 'GENERAL-POOL',
      referenceNumber: `PLAN-${batchId.slice(-6).toUpperCase()}`,
      requirementId: req.id,
      shelterId: req.shelterId,
      shelterName: req.shelterName,
      category: req.category,
      itemTitle: req.itemTitle,
      quantity: leg.quantity,
      deliveredQuantity: 0,
      disputedQuantity: 0,
      status: 'allocated',
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    })

    updatedReqs.push({
      expectedVersion: req.version,
      record: {
        ...req,
        reserved: req.reserved + leg.quantity,
        version: req.version + 1,
        updatedAt: nowIso,
      },
    })
  }

  const fingerprint = args.allocations.map(a => `${a.requirementId}@${a.expectedVersion}=${a.quantity}`).join('|')
  return { ok: true, createdBatches, updatedReqs, fingerprint }
}

export function buildLiveMidRouteReplanPreview(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  batch: StoredInventoryBatch | undefined,
  sourceReq: StoredApprovedRequirement | undefined,
  allReqs: StoredApprovedRequirement[],
  options?: {
    condition?: string | null
    itemSize?: string | null
    transportMode?: string | null
  },
):
  | { ok: true; preview: MidRouteReplanPreview }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller || !batch || !sourceReq) {
    return { ok: false, code: !caller ? 'FORBIDDEN' : 'INVALID_INPUT', message: 'Batch or requirement not found.' }
  }
  const ngo = canAcceptNgoIntake(caller, membership)
  const shelter = authorizePublisherForShelter(caller, membership, sourceReq.shelterId)
  if (!ngo.ok && !shelter.ok && !caller.groups.includes('Volunteer')) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in with an authorised volunteer, coordinator, or shelter role.' }
  }
  if (batch.status !== 'allocated' && batch.status !== 'in_transit') {
    return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} is ${batch.status} and cannot be replanned.` }
  }
  const sourceCandidate = toMatchCandidateNeed(sourceReq)
  const otherCandidates = allReqs
    .filter(r => r.id !== sourceReq.id)
    .map(toMatchCandidateNeed)

  const preview = buildMidRouteReplanPreview({
    batchId: batch.id,
    batchVersion: batch.version,
    totalInTransitUnits: batch.quantity,
    sourceNeed: sourceCandidate,
    offer: {
      category: batch.category,
      condition: options?.condition === 'new_sealed' ? 'new_sealed' : 'gently_used_clean',
      itemSize: options?.itemSize?.trim() || undefined,
      transportMode: options?.transportMode === 'foot_only' ? 'foot_only' : 'vehicle',
    },
    otherCandidates,
  })
  return { ok: true, preview }
}

export function validateAndBuildMidRouteReplanCommit(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: {
    operationId: string
    expectedBatchVersion: number
    expectedSourceVersion: number
    allocations: AllocationApprovalLeg[]
  },
  batch: StoredInventoryBatch | undefined,
  sourceReq: StoredApprovedRequirement | undefined,
  targetReqById: Map<string, StoredApprovedRequirement>,
  linkedCmt: StoredContribution | undefined,
  nowIso: string,
):
  | {
      ok: true
      closedParentBatch: StoredInventoryBatch
      childBatches: StoredInventoryBatch[]
      updatedReqs: Array<{ record: StoredApprovedRequirement; expectedVersion: number }>
      updatedContribution: StoredContribution | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller || !batch || !sourceReq) {
    return { ok: false, code: !caller ? 'FORBIDDEN' : 'INVALID_INPUT', message: 'Batch or requirement not found.' }
  }
  const ngo = canAcceptNgoIntake(caller, membership)
  const shelter = authorizePublisherForShelter(caller, membership, sourceReq.shelterId)
  if (!ngo.ok && !shelter.ok && !caller.groups.includes('Volunteer')) {
    return { ok: false, code: 'FORBIDDEN', message: 'Only assigned volunteers or coordinators may confirm a mid-route replan.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (batch.version !== args.expectedBatchVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Batch state changed since preview. Refresh before accepting.' }
  }
  if (sourceReq.version !== args.expectedSourceVersion) {
    return { ok: false, code: 'CONFLICT', message: `Source shelter ${sourceReq.shelterName} demand changed since preview. Refresh before accepting.` }
  }
  if (batch.status !== 'allocated' && batch.status !== 'in_transit') {
    return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} is already ${batch.status}.` }
  }

  const maxUsefulAtSource = Math.max(0, sourceReq.requested - sourceReq.received)
  const retainedAtSource = Math.min(batch.quantity, maxUsefulAtSource)
  const expectedSurplus = Math.max(0, batch.quantity - retainedAtSource)
  const requestedRerouteTotal = args.allocations.reduce((sum, leg) => sum + (Number.isSafeInteger(leg.quantity) ? leg.quantity : 0), 0)
  if (expectedSurplus <= 0 || requestedRerouteTotal <= 0 || requestedRerouteTotal > expectedSurplus) {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Surplus units changed since preview. Refresh before confirming split/reroute.',
    }
  }

  const updatedReqs: Array<{ record: StoredApprovedRequirement; expectedVersion: number }> = []
  const childBatches: StoredInventoryBatch[] = []
  const isInTransit = batch.status === 'in_transit'

  // Preserve original batch traceability in closed parent and split child records
  if (retainedAtSource > 0) {
    const keepId = `${batch.id}-keep`
    childBatches.push({
      ...batch,
      pk: batchPk(keepId),
      gsi1pk: orgBatchGsiPk(batch.orgId),
      gsi1sk: `${nowIso}#${keepId}`,
      id: keepId,
      quantity: retainedAtSource,
      deliveredQuantity: 0,
      disputedQuantity: 0,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
  }

  const seenTargets = new Set<string>()
  for (let i = 0; i < args.allocations.length; i += 1) {
    const leg = args.allocations[i]
    const targetId = leg.requirementId.trim()
    if (!targetId || targetId === sourceReq.id || seenTargets.has(targetId)) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Replan target destinations must be distinct open shelters.' }
    }
    seenTargets.add(targetId)
    const targetReq = targetReqById.get(targetId)
    if (!targetReq) {
      return { ok: false, code: 'INVALID_INPUT', message: `Target requirement ${targetId} not found.` }
    }
    if (targetReq.status !== 'active') {
      return { ok: false, code: 'CONFLICT', message: `Destination ${targetReq.shelterName} is now ${targetReq.status}. Refresh preview.` }
    }
    if (targetReq.version !== leg.expectedVersion) {
      return {
        ok: false,
        code: 'CONFLICT',
        message: `Destination ${targetReq.shelterName} changed between preview and acceptance. Refresh preview and try again.`,
      }
    }
    if (!Number.isSafeInteger(leg.quantity) || leg.quantity < 1) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Split leg quantity must be a positive integer.' }
    }
    const targetAcct = computeDemandAccounting({
      requested: targetReq.requested,
      received: targetReq.received,
      promised: targetReq.promised,
      reserved: targetReq.reserved,
      inTransit: targetReq.inTransit,
      disputed: targetReq.disputed ?? 0,
    })
    if (leg.quantity > targetAcct.openContributionCapacity) {
      return {
        ok: false,
        code: 'CONFLICT',
        message: `Destination ${targetReq.shelterName} only has ${targetAcct.openContributionCapacity} open units (preview needed ${leg.quantity}). Refresh preview.`,
      }
    }

    const splitId = `${batch.id}-split-${i + 1}-${args.operationId.slice(0, 6).toLowerCase()}`
    childBatches.push({
      ...batch,
      pk: batchPk(splitId),
      gsi1pk: orgBatchGsiPk(batch.orgId),
      gsi1sk: `${nowIso}#${splitId}`,
      id: splitId,
      requirementId: targetReq.id,
      shelterId: targetReq.shelterId,
      shelterName: targetReq.shelterName,
      quantity: leg.quantity,
      deliveredQuantity: 0,
      disputedQuantity: 0,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    })

    updatedReqs.push({
      expectedVersion: targetReq.version,
      record: {
        ...targetReq,
        reserved: isInTransit ? targetReq.reserved : targetReq.reserved + leg.quantity,
        inTransit: isInTransit ? targetReq.inTransit + leg.quantity : targetReq.inTransit,
        version: targetReq.version + 1,
        updatedAt: nowIso,
      },
    })
  }

  updatedReqs.push({
    expectedVersion: sourceReq.version,
    record: {
      ...sourceReq,
      reserved: isInTransit ? sourceReq.reserved : Math.max(0, sourceReq.reserved - requestedRerouteTotal),
      inTransit: isInTransit ? Math.max(0, sourceReq.inTransit - requestedRerouteTotal) : sourceReq.inTransit,
      version: sourceReq.version + 1,
      updatedAt: nowIso,
    },
  })

  const closedParentBatch: StoredInventoryBatch = {
    ...batch,
    status: 'closed',
    version: batch.version + 1,
    updatedAt: nowIso,
  }

  const destSummary = updatedReqs
    .filter(u => u.record.id !== sourceReq.id)
    .map(u => `${u.record.shelterName} (+${isInTransit ? u.record.inTransit - (targetReqById.get(u.record.id)?.inTransit ?? 0) : u.record.reserved - (targetReqById.get(u.record.id)?.reserved ?? 0)})`)
    .join(', ')

  const updatedContribution: StoredContribution | null = linkedCmt
    ? {
        ...linkedCmt,
        timeline: [
          ...linkedCmt.timeline,
          {
            label: `Mid-route split accepted: kept ${retainedAtSource} at ${sourceReq.shelterName}; rerouted ${requestedRerouteTotal} (${destSummary})`,
            actor: batch.orgId,
            at: nowIso,
          },
        ],
        version: linkedCmt.version + 1,
        updatedAt: nowIso,
      }
    : null

  const fingerprint = `${batch.id}@${args.expectedBatchVersion}|src=${sourceReq.version}|${args.allocations.map(a => `${a.requirementId}@${a.expectedVersion}=${a.quantity}`).join(',')}`
  return {
    ok: true,
    closedParentBatch,
    childBatches,
    updatedReqs,
    updatedContribution,
    fingerprint,
  }
}
