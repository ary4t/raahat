import {
  APPOINTMENT_SLOTS,
  assessClosedShelterRecovery,
  computeDemandAccounting,
  computeDonorAppointmentDeadline,
  computeVolunteerPickupDeadline,
  isDeadlineExpired,
  slotIdFromLabel,
  slotKey,
  validateSelectedSlot,
  type ClosedShelterRecoveryPlan,
  type DestinationScheduleConfig,
} from '@raahat/workflow'
import type { Identity } from './dispatch-ledger.ts'
import type { SafeMembershipSummary } from './memberships.ts'
import { authorizePublisherForShelter, type StoredApprovedRequirement } from './unified-requirements.ts'

export type LiveContributionMethod = 'direct' | 'ngo'
export type LiveCondition = 'new_sealed' | 'gently_used_clean'
export type LiveContributionStatus =
  | 'promised'
  | 'received_by_ngo'
  | 'in_transit'
  | 'received'
  | 'closed'
  | 'expired'
  | 'cancelled'

export const EXPIRY_QUEUE_GSI_PK = 'EXP#PENDING'

export interface ExpiryQueueEntry {
  pk: string
  gsi1pk: string
  gsi1sk: string
  entityKind: 'contribution' | 'batch'
  targetPk: string
  deadlineIso: string
}

export interface ApprovedNgoHub {
  id: string
  name: string
  area: string
  hours: string
  directions: string
  acceptedCategories: string[]
}

export const APPROVED_NGO_HUBS: Record<string, ApprovedNgoHub> = {
  'ngo-saanjh': {
    id: 'ngo-saanjh',
    name: 'Saanjh Relief Hub',
    area: 'Connaught Place, Central Delhi',
    hours: 'Open daily · 9:00 AM – 8:00 PM',
    directions: 'Gate 2 Courtyard, Radial Road 4, Connaught Place, Central Delhi',
    acceptedCategories: ['Blankets', 'Clothing', 'Hygiene Products', 'Food', 'Medicines', 'Other Essentials'],
  },
  'ngo-asha-kiran': {
    id: 'ngo-asha-kiran',
    name: 'Aasha Kiran Collection Centre',
    area: 'Rohini Sector 7, North West Delhi',
    hours: 'Mon – Sat · 10:00 AM – 7:00 PM',
    directions: 'Community Wing B-14, Rohini Sector 7, North West Delhi',
    acceptedCategories: ['Blankets', 'Food', 'Medicines', 'Clothing', 'Hygiene Products', 'Other Essentials'],
  },
  'ngo-hamdard': {
    id: 'ngo-hamdard',
    name: 'Hamdard Care Point',
    area: 'Okhla Phase II, South East Delhi',
    hours: 'Daily · 8:30 AM – 7:30 PM',
    directions: 'Ground Bay 3, Okhla Industrial Estate Phase II, South East Delhi',
    acceptedCategories: ['Blankets', 'Clothing', 'Food', 'Medicines', 'Hygiene Products', 'Other Essentials'],
  },
}

export interface StoredContribution {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  referenceNumber: string
  donorSub: string
  donorName: string
  requirementId: string
  shelterId: string
  shelterName: string
  intendedDestinationId: string
  intendedDestinationName: string
  intendedDestinationArea: string
  directions: string
  method: LiveContributionMethod
  category: string
  itemTitle: string
  condition: LiveCondition
  promisedQuantity: number
  acceptedQuantity: number
  rejectedQuantity: number
  shortfallReleased: number
  shortfallReason?: string
  shelterConfirmedQuantity?: number
  batchId?: string | null
  slotDate: string
  slotTime: string
  graceDeadlineIso?: string
  status: LiveContributionStatus
  timeline: Array<{ label: string; actor: string; at: string; note?: string }>
  version: number
  createdAt: string
  updatedAt: string
}

export interface UserContributionPointer {
  pk: string
  gsi1pk: string
  gsi1sk: string
  contributionPk: string
  donorSub: string
}

export interface StoredInventoryBatch {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  orgId: string
  contributionId: string
  referenceNumber: string
  requirementId: string
  shelterId: string
  shelterName: string
  category: string
  itemTitle: string
  quantity: number
  deliveredQuantity: number
  disputedQuantity?: number
  disputeNote?: string
  returnUsableQuantity?: number
  returnDamagedQuantity?: number
  returnNote?: string
  custodyOwner?: string
  pickupDeadlineIso?: string
  status: 'allocated' | 'in_transit' | 'delivered' | 'disputed' | 'return_pending' | 'returned' | 'closed'
  version: number
  createdAt: string
  updatedAt: string
}

export interface SafeLiveContribution {
  id: string
  referenceNumber: string
  donorName: string
  requirementId: string
  shelterId: string
  shelterName: string
  intendedDestinationId: string
  intendedDestinationName: string
  intendedDestinationArea: string
  directions: string
  method: LiveContributionMethod
  category: string
  itemTitle: string
  condition: LiveCondition
  promisedQuantity: number
  acceptedQuantity: number
  rejectedQuantity: number
  shortfallReleased: number
  shortfallReason?: string
  shelterConfirmedQuantity?: number
  batchId?: string | null
  slotDate: string
  slotTime: string
  graceDeadlineIso?: string
  status: LiveContributionStatus
  timeline: Array<{ label: string; actor: string; at: string; note?: string }>
  finalAcknowledgement?: {
    acceptedQuantity: number
    organisationName: string
    completedAt: string
    referenceNumber: string
    routeSummary: string
  } | null
  version: number
  createdAt: string
  updatedAt: string
}

export interface SubmitContributionArgs {
  operationId: string
  requirementId: string
  expectedReqVersion: number
  method: string
  destinationId: string
  condition: string
  quantity: number
  slotDate: string
  slotTime: string
  donorName?: string | null
}

export interface RecordIntakeArgs {
  operationId: string
  contributionId: string
  expectedVersion: number
  acceptedQuantity: number
  shortfallReason?: string | null
}

export interface DeliverBatchArgs {
  operationId: string
  batchId: string
  expectedVersion: number
  action: string
  deliveredQuantity?: number | null
  disputedQuantity?: number | null
  note?: string | null
}

export interface StoredAppointmentSlot {
  pk: string
  gsi1pk: string
  gsi1sk: string
  destinationId: string
  dateIso: string
  slotId: string
  bookedCount: number
  maxCapacity: number
  version: number
  expiresAt?: number
}

