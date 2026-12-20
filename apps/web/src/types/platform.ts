import type {
  CoordinatorAllocationPlan,
  DestinationAvailabilityResult,
  DistanceKind,
  GeoCoordinates,
  MidRouteReplanPreview,
  OriginSelection,
  ProblemRequiringAttention,
  ShiftCarryForwardSummary,
  UnverifiedPhoneReportItem,
} from '@raahat/workflow'
import type { PublicDiscoverySnapshot } from '../cloud.ts'
import type { ContributionMethod, ItemCondition } from '../lib/contributions.ts'
import type { NeedCategory, NeedUrgency, VerificationState } from '../lib/public-data.ts'
import type { DatedPublicNeedsCache } from '../lib/workspace-storage.ts'
import type {
  AllocationLegInput,
  AssignHubStockPayload,
  AwsServiceResult,
  CommitVerifiedHandoverPayload,
  DeliverBatchPayload,
  ExplainSupplyMatchingPayload,
  HandoverInspectionDTO,
  IssuedHandoverCredentialDTO,
  LiveContributionDTO,
  LiveExternalDonationDTO,
  LiveInventoryBatchDTO,
  OpsReliabilitySummaryDTO,
  PublishRequirementPayload,
  RecordExternalDonationPayload,
  RecordIntakePayload,
  RerouteBatchPayload,
  ResolveDisputePayload,
  ReviseDemandPayload,
  SubmitLiveContributionPayload,
  UpdateLiveContributionPayload,
} from '../services/aws-platform.ts'

export type RequirementStatus = 'active' | 'paused' | 'closed'

export interface TimelineEvent {
  id: string
  label: string
  actorOrg: string
  at: string
  note?: string
}

export interface PlatformRequirement {
  id: string
  version: number
  shelterId: string
  shelterName: string
  area: string
  distanceKm: number | null
  distanceKind?: DistanceKind
  addressPrivacy?: 'public' | 'protected'
  publicCoordinates?: GeoCoordinates | null
  verified: boolean
  verificationStatus: VerificationState
  category: NeedCategory
  itemTitle: string
  conditionAccepted: string
  requested: number
  promised: number
  reserved: number
  inTransit: number
  received: number
  disputed?: number
  surplus?: number
  deadlineLabel: string
  deadlineHours: number
  urgency: NeedUrgency
  addedDaysAgo: number
  imageUrl: string
  imageAlt: string
  mapPosition: { x: number; y: number }
  description?: string
  unit?: string
  directDeliveryAllowed?: boolean
  instructions?: string
  acceptsUsed?: boolean
  status: RequirementStatus
}

export type CommitmentStage =
  | 'promised'
  | 'dropped_off_ngo'
  | 'received_by_ngo'
  | 'in_transit'
  | 'received'
  | 'expired'
  | 'cancelled'

export interface PlatformCommitment {
  id: string
  referenceNumber: string
  handoffOtp: string
  otpConsumed: boolean
  userId: string
  donorName: string
  needId: string
  shelterId: string
  shelterName: string
  isGeneralNgoDonation?: boolean
  category: NeedCategory
  itemTitle: string
  quantity: number
  condition: ItemCondition
  method: ContributionMethod
  destinationId: string
  destinationName: string
  destinationArea: string
  directions: string
  slotDate: string
  slotTime: string
  status: CommitmentStage
  finalAcknowledgement?: string
  timeline: TimelineEvent[]
  expiresAt: string
  createdAt: string
  updatedAt: string
}

export interface PlatformInventoryEntry {
  category: NeedCategory
  itemLabel: string
  available: number
  reserved: number
  inTransit: number
  returnedPending?: number
  distributed: number
  damaged: number
  sourceReferences?: string[]
  history?: string[]
}

export interface PlatformShiftHandover {
  id: string
  fromCoordinator: string
  createdAt: string
  remainingAvailable: number
  unresolvedIssuesCount: number
  activeDeliveryRefs: string[]
  status: 'pending_acceptance' | 'accepted'
  acceptedBy?: string
  acceptedAt?: string
}

export type PlatformDeliveryStatus =
  | 'pending_assignment'
  | 'accepted'
  | 'picked_up'
  | 'delivered'
  | 'return_pending'
  | 'returned'
  | 'issue_reported'

