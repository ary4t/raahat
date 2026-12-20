import type {
  CoordinatorAllocationPlan,
  DestinationAvailabilityResult,
  MatchingWeights,
  MidRouteReplanPreview,
} from '@raahat/workflow'
import type { NeedCategory, NeedUrgency } from '../lib/public-data.ts'

export interface LiveRequirementDTO {
  id: string
  shelterId: string
  shelterName: string
  area: string
  category: NeedCategory
  itemTitle: string
  conditionAccepted: string
  requested: number
  received: number
  promised: number
  reserved: number
  inTransit: number
  disputed?: number
  surplus?: number
  remainingOpen: number
  urgency: NeedUrgency
  deadlineLabel: string
  description?: string
  unit?: string
  directDeliveryAllowed?: boolean
  instructions?: string
  verified: boolean
  verificationStatus: 'verified'
  status: 'active' | 'paused' | 'closed'
  version: number
  updatedAt: string
  addressPrivacy?: 'public' | 'protected'
  publicCoordinates?: { lat: number; lng: number } | null
  geohash?: string
  distanceKm?: number | null
  distanceKind?: 'straight_line_estimate' | 'road_distance' | 'protected_area' | 'unknown'
}

export interface LiveExternalDonationDTO {
  id: string
  shelterId: string
  requirementId: string
  itemTitle: string
  unit: string
  sourceLabel: string
  quantity: number
  note?: string
  recordedAt: string
}

export interface PublishRequirementPayload {
  operationId?: string
  shelterId: string
  category: NeedCategory
  itemTitle: string
  quantity: number
  conditionAccepted: string
  urgency: NeedUrgency
  deadlineLabel: string
  description?: string
  area?: string
  unit?: string
  directDeliveryAllowed?: boolean
  instructions?: string
}

export type MembershipVerificationStatus =
  | 'none'
  | 'pending'
  | 'correction_requested'
  | 'approved'
  | 'suspended'
  | 'rejected'

