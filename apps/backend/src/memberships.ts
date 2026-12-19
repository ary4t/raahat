import type { Identity } from './dispatch-ledger.ts'

export const ORG_APP_GSI_PK = 'ORGAPP#QUEUE'

export type OrganisationRole = 'shelter' | 'coordinator'
export type MembershipVerificationStatus =
  | 'none'
  | 'pending'
  | 'correction_requested'
  | 'approved'
  | 'suspended'
  | 'rejected'

export interface StoredOrganisationMembership {
  pk: string
  gsi1pk: string
  gsi1sk: string
  applicantSub: string
  applicantEmail?: string
  orgId: string
  role: OrganisationRole
  organisationName: string
  registrationNumber?: string
  serviceArea: string
  acceptedCategories: string[]
  addressPrivacy: 'public' | 'protected'
  representativeName: string
  representativeTitle: string
  contactPhone?: string
  verificationDocumentName: string
  verificationDocKey?: string
  status: Exclude<MembershipVerificationStatus, 'none'>
  approvedShelterIds: string[]
  reviewerNote?: string
  reviewedBySub?: string
  reviewedAt?: string
  version: number
  createdAt: string
  updatedAt: string
}

export interface SafeMembershipSummary {
  applicantSub: string
  orgId: string
  role: OrganisationRole | 'individual'
  organisationName?: string
  registrationNumber?: string
  serviceArea?: string
  acceptedCategories: string[]
  addressPrivacy?: 'public' | 'protected'
  representativeName?: string
  representativeTitle?: string
  verificationDocumentName?: string
  verificationDocKey?: string
  status: MembershipVerificationStatus
  approvedShelterIds: string[]
  reviewerNote?: string
  reviewedAt?: string
  version: number
  source: 'dynamodb' | 'preapproved_group' | 'default'
  updatedAt: string
}

export interface SubmitOrgApplicationArgs {
  operationId: string
  role: string
  organisationName: string
  registrationNumber?: string | null
  serviceArea: string
  acceptedCategories: string[]
  addressPrivacy?: string | null
  representativeName: string
  representativeTitle: string
  contactPhone?: string | null
  verificationDocumentName: string
  verificationDocKey?: string | null
}

export interface ReviewOrgApplicationArgs {
  operationId: string
  applicantSub: string
  decision: string
  expectedVersion: number
  reviewerNote?: string | null
  approvedShelterIds?: string[] | null
}

const VALID_CATEGORIES = new Set([
  'Blankets',
  'Clothing',
  'Food',
  'Medicines',
  'Hygiene Products',
  'Other Essentials',
])

const STATUS_RANK: Record<Exclude<MembershipVerificationStatus, 'none'>, string> = {
  pending: '0',
  correction_requested: '1',
  suspended: '2',
  approved: '3',
  rejected: '4',
}

function slugifyOrgId(name: string, sub: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'org'
  const suffix = sub.toLowerCase().replace(/[^a-z0-9]/g, '').slice(-6) || '0001'
  return `org-${base}-${suffix}`
}

export function orgMembershipKey(sub: string): string {
  return `ORGAPP#${sub}`
}

/**
 * Evaluates effective server-side organisation membership using DynamoDB first, then pre-approved
 * hackathon Cognito groups—so both workflows obey identical approval, suspension, and scoping checks.
 */