export type DeliveryMode = 'ngo_direct' | 'volunteer_assist'

export interface PlatformDelivery {
  id: string
  handoffOtp: string
  otpConsumed: boolean
  needId: string
  ngoId: string
  ngoName: string
  pickupLocation: string
  pickupInstructions: string
  shelterId: string
  shelterName: string
  shelterArea: string
  distanceKm: number
  category: NeedCategory
  itemTitle: string
  quantity: number
  mode: DeliveryMode
  vehicleRequirement: string
  noVehicleFriendly: boolean
  expectedWindow: string
  reimbursementInfo: string
  durationEstimate?: string
  volumeEstimate?: string
  isUnpaidOpportunity?: boolean
  reservationExpiresAt?: string
  handoverInstructions: string
  status: PlatformDeliveryStatus
  assignedVolunteerId?: string
  assignedVolunteerName?: string
  delayNote?: string
  issueNote?: string
  actualReceived?: number
  damagedQuantity?: number
  timeline: TimelineEvent[]
  sourceReferences?: string[]
  updatedAt: string
}

export interface PlatformHistoryRecord {
  id: string
  shelterId: string
  sourceLabel: string
  sourceType: 'raahat' | 'outside_raahat' | 'delivery'
  itemTitle: string
  usableQuantity: number
  damagedQuantity: number
  recordedAt: string
  note?: string
  actorUserId?: string
}

export type NotificationKind =
  | 'contribution_confirmed'
  | 'upcoming_dropoff'
  | 'intake_received'
  | 'delivery_assigned'
  | 'delivery_accepted'
  | 'pickup_confirmed'
  | 'in_transit'
  | 'receipt_confirmed'
  | 'cancelled'
  | 'contribution_cancelled'
  | 'overdue_task'
  | 'requirement_changed'
  | 'issue_reported'

export type NotificationCategory = 'donations' | 'deliveries' | 'action_required'

export interface PlatformNotification {
  id: string
  eventId?: string
  recipientSub?: string
  kind: NotificationKind
  category?: NotificationCategory
  referenceNumber?: string
  title: string
  body: string
  createdAt: string
  createdAtIso?: string
  read: boolean
  readAtIso?: string
  linkTo?: string
}

export type IssueCategory =
  | 'missing_items'
  | 'damaged_donations'
  | 'unavailable_recipient'
  | 'suspicious_organisation'
  | 'failed_delivery'

export interface PlatformIssue {
  id: string
  category: IssueCategory
  targetName: string
  referenceId?: string
  description: string
  reportedBy: string
  createdAt: string
  status: 'open' | 'resolved'
}

export interface PlatformState {
  version: number
  requirements: PlatformRequirement[]
  commitments: PlatformCommitment[]
  inventory: PlatformInventoryEntry[]
  deliveries: PlatformDelivery[]
  history: PlatformHistoryRecord[]
  notifications: PlatformNotification[]
  issues: PlatformIssue[]
  phoneReports?: UnverifiedPhoneReportItem[]
  shiftHandover?: PlatformShiftHandover | null
}

export type MutationResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; code: 'CONFLICT' | 'INVALID_INPUT' | 'EXPIRED'; message: string }

export type PlatformDataMode = 'live' | 'practice'

export interface LiveRequirementsState {
  status: 'idle' | 'loading' | 'ready' | 'unavailable'
  items: PlatformRequirement[]
  error: string
}