export interface OrganisationMembershipDTO {
  applicantSub: string
  orgId: string
  role: 'shelter' | 'coordinator' | 'individual'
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

export interface SubmitOrgApplicationPayload {
  operationId?: string
  role: 'shelter' | 'coordinator'
  organisationName: string
  registrationNumber?: string
  serviceArea: string
  acceptedCategories: string[]
  addressPrivacy?: 'public' | 'protected'
  representativeName: string
  representativeTitle: string
  contactPhone?: string
  verificationDocumentName: string
  verificationDocKey?: string
}

export interface ReviewOrgApplicationPayload {
  operationId?: string
  applicantSub: string
  decision: 'approved' | 'correction_requested' | 'suspended' | 'rejected'
  expectedVersion: number
  reviewerNote?: string
  approvedShelterIds?: string[]
}

export interface LiveContributionDTO {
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
  method: 'direct' | 'ngo'
  category: NeedCategory
  itemTitle: string
  condition: 'new_sealed' | 'gently_used_clean'
  promisedQuantity: number
  acceptedQuantity: number
  rejectedQuantity: number
  shortfallReleased: number
  shortfallReason?: string
  shelterConfirmedQuantity?: number
  batchId?: string | null
  slotDate: string
  slotTime: string
  status: 'promised' | 'received_by_ngo' | 'in_transit' | 'received' | 'closed' | 'cancelled'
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

export interface LiveInventoryBatchDTO {
  id: string
  orgId: string
  contributionId: string
  referenceNumber: string
  requirementId: string
  shelterId: string
  shelterName: string
  category: NeedCategory
  itemTitle: string
  quantity: number
  deliveredQuantity: number
  disputedQuantity?: number
  disputeNote?: string
  pickupDeadlineIso?: string
  status: 'allocated' | 'in_transit' | 'delivered' | 'disputed' | 'closed'
  version: number
  createdAt: string
  updatedAt: string
}

export interface SubmitLiveContributionPayload {
  operationId?: string
  requirementId: string
  expectedReqVersion: number
  method: 'direct' | 'ngo'
  destinationId: string
  condition: 'new_sealed' | 'gently_used_clean'
  quantity: number
  slotDate: string
  slotTime: string
  donorName?: string
}

export interface RecordIntakePayload {
  operationId?: string
  contributionId: string
  expectedVersion: number
  acceptedQuantity: number
  shortfallReason?: string
}

export interface DeliverBatchPayload {
  operationId?: string
  batchId: string
  expectedVersion: number
  action: 'start_transit' | 'confirm_delivery'
  deliveredQuantity?: number
  disputedQuantity?: number
  note?: string
}

export interface AssignHubStockPayload {
  operationId?: string
  orgId: string
  requirementId: string
  expectedReqVersion: number
  quantity: number
}

export interface ResolveDisputePayload {
  operationId?: string
  batchId: string
  expectedVersion: number
  resolution: 'accept_usable' | 'release_coverage'
  note?: string
}

export interface ReviseDemandPayload {
  operationId?: string
  requirementId: string
  expectedVersion: number
  requested?: number
  status?: 'active' | 'paused' | 'closed'
  category?: NeedCategory
  itemTitle?: string
  unit?: string
  conditionAccepted?: string
  urgency?: NeedUrgency
  deadlineLabel?: string
  directDeliveryAllowed?: boolean
  instructions?: string
}

export interface RecordExternalDonationPayload {
  operationId?: string
  requirementId: string
  expectedVersion: number
  sourceLabel: string
  quantity: number
  note?: string
}

export interface RerouteBatchPayload {
  operationId?: string
  batchId: string
  expectedBatchVersion: number
  targetRequirementId: string
  expectedTargetVersion: number
}

export type AwsServiceFailureKind = 'unconfigured' | 'unavailable' | 'forbidden' | 'invalid_input' | 'conflict'

export type AwsServiceResult<T> =
  | { ok: true; data: T; message?: string }
  | { ok: false; kind: AwsServiceFailureKind; code: string; message: string }

export interface AwsPlatformTransport {
  listApprovedRequirements: (category?: string, limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    itemsJson: string
  }>
  publishApprovedRequirement: (input: {
    operationId: string
    shelterId: string
    category: string
    itemTitle: string
    quantity: number
    conditionAccepted: string
    urgency: string
    deadlineLabel: string
    description?: string
    area?: string
    unit?: string
    directDeliveryAllowed?: boolean
    instructions?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    requirementJson: string | null
  }>
  listShelterRequirements?: (shelterId: string) => Promise<{
    ok: boolean
    code: string
    message: string
    itemsJson: string
  }>
  getMyMembershipStatus?: () => Promise<{
    ok: boolean
    code: string
    message: string
    membershipJson: string | null
  }>
  submitOrganisationApplication?: (input: {
    operationId: string
    role: string
    organisationName: string
    registrationNumber?: string
    serviceArea: string
    acceptedCategories: string[]
    addressPrivacy?: string
    representativeName: string
    representativeTitle: string
    contactPhone?: string
    verificationDocumentName: string
    verificationDocKey?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    membershipJson: string | null
  }>
  listOrganisationApplications?: (statusFilter?: string, limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    applicationsJson: string
  }>
  reviewOrganisationApplication?: (input: {
    operationId: string
    applicantSub: string
    decision: string
    expectedVersion: number
    reviewerNote?: string
    approvedShelterIds?: string[]
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    membershipJson: string | null
  }>
  submitLiveContribution?: (input: {
    operationId: string
    requirementId: string
    expectedReqVersion: number
    method: string
    destinationId: string
    condition: string
    quantity: number
    slotDate: string
    slotTime: string
    donorName?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    contributionJson: string | null
    requirementJson: string | null
  }>
  listMyContributions?: (limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    itemsJson: string
  }>
  listIncomingContributions?: (destinationId: string, limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    itemsJson: string
  }>
  recordContributionIntake?: (input: {
    operationId: string
    contributionId: string
    expectedVersion: number
    acceptedQuantity: number
    shortfallReason?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    contributionJson: string | null
  }>
  listOrgInventoryBatches?: (orgId: string, limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    batchesJson: string
  }>
  deliverAllocatedBatch?: (input: {
    operationId: string
    batchId: string
    expectedVersion: number
    action: string
    deliveredQuantity?: number
    disputedQuantity?: number
    note?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    contributionJson: string | null
  }>
  assignHubStockToRequirement?: (input: {
    operationId: string
    orgId: string
    requirementId: string
    expectedReqVersion: number
    quantity: number
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    contributionJson: string | null
  }>
  resolveBatchDispute?: (input: {
    operationId: string
    batchId: string
    expectedVersion: number
    resolution: string
    note?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    contributionJson: string | null
  }>
  reviseRequirementDemand?: (input: {
    operationId: string
    requirementId: string
    expectedVersion: number
    requested?: number
    status?: string
    category?: string
    itemTitle?: string
    unit?: string
    conditionAccepted?: string
    urgency?: string
    deadlineLabel?: string
    directDeliveryAllowed?: boolean
    instructions?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    requirementJson: string | null
  }>
  recordExternalDonation?: (input: {
    operationId: string
    requirementId: string
    expectedVersion: number
    sourceLabel: string
    quantity: number
    note?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    donationJson: string | null
    requirementJson: string | null
  }>
  listShelterExternalDonations?: (shelterId: string, limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    itemsJson: string
  }>
  rerouteBatchToRequirement?: (input: {
    operationId: string
    batchId: string
    expectedBatchVersion: number
    targetRequirementId: string
    expectedTargetVersion: number
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    contributionJson: string | null
  }>
  getSlotAvailability?: (destinationId: string, dayCount?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    scheduleJson: string
  }>
  updateLiveContribution?: (input: {
    operationId: string
    contributionId: string
    expectedVersion: number
    action: string
    newSlotDate?: string
    newSlotTime?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    contributionJson: string | null
    requirementJson: string | null
  }>
  issueHandoverCredential?: (input: {
    operationId: string
    targetKind: string
    targetId: string
    ttlSeconds?: number
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    handoverCode: string | null
    expiresAtIso: string | null
    operationKind: string | null
    recipientName: string | null
  }>
  inspectHandoverCredential?: (input: {
    code: string
    expectedRecipientId?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    operationKind: string | null
    targetKind: string | null
    targetId: string | null
    referenceNumber: string | null
    expectedItem: string | null
    expectedQuantity: number | null
    sendingParty: string | null
    recipient: string | null
    intendedRecipientId: string | null
    expiresAtIso: string | null
  }>
  commitVerifiedHandover?: (input: {
    operationId: string
    targetKind: string
    targetId: string
    expectedVersion: number
    verificationMode: string
    handoverCode?: string
    manualFallbackReason?: string
    expectedRecipientId?: string
    acceptedQuantity: number
    disputedQuantity?: number
    shortfallReason?: string
    note?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    contributionJson: string | null
    auditJson: string | null
  }>
  getContributionTracking?: (contributionId: string) => Promise<{
    ok: boolean
    code: string
    message: string
    contributionJson: string | null
    requirementJson: string | null
  }>
  explainSupplyMatching?: (input: {
    orgId: string
    category: string
    availableUnits: number
    condition?: string
    itemSize?: string
    transportMode?: string
    earliestArrivalHours?: number
    weightsJson?: string
  }) => Promise<{ ok: boolean; code: string; message: string; planJson: string | null }>
  commitExplainableAllocation?: (input: {
    operationId: string
    orgId: string
    allocationsJson: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchesJson: string | null
    requirementsJson: string | null
    contributionJson: string | null
  }>
  previewMidRouteReplan?: (input: {
    batchId: string
    condition?: string
    itemSize?: string
    transportMode?: string
  }) => Promise<{ ok: boolean; code: string; message: string; previewJson: string | null }>
  commitMidRouteReplan?: (input: {
    operationId: string
    batchId: string
    expectedBatchVersion: number
    sourceRequirementId: string
    expectedSourceVersion: number
    allocationsJson: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchesJson: string | null
    requirementsJson: string | null
    contributionJson: string | null
  }>
  getOpsReliabilitySummary?: (orgId?: string) => Promise<{
    ok: boolean
    code: string
    message: string
    summaryJson: string | null
  }>
  listMyNotifications?: (limit?: number) => Promise<{
    ok: boolean
    code: string
    message: string
    itemsJson: string
    unreadCount: number
  }>
  markNotificationRead?: (notificationId: string) => Promise<{
    ok: boolean
    code: string
    message: string
    id?: string | null
    read?: boolean | null
    readAtIso?: string | null
    version?: number | null
  }>
  markAllNotificationsRead?: () => Promise<{
    ok: boolean
    code: string
    message: string
    updatedCount: number
  }>
  subscribePrivateNotifications?: (
    recipientSub: string,
    onEvent: (item: PrivateNotificationDTO) => void,
  ) => { unsubscribe: () => void }
  reportOperationalRecovery?: (input: {
    operationId: string
    action: string
    batchId?: string
    expectedVersion?: number
    reason?: string
    usableQuantity?: number
    damagedQuantity?: number
    reopensAtIso?: string
    departureCutoffIso?: string
    reportId?: string
    orgId?: string
    targetName?: string
    referenceId?: string
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    batchJson: string | null
    requirementJson: string | null
    recoveryPlanJson: string | null
    reportJson: string | null
  }>
}

export interface PrivateNotificationDTO {
  id: string
  eventId: string
  recipientSub: string
  kind:
    | 'contribution_confirmed'
    | 'upcoming_dropoff'
    | 'intake_received'
    | 'delivery_assigned'
    | 'in_transit'
    | 'receipt_confirmed'
    | 'contribution_cancelled'
    | 'overdue_task'
    | 'issue_reported'
  category: 'donations' | 'deliveries' | 'action_required'
  referenceNumber: string
  title: string
  body: string
  createdAtIso: string
  read: boolean
  readAtIso?: string
  destinationPath: string
  version: number
}

export interface OpsReliabilitySummaryDTO {
  orgId: string
  overdueAppointments: number
  overdueRefs: Array<{ entityKind: string; deadlineIso: string }>
  expiryQueueDepth: number
  unresolvedDeliveries: number
  disputedBatches: number
  checkedAtIso: string
}

export interface ExplainSupplyMatchingPayload {
  orgId: string
  category: string
  availableUnits: number
  condition?: 'new_sealed' | 'gently_used_clean'
  itemSize?: string
  transportMode?: 'vehicle' | 'foot_only'
  earliestArrivalHours?: number
  weights?: Partial<MatchingWeights>
}

export interface AllocationLegInput {
  requirementId: string
  expectedVersion: number
  quantity: number
}

export interface IssuedHandoverCredentialDTO {
  handoverCode: string
  expiresAtIso: string
  operationKind: string
  recipientName: string
}

export interface HandoverInspectionDTO {
  operationKind: string
  targetKind: 'contribution' | 'batch'
  targetId: string
  referenceNumber: string
  expectedItem: string
  expectedQuantity: number
  sendingParty: string
  recipient: string
  intendedRecipientId: string
  expiresAtIso: string
}

export interface CommitVerifiedHandoverPayload {
  operationId?: string
  targetKind: 'contribution' | 'batch'
  targetId: string
  expectedVersion: number
  verificationMode: 'credential' | 'manual_fallback'
  handoverCode?: string
  manualFallbackReason?: string
  expectedRecipientId?: string
  acceptedQuantity: number
  disputedQuantity?: number
  shortfallReason?: string
  note?: string
}

export interface UpdateLiveContributionPayload {
  operationId?: string
  contributionId: string
  expectedVersion: number
  action: 'reschedule' | 'cancel'
  newSlotDate?: string
  newSlotTime?: string
}

function failureKindFromCode(code: string): AwsServiceFailureKind {
  if (code === 'FORBIDDEN') return 'forbidden'
  if (code === 'INVALID_INPUT') return 'invalid_input'
  if (code === 'CONFLICT') return 'conflict'
  return 'unavailable'
}

function createOperationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `op-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}-${Math.floor(Math.random() * 1_000_000)}`
}

export function createAwsPlatformService(
  transportProvider: () => AwsPlatformTransport | undefined,
  options?: { isOutageSimulated?: () => boolean },
) {
  return {
    isConfigured(): boolean {
      return Boolean(transportProvider())
    },

    async listApprovedRequirements(category?: string, limit = 50): Promise<AwsServiceResult<LiveRequirementDTO[]>> {
      const transport = transportProvider()
      if (!transport) {
        return {
          ok: false,
          kind: 'unconfigured',
          code: 'UNCONFIGURED',
          message: 'AWS Amplify backend is not configured in this environment.',
        }
      }
      if (options?.isOutageSimulated?.()) {
        return {
          ok: false,
          kind: 'unavailable',
          code: 'SIMULATED_OUTAGE',
          message: 'Live AWS requirements service is unreachable right now. Retry when connection returns.',
        }
      }
      try {
        const res = await transport.listApprovedRequirements(category, limit)
        if (!res.ok) {
          return {
            ok: false,
            kind: failureKindFromCode(res.code),
            code: res.code,
            message: res.message || 'Live requirements could not be loaded.',
          }
        }
        const parsed = JSON.parse(res.itemsJson) as unknown
        if (!Array.isArray(parsed)) {
          return {
            ok: false,
            kind: 'unavailable',
            code: 'INVALID_RESPONSE',
            message: 'Received an unexpected requirements payload from AWS.',
          }
        }
        return { ok: true, data: parsed as LiveRequirementDTO[] }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error ?? '')
        if (/unauthori[sz]ed|permission denied|401/i.test(message)) {
          return {
            ok: false,
            kind: 'unavailable',
            code: 'UNAUTHORIZED',
            message: 'Live requirements API rejected guest authorization. Deploy the latest backend schema to update AppSync permissions.',
          }
        }
        return {
          ok: false,
          kind: 'unavailable',
          code: 'NETWORK_ERROR',
          message: 'Could not reach AWS AppSync for live requirements. Check your connection and retry.',
        }
      }
    },

    async publishApprovedRequirement(payload: PublishRequirementPayload): Promise<AwsServiceResult<LiveRequirementDTO>> {
      const transport = transportProvider()
      if (!transport) {
        return {
          ok: false,
          kind: 'unconfigured',
          code: 'UNCONFIGURED',
          message: 'AWS Amplify backend is not configured in this environment.',
        }
      }
      if (options?.isOutageSimulated?.()) {
        return {
          ok: false,
          kind: 'unavailable',
          code: 'SIMULATED_OUTAGE',
          message: 'Cannot publish requirement while AWS is unavailable. Your draft stays intact to retry.',
        }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.publishApprovedRequirement({
          operationId,
          shelterId: payload.shelterId,
          category: payload.category,
          itemTitle: payload.itemTitle,
          quantity: payload.quantity,
          conditionAccepted: payload.conditionAccepted,
          urgency: payload.urgency,
          deadlineLabel: payload.deadlineLabel,
          ...(payload.description ? { description: payload.description } : {}),
          ...(payload.area ? { area: payload.area } : {}),
          ...(payload.unit ? { unit: payload.unit } : {}),
          ...(payload.directDeliveryAllowed != null ? { directDeliveryAllowed: payload.directDeliveryAllowed } : {}),
          ...(payload.instructions ? { instructions: payload.instructions } : {}),
        })
        if (!res.ok || !res.requirementJson) {
          return {
            ok: false,
            kind: failureKindFromCode(res.code),
            code: res.code,
            message: res.message || 'Could not publish requirement to AWS.',
          }
        }
        const parsed = JSON.parse(res.requirementJson) as LiveRequirementDTO
        return { ok: true, data: parsed, message: res.message }
      } catch {
        return {
          ok: false,
          kind: 'unavailable',
          code: 'NETWORK_ERROR',
          message: 'Publishing to AWS failed before confirmation. Retry safely using the same inputs.',
        }
      }
    },

    async getMyMembershipStatus(): Promise<AwsServiceResult<OrganisationMembershipDTO>> {
      const transport = transportProvider()
      if (!transport?.getMyMembershipStatus) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Membership API unavailable in this build.' }
      }
      if (options?.isOutageSimulated?.()) {
        return { ok: false, kind: 'unavailable', code: 'SIMULATED_OUTAGE', message: 'AWS membership service unreachable.' }
      }
      try {
        const res = await transport.getMyMembershipStatus()
        if (!res.ok || !res.membershipJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not load membership.' }
        }
        return { ok: true, data: JSON.parse(res.membershipJson) as OrganisationMembershipDTO, message: res.message }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error ?? '')
        if (/unauthori[sz]ed|permission denied|401/i.test(msg)) {
          return { ok: false, kind: 'forbidden', code: 'UNAUTHORIZED', message: 'Sign in with AWS Cognito to verify organisation status.' }
        }
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load organisation status from AWS.' }
      }
    },

    async submitOrganisationApplication(payload: SubmitOrgApplicationPayload): Promise<AwsServiceResult<OrganisationMembershipDTO>> {
      const transport = transportProvider()
      if (!transport?.submitOrganisationApplication) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'AWS Amplify backend is not configured.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.submitOrganisationApplication({
          operationId,
          role: payload.role,
          organisationName: payload.organisationName,
          ...(payload.registrationNumber ? { registrationNumber: payload.registrationNumber } : {}),
          serviceArea: payload.serviceArea,
          acceptedCategories: payload.acceptedCategories,
          ...(payload.addressPrivacy ? { addressPrivacy: payload.addressPrivacy } : {}),
          representativeName: payload.representativeName,
          representativeTitle: payload.representativeTitle,
          ...(payload.contactPhone ? { contactPhone: payload.contactPhone } : {}),
          verificationDocumentName: payload.verificationDocumentName,
          ...(payload.verificationDocKey ? { verificationDocKey: payload.verificationDocKey } : {}),
        })
        if (!res.ok || !res.membershipJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Submission rejected.' }
        }
        return { ok: true, data: JSON.parse(res.membershipJson) as OrganisationMembershipDTO, message: res.message }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not submit organisation verification right now. Retry safely.' }
      }
    },

    async listOrganisationApplications(statusFilter?: string, limit = 50): Promise<AwsServiceResult<OrganisationMembershipDTO[]>> {
      const transport = transportProvider()
      if (!transport?.listOrganisationApplications) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Reviewer queue API unavailable.' }
      }
      try {
        const res = await transport.listOrganisationApplications(statusFilter, limit)
        if (!res.ok) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Access denied.' }
        }
        const parsed = JSON.parse(res.applicationsJson) as OrganisationMembershipDTO[]
        return { ok: true, data: Array.isArray(parsed) ? parsed : [] }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load verification queue from AWS.' }
      }
    },

    async reviewOrganisationApplication(payload: ReviewOrgApplicationPayload): Promise<AwsServiceResult<OrganisationMembershipDTO>> {
      const transport = transportProvider()
      if (!transport?.reviewOrganisationApplication) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Reviewer action API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.reviewOrganisationApplication({
          operationId,
          applicantSub: payload.applicantSub,
          decision: payload.decision,
          expectedVersion: payload.expectedVersion,
          ...(payload.reviewerNote ? { reviewerNote: payload.reviewerNote } : {}),
          ...(payload.approvedShelterIds ? { approvedShelterIds: payload.approvedShelterIds } : {}),
        })
        if (!res.ok || !res.membershipJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Review update failed.' }
        }
        return { ok: true, data: JSON.parse(res.membershipJson) as OrganisationMembershipDTO, message: res.message }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not save review decision to AWS. Refresh and retry.' }
      }
    },

    async submitLiveContribution(
      payload: SubmitLiveContributionPayload,
    ): Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: LiveRequirementDTO }>> {
      const transport = transportProvider()
      if (!transport?.submitLiveContribution) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Live contribution API unavailable.' }
      }
      if (options?.isOutageSimulated?.()) {
        return { ok: false, kind: 'unavailable', code: 'SIMULATED_OUTAGE', message: 'AWS contribution service unreachable. Retry when online.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.submitLiveContribution({
          operationId,
          requirementId: payload.requirementId,
          expectedReqVersion: payload.expectedReqVersion,
          method: payload.method,
          destinationId: payload.destinationId,
          condition: payload.condition,
          quantity: payload.quantity,
          slotDate: payload.slotDate,
          slotTime: payload.slotTime,
          ...(payload.donorName ? { donorName: payload.donorName } : {}),
        })
        if (!res.ok || !res.contributionJson || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not confirm contribution.' }
        }
        return {
          ok: true,
          data: {
            contribution: JSON.parse(res.contributionJson) as LiveContributionDTO,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Confirmation did not complete. Retry safely with the same reference.' }
      }
    },

    async listMyContributions(limit = 50): Promise<AwsServiceResult<LiveContributionDTO[]>> {
      const transport = transportProvider()
      if (!transport?.listMyContributions) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Contribution history API unavailable.' }
      }
      try {
        const res = await transport.listMyContributions(limit)
        if (!res.ok) return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message }
        return { ok: true, data: (JSON.parse(res.itemsJson) as LiveContributionDTO[]) || [] }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load your contributions.' }
      }
    },

    async listIncomingContributions(destinationId: string, limit = 50): Promise<AwsServiceResult<LiveContributionDTO[]>> {
      const transport = transportProvider()
      if (!transport?.listIncomingContributions) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Incoming contributions API unavailable.' }
      }
      try {
        const res = await transport.listIncomingContributions(destinationId, limit)
        if (!res.ok) return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message }
        return { ok: true, data: (JSON.parse(res.itemsJson) as LiveContributionDTO[]) || [] }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load incoming donations.' }
      }
    },

    async recordContributionIntake(
      payload: RecordIntakePayload,
    ): Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO | null; requirement: LiveRequirementDTO; contribution: LiveContributionDTO }>> {
      const transport = transportProvider()
      if (!transport?.recordContributionIntake) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Physical intake API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.recordContributionIntake({
          operationId,
          contributionId: payload.contributionId,
          expectedVersion: payload.expectedVersion,
          acceptedQuantity: payload.acceptedQuantity,
          ...(payload.shortfallReason ? { shortfallReason: payload.shortfallReason } : {}),
        })
        if (!res.ok || !res.requirementJson || !res.contributionJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Check-in failed.' }
        }
        return {
          ok: true,
          data: {
            batch: res.batchJson ? (JSON.parse(res.batchJson) as LiveInventoryBatchDTO) : null,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
            contribution: JSON.parse(res.contributionJson) as LiveContributionDTO,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Physical check-in failed before confirmation. Retry safely.' }
      }
    },

    async listOrgInventoryBatches(orgId: string, limit = 50): Promise<AwsServiceResult<LiveInventoryBatchDTO[]>> {
      const transport = transportProvider()
      if (!transport?.listOrgInventoryBatches) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Inventory batch API unavailable.' }
      }
      try {
        const res = await transport.listOrgInventoryBatches(orgId, limit)
        if (!res.ok) return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message }
        return { ok: true, data: (JSON.parse(res.batchesJson) as LiveInventoryBatchDTO[]) || [] }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load NGO inventory batches.' }
      }
    },

    async deliverAllocatedBatch(
      payload: DeliverBatchPayload,
    ): Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: LiveRequirementDTO; contribution: LiveContributionDTO | null }>> {
      const transport = transportProvider()
      if (!transport?.deliverAllocatedBatch) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Batch delivery API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.deliverAllocatedBatch({
          operationId,
          batchId: payload.batchId,
          expectedVersion: payload.expectedVersion,
          action: payload.action,
          ...(payload.deliveredQuantity != null ? { deliveredQuantity: payload.deliveredQuantity } : {}),
          ...(payload.disputedQuantity != null ? { disputedQuantity: payload.disputedQuantity } : {}),
          ...(payload.note ? { note: payload.note } : {}),
        })
        if (!res.ok || !res.batchJson || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Batch update failed.' }
        }
        return {
          ok: true,
          data: {
            batch: JSON.parse(res.batchJson) as LiveInventoryBatchDTO,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
            contribution: res.contributionJson ? (JSON.parse(res.contributionJson) as LiveContributionDTO) : null,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Delivery confirmation failed before response. Retry safely.' }
      }
    },

    async getSlotAvailability(destinationId: string, dayCount = 4): Promise<AwsServiceResult<DestinationAvailabilityResult>> {
      const transport = transportProvider()
      if (!transport?.getSlotAvailability) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Live schedule API unavailable.' }
      }
      try {
        const res = await transport.getSlotAvailability(destinationId, dayCount)
        if (!res.ok) return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message }
        return { ok: true, data: JSON.parse(res.scheduleJson) as DestinationAvailabilityResult }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not check live appointment slots right now.' }
      }
    },