export interface UpdateContributionArgs {
  operationId: string
  contributionId: string
  expectedVersion: number
  action: string
  newSlotDate?: string | null
  newSlotTime?: string | null
}

export function slotPk(destinationId: string, dateIso: string, slotId: string): string {
  return `SLOT#${destinationId}#${dateIso}#${slotId}`
}

export function slotDestGsiPk(destinationId: string): string {
  return `SLOT#DEST#${destinationId}`
}

export function contributionPk(id: string): string {
  return `CMT#${id}`
}

export function userContributionGsiPk(sub: string): string {
  return `USER#${sub}#CMT`
}

export function destinationContributionGsiPk(destId: string): string {
  return `CMT#DEST#${destId}`
}

export function orgBatchGsiPk(orgId: string): string {
  return `LOT#ORG#${orgId}`
}

export function batchPk(id: string): string {
  return `LOT#${id}`
}

export function expiryPk(targetPk: string): string {
  return `EXP#${targetPk}`
}

export function remainingOpenOnRequirement(
  req: Pick<StoredApprovedRequirement, 'requested' | 'received' | 'promised' | 'reserved' | 'inTransit' | 'disputed'>,
): number {
  return computeDemandAccounting(req).openContributionCapacity
}

export function toSafeContribution(item: Partial<StoredContribution>): SafeLiveContribution | null {
  if (!item.id || !item.referenceNumber || !item.requirementId || !item.status) return null
  const confirmedQty =
    item.method === 'direct'
      ? (item.acceptedQuantity ?? 0)
      : (item.shelterConfirmedQuantity ?? (item.status === 'received' ? (item.acceptedQuantity ?? 0) : 0))
  const finalAcknowledgement =
    item.status === 'received' && confirmedQty > 0
      ? {
          acceptedQuantity: confirmedQty,
          organisationName: item.shelterName ?? item.intendedDestinationName ?? 'Shelter',
          completedAt: item.updatedAt ?? item.createdAt ?? '',
          referenceNumber: item.referenceNumber,
          routeSummary:
            item.method === 'ngo'
              ? `Pooled stock allocated via ${item.intendedDestinationName ?? 'NGO relief hub'}`
              : 'Verified direct shelter handover',
        }
      : null

  return {
    id: item.id,
    referenceNumber: item.referenceNumber,
    donorName: item.donorName ?? 'Community contributor',
    requirementId: item.requirementId,
    shelterId: item.shelterId ?? '',
    shelterName: item.shelterName ?? '',
    intendedDestinationId: item.intendedDestinationId ?? '',
    intendedDestinationName: item.intendedDestinationName ?? '',
    intendedDestinationArea: item.intendedDestinationArea ?? '',
    directions: item.directions ?? '',
    method: item.method === 'direct' ? 'direct' : 'ngo',
    category: item.category ?? 'Blankets',
    itemTitle: item.itemTitle ?? 'Relief supplies',
    condition: item.condition === 'gently_used_clean' ? 'gently_used_clean' : 'new_sealed',
    promisedQuantity: item.promisedQuantity ?? 0,
    acceptedQuantity: item.acceptedQuantity ?? 0,
    rejectedQuantity: item.rejectedQuantity ?? 0,
    shortfallReleased: item.shortfallReleased ?? 0,
    ...(item.shortfallReason ? { shortfallReason: item.shortfallReason } : {}),
    ...(item.shelterConfirmedQuantity != null ? { shelterConfirmedQuantity: item.shelterConfirmedQuantity } : {}),
    ...(item.batchId ? { batchId: item.batchId } : { batchId: null }),
    slotDate: item.slotDate ?? '',
    slotTime: item.slotTime ?? '',
    ...(item.graceDeadlineIso ? { graceDeadlineIso: item.graceDeadlineIso } : {}),
    status: item.status,
    timeline: Array.isArray(item.timeline) ? item.timeline : [],
    finalAcknowledgement,
    version: item.version ?? 1,
    createdAt: item.createdAt ?? '',
    updatedAt: item.updatedAt ?? '',
  }
}

export function canAcceptNgoIntake(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
): { ok: true } | { ok: false; message: string } {
  if (!caller || !membership) {
    return { ok: false, message: 'Sign in with an authorised NGO coordinator account.' }
  }
  if (membership.status === 'suspended' || membership.status === 'rejected') {
    return { ok: false, message: 'Coordinator permissions are currently suspended.' }
  }
  if (membership.status === 'approved' && (membership.role === 'coordinator' || caller.groups.includes('Coordinator'))) {
    return { ok: true }
  }
  return { ok: false, message: 'Only authorised NGO coordinators can check in physical hub drop-offs.' }
}

