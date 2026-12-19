import { computeDemandAccounting } from './accounting.ts'

export interface MatchingWeights {
  severityCritical: number
  severityUrgent: number
  severityNormal: number
  unmetProportionMax: number
  deadlineUrgencyMax: number
  distancePenaltyPerKm: number
  missingDistancePenalty: number
  historicalGapMax: number
  feasibilityBonus: number
}

/**
 * Configurable rules-based ranking weights (no ML/AI inference).
 * Tie-breaking order when scores match:
 * 1. Total weighted score (descending)
 * 2. Severity rank: critical > urgent > normal
 * 3. Current open demand units (descending)
 * 4. Known distance in km (ascending; unknown distances follow known distances)
 * 5. Requirement ID lexicographical order (ascending)
 */
export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  severityCritical: 40,
  severityUrgent: 25,
  severityNormal: 10,
  unmetProportionMax: 25,
  deadlineUrgencyMax: 15,
  distancePenaltyPerKm: 1.5,
  missingDistancePenalty: 4,
  historicalGapMax: 10,
  feasibilityBonus: 10,
}

export const DETERMINISTIC_TIE_BREAKER_ORDER = [
  'Total weighted score (descending)',
  'Severity (critical > urgent > normal)',
  'Remaining open demand units (descending)',
  'Known travel distance in km (ascending; missing distance placed after known)',
  'Requirement ID (lexicographical ascending)',
] as const

export interface MatchCandidateNeed {
  requirementId: string
  version: number
  shelterId: string
  shelterName: string
  category: string
  itemTitle: string
  conditionAccepted: string
  requested: number
  received: number
  promised: number
  reserved: number
  inTransit: number
  disputed?: number
  urgency: 'critical' | 'urgent' | 'normal'
  status: 'active' | 'paused' | 'closed'
  receiverAvailable?: boolean
  directDeliveryAllowed?: boolean
  deadlineHours?: number
  distanceKm?: number | null
  historicalServiceGapRatio?: number
  requiredSize?: string | null
  requiresVehicle?: boolean
}

export interface SupplyOfferInput {
  availableUnits: number
  category: string
  condition: 'new_sealed' | 'gently_used_clean'
  itemSize?: string | null
  transportMode?: 'vehicle' | 'foot_only'
  earliestArrivalHours?: number
  excludedShelterIds?: string[]
  weights?: Partial<MatchingWeights>
}

export interface ScoreBreakdown {
  severityPoints: number
  unmetProportionPoints: number
  deadlinePoints: number
  distanceAdjustment: number
  historicalGapPoints: number
  feasibilityPoints: number
  totalScore: number
}

export interface ExplainableRecommendation {
  rank: number
  requirementId: string
  expectedVersion: number
  shelterId: string
  shelterName: string
  itemTitle: string
  urgency: 'critical' | 'urgent' | 'normal'
  openBefore: number
  recommendedQuantity: number
  openAfter: number
  distanceKm: number | null
  distanceKnown: boolean
  distanceLabel: string
  scoreBreakdown: ScoreBreakdown
  plainReason: string
}

export interface ExcludedCandidate {
  requirementId: string
  shelterId: string
  shelterName: string
  itemTitle: string
  reason: string
}

export interface CoordinatorAllocationPlan {
  method: 'rules_based_ranking'
  methodologyLabel: string
  weights: MatchingWeights
  tieBreakerOrder: readonly string[]
  availableUnits: number
  totalRecommended: number
  unallocatedRemaining: number
  recommendations: ExplainableRecommendation[]
  excludedCandidates: ExcludedCandidate[]
  summarySentence: string
}

const SEVERITY_ORDER: Record<'critical' | 'urgent' | 'normal', number> = {
  critical: 3,
  urgent: 2,
  normal: 1,
}

function defaultDeadlineHours(urgency: 'critical' | 'urgent' | 'normal'): number {
  if (urgency === 'critical') return 24
  if (urgency === 'urgent') return 72
  return 120
}

