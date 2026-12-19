import { randomBytes } from 'node:crypto'
import type { Identity } from './dispatch-ledger.ts'
import type { SafeMembershipSummary } from './memberships.ts'
import { authorizePublisherForShelter, type StoredApprovedRequirement } from './unified-requirements.ts'
import {
  canAcceptNgoIntake,
  validateAndBuildBatchDelivery,
  validateAndBuildIntake,
  type StoredContribution,
  type StoredInventoryBatch,
} from './contributions.ts'

export type HandoverOperationKind = 'ngo_intake' | 'direct_receipt' | 'batch_pickup' | 'shelter_receipt'

export interface StoredHandoverToken {
  pk: string
  code: string
  operationKind: HandoverOperationKind
  targetKind: 'contribution' | 'batch'
  targetId: string
  referenceNumber: string
  intendedRecipientId: string
  intendedRecipientName: string
  sendingPartyLabel: string
  itemTitle: string
  expectedQuantity: number
  issuedBySub: string
  issuedAtIso: string
  expiresAtIso: string
  status: 'active' | 'consumed'
  consumedAtIso?: string
  consumedBySub?: string
  consumedOperationId?: string
}

export interface StoredHandoverAudit {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  operationId: string
  operationKind: HandoverOperationKind
  targetKind: 'contribution' | 'batch'
  targetId: string
  verificationMode: 'credential' | 'manual_fallback'
  actorSub: string
  actorLabel: string
  reason?: string
  acceptedQuantity: number
  disputedQuantity: number
  recordedAtIso: string
}

export interface SafeHandoverInspection {
  ok: boolean
  code: string
  message: string
  operationKind?: HandoverOperationKind
  targetKind?: 'contribution' | 'batch'
  targetId?: string
  referenceNumber?: string
  expectedItem?: string
  expectedQuantity?: number
  sendingParty?: string
  recipient?: string
  intendedRecipientId?: string
  expiresAtIso?: string
}

export const HANDOVER_TOKEN_GSI_AUDIT_PREFIX = 'AUDIT#HND#'

export function handoverTokenPk(rawCode: string): string {
  return `HTOK#${rawCode.trim().toUpperCase()}`
}

export function handoverAuditPk(id: string): string {
  return `HAUDIT#${id}`
}

export function handoverAuditGsiPk(targetId: string): string {
  return `${HANDOVER_TOKEN_GSI_AUDIT_PREFIX}${targetId}`
}

export function generateHandoverCode(): string {
  return `HND-${randomBytes(4).toString('hex').toUpperCase()}`
}

function isAuthorisedForRecipient(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  kind: HandoverOperationKind,
  recipientId: string,
): { ok: true } | { ok: false; message: string } {
  if (!caller) {
    return { ok: false, message: 'Sign in required before inspecting or verifying a handover.' }
  }
  if (kind === 'ngo_intake') {
    return canAcceptNgoIntake(caller, membership)
  }
  if (kind === 'batch_pickup') {
    const ngo = canAcceptNgoIntake(caller, membership)
    if (ngo.ok || caller.groups.includes('Volunteer')) return { ok: true }
    return { ok: false, message: 'Authorised NGO coordinator or volunteer pickup role required.' }
  }
  // direct_receipt or shelter_receipt
  const shelterAuth = authorizePublisherForShelter(caller, membership, recipientId)
  if (shelterAuth.ok || canAcceptNgoIntake(caller, membership).ok) {
    return { ok: true }
  }
  return { ok: false, message: `Handover token belongs to recipient ${recipientId}; your account is not authorised for it.` }
}