export function validateAndBuildContribution(
  caller: Identity | null,
  args: SubmitContributionArgs,
  req: StoredApprovedRequirement | undefined,
  nowIso: string,
  slotContext?: {
    bookedBySlotKey?: Record<string, number>
    existingSlot?: StoredAppointmentSlot
    overrideSchedule?: Partial<DestinationScheduleConfig>
  },
):
  | {
      ok: true
      contribution: StoredContribution
      pointer: UserContributionPointer
      updatedReq: StoredApprovedRequirement
      updatedSlot: StoredAppointmentSlot
      existingSlotVersion: number | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in before confirming a supply contribution.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!req || req.status !== 'active') {
    return { ok: false, code: 'CONFLICT', message: 'Selected requirement is no longer active.' }
  }
  if (req.version !== args.expectedReqVersion) {
    return { ok: false, code: 'CONFLICT', message: 'This requirement updated in another session. Review the open count and retry.' }
  }
  if (args.method !== 'direct' && args.method !== 'ngo') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Delivery method must be direct or ngo.' }
  }
  if (args.condition !== 'new_sealed' && args.condition !== 'gently_used_clean') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select a valid item condition.' }
  }
  if (
    args.condition === 'gently_used_clean' &&
    (req.category === 'Food' || req.category === 'Medicines' || /sealed/i.test(req.conditionAccepted))
  ) {
    return { ok: false, code: 'INVALID_INPUT', message: 'This requirement only accepts new or commercially sealed items.' }
  }
  if (!Number.isSafeInteger(args.quantity) || args.quantity < 1 || args.quantity > 10_000) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Quantity must be a whole number between 1 and 10,000.' }
  }
  const open = remainingOpenOnRequirement(req)
  if (args.quantity > open) {
    return {
      ok: false,
      code: 'CONFLICT',
      message: `Only ${open} units remain open on ${req.shelterName}. Adjust your quantity.`,
    }
  }
  const slotDate = args.slotDate.trim()
  const slotTime = args.slotTime.trim()
  if (!slotDate || !slotTime) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select an appointment date and time window.' }
  }

  let destinationName = req.shelterName
  let destinationArea = req.area
  let directions = `General area: ${req.area}. Present your reference at shelter reception (${req.deadlineLabel}).`
  let destinationId = req.shelterId

  if (args.method === 'direct') {
    if (args.destinationId.trim() !== req.shelterId) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Direct delivery must target the requesting shelter.' }
    }
  } else {
    const hub = APPROVED_NGO_HUBS[args.destinationId.trim()]
    if (!hub) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Choose a verified NGO collection centre.' }
    }
    if (!hub.acceptedCategories.includes(req.category)) {
      return { ok: false, code: 'INVALID_INPUT', message: `${hub.name} does not accept ${req.category} right now.` }
    }
    destinationId = hub.id
    destinationName = hub.name
    destinationArea = hub.area
    directions = `${hub.directions}. Drop off during ${hub.hours}.`
  }

  const slotCheck = validateSelectedSlot({
    destinationId,
    slotDate,
    slotTime,
    nowIso,
    bookedBySlotKey: slotContext?.bookedBySlotKey,
    overrideConfig: slotContext?.overrideSchedule,
  })
  if (!slotCheck.ok) {
    return { ok: false, code: slotCheck.code, message: slotCheck.message }
  }

  const existingSlot = slotContext?.existingSlot
  const existingBooked = existingSlot?.bookedCount ?? slotCheck.booked
  if (existingBooked >= slotCheck.maxCapacity) {
    return {
      ok: false,
      code: 'CONFLICT',
      message: `That appointment slot just filled (${existingBooked}/${slotCheck.maxCapacity}). Please choose an alternative slot.`,
    }
  }

  const normalizedOp = args.operationId.toLowerCase().replace(/[^a-z0-9]/g, '')
  const id = `cmt-${normalizedOp.slice(0, 24)}`
  const referenceNumber = `RHT-${normalizedOp.slice(-6).toUpperCase().padStart(6, '0')}`
  const donorName = args.donorName?.trim() || 'Community contributor'

  const slotTemplate = APPOINTMENT_SLOTS.find(s => s.id === slotCheck.slotId)
  const graceDeadlineIso = computeDonorAppointmentDeadline(
    slotCheck.dateIso,
    slotTemplate?.endMinutes ?? 19 * 60,
  )

  const contribution: StoredContribution = {
    pk: contributionPk(id),
    gsi1pk: destinationContributionGsiPk(destinationId),
    gsi1sk: `${nowIso}#${id}`,
    id,
    referenceNumber,
    donorSub: caller.sub,
    donorName,
    requirementId: req.id,
    shelterId: req.shelterId,
    shelterName: req.shelterName,
    intendedDestinationId: destinationId,
    intendedDestinationName: destinationName,
    intendedDestinationArea: destinationArea,
    directions,
    method: args.method,
    category: req.category,
    itemTitle: req.itemTitle,
    condition: args.condition,
    promisedQuantity: args.quantity,
    acceptedQuantity: 0,
    rejectedQuantity: 0,
    shortfallReleased: 0,
    batchId: null,
    slotDate: slotCheck.dateIso,
    slotTime,
    graceDeadlineIso,
    status: 'promised',
    timeline: [
      {
        label: `Contribution confirmed (${args.quantity} × ${req.itemTitle})`,
        actor: donorName,
        at: nowIso,
        note: `Scheduled ${args.method === 'direct' ? 'direct shelter drop-off' : 'NGO hub drop-off'} · ${slotCheck.dateIso} (${slotTime}).`,
      },
    ],
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  const pointer: UserContributionPointer = {
    pk: `UCMT#${caller.sub}#${id}`,
    gsi1pk: userContributionGsiPk(caller.sub),
    gsi1sk: `${nowIso}#${id}`,
    contributionPk: contribution.pk,
    donorSub: caller.sub,
  }

  // A promise reserves demand only; physical inventory & received count stay unchanged.
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    promised: req.promised + args.quantity,
    version: req.version + 1,
    updatedAt: nowIso,
  }

  const updatedSlot: StoredAppointmentSlot = {
    pk: slotPk(destinationId, slotCheck.dateIso, slotCheck.slotId),
    gsi1pk: slotDestGsiPk(destinationId),
    gsi1sk: slotKey(slotCheck.dateIso, slotCheck.slotId),
    destinationId,
    dateIso: slotCheck.dateIso,
    slotId: slotCheck.slotId,
    bookedCount: existingBooked + 1,
    maxCapacity: slotCheck.maxCapacity,
    version: (existingSlot?.version ?? 0) + 1,
  }

  const fingerprint = `${caller.sub}|${req.id}|${args.method}|${destinationId}|${args.quantity}|${args.condition}|${slotCheck.dateIso}|${slotTime}`
  return {
    ok: true,
    contribution,
    pointer,
    updatedReq,
    updatedSlot,
    existingSlotVersion: existingSlot?.version ?? null,
    fingerprint,
  }
}

