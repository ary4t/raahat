import { computeDemandAccounting } from './accounting.ts'

export type VolunteerProblemChoice =
  | 'delay'
  | 'cancel_before_pickup'
  | 'closed_shelter'
  | 'damaged_or_wrong'

export interface VolunteerProblemOption {
  choice: VolunteerProblemChoice
  label: string
  description: string
  nextStep: string
  allowedStatuses: ReadonlyArray<'accepted' | 'picked_up'>
  requiresReason: boolean
}

export const VOLUNTEER_PROBLEM_OPTIONS: ReadonlyArray<VolunteerProblemOption> = [
  {
    choice: 'delay',
    label: 'Report a transit or traffic delay',
    description: 'Share an updated arrival estimate without releasing the supplies.',
    nextStep: 'Your ETA update is sent to the coordinator and shelter. Keep custody of all items and present your handoff OTP on arrival.',
    allowedStatuses: ['accepted', 'picked_up'],
    requiresReason: true,
  },
  {
    choice: 'cancel_before_pickup',
    label: 'Cancel before collection',
    description: 'Only available before you pick up the supplies from the NGO desk.',
    nextStep: 'This trip immediately reopens so another volunteer can claim it. No inventory counts are changed.',
    allowedStatuses: ['accepted'],
    requiresReason: false,
  },
  {
    choice: 'closed_shelter',
    label: 'Shelter closed or recipient unavailable',
    description: 'The shelter gate is closed or staff cannot confirm physical receipt right now.',
    nextStep: 'You keep physical custody. Do not leave items unattended — the coordinator is notified to check reopening/departure cutoffs, offer an authorised alternative shelter, or guide a supervised return to the NGO hub.',
    allowedStatuses: ['picked_up'],
    requiresReason: true,
  },
  {
    choice: 'damaged_or_wrong',
    label: 'Damaged items or quantity mismatch',
    description: 'Record damp, torn, or mismatched items separately so stock counts remain accurate.',
    nextStep: 'Return any unaccepted or damaged units to the NGO hub for separate inspection before anything is returned to available stock.',
    allowedStatuses: ['picked_up'],
    requiresReason: true,
  },
]

export function getVolunteerProblemOption(choice: VolunteerProblemChoice): VolunteerProblemOption {
  return (
    VOLUNTEER_PROBLEM_OPTIONS.find(o => o.choice === choice) ??
    VOLUNTEER_PROBLEM_OPTIONS[0]
  )
}

export interface ClosedShelterCandidateRequirement {
  requirementId: string
  shelterId: string
  shelterName: string
  area: string
  category: string
  status: 'active' | 'paused' | 'closed'
  verified: boolean
  requested: number
  received: number
  promised: number
  reserved: number
  inTransit: number
  disputed?: number
}

export interface ClosedShelterSafeAlternative {
  requirementId: string
  shelterId: string
  shelterName: string
  area: string
  openUnits: number
  absorbableUnits: number
}

export interface ClosedShelterRecoveryPlan {
  canWaitForReopen: boolean
  reopensAtIso: string | null
  departureCutoffIso: string | null
  recommendedAction: 'wait_for_reopen' | 'reroute_alternative' | 'hub_relay_or_return'
  custodyOwner: string
  safeAlternatives: ClosedShelterSafeAlternative[]
  relayHubId: string
  relayHubName: string
  supervisedReturnRequired: boolean
  plainSummary: string
}

/**
 * Evaluate M16 closed-shelter recovery options: check shelter reopening vs
 * volunteer departure cutoff first, then list authorised same-category shelter
 * alternatives, hub relay, and mandatory supervised return custody rules.
 */