export function validateAndBuildHandoverCredential(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: {
    operationId: string
    targetKind: string
    targetId: string
    ttlSeconds?: number | null
  },
  cmt: StoredContribution | undefined,
  batch: StoredInventoryBatch | undefined,
  nowIso: string,
):
  | { ok: true; token: StoredHandoverToken; fingerprint: string }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required to issue a handover credential.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }

  const ttlSec = args.ttlSeconds != null ? args.ttlSeconds : 4 * 3600
  if (!Number.isSafeInteger(ttlSec) || ttlSec < 0 || ttlSec > 86_400) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Credential lifetime must be between 0 and 86,400 seconds.' }
  }
  const expiresMs = Date.parse(nowIso) + (ttlSec === 0 ? -1000 : ttlSec * 1000)
  const expiresAtIso = new Date(expiresMs).toISOString()
  const code = generateHandoverCode()

  if (args.targetKind === 'contribution') {
    if (!cmt) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Contribution not found.' }
    }
    const isOwner = cmt.donorSub === caller.sub
    const ngo = canAcceptNgoIntake(caller, membership)
    const shelter = authorizePublisherForShelter(caller, membership, cmt.shelterId)
    if (!isOwner && !ngo.ok && !shelter.ok) {
      return { ok: false, code: 'FORBIDDEN', message: 'You are not authorised to issue a handover code for this contribution.' }
    }
    if (cmt.status !== 'promised') {
      return { ok: false, code: 'CONFLICT', message: `Contribution ${cmt.referenceNumber} is already ${cmt.status}.` }
    }
    const operationKind: HandoverOperationKind = cmt.method === 'ngo' ? 'ngo_intake' : 'direct_receipt'
    const token: StoredHandoverToken = {
      pk: handoverTokenPk(code),
      code,
      operationKind,
      targetKind: 'contribution',
      targetId: cmt.id,
      referenceNumber: cmt.referenceNumber,
      intendedRecipientId: cmt.intendedDestinationId,
      intendedRecipientName: cmt.intendedDestinationName,
      sendingPartyLabel: cmt.donorName,
      itemTitle: cmt.itemTitle,
      expectedQuantity: cmt.promisedQuantity,
      issuedBySub: caller.sub,
      issuedAtIso: nowIso,
      expiresAtIso,
      status: 'active',
    }
    return { ok: true, token, fingerprint: `cmt|${cmt.id}|${cmt.version}|${ttlSec}` }
  }

  if (args.targetKind === 'batch') {
    if (!batch) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Allocated inventory batch not found.' }
    }
    const ngo = canAcceptNgoIntake(caller, membership)
    const shelter = authorizePublisherForShelter(caller, membership, batch.shelterId)
    if (!ngo.ok && !shelter.ok && !caller.groups.includes('Volunteer')) {
      return { ok: false, code: 'FORBIDDEN', message: 'Authorised coordinator, volunteer, or shelter lead required.' }
    }
    if (batch.status === 'delivered' || batch.status === 'disputed' || batch.status === 'closed') {
      return { ok: false, code: 'CONFLICT', message: `Batch ${batch.id} is already ${batch.status}.` }
    }
    const operationKind: HandoverOperationKind = batch.status === 'allocated' ? 'batch_pickup' : 'shelter_receipt'
    const intendedRecipientId = operationKind === 'batch_pickup' ? batch.orgId : batch.shelterId
    const intendedRecipientName = operationKind === 'batch_pickup' ? batch.orgId : batch.shelterName
    const token: StoredHandoverToken = {
      pk: handoverTokenPk(code),
      code,
      operationKind,
      targetKind: 'batch',
      targetId: batch.id,
      referenceNumber: batch.referenceNumber,
      intendedRecipientId,
      intendedRecipientName,
      sendingPartyLabel: operationKind === 'batch_pickup' ? batch.orgId : 'Authorised transit carrier',
      itemTitle: batch.itemTitle,
      expectedQuantity: batch.quantity,
      issuedBySub: caller.sub,
      issuedAtIso: nowIso,
      expiresAtIso,
      status: 'active',
    }
    return { ok: true, token, fingerprint: `batch|${batch.id}|${batch.version}|${ttlSec}` }
  }

  return { ok: false, code: 'INVALID_INPUT', message: 'targetKind must be contribution or batch.' }
}

export function inspectHandoverCredentialRecord(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  rawCode: string,
  token: StoredHandoverToken | undefined,
  expectedRecipientId: string | null | undefined,
  cmt: StoredContribution | undefined,
  batch: StoredInventoryBatch | undefined,
  nowIso: string,
): SafeHandoverInspection {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required before inspecting a handover credential.' }
  }
  const normalized = rawCode.trim().toUpperCase()
  if (!normalized) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Enter or scan a handover credential code.' }
  }
  if (!token) {
    return { ok: false, code: 'NOT_FOUND', message: 'No handover credential matches that code.' }
  }
  if (expectedRecipientId?.trim() && token.intendedRecipientId !== expectedRecipientId.trim()) {
    return {
      ok: false,
      code: 'WRONG_RECIPIENT',
      message: `Credential is scoped to ${token.intendedRecipientId}, not ${expectedRecipientId.trim()}.`,
    }
  }
  const auth = isAuthorisedForRecipient(caller, membership, token.operationKind, token.intendedRecipientId)
  if (!auth.ok) {
    return { ok: false, code: 'WRONG_RECIPIENT', message: auth.message }
  }
  if (token.status === 'consumed') {
    return { ok: false, code: 'DUPLICATE_HANDOFF', message: 'This single-use handover credential has already been consumed.' }
  }
  if (Date.parse(nowIso) >= Date.parse(token.expiresAtIso)) {
    return {
      ok: false,
      code: 'EXPIRED_CODE',
      message: 'This handover credential has expired. Ask for a newly issued code or use authorised manual fallback.',
    }
  }
  if (token.targetKind === 'contribution' && cmt && cmt.status !== 'promised') {
    return { ok: false, code: 'DUPLICATE_HANDOFF', message: `Contribution ${cmt.referenceNumber} is already ${cmt.status}.` }
  }
  if (token.targetKind === 'batch' && batch && (batch.status === 'delivered' || batch.status === 'closed' || batch.status === 'disputed')) {
    return { ok: false, code: 'DUPLICATE_HANDOFF', message: `Batch ${batch.id} is already ${batch.status}.` }
  }

  return {
    ok: true,
    code: 'OK',
    message: 'Single-use credential matches recipient and item. Scanning does not change stock; confirm physical counts to commit.',
    operationKind: token.operationKind,
    targetKind: token.targetKind,
    targetId: token.targetId,
    referenceNumber: token.referenceNumber,
    expectedItem: token.itemTitle,
    expectedQuantity: token.expectedQuantity,
    sendingParty: token.sendingPartyLabel,
    recipient: token.intendedRecipientName,
    intendedRecipientId: token.intendedRecipientId,
    expiresAtIso: token.expiresAtIso,
  }
}