function checkExclusionReason(
  need: MatchCandidateNeed,
  offer: SupplyOfferInput,
  openUnits: number,
): string | null {
  if (offer.excludedShelterIds?.includes(need.shelterId)) {
    return 'Excluded · Same shelter or explicitly bypassed during detour.'
  }
  if (need.status !== 'active') {
    return `Excluded · Requirement is ${need.status} and not accepting allocations.`
  }
  if (need.receiverAvailable === false) {
    return 'Excluded · Receiver shelter is currently closed or unavailable.'
  }
  if (need.category !== offer.category) {
    return `Excluded · Category mismatch (shelter requested ${need.category}, supply is ${offer.category}).`
  }
  if (need.requiredSize && offer.itemSize && need.requiredSize.trim().toUpperCase() !== offer.itemSize.trim().toUpperCase()) {
    return `Excluded · Size mismatch (requested ${need.requiredSize}, supply is ${offer.itemSize}).`
  }
  const condText = need.conditionAccepted.toLowerCase()
  if (
    offer.condition === 'gently_used_clean' &&
    (condText.includes('sealed only') || condText.includes('new only') || need.category === 'Food' || need.category === 'Medicines')
  ) {
    return 'Excluded · Condition mismatch (shelter requires commercially sealed / unopened stock).'
  }
  const deadlineHrs = need.deadlineHours ?? defaultDeadlineHours(need.urgency)
  if (offer.earliestArrivalHours != null && offer.earliestArrivalHours > deadlineHrs) {
    return `Excluded · Impossible deadline (estimated travel ${offer.earliestArrivalHours}h exceeds ${deadlineHrs}h window).`
  }
  if (offer.transportMode === 'foot_only' && (need.requiresVehicle || offer.availableUnits >= 15)) {
    return 'Excluded · Unsuitable transport (foot carrier cannot handle multi-carton batch weight).'
  }
  if (openUnits <= 0) {
    return 'Excluded · Remaining open demand is already 0.'
  }
  return null
}

function computeCandidateScore(
  need: MatchCandidateNeed,
  openUnits: number,
  weights: MatchingWeights,
): { breakdown: ScoreBreakdown; distanceKnown: boolean; distanceKm: number | null } {
  const severityPoints =
    need.urgency === 'critical'
      ? weights.severityCritical
      : need.urgency === 'urgent'
        ? weights.severityUrgent
        : weights.severityNormal
  const unmetRatio = need.requested > 0 ? Math.min(1, openUnits / need.requested) : 0
  const unmetProportionPoints = Number((weights.unmetProportionMax * unmetRatio).toFixed(2))
  const deadlineHrs = need.deadlineHours ?? defaultDeadlineHours(need.urgency)
  const deadlineFactor = Math.max(0, Math.min(1, (168 - deadlineHrs) / 144))
  const deadlinePoints = Number((weights.deadlineUrgencyMax * deadlineFactor).toFixed(2))

  const hasDistance = typeof need.distanceKm === 'number' && Number.isFinite(need.distanceKm) && need.distanceKm >= 0
  const distanceKm = hasDistance ? Number(need.distanceKm!.toFixed(2)) : null
  const distanceAdjustment = hasDistance
    ? Number((-Math.min(20, distanceKm! * weights.distancePenaltyPerKm)).toFixed(2))
    : -weights.missingDistancePenalty

  const gapRatio = Math.max(0, Math.min(1, need.historicalServiceGapRatio ?? 0))
  const historicalGapPoints = Number((weights.historicalGapMax * gapRatio).toFixed(2))
  const feasibilityPoints = need.directDeliveryAllowed === false ? Math.round(weights.feasibilityBonus / 2) : weights.feasibilityBonus

  const totalScore = Number(
    (
      severityPoints +
      unmetProportionPoints +
      deadlinePoints +
      distanceAdjustment +
      historicalGapPoints +
      feasibilityPoints
    ).toFixed(2),
  )

  return {
    distanceKnown: hasDistance,
    distanceKm,
    breakdown: {
      severityPoints,
      unmetProportionPoints,
      deadlinePoints,
      distanceAdjustment,
      historicalGapPoints,
      feasibilityPoints,
      totalScore,
    },
  }
}