export function validateAndBuildIntake(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: RecordIntakeArgs,
  cmt: StoredContribution | undefined,
  req: StoredApprovedRequirement | undefined,
  nowIso: string,
):
  | {
      ok: true
      updatedContribution: StoredContribution
      updatedReq: StoredApprovedRequirement
      createdBatch: StoredInventoryBatch | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!cmt || !req) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Contribution or target requirement not found.' }
  }
  if (cmt.method === 'direct') {
    const shelterAuth = authorizePublisherForShelter(caller, membership, cmt.shelterId)
    if (!shelterAuth.ok) {
      return { ok: false, code: 'FORBIDDEN', message: shelterAuth.message }
    }
  } else {
    const ngoAuth = canAcceptNgoIntake(caller, membership)
    if (!ngoAuth.ok) {
      return { ok: false, code: 'FORBIDDEN', message: ngoAuth.message }
    }
  }
  if (cmt.status !== 'promised') {
    return { ok: false, code: 'CONFLICT', message: `Contribution ${cmt.referenceNumber} has already been processed (${cmt.status}).` }
  }
  if (cmt.graceDeadlineIso && isDeadlineExpired(cmt.graceDeadlineIso, nowIso)) {
    return {
      ok: false,
      code: 'CONFLICT',
      message: `Contribution ${cmt.referenceNumber} passed its grace deadline (${cmt.graceDeadlineIso}) and can no longer be checked in.`,
    }
  }
  if (cmt.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Contribution updated concurrently. Refresh and retry.' }
  }
  if (!Number.isSafeInteger(args.acceptedQuantity) || args.acceptedQuantity < 0 || args.acceptedQuantity > cmt.promisedQuantity) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `Accepted quantity must be between 0 and ${cmt.promisedQuantity}.`,
    }
  }

  const shortfall = cmt.promisedQuantity - args.acceptedQuantity
  const reason = args.shortfallReason?.trim() || ''
  if (shortfall > 0 && reason.length < 3) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `Enter a short reason before closing the ${shortfall} unaccepted shortfall units.`,
    }
  }

  const batchId =
    cmt.method === 'ngo' && args.acceptedQuantity > 0
      ? `lot-${cmt.id.replace(/^cmt-/, '')}`
      : null

  const pickupDeadlineIso = computeVolunteerPickupDeadline(nowIso).graceExpiresAt
  const createdBatch: StoredInventoryBatch | null =
    batchId && args.acceptedQuantity > 0
      ? {
          pk: batchPk(batchId),
          gsi1pk: orgBatchGsiPk(cmt.intendedDestinationId),
          gsi1sk: `${nowIso}#${batchId}`,
          id: batchId,
          orgId: cmt.intendedDestinationId,
          contributionId: cmt.id,
          referenceNumber: cmt.referenceNumber,
          requirementId: req.id,
          shelterId: req.shelterId,
          shelterName: req.shelterName,
          category: req.category,
          itemTitle: req.itemTitle,
          quantity: args.acceptedQuantity,
          deliveredQuantity: 0,
          disputedQuantity: 0,
          pickupDeadlineIso,
          status: 'allocated',
          version: 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
      : null

  const nextStatus: LiveContributionStatus =
    args.acceptedQuantity === 0
      ? 'closed'
      : cmt.method === 'direct'
        ? 'received'
        : 'received_by_ngo'

  const updatedContribution: StoredContribution = {
    ...cmt,
    acceptedQuantity: args.acceptedQuantity,
    rejectedQuantity: shortfall,
    shortfallReleased: shortfall,
    ...(reason ? { shortfallReason: reason } : {}),
    batchId,
    status: nextStatus,
    timeline: [
      ...cmt.timeline,
      {
        label:
          cmt.method === 'direct'
            ? `Shelter confirmed direct receipt (${args.acceptedQuantity}/${cmt.promisedQuantity})`
            : `NGO checked in ${args.acceptedQuantity} usable units (batch ${batchId ?? 'none'})`,
        actor: cmt.intendedDestinationName,
        at: nowIso,
        ...(shortfall > 0 ? { note: `Released ${shortfall} shortfall once: ${reason}` } : {}),
      },
    ],
    version: cmt.version + 1,
    updatedAt: nowIso,
  }

  // Promise drops off promised; NGO intake moves accepted units to reserved/allocated (never received yet).
  // Direct shelter confirmation moves accepted units straight to received. Both release shortfall once.
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    promised: Math.max(0, req.promised - cmt.promisedQuantity),
    reserved: cmt.method === 'ngo' ? req.reserved + args.acceptedQuantity : req.reserved,
    received: cmt.method === 'direct' ? req.received + args.acceptedQuantity : req.received,
    version: req.version + 1,
    updatedAt: nowIso,
  }

  const fingerprint = `${cmt.id}|${args.expectedVersion}|${args.acceptedQuantity}|${reason}`
  return { ok: true, updatedContribution, updatedReq, createdBatch, fingerprint }
}

export function validateAndBuildBatchDelivery(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: DeliverBatchArgs,
  batch: StoredInventoryBatch | undefined,
  req: StoredApprovedRequirement | undefined,
  cmt: StoredContribution | undefined,
  nowIso: string,
):
  | {
      ok: true
      updatedBatch: StoredInventoryBatch
      updatedReq: StoredApprovedRequirement
      updatedContribution: StoredContribution | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller || !membership) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!batch || !req) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Allocated batch or requirement not found.' }
  }
  if (batch.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Batch state changed concurrently. Refresh and try again.' }
  }

  if (args.action === 'start_transit') {
    const ngoAuth = canAcceptNgoIntake(caller, membership)
    if (!ngoAuth.ok && !caller.groups.includes('Volunteer')) {
      return { ok: false, code: 'FORBIDDEN', message: 'Only coordinators or volunteers may dispatch an allocated batch.' }
    }
    if (batch.status !== 'allocated') {
      return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} is already ${batch.status}.` }
    }
    const updatedBatch: StoredInventoryBatch = {
      ...batch,
      status: 'in_transit',
      version: batch.version + 1,
      updatedAt: nowIso,
    }
    const updatedReq: StoredApprovedRequirement = {
      ...req,
      reserved: Math.max(0, req.reserved - batch.quantity),
      inTransit: req.inTransit + batch.quantity,
      version: req.version + 1,
      updatedAt: nowIso,
    }
    const updatedContribution = cmt
      ? {
          ...cmt,
          status: 'in_transit' as const,
          timeline: [
            ...cmt.timeline,
            { label: `In transit to ${req.shelterName}`, actor: batch.orgId, at: nowIso },
          ],
          version: cmt.version + 1,
          updatedAt: nowIso,
        }
      : null
    return {
      ok: true,
      updatedBatch,
      updatedReq,
      updatedContribution,
      fingerprint: `${batch.id}|start_transit|${args.expectedVersion}`,
    }
  }

  if (args.action !== 'confirm_delivery') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Batch action must be start_transit or confirm_delivery.' }
  }

  const shelterAuth = authorizePublisherForShelter(caller, membership, req.shelterId)
  const ngoAuth = canAcceptNgoIntake(caller, membership)
  if (!shelterAuth.ok && !ngoAuth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: 'Only the receiving shelter or dispatching coordinator can confirm delivery.' }
  }
  if (batch.status === 'delivered' || batch.status === 'disputed' || batch.status === 'closed') {
    return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} is already ${batch.status}.` }
  }

  const deliveredQty = args.deliveredQuantity ?? batch.quantity
  const disputedQty = args.disputedQuantity ?? 0
  if (
    !Number.isSafeInteger(deliveredQty) ||
    !Number.isSafeInteger(disputedQty) ||
    deliveredQty < 0 ||
    disputedQty < 0 ||
    deliveredQty + disputedQty > batch.quantity
  ) {
    return { ok: false, code: 'INVALID_INPUT', message: `Delivered + disputed units must be between 0 and ${batch.quantity}.` }
  }

  const note = args.note?.trim() || ''
  if (disputedQty > 0 && note.length < 3) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Record a short reason when placing units under dispute.' }
  }

  const hasDispute = disputedQty > 0
  const updatedBatch: StoredInventoryBatch = {
    ...batch,
    status: hasDispute ? 'disputed' : 'delivered',
    deliveredQuantity: deliveredQty,
    disputedQuantity: disputedQty,
    ...(note && hasDispute ? { disputeNote: note } : {}),
    version: batch.version + 1,
    updatedAt: nowIso,
  }
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    reserved: batch.status === 'allocated' ? Math.max(0, req.reserved - batch.quantity) : req.reserved,
    inTransit: batch.status === 'in_transit' ? Math.max(0, req.inTransit - batch.quantity) : req.inTransit,
    received: req.received + deliveredQty,
    disputed: (req.disputed ?? 0) + disputedQty,
    version: req.version + 1,
    updatedAt: nowIso,
  }
  const updatedContribution = cmt
    ? {
        ...cmt,
        shelterConfirmedQuantity: (cmt.shelterConfirmedQuantity ?? 0) + deliveredQty,
        status: hasDispute ? ('in_transit' as const) : ('received' as const),
        timeline: [
          ...cmt.timeline,
          {
            label: hasDispute
              ? `Partial delivery ${deliveredQty}/${batch.quantity}; ${disputedQty} disputed`
              : `Delivered to ${req.shelterName} (${deliveredQty} units confirmed)`,
            actor: req.shelterName,
            at: nowIso,
            ...(note ? { note } : {}),
          },
        ],
        version: cmt.version + 1,
        updatedAt: nowIso,
      }
    : null

  return {
    ok: true,
    updatedBatch,
    updatedReq,
    updatedContribution,
    fingerprint: `${batch.id}|confirm_delivery|${args.expectedVersion}|${deliveredQty}|${disputedQty}`,
  }
}