export interface CommitVerifiedHandoverArgs {
  operationId: string
  targetKind: 'contribution' | 'batch'
  targetId: string
  expectedVersion: number
  verificationMode: 'credential' | 'manual_fallback'
  handoverCode?: string | null
  manualFallbackReason?: string | null
  expectedRecipientId?: string | null
  acceptedQuantity: number
  disputedQuantity?: number | null
  shortfallReason?: string | null
  note?: string | null
}

export function validateAndVerifyCommitHandover(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  args: CommitVerifiedHandoverArgs,
  token: StoredHandoverToken | undefined,
  cmt: StoredContribution | undefined,
  batch: StoredInventoryBatch | undefined,
  req: StoredApprovedRequirement | undefined,
  nowIso: string,
):
  | {
      ok: true
      targetKind: 'contribution' | 'batch'
      updatedToken: StoredHandoverToken | null
      audit: StoredHandoverAudit
      updatedReq: StoredApprovedRequirement
      updatedContribution: StoredContribution | null
      createdBatch: StoredInventoryBatch | null
      updatedBatch: StoredInventoryBatch | null
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT' | 'EXPIRED_CODE' | 'DUPLICATE_HANDOFF' | 'WRONG_RECIPIENT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required to commit a verified handover.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }

  const mode = args.verificationMode
  if (mode !== 'credential' && mode !== 'manual_fallback') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Verification mode must be credential or manual_fallback.' }
  }

  let consumedToken: StoredHandoverToken | null = null
  const fallbackReason = args.manualFallbackReason?.trim() || ''

  if (mode === 'credential') {
    const code = args.handoverCode?.trim() || ''
    if (!code) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Single-use handover credential code is required.' }
    }
    const inspected = inspectHandoverCredentialRecord(
      caller,
      membership,
      code,
      token,
      args.expectedRecipientId,
      cmt,
      batch,
      nowIso,
    )
    if (!inspected.ok) {
      return {
        ok: false,
        code: inspected.code === 'NOT_FOUND' ? 'INVALID_INPUT' : (inspected.code as 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT' | 'EXPIRED_CODE' | 'DUPLICATE_HANDOFF' | 'WRONG_RECIPIENT'),
        message: inspected.message,
      }
    }
    if (!token || token.targetKind !== args.targetKind || token.targetId !== args.targetId) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Credential is not scoped to this contribution or batch.',
      }
    }
    consumedToken = {
      ...token,
      status: 'consumed',
      consumedAtIso: nowIso,
      consumedBySub: caller.sub,
      consumedOperationId: args.operationId,
    }
  } else {
    // Manual fallback strictly requires authorised NGO or shelter staff (never a donor/volunteer) + clear reason
    const ngo = canAcceptNgoIntake(caller, membership)
    const shelter = req ? authorizePublisherForShelter(caller, membership, req.shelterId) : { ok: false as const }
    if (!ngo.ok && !shelter.ok) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'Only authorised NGO coordinators or shelter managers may use manual handover fallback.',
      }
    }
    if (fallbackReason.length < 5 || fallbackReason.length > 240) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Enter a clear fallback reason (5–240 characters) for audit records.',
      }
    }
  }

  const actorLabel = membership?.organisationName || (canAcceptNgoIntake(caller, membership).ok ? 'Authorised coordinator' : 'Authorised shelter team')
  const auditId = `ha-${args.operationId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32)}`

  if (args.targetKind === 'contribution') {
    const intake = validateAndBuildIntake(
      caller,
      membership,
      {
        operationId: args.operationId,
        contributionId: args.targetId,
        expectedVersion: args.expectedVersion,
        acceptedQuantity: args.acceptedQuantity,
        shortfallReason: args.shortfallReason,
      },
      cmt,
      req,
      nowIso,
    )
    if (!intake.ok) {
      return intake
    }
    const opKind: HandoverOperationKind = cmt!.method === 'ngo' ? 'ngo_intake' : 'direct_receipt'
    const verifiedTimelineEntry = {
      label:
        mode === 'credential'
          ? `Verified handover via single-use code (${args.acceptedQuantity} units)`
          : `Manual fallback verification by ${actorLabel} (${args.acceptedQuantity} units)`,
      actor: actorLabel,
      at: nowIso,
      ...(mode === 'manual_fallback' ? { note: fallbackReason } : args.note?.trim() ? { note: args.note.trim() } : {}),
    }
    const updatedContribution: StoredContribution = {
      ...intake.updatedContribution,
      timeline: [...intake.updatedContribution.timeline, verifiedTimelineEntry],
    }
    const audit: StoredHandoverAudit = {
      pk: handoverAuditPk(auditId),
      gsi1pk: handoverAuditGsiPk(args.targetId),
      gsi1sk: `${nowIso}#${auditId}`,
      id: auditId,
      operationId: args.operationId,
      operationKind: opKind,
      targetKind: 'contribution',
      targetId: args.targetId,
      verificationMode: mode,
      actorSub: caller.sub,
      actorLabel,
      ...(mode === 'manual_fallback' ? { reason: fallbackReason } : {}),
      acceptedQuantity: args.acceptedQuantity,
      disputedQuantity: 0,
      recordedAtIso: nowIso,
    }
    return {
      ok: true,
      targetKind: 'contribution',
      updatedToken: consumedToken,
      audit,
      updatedReq: intake.updatedReq,
      updatedContribution,
      createdBatch: intake.createdBatch,
      updatedBatch: null,
      fingerprint: `${intake.fingerprint}|${mode}|${consumedToken?.pk ?? fallbackReason}`,
    }
  }

  // Batch shelter receipt / handover
  const batchAction = batch?.status === 'allocated' && consumedToken?.operationKind === 'batch_pickup' ? 'start_transit' : 'confirm_delivery'
  const delivery = validateAndBuildBatchDelivery(
    caller,
    membership,
    {
      operationId: args.operationId,
      batchId: args.targetId,
      expectedVersion: args.expectedVersion,
      action: batchAction,
      deliveredQuantity: args.acceptedQuantity,
      disputedQuantity: args.disputedQuantity,
      note: args.note?.trim() || (mode === 'manual_fallback' ? fallbackReason : undefined),
    },
    batch,
    req,
    cmt,
    nowIso,
  )
  if (!delivery.ok) {
    return delivery
  }
  const verifiedTimelineEntry = {
    label:
      mode === 'credential'
        ? `Verified batch handover (${args.acceptedQuantity} delivered)`
        : `Manual batch fallback by ${actorLabel} (${args.acceptedQuantity} delivered)`,
    actor: actorLabel,
    at: nowIso,
    ...(mode === 'manual_fallback' ? { note: fallbackReason } : {}),
  }
  const updatedContribution = delivery.updatedContribution
    ? {
        ...delivery.updatedContribution,
        timeline: [...delivery.updatedContribution.timeline, verifiedTimelineEntry],
      }
    : null

  const audit: StoredHandoverAudit = {
    pk: handoverAuditPk(auditId),
    gsi1pk: handoverAuditGsiPk(args.targetId),
    gsi1sk: `${nowIso}#${auditId}`,
    id: auditId,
    operationId: args.operationId,
    operationKind: batchAction === 'start_transit' ? 'batch_pickup' : 'shelter_receipt',
    targetKind: 'batch',
    targetId: args.targetId,
    verificationMode: mode,
    actorSub: caller.sub,
    actorLabel,
    ...(mode === 'manual_fallback' ? { reason: fallbackReason } : {}),
    acceptedQuantity: args.acceptedQuantity,
    disputedQuantity: args.disputedQuantity ?? 0,
    recordedAtIso: nowIso,
  }
  return {
    ok: true,
    targetKind: 'batch',
    updatedToken: consumedToken,
    audit,
    updatedReq: delivery.updatedReq,
    updatedContribution,
    createdBatch: null,
    updatedBatch: delivery.updatedBatch,
    fingerprint: `${delivery.fingerprint}|${mode}|${consumedToken?.pk ?? fallbackReason}`,
  }
}