export function buildCoordinatorAllocationPlan(
  offer: SupplyOfferInput,
  candidates: MatchCandidateNeed[],
): CoordinatorAllocationPlan {
  const weights: MatchingWeights = { ...DEFAULT_MATCHING_WEIGHTS, ...(offer.weights ?? {}) }
  const availableUnits = Math.max(0, Math.floor(offer.availableUnits))
  const excludedCandidates: ExcludedCandidate[] = []

  interface ScoredCandidate {
    need: MatchCandidateNeed
    openUnits: number
    breakdown: ScoreBreakdown
    distanceKnown: boolean
    distanceKm: number | null
  }
  const eligible: ScoredCandidate[] = []

  for (const need of candidates) {
    const acct = computeDemandAccounting({
      requested: need.requested,
      received: need.received,
      promised: need.promised,
      reserved: need.reserved,
      inTransit: need.inTransit,
      disputed: need.disputed ?? 0,
    })
    const exclusion = checkExclusionReason(need, offer, acct.openContributionCapacity)
    if (exclusion) {
      excludedCandidates.push({
        requirementId: need.requirementId,
        shelterId: need.shelterId,
        shelterName: need.shelterName,
        itemTitle: need.itemTitle,
        reason: exclusion,
      })
      continue
    }
    const scored = computeCandidateScore(need, acct.openContributionCapacity, weights)
    eligible.push({
      need,
      openUnits: acct.openContributionCapacity,
      breakdown: scored.breakdown,
      distanceKnown: scored.distanceKnown,
      distanceKm: scored.distanceKm,
    })
  }

  eligible.sort((a, b) => {
    const scoreDiff = b.breakdown.totalScore - a.breakdown.totalScore
    if (Math.abs(scoreDiff) > 0.001) return scoreDiff
    const sevDiff = SEVERITY_ORDER[b.need.urgency] - SEVERITY_ORDER[a.need.urgency]
    if (sevDiff !== 0) return sevDiff
    const openDiff = b.openUnits - a.openUnits
    if (openDiff !== 0) return openDiff
    if (a.distanceKnown && b.distanceKnown) {
      const distDiff = a.distanceKm! - b.distanceKm!
      if (Math.abs(distDiff) > 0.001) return distDiff
    } else if (a.distanceKnown !== b.distanceKnown) {
      return a.distanceKnown ? -1 : 1
    }
    return a.need.requirementId.localeCompare(b.need.requirementId)
  })

  let remainingPool = availableUnits
  const recommendations: ExplainableRecommendation[] = []

  for (const entry of eligible) {
    if (remainingPool <= 0) break
    const allocQty = Math.min(remainingPool, entry.openUnits)
    if (allocQty <= 0) continue
    remainingPool -= allocQty
    const rank = recommendations.length + 1
    const distanceLabel = entry.distanceKnown
      ? `${entry.distanceKm!.toFixed(1)} km away`
      : 'Distance data unavailable — verify route manually'
    const plainReason = `Rank #${rank} (${entry.need.urgency}) · ${entry.need.shelterName} has ${entry.openUnits} open (${distanceLabel}); allocate ${allocQty}, leaving ${entry.openUnits - allocQty} open.`
    recommendations.push({
      rank,
      requirementId: entry.need.requirementId,
      expectedVersion: entry.need.version,
      shelterId: entry.need.shelterId,
      shelterName: entry.need.shelterName,
      itemTitle: entry.need.itemTitle,
      urgency: entry.need.urgency,
      openBefore: entry.openUnits,
      recommendedQuantity: allocQty,
      openAfter: entry.openUnits - allocQty,
      distanceKm: entry.distanceKm,
      distanceKnown: entry.distanceKnown,
      distanceLabel,
      scoreBreakdown: entry.breakdown,
      plainReason,
    })
  }

  const totalRecommended = availableUnits - remainingPool
  const parts = recommendations.map(r => `${r.recommendedQuantity} to ${r.shelterName}`)
  const summarySentence =
    recommendations.length === 0
      ? `No compatible active requirements found for ${availableUnits} ${offer.category.toLowerCase()}. ${availableUnits} remain available in hub inventory.`
      : `With ${availableUnits} available: assign ${parts.join(', ')}, leaving ${remainingPool} available.`

  return {
    method: 'rules_based_ranking',
    methodologyLabel: 'Rules-based ranking (deterministic severity, unmet ratio, deadline, distance, gap & feasibility)',
    weights,
    tieBreakerOrder: DETERMINISTIC_TIE_BREAKER_ORDER,
    availableUnits,
    totalRecommended,
    unallocatedRemaining: remainingPool,
    recommendations,
    excludedCandidates,
    summarySentence,
  }
}