export function assessClosedShelterRecovery(input: {
  sourceRequirementId: string
  shelterName: string
  category: string
  quantity: number
  reopensAtIso?: string | null
  departureCutoffIso?: string | null
  nowIso: string
  candidates: ClosedShelterCandidateRequirement[]
  relayHubId?: string
  relayHubName?: string
}): ClosedShelterRecoveryPlan {
  const nowMs = Date.parse(input.nowIso)
  const reopenMs = input.reopensAtIso ? Date.parse(input.reopensAtIso) : Number.NaN
  const cutoffMs = input.departureCutoffIso ? Date.parse(input.departureCutoffIso) : Number.NaN
  const canWaitForReopen =
    Number.isFinite(reopenMs) &&
    Number.isFinite(cutoffMs) &&
    reopenMs > (Number.isFinite(nowMs) ? nowMs : 0) &&
    reopenMs <= cutoffMs

  const safeAlternatives: ClosedShelterSafeAlternative[] = input.candidates
    .filter(
      c =>
        c.requirementId !== input.sourceRequirementId &&
        c.status === 'active' &&
        c.verified &&
        c.category === input.category,
    )
    .map(c => {
      const openUnits = computeDemandAccounting({
        requested: c.requested,
        received: c.received,
        promised: c.promised,
        reserved: c.reserved,
        inTransit: c.inTransit,
        disputed: c.disputed,
      }).openContributionCapacity
      return {
        requirementId: c.requirementId,
        shelterId: c.shelterId,
        shelterName: c.shelterName,
        area: c.area,
        openUnits,
        absorbableUnits: Math.min(input.quantity, openUnits),
      }
    })
    .filter(a => a.openUnits > 0)
    .sort((a, b) => b.absorbableUnits - a.absorbableUnits || b.openUnits - a.openUnits)

  const relayHubId = input.relayHubId ?? 'ngo-saanjh'
  const relayHubName = input.relayHubName ?? 'Saanjh Relief Hub'

  let recommendedAction: ClosedShelterRecoveryPlan['recommendedAction'] = 'hub_relay_or_return'
  if (canWaitForReopen) {
    recommendedAction = 'wait_for_reopen'
  } else if (safeAlternatives.some(a => a.absorbableUnits >= input.quantity)) {
    recommendedAction = 'reroute_alternative'
  }

  let plainSummary: string
  if (recommendedAction === 'wait_for_reopen') {
    plainSummary = `${input.shelterName} reopens before the volunteer departure cutoff. Hold custody safely for confirmed handover at reopening or return to ${relayHubName}.`
  } else if (recommendedAction === 'reroute_alternative') {
    const top = safeAlternatives[0]
    plainSummary = `${input.shelterName} missed its reopening/departure window. Reroute ${input.quantity} units to ${top.shelterName} (${top.openUnits} open), relay via ${relayHubName}, or perform supervised hub return.`
  } else {
    plainSummary = `Preserve volunteer custody of all ${input.quantity} units until coordinator reroute or supervised return inspection at ${relayHubName}.`
  }

  return {
    canWaitForReopen,
    reopensAtIso: Number.isFinite(reopenMs) ? new Date(reopenMs).toISOString() : null,
    departureCutoffIso: Number.isFinite(cutoffMs) ? new Date(cutoffMs).toISOString() : null,
    recommendedAction,
    custodyOwner: 'Assigned volunteer — responsibility preserved until verified handover or supervised return',
    safeAlternatives,
    relayHubId,
    relayHubName,
    supervisedReturnRequired: true,
    plainSummary,
  }
}

export type ProblemUrgency = 'critical' | 'high' | 'medium'

export type AttentionProblemKind =
  | 'closed_shelter'
  | 'damaged_return'
  | 'disputed_receipt'
  | 'unverified_phone_report'
  | 'excess_after_external'
  | 'overdue_noshow'
  | 'failed_handoff'

export interface ProblemRequiringAttention {
  id: string
  kind: AttentionProblemKind
  urgency: ProblemUrgency
  urgencyRank: number
  title: string
  owner: string
  lastEvent: string
  deadlineLabel: string
  safeAlternatives: string[]
  referenceId?: string
  recommendedTab: 'issues' | 'deliveries' | 'requests' | 'inventory'
}

export interface UnverifiedPhoneReportItem {
  id: string
  targetName: string
  referenceId?: string
  reportedBy: string
  summary: string
  createdAt: string
  status: 'unverified_phone_report' | 'confirmed' | 'dismissed'
}

const PROBLEM_URGENCY_RANK: Record<ProblemUrgency, number> = {
  critical: 0,
  high: 1,
  medium: 2,
}

/**
 * Assemble and urgency-sort Coordinator "Problems requiring attention" cards
 * with owner, last event, deadlines, and safe authorised alternatives.
 */