    async updateLiveContribution(
      payload: UpdateLiveContributionPayload,
    ): Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: LiveRequirementDTO | null }>> {
      const transport = transportProvider()
      if (!transport?.updateLiveContribution) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Contribution update API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.updateLiveContribution({
          operationId,
          contributionId: payload.contributionId,
          expectedVersion: payload.expectedVersion,
          action: payload.action,
          ...(payload.newSlotDate ? { newSlotDate: payload.newSlotDate } : {}),
          ...(payload.newSlotTime ? { newSlotTime: payload.newSlotTime } : {}),
        })
        if (!res.ok || !res.contributionJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Update rejected.' }
        }
        return {
          ok: true,
          data: {
            contribution: JSON.parse(res.contributionJson) as LiveContributionDTO,
            requirement: res.requirementJson ? (JSON.parse(res.requirementJson) as LiveRequirementDTO) : null,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not update contribution right now. Retry safely.' }
      }
    },

    async assignHubStockToRequirement(
      payload: AssignHubStockPayload,
    ): Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: LiveRequirementDTO }>> {
      const transport = transportProvider()
      if (!transport?.assignHubStockToRequirement) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Stock assignment API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.assignHubStockToRequirement({
          operationId,
          orgId: payload.orgId,
          requirementId: payload.requirementId,
          expectedReqVersion: payload.expectedReqVersion,
          quantity: payload.quantity,
        })
        if (!res.ok || !res.batchJson || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Assignment rejected.' }
        }
        return {
          ok: true,
          data: {
            batch: JSON.parse(res.batchJson) as LiveInventoryBatchDTO,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not allocate stock to request right now.' }
      }
    },

    async resolveBatchDispute(
      payload: ResolveDisputePayload,
    ): Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: LiveRequirementDTO; contribution: LiveContributionDTO | null }>> {
      const transport = transportProvider()
      if (!transport?.resolveBatchDispute) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Dispute resolution API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.resolveBatchDispute({
          operationId,
          batchId: payload.batchId,
          expectedVersion: payload.expectedVersion,
          resolution: payload.resolution,
          ...(payload.note ? { note: payload.note } : {}),
        })
        if (!res.ok || !res.batchJson || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Resolution rejected.' }
        }
        return {
          ok: true,
          data: {
            batch: JSON.parse(res.batchJson) as LiveInventoryBatchDTO,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
            contribution: res.contributionJson ? (JSON.parse(res.contributionJson) as LiveContributionDTO) : null,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not resolve dispute right now.' }
      }
    },

    async reviseRequirementDemand(payload: ReviseDemandPayload): Promise<AwsServiceResult<LiveRequirementDTO>> {
      const transport = transportProvider()
      if (!transport?.reviseRequirementDemand) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Demand revision API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.reviseRequirementDemand({
          operationId,
          requirementId: payload.requirementId,
          expectedVersion: payload.expectedVersion,
          ...(payload.requested != null ? { requested: payload.requested } : {}),
          ...(payload.status ? { status: payload.status } : {}),
          ...(payload.category ? { category: payload.category } : {}),
          ...(payload.itemTitle ? { itemTitle: payload.itemTitle } : {}),
          ...(payload.unit ? { unit: payload.unit } : {}),
          ...(payload.conditionAccepted ? { conditionAccepted: payload.conditionAccepted } : {}),
          ...(payload.urgency ? { urgency: payload.urgency } : {}),
          ...(payload.deadlineLabel ? { deadlineLabel: payload.deadlineLabel } : {}),
          ...(payload.directDeliveryAllowed != null ? { directDeliveryAllowed: payload.directDeliveryAllowed } : {}),
          ...(payload.instructions !== undefined ? { instructions: payload.instructions } : {}),
        })
        if (!res.ok || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Demand revision rejected.' }
        }
        return { ok: true, data: JSON.parse(res.requirementJson) as LiveRequirementDTO, message: res.message }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not update demand right now.' }
      }
    },