export function validateAndBuildGeneralStockAssign(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: { operationId: string; orgId: string; requirementId: string; expectedReqVersion: number; quantity: number },
  req: StoredApprovedRequirement | undefined,
  nowIso: string,
):
  | { ok: true; createdBatch: StoredInventoryBatch; updatedReq: StoredApprovedRequirement; fingerprint: string }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  const ngoAuth = canAcceptNgoIntake(caller, membership)
  if (!ngoAuth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: ngoAuth.message }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!req || req.status !== 'active') {
    return { ok: false, code: 'CONFLICT', message: 'Target requirement is no longer active.' }
  }
  if (req.version !== args.expectedReqVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Requirement updated concurrently. Refresh and retry.' }
  }
  const open = remainingOpenOnRequirement(req)
  if (!Number.isSafeInteger(args.quantity) || args.quantity < 1 || args.quantity > open) {
    return { ok: false, code: 'CONFLICT', message: `Assign between 1 and ${open} open units.` }
  }
  const orgId = args.orgId.trim()
  if (!APPROVED_NGO_HUBS[orgId]) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Choose a valid NGO hub.' }
  }
  const norm = args.operationId.toLowerCase().replace(/[^a-z0-9]/g, '')
  const batchId = `lot-assign-${norm.slice(0, 20)}`
  const createdBatch: StoredInventoryBatch = {
    pk: batchPk(batchId),
    gsi1pk: orgBatchGsiPk(orgId),
    gsi1sk: `${nowIso}#${batchId}`,
    id: batchId,
    orgId,
    contributionId: 'GENERAL-POOL',
    referenceNumber: `POOL-${norm.slice(-6).toUpperCase().padStart(6, '0')}`,
    requirementId: req.id,
    shelterId: req.shelterId,
    shelterName: req.shelterName,
    category: req.category,
    itemTitle: req.itemTitle,
    quantity: args.quantity,
    deliveredQuantity: 0,
    disputedQuantity: 0,
    pickupDeadlineIso: computeVolunteerPickupDeadline(nowIso).graceExpiresAt,
    status: 'allocated',
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  }
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    reserved: req.reserved + args.quantity,
    version: req.version + 1,
    updatedAt: nowIso,
  }
  return {
    ok: true,
    createdBatch,
    updatedReq,
    fingerprint: `${orgId}|${req.id}|${args.quantity}|${args.expectedReqVersion}`,
  }
}