export interface MidRouteReplanLeg {
  requirementId: string
  expectedVersion: number
  shelterId: string
  shelterName: string
  quantity: number
  openBefore: number
  openAfter: number
  additionalDistanceKm: number | null
  distanceLabel: string
  plainReason: string
}

export interface MidRouteReplanPreview {
  method: 'rules_based_ranking'
  batchId: string
  batchVersion: number
  totalInTransitUnits: number
  sourceRequirementId: string
  sourceExpectedVersion: number
  sourceShelterId: string
  sourceShelterName: string
  oldPlan: Array<{ shelterId: string; shelterName: string; quantity: number }>
  retainedAtSource: number
  surplusUnits: number
  reroutedLegs: MidRouteReplanLeg[]
  unabsorbedUnits: number
  feasible: boolean
  additionalTravelKm: number | null
  declineOutcome: string
  excludedCandidates: ExcludedCandidate[]
}

export function buildMidRouteReplanPreview(input: {
  batchId: string
  batchVersion: number
  totalInTransitUnits: number
  sourceNeed: MatchCandidateNeed
  revisedSourceRequested?: number
  offer: Omit<SupplyOfferInput, 'availableUnits' | 'excludedShelterIds'>
  otherCandidates: MatchCandidateNeed[]
}): MidRouteReplanPreview {
  const sourceReq = input.revisedSourceRequested ?? input.sourceNeed.requested
  const maxUsefulAtSource = Math.max(0, sourceReq - input.sourceNeed.received)
  const retainedAtSource = Math.min(input.totalInTransitUnits, maxUsefulAtSource)
  const surplusUnits = Math.max(0, input.totalInTransitUnits - retainedAtSource)

  const plan = buildCoordinatorAllocationPlan(
    {
      ...input.offer,
      availableUnits: surplusUnits,
      excludedShelterIds: [input.sourceNeed.shelterId],
    },
    input.otherCandidates,
  )

  const reroutedLegs: MidRouteReplanLeg[] = plan.recommendations.map(rec => ({
    requirementId: rec.requirementId,
    expectedVersion: rec.expectedVersion,
    shelterId: rec.shelterId,
    shelterName: rec.shelterName,
    quantity: rec.recommendedQuantity,
    openBefore: rec.openBefore,
    openAfter: rec.openAfter,
    additionalDistanceKm: rec.distanceKm,
    distanceLabel: rec.distanceLabel,
    plainReason: rec.plainReason,
  }))

  const knownDistances = reroutedLegs
    .map(l => l.additionalDistanceKm)
    .filter((d): d is number => d !== null)
  const additionalTravelKm = knownDistances.length > 0 ? Number(knownDistances.reduce((a, b) => a + b, 0).toFixed(2)) : null
  const unabsorbedUnits = plan.unallocatedRemaining
  const feasible = surplusUnits === 0 || unabsorbedUnits === 0

  return {
    method: 'rules_based_ranking',
    batchId: input.batchId,
    batchVersion: input.batchVersion,
    totalInTransitUnits: input.totalInTransitUnits,
    sourceRequirementId: input.sourceNeed.requirementId,
    sourceExpectedVersion: input.sourceNeed.version,
    sourceShelterId: input.sourceNeed.shelterId,
    sourceShelterName: input.sourceNeed.shelterName,
    oldPlan: [
      {
        shelterId: input.sourceNeed.shelterId,
        shelterName: input.sourceNeed.shelterName,
        quantity: input.totalInTransitUnits,
      },
    ],
    retainedAtSource,
    surplusUnits,
    reroutedLegs,
    unabsorbedUnits,
    feasible,
    additionalTravelKm,
    declineOutcome: feasible
      ? `Declining keeps all ${input.totalInTransitUnits} units in your custody under the original trip to ${input.sourceNeed.shelterName} until supervisor follow-up or supervised hub return.`
      : `No feasible compatible alternative can absorb all ${surplusUnits} surplus units. Original custody of all ${input.totalInTransitUnits} units is preserved safely for supervised return.`,
    excludedCandidates: plan.excludedCandidates,
  }
}