    async listShelterRequirements(shelterId: string): Promise<AwsServiceResult<LiveRequirementDTO[]>> {
      const transport = transportProvider()
      if (!transport?.listShelterRequirements) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Shelter requirements query unavailable.' }
      }
      try {
        const res = await transport.listShelterRequirements(shelterId)
        if (!res.ok) return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message }
        return { ok: true, data: (JSON.parse(res.itemsJson) as LiveRequirementDTO[]) || [] }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load shelter requirements.' }
      }
    },

    async recordExternalDonation(
      payload: RecordExternalDonationPayload,
    ): Promise<AwsServiceResult<{ donation: LiveExternalDonationDTO; requirement: LiveRequirementDTO }>> {
      const transport = transportProvider()
      if (!transport?.recordExternalDonation) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'External donation API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.recordExternalDonation({
          operationId,
          requirementId: payload.requirementId,
          expectedVersion: payload.expectedVersion,
          sourceLabel: payload.sourceLabel,
          quantity: payload.quantity,
          ...(payload.note ? { note: payload.note } : {}),
        })
        if (!res.ok || !res.donationJson || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not record external donation.' }
        }
        return {
          ok: true,
          data: {
            donation: JSON.parse(res.donationJson) as LiveExternalDonationDTO,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not record external donation right now.' }
      }
    },

    async listShelterExternalDonations(shelterId: string, limit = 50): Promise<AwsServiceResult<LiveExternalDonationDTO[]>> {
      const transport = transportProvider()
      if (!transport?.listShelterExternalDonations) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'External donation log API unavailable.' }
      }
      try {
        const res = await transport.listShelterExternalDonations(shelterId, limit)
        if (!res.ok) return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message }
        return { ok: true, data: (JSON.parse(res.itemsJson) as LiveExternalDonationDTO[]) || [] }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load off-platform history.' }
      }
    },

    async rerouteBatchToRequirement(
      payload: RerouteBatchPayload,
    ): Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: LiveRequirementDTO }>> {
      const transport = transportProvider()
      if (!transport?.rerouteBatchToRequirement) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Batch reroute API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.rerouteBatchToRequirement({
          operationId,
          batchId: payload.batchId,
          expectedBatchVersion: payload.expectedBatchVersion,
          targetRequirementId: payload.targetRequirementId,
          expectedTargetVersion: payload.expectedTargetVersion,
        })
        if (!res.ok || !res.batchJson || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Reroute rejected.' }
        }
        return {
          ok: true,
          data: {
            batch: JSON.parse(res.batchJson) as LiveInventoryBatchDTO,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not reroute batch right now.' }
      }
    },

    async issueHandoverCredential(payload: {
      operationId?: string
      targetKind: 'contribution' | 'batch'
      targetId: string
      ttlSeconds?: number
    }): Promise<AwsServiceResult<IssuedHandoverCredentialDTO>> {
      const transport = transportProvider()
      if (!transport?.issueHandoverCredential) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Handover credential API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.issueHandoverCredential({
          operationId,
          targetKind: payload.targetKind,
          targetId: payload.targetId,
          ...(payload.ttlSeconds != null ? { ttlSeconds: payload.ttlSeconds } : {}),
        })
        if (!res.ok || !res.handoverCode) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not issue handover code.' }
        }
        return {
          ok: true,
          data: {
            handoverCode: res.handoverCode,
            expiresAtIso: res.expiresAtIso ?? '',
            operationKind: res.operationKind ?? 'ngo_intake',
            recipientName: res.recipientName ?? '',
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not generate handover credential.' }
      }
    },

    async inspectHandoverCredential(
      code: string,
      expectedRecipientId?: string,
    ): Promise<AwsServiceResult<HandoverInspectionDTO>> {
      const transport = transportProvider()
      if (!transport?.inspectHandoverCredential) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Handover inspection API unavailable.' }
      }
      try {
        const res = await transport.inspectHandoverCredential({
          code,
          ...(expectedRecipientId ? { expectedRecipientId } : {}),
        })
        if (!res.ok || !res.targetId || !res.expectedItem || res.expectedQuantity == null) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Inspection rejected.' }
        }
        return {
          ok: true,
          data: {
            operationKind: res.operationKind ?? 'ngo_intake',
            targetKind: (res.targetKind === 'batch' ? 'batch' : 'contribution'),
            targetId: res.targetId,
            referenceNumber: res.referenceNumber ?? '',
            expectedItem: res.expectedItem,
            expectedQuantity: res.expectedQuantity,
            sendingParty: res.sendingParty ?? '',
            recipient: res.recipient ?? '',
            intendedRecipientId: res.intendedRecipientId ?? '',
            expiresAtIso: res.expiresAtIso ?? '',
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not inspect handover code right now.' }
      }
    },

    async commitVerifiedHandover(
      payload: CommitVerifiedHandoverPayload,
    ): Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO | null; requirement: LiveRequirementDTO; contribution: LiveContributionDTO | null; audit: Record<string, unknown> | null }>> {
      const transport = transportProvider()
      if (!transport?.commitVerifiedHandover) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Verified handover API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.commitVerifiedHandover({
          operationId,
          targetKind: payload.targetKind,
          targetId: payload.targetId,
          expectedVersion: payload.expectedVersion,
          verificationMode: payload.verificationMode,
          ...(payload.handoverCode ? { handoverCode: payload.handoverCode } : {}),
          ...(payload.manualFallbackReason ? { manualFallbackReason: payload.manualFallbackReason } : {}),
          ...(payload.expectedRecipientId ? { expectedRecipientId: payload.expectedRecipientId } : {}),
          acceptedQuantity: payload.acceptedQuantity,
          ...(payload.disputedQuantity != null ? { disputedQuantity: payload.disputedQuantity } : {}),
          ...(payload.shortfallReason ? { shortfallReason: payload.shortfallReason } : {}),
          ...(payload.note ? { note: payload.note } : {}),
        })
        if (!res.ok || !res.requirementJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Handover commit rejected.' }
        }
        return {
          ok: true,
          data: {
            batch: res.batchJson ? (JSON.parse(res.batchJson) as LiveInventoryBatchDTO) : null,
            requirement: JSON.parse(res.requirementJson) as LiveRequirementDTO,
            contribution: res.contributionJson ? (JSON.parse(res.contributionJson) as LiveContributionDTO) : null,
            audit: res.auditJson ? (JSON.parse(res.auditJson) as Record<string, unknown>) : null,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Handover verification failed before response. Retry safely.' }
      }
    },

    async getContributionTracking(
      contributionId: string,
    ): Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: LiveRequirementDTO | null }>> {
      const transport = transportProvider()
      if (!transport?.getContributionTracking) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Tracking API unavailable.' }
      }
      try {
        const res = await transport.getContributionTracking(contributionId)
        if (!res.ok || !res.contributionJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Tracking unavailable.' }
        }
        return {
          ok: true,
          data: {
            contribution: JSON.parse(res.contributionJson) as LiveContributionDTO,
            requirement: res.requirementJson ? (JSON.parse(res.requirementJson) as LiveRequirementDTO) : null,
          },
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load contribution timeline.' }
      }
    },

    async explainSupplyMatching(payload: ExplainSupplyMatchingPayload): Promise<AwsServiceResult<CoordinatorAllocationPlan>> {
      const transport = transportProvider()
      if (!transport?.explainSupplyMatching) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Explainable matching API unavailable.' }
      }
      try {
        const res = await transport.explainSupplyMatching({
          orgId: payload.orgId,
          category: payload.category,
          availableUnits: payload.availableUnits,
          ...(payload.condition ? { condition: payload.condition } : {}),
          ...(payload.itemSize ? { itemSize: payload.itemSize } : {}),
          ...(payload.transportMode ? { transportMode: payload.transportMode } : {}),
          ...(payload.earliestArrivalHours != null ? { earliestArrivalHours: payload.earliestArrivalHours } : {}),
          ...(payload.weights ? { weightsJson: JSON.stringify(payload.weights) } : {}),
        })
        if (!res.ok || !res.planJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not compute supply matches.' }
        }
        return { ok: true, data: JSON.parse(res.planJson) as CoordinatorAllocationPlan, message: res.message }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not compute supply matches right now.' }
      }
    },

    async commitExplainableAllocation(payload: {
      operationId?: string
      orgId: string
      allocations: AllocationLegInput[]
    }): Promise<AwsServiceResult<{ batches: LiveInventoryBatchDTO[]; requirements: LiveRequirementDTO[] }>> {
      const transport = transportProvider()
      if (!transport?.commitExplainableAllocation) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Allocation approval API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.commitExplainableAllocation({
          operationId,
          orgId: payload.orgId,
          allocationsJson: JSON.stringify(payload.allocations),
        })
        if (!res.ok || !res.batchesJson || !res.requirementsJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Allocation commit rejected.' }
        }
        return {
          ok: true,
          data: {
            batches: JSON.parse(res.batchesJson) as LiveInventoryBatchDTO[],
            requirements: JSON.parse(res.requirementsJson) as LiveRequirementDTO[],
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Allocation commit failed before confirmation. Retry safely.' }
      }
    },

    async previewMidRouteReplan(input: {
      batchId: string
      condition?: 'new_sealed' | 'gently_used_clean'
      itemSize?: string
      transportMode?: 'vehicle' | 'foot_only'
    }): Promise<AwsServiceResult<MidRouteReplanPreview>> {
      const transport = transportProvider()
      if (!transport?.previewMidRouteReplan) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Mid-route replan API unavailable.' }
      }
      try {
        const res = await transport.previewMidRouteReplan({
          batchId: input.batchId,
          ...(input.condition ? { condition: input.condition } : {}),
          ...(input.itemSize ? { itemSize: input.itemSize } : {}),
          ...(input.transportMode ? { transportMode: input.transportMode } : {}),
        })
        if (!res.ok || !res.previewJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Replan preview unavailable.' }
        }
        return { ok: true, data: JSON.parse(res.previewJson) as MidRouteReplanPreview, message: res.message }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not load mid-route replan preview.' }
      }
    },

    async commitMidRouteReplan(payload: {
      operationId?: string
      batchId: string
      expectedBatchVersion: number
      sourceRequirementId: string
      expectedSourceVersion: number
      allocations: AllocationLegInput[]
    }): Promise<AwsServiceResult<{ batches: LiveInventoryBatchDTO[]; requirements: LiveRequirementDTO[]; contribution: LiveContributionDTO | null }>> {
      const transport = transportProvider()
      if (!transport?.commitMidRouteReplan) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Mid-route replan commit API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.commitMidRouteReplan({
          operationId,
          batchId: payload.batchId,
          expectedBatchVersion: payload.expectedBatchVersion,
          sourceRequirementId: payload.sourceRequirementId,
          expectedSourceVersion: payload.expectedSourceVersion,
          allocationsJson: JSON.stringify(payload.allocations),
        })
        if (!res.ok || !res.batchesJson || !res.requirementsJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Mid-route replan rejected.' }
        }
        return {
          ok: true,
          data: {
            batches: JSON.parse(res.batchesJson) as LiveInventoryBatchDTO[],
            requirements: JSON.parse(res.requirementsJson) as LiveRequirementDTO[],
            contribution: res.contributionJson ? (JSON.parse(res.contributionJson) as LiveContributionDTO) : null,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Mid-route replan failed before response. Refresh preview and retry.' }
      }
    },

    async getOpsReliabilitySummary(orgId?: string): Promise<AwsServiceResult<OpsReliabilitySummaryDTO>> {
      const transport = transportProvider()
      if (!transport?.getOpsReliabilitySummary) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Reliability summary API unavailable.' }
      }
      try {
        const res = await transport.getOpsReliabilitySummary(orgId)
        if (!res.ok || !res.summaryJson) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Reliability summary unavailable.' }
        }
        return { ok: true, data: JSON.parse(res.summaryJson) as OpsReliabilitySummaryDTO }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not reach reliability summary.' }
      }
    },

    async listMyNotifications(limit = 40): Promise<AwsServiceResult<{ items: PrivateNotificationDTO[]; unreadCount: number }>> {
      const transport = transportProvider()
      if (!transport?.listMyNotifications) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Private notifications API unavailable.' }
      }
      if (options?.isOutageSimulated?.()) {
        return { ok: false, kind: 'unavailable', code: 'SIMULATED_OUTAGE', message: 'Offline: showing cached notifications.' }
      }
      try {
        const res = await transport.listMyNotifications(limit)
        if (!res.ok) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Notifications unavailable.' }
        }
        const items = (JSON.parse(res.itemsJson) as PrivateNotificationDTO[]) || []
        return { ok: true, data: { items, unreadCount: res.unreadCount ?? items.filter(i => !i.read).length } }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not reach notifications service.' }
      }
    },

    async markNotificationRead(notificationId: string): Promise<AwsServiceResult<{ id: string; read: boolean; readAtIso?: string }>> {
      const transport = transportProvider()
      if (!transport?.markNotificationRead) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Mark notification API unavailable.' }
      }
      try {
        const res = await transport.markNotificationRead(notificationId)
        if (!res.ok) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not mark notification read.' }
        }
        return {
          ok: true,
          data: {
            id: res.id ?? notificationId,
            read: Boolean(res.read ?? true),
            ...(res.readAtIso ? { readAtIso: res.readAtIso } : {}),
          },
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not update notification state.' }
      }
    },

    async markAllNotificationsRead(): Promise<AwsServiceResult<{ updatedCount: number }>> {
      const transport = transportProvider()
      if (!transport?.markAllNotificationsRead) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Bulk notification update API unavailable.' }
      }
      try {
        const res = await transport.markAllNotificationsRead()
        if (!res.ok) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Could not mark notifications read.' }
        }
        return { ok: true, data: { updatedCount: res.updatedCount } }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Could not mark all notifications read.' }
      }
    },

    subscribePrivateNotifications(
      recipientSub: string,
      onEvent: (item: PrivateNotificationDTO) => void,
    ): { unsubscribe: () => void } {
      const transport = transportProvider()
      if (!transport?.subscribePrivateNotifications || !recipientSub) {
        return { unsubscribe: () => {} }
      }
      return transport.subscribePrivateNotifications(recipientSub, onEvent)
    },

    async reportOperationalRecovery(payload: {
      operationId?: string
      action: string
      batchId?: string
      expectedVersion?: number
      reason?: string
      usableQuantity?: number
      damagedQuantity?: number
      reopensAtIso?: string
      departureCutoffIso?: string
      reportId?: string
      orgId?: string
      targetName?: string
      referenceId?: string
    }): Promise<AwsServiceResult<{
      batch: LiveInventoryBatchDTO | null
      requirement: LiveRequirementDTO | null
      recoveryPlan: import('@raahat/workflow').ClosedShelterRecoveryPlan | null
      report: Record<string, unknown> | null
    }>> {
      const transport = transportProvider()
      if (!transport?.reportOperationalRecovery) {
        return { ok: false, kind: 'unconfigured', code: 'UNCONFIGURED', message: 'Recovery API unavailable.' }
      }
      const operationId = payload.operationId ?? createOperationId()
      try {
        const res = await transport.reportOperationalRecovery({
          operationId,
          action: payload.action,
          ...(payload.batchId ? { batchId: payload.batchId } : {}),
          ...(payload.expectedVersion != null ? { expectedVersion: payload.expectedVersion } : {}),
          ...(payload.reason ? { reason: payload.reason } : {}),
          ...(payload.usableQuantity != null ? { usableQuantity: payload.usableQuantity } : {}),
          ...(payload.damagedQuantity != null ? { damagedQuantity: payload.damagedQuantity } : {}),
          ...(payload.reopensAtIso ? { reopensAtIso: payload.reopensAtIso } : {}),
          ...(payload.departureCutoffIso ? { departureCutoffIso: payload.departureCutoffIso } : {}),
          ...(payload.reportId ? { reportId: payload.reportId } : {}),
          ...(payload.orgId ? { orgId: payload.orgId } : {}),
          ...(payload.targetName ? { targetName: payload.targetName } : {}),
          ...(payload.referenceId ? { referenceId: payload.referenceId } : {}),
        })
        if (!res.ok) {
          return { ok: false, kind: failureKindFromCode(res.code), code: res.code, message: res.message || 'Recovery action rejected.' }
        }
        return {
          ok: true,
          data: {
            batch: res.batchJson ? (JSON.parse(res.batchJson) as LiveInventoryBatchDTO) : null,
            requirement: res.requirementJson ? (JSON.parse(res.requirementJson) as LiveRequirementDTO) : null,
            recoveryPlan: res.recoveryPlanJson ? (JSON.parse(res.recoveryPlanJson) as import('@raahat/workflow').ClosedShelterRecoveryPlan) : null,
            report: res.reportJson ? (JSON.parse(res.reportJson) as Record<string, unknown>) : null,
          },
          message: res.message,
        }
      } catch {
        return { ok: false, kind: 'unavailable', code: 'NETWORK_ERROR', message: 'Recovery update failed before confirmation. Retry safely.' }
      }
    },
  }
}