export function resolveEffectiveMembership(
  caller: Identity | null,
  stored: Partial<StoredOrganisationMembership> | undefined,
): SafeMembershipSummary | null {
  if (!caller) return null

  if (stored?.applicantSub && stored.status) {
    return {
      applicantSub: stored.applicantSub,
      orgId: stored.orgId ?? slugifyOrgId(stored.organisationName ?? 'org', stored.applicantSub),
      role: stored.role ?? 'shelter',
      organisationName: stored.organisationName,
      registrationNumber: stored.registrationNumber,
      serviceArea: stored.serviceArea,
      acceptedCategories: Array.isArray(stored.acceptedCategories) ? stored.acceptedCategories : [],
      addressPrivacy: stored.addressPrivacy,
      representativeName: stored.representativeName,
      representativeTitle: stored.representativeTitle,
      verificationDocumentName: stored.verificationDocumentName,
      verificationDocKey: stored.verificationDocKey,
      status: stored.status,
      approvedShelterIds: Array.isArray(stored.approvedShelterIds) ? stored.approvedShelterIds : [],
      reviewerNote: stored.reviewerNote,
      reviewedAt: stored.reviewedAt,
      version: stored.version ?? 1,
      source: 'dynamodb',
      updatedAt: stored.updatedAt ?? new Date().toISOString(),
    }
  }

  const now = new Date().toISOString()
  if (caller.groups.includes('Coordinator')) {
    return {
      applicantSub: caller.sub,
      orgId: 'org-saanjh',
      role: 'coordinator',
      organisationName: 'Saanjh Relief Hub',
      serviceArea: 'Delhi NCR',
      acceptedCategories: ['Blankets', 'Clothing', 'Food', 'Medicines', 'Hygiene Products', 'Other Essentials'],
      addressPrivacy: 'public',
      status: 'approved',
      approvedShelterIds: ['*'],
      version: 1,
      source: 'preapproved_group',
      updatedAt: now,
    }
  }
  if (caller.groups.includes('ShelterManager')) {
    return {
      applicantSub: caller.sub,
      orgId: 'shelter-basera',
      role: 'shelter',
      organisationName: 'Basera Night Shelter',
      serviceArea: 'Kashmere Gate, North Delhi',
      acceptedCategories: ['Blankets', 'Clothing', 'Food'],
      addressPrivacy: 'protected',
      status: 'approved',
      approvedShelterIds: ['shelter-basera', 'A'],
      version: 1,
      source: 'preapproved_group',
      updatedAt: now,
    }
  }
  if (caller.groups.includes('ShelterManagerB')) {
    return {
      applicantSub: caller.sub,
      orgId: 'shelter-umeed',
      role: 'shelter',
      organisationName: 'Umeed Family Transit Home',
      serviceArea: 'Anand Vihar, East Delhi',
      acceptedCategories: ['Blankets', 'Food', 'Medicines'],
      addressPrivacy: 'protected',
      status: 'approved',
      approvedShelterIds: ['shelter-umeed', 'B'],
      version: 1,
      source: 'preapproved_group',
      updatedAt: now,
    }
  }

  return {
    applicantSub: caller.sub,
    orgId: '',
    role: 'individual',
    acceptedCategories: [],
    status: 'none',
    approvedShelterIds: [],
    version: 0,
    source: 'default',
    updatedAt: now,
  }
}

export function isAuthorisedReviewer(caller: Identity | null, callerMembership: SafeMembershipSummary | null): boolean {
  if (!caller || !callerMembership) return false
  if (callerMembership.status === 'suspended' || callerMembership.status === 'rejected') return false
  if (caller.groups.includes('Coordinator')) return true
  return callerMembership.role === 'coordinator' && callerMembership.status === 'approved'
}