export function validateAndBuildDisputeResolution(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: { operationId: string; batchId: string; expectedVersion: number; resolution: string; note?: string | null },
  batch: StoredInventoryBatch | undefined,
  req: StoredApprovedRequirement | undefined,
  cmt: StoredContribution | undefined,
  nowIso: string,
):
  | {
      ok: true
      updatedBatch: StoredInventoryBatch
      updatedReq: StoredApprovedRequirement
      updatedContribution: StoredContribution | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  const ngoAuth = canAcceptNgoIntake(caller, membership)
  const shelterAuth = req ? authorizePublisherForShelter(caller, membership, req.shelterId) : { ok: false as const }
  if (!ngoAuth.ok && !shelterAuth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: 'Authorised coordinator or shelter lead required to resolve disputes.' }
  }
  if (!batch || !req) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Batch or requirement not found.' }
  }
  if (batch.status !== 'disputed' || (batch.disputedQuantity ?? 0) <= 0) {
    return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} has no open disputed quantity.` }
  }
  if (batch.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Batch updated concurrently. Refresh and retry.' }
  }
  if (args.resolution !== 'accept_usable' && args.resolution !== 'release_coverage') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Resolution must be accept_usable or release_coverage.' }
  }
  const disputedQty = batch.disputedQuantity ?? 0
  const accept = args.resolution === 'accept_usable'
  const updatedBatch: StoredInventoryBatch = {
    ...batch,
    status: accept ? 'delivered' : 'closed',
    deliveredQuantity: accept ? batch.deliveredQuantity + disputedQty : batch.deliveredQuantity,
    disputedQuantity: 0,
    version: batch.version + 1,
    updatedAt: nowIso,
  }
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    disputed: Math.max(0, (req.disputed ?? 0) - disputedQty),
    received: accept ? req.received + disputedQty : req.received,
    version: req.version + 1,
    updatedAt: nowIso,
  }
  const updatedContribution = cmt
    ? {
        ...cmt,
        shelterConfirmedQuantity: accept
          ? (cmt.shelterConfirmedQuantity ?? batch.deliveredQuantity) + disputedQty
          : (cmt.shelterConfirmedQuantity ?? batch.deliveredQuantity),
        status: accept || batch.deliveredQuantity > 0 ? ('received' as const) : ('closed' as const),
        timeline: [
          ...cmt.timeline,
          {
            label: accept
              ? `Dispute resolved: ${disputedQty} units confirmed usable`
              : `Dispute resolved: ${disputedQty} units coverage released`,
            actor: req.shelterName,
            at: nowIso,
            ...(args.note?.trim() ? { note: args.note.trim() } : {}),
          },
        ],
        version: cmt.version + 1,
        updatedAt: nowIso,
      }
    : null
  return {
    ok: true,
    updatedBatch,
    updatedReq,
    updatedContribution,
    fingerprint: `${batch.id}|resolve|${args.expectedVersion}|${args.resolution}`,
  }
}

export function validateAndBuildBatchReroute(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: { operationId: string; batchId: string; expectedBatchVersion: number; targetRequirementId: string; expectedTargetVersion: number },
  batch: StoredInventoryBatch | undefined,
  sourceReq: StoredApprovedRequirement | undefined,
  targetReq: StoredApprovedRequirement | undefined,
  nowIso: string,
):
  | { ok: true; updatedBatch: StoredInventoryBatch; updatedSourceReq: StoredApprovedRequirement; updatedTargetReq: StoredApprovedRequirement; fingerprint: string }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  const ngoAuth = canAcceptNgoIntake(caller, membership)
  if (!ngoAuth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: ngoAuth.message }
  }
  if (!batch || !sourceReq || !targetReq) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Batch or requirement not found for rerouting.' }
  }
  if (batch.status !== 'allocated' && batch.status !== 'in_transit') {
    return { ok: false, code: 'CONFLICT', message: `Only active batches can be rerouted (current: ${batch.status}).` }
  }
  if (batch.version !== args.expectedBatchVersion || targetReq.version !== args.expectedTargetVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Batch or target requirement changed concurrently.' }
  }
  if (targetReq.status !== 'active' || targetReq.id === sourceReq.id || targetReq.category !== batch.category) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Target requirement must be an active requirement of the same category.' }
  }
  const targetOpen = remainingOpenOnRequirement(targetReq)
  if (batch.quantity > targetOpen) {
    return { ok: false, code: 'CONFLICT', message: `Target only has ${targetOpen} open units (batch has ${batch.quantity}).` }
  }
  const inTransitLeg = batch.status === 'in_transit'
  const updatedBatch: StoredInventoryBatch = {
    ...batch,
    requirementId: targetReq.id,
    shelterId: targetReq.shelterId,
    shelterName: targetReq.shelterName,
    version: batch.version + 1,
    updatedAt: nowIso,
  }
  const updatedSourceReq: StoredApprovedRequirement = {
    ...sourceReq,
    reserved: inTransitLeg ? sourceReq.reserved : Math.max(0, sourceReq.reserved - batch.quantity),
    inTransit: inTransitLeg ? Math.max(0, sourceReq.inTransit - batch.quantity) : sourceReq.inTransit,
    version: sourceReq.version + 1,
    updatedAt: nowIso,
  }
  const updatedTargetReq: StoredApprovedRequirement = {
    ...targetReq,
    reserved: inTransitLeg ? targetReq.reserved : targetReq.reserved + batch.quantity,
    inTransit: inTransitLeg ? targetReq.inTransit + batch.quantity : targetReq.inTransit,
    version: targetReq.version + 1,
    updatedAt: nowIso,
  }
  return {
    ok: true,
    updatedBatch,
    updatedSourceReq,
    updatedTargetReq,
    fingerprint: `${batch.id}|reroute|${args.expectedBatchVersion}|${targetReq.id}|${args.expectedTargetVersion}`,
  }
}

export function validateAndBuildContributionExpiry(
  cmt: StoredContribution | undefined,
  req: StoredApprovedRequirement | undefined,
  slot: StoredAppointmentSlot | undefined,
  nowIso: string,
):
  | { ok: true; updatedContribution: StoredContribution; updatedReq: StoredApprovedRequirement; updatedSlot: StoredAppointmentSlot | null }
  | { ok: false; code: 'CONFLICT' | 'INVALID_INPUT'; message: string } {
  if (!cmt || !req) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Contribution or requirement not found.' }
  }
  if (cmt.status !== 'promised') {
    return { ok: false, code: 'CONFLICT', message: `Contribution ${cmt.referenceNumber} is already ${cmt.status}.` }
  }
  if (cmt.graceDeadlineIso && !isDeadlineExpired(cmt.graceDeadlineIso, nowIso)) {
    return { ok: false, code: 'CONFLICT', message: `Contribution ${cmt.referenceNumber} is still within its grace deadline.` }
  }
  const updatedContribution: StoredContribution = {
    ...cmt,
    status: 'expired',
    timeline: [
      ...cmt.timeline,
      { label: 'Expired after appointment grace window', actor: 'Raahat Schedule Guard', at: nowIso },
    ],
    version: cmt.version + 1,
    updatedAt: nowIso,
  }
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    promised: Math.max(0, req.promised - cmt.promisedQuantity),
    version: req.version + 1,
    updatedAt: nowIso,
  }
  const updatedSlot =
    slot && slot.bookedCount > 0
      ? { ...slot, bookedCount: Math.max(0, slot.bookedCount - 1), version: slot.version + 1 }
      : null
  return { ok: true, updatedContribution, updatedReq, updatedSlot }
}

export function validateAndBuildContributionUpdate(
  caller: Identity | null,
  args: UpdateContributionArgs,
  cmt: StoredContribution | undefined,
  req: StoredApprovedRequirement | undefined,
  nowIso: string,
  slotContext?: {
    oldSlot?: StoredAppointmentSlot
    newSlot?: StoredAppointmentSlot
    bookedBySlotKey?: Record<string, number>
  },
):
  | {
      ok: true
      updatedContribution: StoredContribution
      updatedReq: StoredApprovedRequirement | null
      releasedOldSlot: StoredAppointmentSlot | null
      reservedNewSlot: StoredAppointmentSlot | null
      oldSlotExpectedVersion: number | null
      newSlotExpectedVersion: number | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!cmt || !req) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Contribution not found.' }
  }
  if (cmt.donorSub !== caller.sub && !caller.groups.includes('Coordinator')) {
    return { ok: false, code: 'FORBIDDEN', message: 'You can only update your own promised contributions.' }
  }
  if (cmt.status !== 'promised') {
    return {
      ok: false,
      code: 'CONFLICT',
      message: `Contribution ${cmt.referenceNumber} can no longer be changed because status is ${cmt.status}.`,
    }
  }
  if (cmt.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Contribution updated concurrently. Refresh and try again.' }
  }

  const oldSlotId = slotIdFromLabel(cmt.slotTime)
  const oldSlotRecord =
    slotContext?.oldSlot && slotContext.oldSlot.bookedCount > 0
      ? {
          ...slotContext.oldSlot,
          bookedCount: Math.max(0, slotContext.oldSlot.bookedCount - 1),
          version: slotContext.oldSlot.version + 1,
        }
      : null

  if (args.action === 'cancel') {
    const updatedContribution: StoredContribution = {
      ...cmt,
      status: 'cancelled',
      timeline: [
        ...cmt.timeline,
        { label: 'Contribution cancelled by contributor', actor: cmt.donorName, at: nowIso },
      ],
      version: cmt.version + 1,
      updatedAt: nowIso,
    }
    const updatedReq: StoredApprovedRequirement = {
      ...req,
      promised: Math.max(0, req.promised - cmt.promisedQuantity),
      version: req.version + 1,
      updatedAt: nowIso,
    }
    return {
      ok: true,
      updatedContribution,
      updatedReq,
      releasedOldSlot: oldSlotRecord,
      reservedNewSlot: null,
      oldSlotExpectedVersion: slotContext?.oldSlot?.version ?? null,
      newSlotExpectedVersion: null,
      fingerprint: `${cmt.id}|cancel|${args.expectedVersion}`,
    }
  }

  if (args.action !== 'reschedule') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Action must be reschedule or cancel.' }
  }

  const nextDate = args.newSlotDate?.trim() || ''
  const nextTime = args.newSlotTime?.trim() || ''
  const slotCheck = validateSelectedSlot({
    destinationId: cmt.intendedDestinationId,
    slotDate: nextDate,
    slotTime: nextTime,
    nowIso,
    bookedBySlotKey: slotContext?.bookedBySlotKey,
  })
  if (!slotCheck.ok) {
    return { ok: false, code: slotCheck.code, message: slotCheck.message }
  }
  if (slotCheck.dateIso === cmt.slotDate && slotCheck.slotId === oldSlotId) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Choose a different appointment date or window.' }
  }

  const existingNew = slotContext?.newSlot
  const currentBooked = existingNew?.bookedCount ?? slotCheck.booked
  if (currentBooked >= slotCheck.maxCapacity) {
    return { ok: false, code: 'CONFLICT', message: 'Selected replacement slot just filled.' }
  }

  const reservedNewSlot: StoredAppointmentSlot = {
    pk: slotPk(cmt.intendedDestinationId, slotCheck.dateIso, slotCheck.slotId),
    gsi1pk: slotDestGsiPk(cmt.intendedDestinationId),
    gsi1sk: slotKey(slotCheck.dateIso, slotCheck.slotId),
    destinationId: cmt.intendedDestinationId,
    dateIso: slotCheck.dateIso,
    slotId: slotCheck.slotId,
    bookedCount: currentBooked + 1,
    maxCapacity: slotCheck.maxCapacity,
    version: (existingNew?.version ?? 0) + 1,
  }

  const updatedContribution: StoredContribution = {
    ...cmt,
    slotDate: slotCheck.dateIso,
    slotTime: nextTime,
    timeline: [
      ...cmt.timeline,
      {
        label: `Appointment rescheduled to ${slotCheck.dateIso} (${nextTime})`,
        actor: cmt.donorName,
        at: nowIso,
      },
    ],
    version: cmt.version + 1,
    updatedAt: nowIso,
  }

  return {
    ok: true,
    updatedContribution,
    updatedReq: null,
    releasedOldSlot: oldSlotRecord,
    reservedNewSlot,
    oldSlotExpectedVersion: slotContext?.oldSlot?.version ?? null,
    newSlotExpectedVersion: existingNew?.version ?? null,
    fingerprint: `${cmt.id}|reschedule|${args.expectedVersion}|${slotCheck.dateIso}|${nextTime}`,
  }
}

export interface StoredPhoneReport {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  orgId: string
  targetName: string
  referenceId?: string
  summary: string
  reportedBy: string
  status: 'unverified_phone_report' | 'confirmed' | 'dismissed'
  version: number
  createdAt: string
  updatedAt: string
}

export const PHONE_REPORT_GSI_PK = 'PHR#PENDING'

export function phoneReportPk(id: string): string {
  return `PHR#${id}`
}