export function buildProblemsRequiringAttention(input: {
  returnPendingDeliveries: Array<{
    id: string
    itemTitle: string
    quantity: number
    shelterName: string
    ngoName: string
    assignedVolunteerName?: string
    issueNote?: string
    updatedAt: string
  }>
  openIssues: Array<{
    id: string
    category: string
    targetName: string
    referenceId?: string
    description: string
    reportedBy: string
    createdAt: string
  }>
  disputedBatches: Array<{
    id: string
    referenceNumber: string
    itemTitle: string
    disputedQuantity: number
    shelterName: string
    disputeNote?: string
    updatedAt: string
  }>
  excessRequirements: Array<{
    id: string
    itemTitle: string
    shelterName: string
    surplusUnits: number
    deadlineLabel: string
  }>
  phoneReports: UnverifiedPhoneReportItem[]
}): ProblemRequiringAttention[] {
  const problems: ProblemRequiringAttention[] = []

  for (const del of input.returnPendingDeliveries) {
    problems.push({
      id: `prob-ret-${del.id}`,
      kind: /closed/i.test(del.issueNote ?? '') ? 'closed_shelter' : 'damaged_return',
      urgency: 'critical',
      urgencyRank: PROBLEM_URGENCY_RANK.critical,
      title: `Return pending · ${del.quantity} × ${del.itemTitle} (${del.shelterName})`,
      owner: `${del.assignedVolunteerName || 'Assigned volunteer'} (custody preserved) -> Hub inspection`,
      lastEvent: del.issueNote || `Marked return pending (${del.updatedAt})`,
      deadlineLabel: 'Inspect before returning units to available stock',
      safeAlternatives: [
        'Inspect return at NGO hub (separate usable vs damaged)',
        'Reroute to compatible active shelter with open demand',
        'Hold in supervised hub custody until reopening cutoff',
      ],
      referenceId: del.id,
      recommendedTab: 'deliveries',
    })
  }

  for (const batch of input.disputedBatches) {
    problems.push({
      id: `prob-disp-${batch.id}`,
      kind: 'disputed_receipt',
      urgency: 'critical',
      urgencyRank: PROBLEM_URGENCY_RANK.critical,
      title: `Disputed receipt · ${batch.disputedQuantity} × ${batch.itemTitle} (${batch.shelterName})`,
      owner: 'Coordinator — hold resolution required',
      lastEvent: batch.disputeNote || `Marked disputed (${batch.updatedAt})`,
      deadlineLabel: 'Resolve before release or re-allocation',
      safeAlternatives: [
        'Verify usable items at shelter & release unfulfilled coverage',
        'Release held coverage back to shelter open demand',
      ],
      referenceId: batch.referenceNumber,
      recommendedTab: 'deliveries',
    })
  }

  for (const req of input.excessRequirements) {
    problems.push({
      id: `prob-exc-${req.id}`,
      kind: 'excess_after_external',
      urgency: 'high',
      urgencyRank: PROBLEM_URGENCY_RANK.high,
      title: `Excess supplies to reassess · ${req.surplusUnits} surplus on ${req.itemTitle} (${req.shelterName})`,
      owner: `Shelter & Coordinator — reassess coverage after external/demand update`,
      lastEvent: `${req.surplusUnits} covered units exceed updated remaining shelter need.`,
      deadlineLabel: req.deadlineLabel || 'Before next dispatch departure',
      safeAlternatives: [
        'Reroute excess batch to another active shelter needing this item',
        'Return excess allocated stock to hub available pool',
      ],
      referenceId: req.id,
      recommendedTab: 'requests',
    })
  }

  for (const phone of input.phoneReports) {
    if (phone.status !== 'unverified_phone_report') continue
    problems.push({
      id: `prob-phone-${phone.id}`,
      kind: 'unverified_phone_report',
      urgency: 'high',
      urgencyRank: PROBLEM_URGENCY_RANK.high,
      title: `Unverified phone report · ${phone.targetName}`,
      owner: 'Coordinator — unverified until confirmed (stock unchanged)',
      lastEvent: `${phone.summary} — called by ${phone.reportedBy} (${phone.createdAt})`,
      deadlineLabel: 'Confirm or dismiss before adjusting counts',
      safeAlternatives: [
        'Verify with shelter/volunteer & confirm exception',
        'Dismiss report if on-site check clears the concern',
      ],
      referenceId: phone.referenceId,
      recommendedTab: 'issues',
    })
  }

  for (const issue of input.openIssues) {
    const isClosedOrFailed = issue.category === 'failed_delivery' || issue.category === 'unavailable_recipient'
    const urgency: ProblemUrgency = isClosedOrFailed ? 'high' : 'medium'
    problems.push({
      id: `prob-iss-${issue.id}`,
      kind: isClosedOrFailed ? 'failed_handoff' : 'damaged_return',
      urgency,
      urgencyRank: PROBLEM_URGENCY_RANK[urgency],
      title: `${issue.category.replace(/_/g, ' ')} · ${issue.targetName}`,
      owner: `Coordinator · reported by ${issue.reportedBy}`,
      lastEvent: `${issue.description} (${issue.createdAt})`,
      deadlineLabel: isClosedOrFailed ? 'Immediate triage' : 'Same-shift review',
      safeAlternatives: isClosedOrFailed
        ? ['Check reopening cutoff or reroute to compatible shelter', 'Arrange supervised hub return']
        : ['Log verified physical count & resolve issue'],
      referenceId: issue.referenceId,
      recommendedTab: 'issues',
    })
  }

  return problems.sort((a, b) => a.urgencyRank - b.urgencyRank || a.title.localeCompare(b.title))
}

export interface ShiftCarryForwardSummary {
  activeInTransitCount: number
  returnPendingCount: number
  openProblemsCount: number
  unverifiedPhoneCount: number
  disputedCount: number
  excessCount: number
  requiresExplicitAcceptance: boolean
}

export function validateShiftCarryForwardConsistency(input: {
  deliveries: Array<{ status: string }>
  problems: ProblemRequiringAttention[]
}): ShiftCarryForwardSummary {
  const activeInTransitCount = input.deliveries.filter(
    d => d.status === 'picked_up' || d.status === 'accepted' || d.status === 'in_transit',
  ).length
  const returnPendingCount = input.deliveries.filter(d => d.status === 'return_pending').length
  const unverifiedPhoneCount = input.problems.filter(p => p.kind === 'unverified_phone_report').length
  const disputedCount = input.problems.filter(p => p.kind === 'disputed_receipt').length
  const excessCount = input.problems.filter(p => p.kind === 'excess_after_external').length
  const openProblemsCount = input.problems.length

  return {
    activeInTransitCount,
    returnPendingCount,
    openProblemsCount,
    unverifiedPhoneCount,
    disputedCount,
    excessCount,
    requiresExplicitAcceptance: activeInTransitCount > 0 || openProblemsCount > 0,
  }
}