export function validateAndBuildOrgApplication(
  caller: Identity | null,
  args: SubmitOrgApplicationArgs,
  existing: StoredOrganisationMembership | undefined,
  nowIso: string,
): { ok: true; record: StoredOrganisationMembership; fingerprint: string } | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in before submitting an organisation verification request.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (existing?.status === 'suspended') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'This organisation account is currently suspended. Contact Raahat administrators.',
    }
  }
  if (existing?.status === 'approved') {
    return {
      ok: false,
      code: 'CONFLICT',
      message: 'Your organisation is already approved.',
    }
  }
  if (args.role !== 'shelter' && args.role !== 'coordinator') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Organisation role must be shelter or coordinator.' }
  }
  const organisationName = args.organisationName.trim()
  const serviceArea = args.serviceArea.trim()
  const representativeName = args.representativeName.trim()
  const representativeTitle = args.representativeTitle.trim()
  const verificationDocumentName = args.verificationDocumentName.trim()
  if (organisationName.length < 2 || serviceArea.length < 2 || representativeName.length < 2 || representativeTitle.length < 2) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Organisation name, service area, representative name, and designation are required.' }
  }
  if (verificationDocumentName.length < 2) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Verification document proof or reference is required.' }
  }
  const categories = (args.acceptedCategories ?? []).map(c => c.trim()).filter(c => VALID_CATEGORIES.has(c))
  if (categories.length === 0) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select at least one supply category your organisation handles.' }
  }
  const addressPrivacy = args.addressPrivacy === 'public' ? 'public' : 'protected'
  const orgId = existing?.orgId ?? slugifyOrgId(organisationName, caller.sub)
  const nextVersion = (existing?.version ?? 0) + 1
  const verificationDocKey = args.verificationDocKey?.trim() || existing?.verificationDocKey

  // Always force pending status server-side; client role choice never grants permissions.
  const record: StoredOrganisationMembership = {
    pk: orgMembershipKey(caller.sub),
    gsi1pk: ORG_APP_GSI_PK,
    gsi1sk: `${STATUS_RANK.pending}#${nowIso}#${caller.sub}`,
    applicantSub: caller.sub,
    orgId,
    role: args.role,
    organisationName,
    ...(args.registrationNumber?.trim() ? { registrationNumber: args.registrationNumber.trim() } : {}),
    serviceArea,
    acceptedCategories: categories,
    addressPrivacy,
    representativeName,
    representativeTitle,
    ...(args.contactPhone?.trim() ? { contactPhone: args.contactPhone.trim() } : {}),
    verificationDocumentName,
    ...(verificationDocKey ? { verificationDocKey } : {}),
    status: 'pending',
    approvedShelterIds: [],
    version: nextVersion,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  }
  const fingerprint = `${caller.sub}|${args.role}|${organisationName}|${serviceArea}|${categories.join(',')}|${verificationDocumentName}`
  return { ok: true, record, fingerprint }
}

export function validateAndApplyOrgReview(
  reviewer: Identity | null,
  reviewerMembership: SafeMembershipSummary | null,
  existing: StoredOrganisationMembership | undefined,
  args: ReviewOrgApplicationArgs,
  nowIso: string,
): { ok: true; record: StoredOrganisationMembership; fingerprint: string } | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!reviewer || !isAuthorisedReviewer(reviewer, reviewerMembership)) {
    return { ok: false, code: 'FORBIDDEN', message: 'Only authorised Raahat reviewers can review organisation applications.' }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  const applicantSub = args.applicantSub.trim()
  if (!applicantSub) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Applicant user identifier is required.' }
  }
  if (applicantSub === reviewer.sub) {
    return { ok: false, code: 'FORBIDDEN', message: 'Reviewers cannot approve or modify their own organisation application.' }
  }
  const decision = args.decision as Exclude<MembershipVerificationStatus, 'none' | 'pending'>
  if (!['approved', 'correction_requested', 'suspended', 'rejected'].includes(decision)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Review decision must be approved, correction_requested, suspended, or rejected.' }
  }
  if (!existing) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Organisation application not found.' }
  }
  if (existing.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'This application changed in another session. Refresh and try again.' }
  }
  const reviewerNote = args.reviewerNote?.trim() || undefined
  if ((decision === 'correction_requested' || decision === 'rejected' || decision === 'suspended') && !reviewerNote) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Provide a clear reason for correction, rejection, or suspension.' }
  }

  const approvedShelterIds =
    decision === 'approved'
      ? (args.approvedShelterIds?.map(s => s.trim()).filter(Boolean) ?? []).length > 0
        ? args.approvedShelterIds!.map(s => s.trim()).filter(Boolean)
        : existing.role === 'coordinator'
          ? ['*']
          : [existing.orgId]
      : []

  const record: StoredOrganisationMembership = {
    ...existing,
    gsi1sk: `${STATUS_RANK[decision]}#${nowIso}#${applicantSub}`,
    status: decision,
    approvedShelterIds,
    ...(reviewerNote ? { reviewerNote } : {}),
    reviewedBySub: reviewer.sub,
    reviewedAt: nowIso,
    version: existing.version + 1,
    updatedAt: nowIso,
  }
  const fingerprint = `${applicantSub}|${decision}|${args.expectedVersion}|${reviewerNote ?? ''}|${approvedShelterIds.join(',')}`
  return { ok: true, record, fingerprint }
}