export function validateAndBuildBatchRecovery(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: {
    operationId: string
    action: string
    batchId: string
    expectedVersion: number
    reason?: string | null
    usableQuantity?: number | null
    damagedQuantity?: number | null
    reopensAtIso?: string | null
    departureCutoffIso?: string | null
  },
  batch: StoredInventoryBatch | undefined,
  req: StoredApprovedRequirement | undefined,
  cmt: StoredContribution | undefined,
  candidateRequirements: StoredApprovedRequirement[],
  nowIso: string,
):
  | {
      ok: true
      updatedBatch: StoredInventoryBatch
      updatedReq: StoredApprovedRequirement | null
      updatedContribution: StoredContribution | null
      recoveryPlan: ClosedShelterRecoveryPlan | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!batch || !req) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Delivery batch or target requirement not found.' }
  }
  if (batch.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Batch state changed concurrently. Refresh and retry.' }
  }

  if (args.action === 'closed_shelter' || args.action === 'failed_delivery') {
    if (!caller.groups.includes('Volunteer') && !canAcceptNgoIntake(caller, membership).ok) {
      return { ok: false, code: 'FORBIDDEN', message: 'Only the assigned volunteer or coordinator can log a handoff exception.' }
    }
    if (batch.status !== 'in_transit') {
      return { ok: false, code: 'CONFLICT', message: `Failed handoff requires an in_transit batch (currently ${batch.status}).` }
    }
    const reason = (args.reason ?? '').trim() || 'Shelter closed or unavailable at arrival'
    const recoveryPlan = assessClosedShelterRecovery({
      sourceRequirementId: req.id,
      shelterName: req.shelterName,
      category: req.category,
      quantity: batch.quantity,
      reopensAtIso: args.reopensAtIso,
      departureCutoffIso: args.departureCutoffIso,
      nowIso,
      relayHubId: batch.orgId,
      relayHubName: APPROVED_NGO_HUBS[batch.orgId]?.name ?? 'Saanjh Relief Hub',
      candidates: candidateRequirements.map(c => ({
        requirementId: c.id,
        shelterId: c.shelterId,
        shelterName: c.shelterName,
        area: c.area,
        category: c.category,
        status: c.status,
        verified: c.verified,
        requested: c.requested,
        received: c.received,
        promised: c.promised,
        reserved: c.reserved,
        inTransit: c.inTransit,
        disputed: c.disputed,
      })),
    })

    const updatedBatch: StoredInventoryBatch = {
      ...batch,
      status: 'return_pending',
      custodyOwner: recoveryPlan.custodyOwner,
      returnNote: reason,
      version: batch.version + 1,
      updatedAt: nowIso,
    }
    const updatedReq: StoredApprovedRequirement = {
      ...req,
      inTransit: Math.max(0, req.inTransit - batch.quantity),
      version: req.version + 1,
      updatedAt: nowIso,
    }
    const updatedContribution: StoredContribution | null = cmt
      ? {
          ...cmt,
          timeline: [
            ...cmt.timeline,
            {
              label: `Handoff paused (${reason}) · Return pending`,
              actor: caller.sub,
              at: nowIso,
              note: recoveryPlan.plainSummary,
            },
          ],
          version: cmt.version + 1,
          updatedAt: nowIso,
        }
      : null
    return {
      ok: true,
      updatedBatch,
      updatedReq,
      updatedContribution,
      recoveryPlan,
      fingerprint: `${batch.id}|${args.action}|${args.expectedVersion}|${reason}`,
    }
  }

  if (args.action === 'verify_supervised_return') {
    const ngoAuth = canAcceptNgoIntake(caller, membership)
    if (!ngoAuth.ok) {
      return { ok: false, code: 'FORBIDDEN', message: 'Coordinator verification is required before returning stock.' }
    }
    if (batch.status !== 'return_pending') {
      return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} is ${batch.status}; supervised return requires return_pending.` }
    }
    const usable = args.usableQuantity ?? 0
    const damaged = args.damagedQuantity ?? 0
    if (
      !Number.isSafeInteger(usable) ||
      !Number.isSafeInteger(damaged) ||
      usable < 0 ||
      damaged < 0 ||
      usable + damaged !== batch.quantity
    ) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: `Inspected usable (${usable}) + damaged (${damaged}) must equal ${batch.quantity} units in transit.`,
      }
    }
    const updatedBatch: StoredInventoryBatch = {
      ...batch,
      status: 'returned',
      returnUsableQuantity: usable,
      returnDamagedQuantity: damaged,
      custodyOwner: `Verified at ${batch.orgId} (${usable} usable, ${damaged} damaged)`,
      returnNote: (args.reason ?? '').trim() || `Supervised return verified (${usable} usable, ${damaged} damaged)`,
      version: batch.version + 1,
      updatedAt: nowIso,
    }
    const updatedContribution: StoredContribution | null = cmt
      ? {
          ...cmt,
          timeline: [
            ...cmt.timeline,
            {
              label: `Supervised return inspected (${usable} usable restored, ${damaged} damaged isolated)`,
              actor: batch.orgId,
              at: nowIso,
            },
          ],
          version: cmt.version + 1,
          updatedAt: nowIso,
        }
      : null
    return {
      ok: true,
      updatedBatch,
      updatedReq: null,
      updatedContribution,
      recoveryPlan: null,
      fingerprint: `${batch.id}|verify_supervised_return|${args.expectedVersion}|${usable}|${damaged}`,
    }
  }

  return { ok: false, code: 'INVALID_INPUT', message: 'Unsupported batch recovery action.' }
}

export function validateAndBuildPhoneReport(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: {
    operationId: string
    action: 'record_phone_report' | 'confirm_phone_report' | 'dismiss_phone_report'
    reportId?: string | null
    expectedVersion?: number | null
    orgId?: string | null
    targetName?: string | null
    referenceId?: string | null
    summary?: string | null
  },
  existing: StoredPhoneReport | undefined,
  nowIso: string,
):
  | { ok: true; report: StoredPhoneReport; fingerprint: string }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  const ngoAuth = canAcceptNgoIntake(caller, membership)
  if (!caller || !ngoAuth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: 'Authorised coordinator permissions required.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }

  if (args.action === 'record_phone_report') {
    const targetName = (args.targetName ?? '').trim()
    const summary = (args.summary ?? '').trim()
    if (targetName.length < 2 || summary.length < 3) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Target name and phone report details are required.' }
    }
    const id = `phr-${args.operationId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 28)}`
    const report: StoredPhoneReport = {
      pk: phoneReportPk(id),
      gsi1pk: PHONE_REPORT_GSI_PK,
      gsi1sk: `${nowIso}#${id}`,
      id,
      orgId: args.orgId?.trim() || membership?.orgId || 'ngo-saanjh',
      targetName,
      ...(args.referenceId?.trim() ? { referenceId: args.referenceId.trim() } : {}),
      summary,
      reportedBy: caller.sub,
      status: 'unverified_phone_report',
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    return { ok: true, report, fingerprint: `${id}|record|${targetName}|${summary}` }
  }

  if (!existing) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Phone report record not found.' }
  }
  if (args.expectedVersion != null && existing.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Phone report updated concurrently. Refresh and retry.' }
  }
  if (existing.status !== 'unverified_phone_report') {
    return { ok: false, code: 'CONFLICT', message: `Phone report is already ${existing.status}.` }
  }
  const nextStatus = args.action === 'confirm_phone_report' ? 'confirmed' : 'dismissed'
  const report: StoredPhoneReport = {
    ...existing,
    status: nextStatus,
    version: existing.version + 1,
    updatedAt: nowIso,
  }
  return { ok: true, report, fingerprint: `${existing.id}|${nextStatus}|${existing.version}` }
}