export interface PlatformContextValue {
  state: PlatformState
  cloudConfigured: boolean
  dataMode: PlatformDataMode
  setDataMode: (mode: PlatformDataMode) => void
  simulateOutage: boolean
  setSimulateOutage: (enabled: boolean) => void
  liveRequirementsState: LiveRequirementsState
  refreshLiveRequirements: () => Promise<void>
  publishLiveRequirement: (payload: PublishRequirementPayload) => Promise<AwsServiceResult<PlatformRequirement>>
  myLiveContributions: LiveContributionDTO[]
  refreshMyLiveContributions: () => Promise<void>
  submitLiveContribution: (
    payload: SubmitLiveContributionPayload,
  ) => Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: PlatformRequirement }>>
  listIncomingLiveContributions: (destinationId: string) => Promise<AwsServiceResult<LiveContributionDTO[]>>
  recordLiveContributionIntake: (
    payload: RecordIntakePayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO | null; requirement: PlatformRequirement; contribution: LiveContributionDTO }>>
  listLiveOrgBatches: (orgId: string) => Promise<AwsServiceResult<LiveInventoryBatchDTO[]>>
  deliverLiveBatch: (
    payload: DeliverBatchPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement; contribution: LiveContributionDTO | null }>>
  getLiveSlotAvailability: (destinationId: string, dayCount?: number) => Promise<AwsServiceResult<DestinationAvailabilityResult>>
  updateLiveContribution: (
    payload: UpdateLiveContributionPayload,
  ) => Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: PlatformRequirement | null }>>
  assignLiveHubStock: (
    payload: AssignHubStockPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement }>>
  resolveLiveBatchDispute: (
    payload: ResolveDisputePayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement; contribution: LiveContributionDTO | null }>>
  reviseLiveRequirementDemand: (payload: ReviseDemandPayload) => Promise<AwsServiceResult<PlatformRequirement>>
  rerouteLiveBatch: (
    payload: RerouteBatchPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement }>>
  listLiveShelterRequirements: (shelterId: string) => Promise<AwsServiceResult<PlatformRequirement[]>>
  recordLiveExternalDonation: (
    payload: RecordExternalDonationPayload,
  ) => Promise<AwsServiceResult<{ donation: LiveExternalDonationDTO; requirement: PlatformRequirement }>>
  listLiveExternalDonations: (shelterId: string) => Promise<AwsServiceResult<LiveExternalDonationDTO[]>>
  issueLiveHandoverCredential: (payload: {
    operationId?: string
    targetKind: 'contribution' | 'batch'
    targetId: string
    ttlSeconds?: number
  }) => Promise<AwsServiceResult<IssuedHandoverCredentialDTO>>
  inspectLiveHandoverCredential: (
    code: string,
    expectedRecipientId?: string,
  ) => Promise<AwsServiceResult<HandoverInspectionDTO>>
  commitLiveVerifiedHandover: (
    payload: CommitVerifiedHandoverPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO | null; requirement: PlatformRequirement; contribution: LiveContributionDTO | null; audit: Record<string, unknown> | null }>>
  getLiveContributionTracking: (
    contributionId: string,
  ) => Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: PlatformRequirement | null }>>
  explainLiveSupplyMatching: (payload: ExplainSupplyMatchingPayload) => Promise<AwsServiceResult<CoordinatorAllocationPlan>>
  commitLiveExplainableAllocation: (payload: {
    operationId?: string
    orgId: string
    allocations: AllocationLegInput[]
  }) => Promise<AwsServiceResult<{ batches: LiveInventoryBatchDTO[]; requirements: PlatformRequirement[] }>>
  previewLiveMidRouteReplan: (input: {
    batchId: string
    condition?: 'new_sealed' | 'gently_used_clean'
    itemSize?: string
    transportMode?: 'vehicle' | 'foot_only'
  }) => Promise<AwsServiceResult<MidRouteReplanPreview>>
  commitLiveMidRouteReplan: (payload: {
    operationId?: string
    batchId: string
    expectedBatchVersion: number
    sourceRequirementId: string
    expectedSourceVersion: number
    allocations: AllocationLegInput[]
  }) => Promise<AwsServiceResult<{ batches: LiveInventoryBatchDTO[]; requirements: PlatformRequirement[]; contribution: LiveContributionDTO | null }>>
  datedCachedPublicNeeds: DatedPublicNeedsCache<PlatformRequirement> | null
  getLiveOpsReliabilitySummary: (orgId?: string) => Promise<AwsServiceResult<OpsReliabilitySummaryDTO>>
  cloudDiscovery: PublicDiscoverySnapshot | null
  publicRequirements: PlatformRequirement[]
  origin: OriginSelection | null
  originLookupError: string
  originLoadingGps: boolean
  applyManualOrigin: (query: string) => boolean
  selectPresetOrigin: (id: string) => void
  requestGpsOrigin: () => Promise<void>
  clearOrigin: () => void
  notifications: PlatformNotification[]
  notificationsSyncStatus: 'idle' | 'loading' | 'ready' | 'offline'
  refreshLiveNotifications: () => Promise<void>
  unreadNotificationCount: number
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void
  createCommitment: (input: {
    userId: string
    donorName: string
    needId: string
    expectedVersion?: number
    isGeneralNgoDonation?: boolean
    category: NeedCategory
    itemTitle: string
    quantity: number
    condition: ItemCondition
    method: ContributionMethod
    destinationId: string
    slotDate: string
    slotTime: string
  }) => MutationResult<PlatformCommitment>
  modifyCommitmentQuantity: (id: string, userId: string, newQuantity: number) => MutationResult<void>
  cancelUserCommitment: (id: string, userId: string) => MutationResult<void>
  expireCommitment: (id: string) => MutationResult<void>
  publishRequirement: (input: {
    shelterId: string
    category: NeedCategory
    itemTitle: string
    quantity: number
    conditionAccepted: string
    urgency: NeedUrgency
    deadlineLabel: string
    description?: string
    unit?: string
    directDeliveryAllowed?: boolean
    instructions?: string
  }) => MutationResult<PlatformRequirement>
  reviseRequirement: (
    needId: string,
    patch: {
      category?: NeedCategory
      itemTitle?: string
      requested?: number
      conditionAccepted?: string
      urgency?: NeedUrgency
      deadlineLabel?: string
      description?: string
      unit?: string
      directDeliveryAllowed?: boolean
      instructions?: string
      status?: RequirementStatus
    },
  ) => MutationResult<void>
  recordOffPlatformDonation: (shelterId: string, needId: string, sourceLabel: string, quantity: number) => MutationResult<void>
  confirmDirectCommitmentReceipt: (
    commitmentId: string,
    usable: number,
    damaged: number,
    note?: string,
    enteredOtp?: string,
  ) => MutationResult<void>
  acceptNgoDropOff: (
    commitmentId: string,
    acceptedUsable: number,
    rejectedDamaged: number,
    note?: string,
    enteredOtp?: string,
  ) => MutationResult<void>
  registerHubStock: (category: NeedCategory, quantity: number) => void
  allocateHubStockToShelter: (input: {
    needId: string
    ngoId: string
    quantity: number
    mode: DeliveryMode
  }) => MutationResult<PlatformDelivery>
  acceptDeliveryOpportunity: (deliveryId: string, volunteerId: string, volunteerName: string) => MutationResult<void>
  confirmDeliveryPickup: (deliveryId: string, volunteerId: string) => MutationResult<void>
  confirmShelterDeliveryReceipt: (
    deliveryId: string,
    usable: number,
    damaged: number,
    note?: string,
    enteredOtp?: string,
  ) => MutationResult<void>
  reportDeliveryFailure: (deliveryId: string, reason: string) => MutationResult<void>
  reportDeliveryDelay: (deliveryId: string, delayNote: string) => void
  cancelVolunteerTrip: (deliveryId: string, volunteerId: string) => MutationResult<void>
  verifyHubReturn: (deliveryId: string, usable: number, damaged: number) => MutationResult<void>
  rerouteDeliveryToShelter: (deliveryId: string, destinationNeedId: string) => MutationResult<void>
  reportPlatformIssue: (input: {
    category: IssueCategory
    targetName: string
    referenceId?: string
    description: string
    reportedBy: string
    deliveryId?: string
  }) => PlatformIssue
  resolvePlatformIssue: (issueId: string) => void
  problemsRequiringAttention: ProblemRequiringAttention[]
  shiftCarryForwardSummary: ShiftCarryForwardSummary
  recordUnverifiedPhoneReport: (input: { targetName: string; referenceId?: string; summary: string; reportedBy: string }) => UnverifiedPhoneReportItem
  confirmPhoneReport: (reportId: string) => void
  dismissPhoneReport: (reportId: string) => void
  publishShiftHandover: (coordinatorName: string) => void
  acceptShiftHandover: (incomingCoordinatorName: string) => MutationResult<void>
  resetPlatformDemo: () => void
}
