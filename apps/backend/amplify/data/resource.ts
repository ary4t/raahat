import { a, defineData, defineFunction, type ClientSchema } from '@aws-amplify/backend'
import { dispatchGroups } from '../../src/dispatch-ledger'

export const dispatch = defineFunction({
  entry: './handler.ts',
  resourceGroupName: 'data',
  environment: { RESERVATION_TTL_MINUTES: '45' },
})

const schema = a.schema({
  SplitPlan: a.customType({
    version: a.integer().required(),
    bundleId: a.string().required(),
    sourceShelterId: a.string().required(),
    sourceQuantity: a.integer().required(),
    destinationShelterId: a.string().required(),
    destinationQuantity: a.integer().required(),
  }),
  CombinedStop: a.customType({
    shelterId: a.string().required(),
    shelterName: a.string().required(),
    quantity: a.integer().required(),
    distanceKm: a.float().required(),
  }),
  CombinedPlan: a.customType({
    version: a.integer().required(),
    bundleId: a.string().required(),
    totalQuantity: a.integer().required(),
    totalDistanceKm: a.float().required(),
    stops: a.ref('CombinedStop').array().required(),
  }),
  HandoffInspection: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    bundleId: a.string(),
    shelterId: a.string(),
    shelterName: a.string(),
    item: a.string(),
    quantity: a.integer(),
    status: a.string(),
    handoffCode: a.string(),
  }),
  DispatchResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    snapshot: a.string().required(),
    plan: a.ref('SplitPlan'),
    combinedPlan: a.ref('CombinedPlan'),
  }),
  PublicDiscoveryResult: a.customType({
    ok: a.boolean().required(),
    version: a.integer().required(),
    snapshot: a.string().required(),
  }),
  ShiftExportResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    json: a.string().required(),
    csv: a.string().required(),
    summary: a.string().required(),
    redactedReport: a.string().required(),
  }),
  DonorPledgeStatusResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    pledgeId: a.string(),
    pointId: a.string(),
    shelterId: a.string(),
    item: a.string(),
    status: a.string(),
    promisedQuantity: a.integer(),
    acceptedQuantity: a.integer(),
    unusedClosedQuantity: a.integer(),
    lotId: a.string(),
    lotStatus: a.string(),
    deliveredQuantity: a.integer(),
    historyJson: a.string(),
  }),
  ApprovedRequirementListResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    itemsJson: a.string().required(),
    nextToken: a.string(),
  }),
  PublishRequirementResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    requirementJson: a.string(),
  }),
  OrganisationMembershipResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    membershipJson: a.string(),
  }),
  OrganisationApplicationListResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    applicationsJson: a.string().required(),
  }),
  LiveContributionResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    contributionJson: a.string(),
    requirementJson: a.string(),
  }),
  LiveContributionListResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    itemsJson: a.string().required(),
  }),
  LiveBatchResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    batchJson: a.string(),
    requirementJson: a.string(),
    contributionJson: a.string(),
  }),
  LiveBatchListResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    batchesJson: a.string().required(),
  }),
  SlotAvailabilityResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    scheduleJson: a.string().required(),
  }),
  ExternalDonationResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    donationJson: a.string(),
    requirementJson: a.string(),
  }),
  ExternalDonationListResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    itemsJson: a.string().required(),
  }),
  HandoverCredentialIssueResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    handoverCode: a.string(),
    expiresAtIso: a.string(),
    operationKind: a.string(),
    recipientName: a.string(),
  }),
  HandoverInspectionResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    operationKind: a.string(),
    targetKind: a.string(),
    targetId: a.string(),
    referenceNumber: a.string(),
    expectedItem: a.string(),
    expectedQuantity: a.integer(),
    sendingParty: a.string(),
    recipient: a.string(),
    intendedRecipientId: a.string(),
    expiresAtIso: a.string(),
  }),
  VerifiedHandoverResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    batchJson: a.string(),
    requirementJson: a.string(),
    contributionJson: a.string(),
    auditJson: a.string(),
  }),
  SupplyMatchingPlanResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    planJson: a.string(),
  }),
  MultiBatchAllocationResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    batchesJson: a.string(),
    requirementsJson: a.string(),
    contributionJson: a.string(),
  }),
  MidRouteReplanPreviewResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    previewJson: a.string(),
  }),
  OpsReliabilitySummaryResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    summaryJson: a.string(),
  }),
  PrivateNotificationItem: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    id: a.string(),
    eventId: a.string(),
    recipientSub: a.string(),
    kind: a.string(),
    category: a.string(),
    referenceNumber: a.string(),
    title: a.string(),
    body: a.string(),
    createdAtIso: a.string(),
    read: a.boolean(),
    readAtIso: a.string(),
    destinationPath: a.string(),
    version: a.integer(),
  }),
  PrivateNotificationListResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    itemsJson: a.string().required(),
    unreadCount: a.integer().required(),
  }),
  PrivateNotificationBulkResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    updatedCount: a.integer().required(),
  }),
  OperationalRecoveryResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    batchJson: a.string(),
    requirementJson: a.string(),
    recoveryPlanJson: a.string(),
    reportJson: a.string(),
  }),
  getPublicDiscovery: a.query()
    .returns(a.ref('PublicDiscoveryResult'))
    .authorization(allow => [allow.guest(), allow.authenticated('identityPool'), allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listApprovedRequirements: a.query()
    .arguments({
      category: a.string(),
      limit: a.integer(),
      nextToken: a.string(),
      originLat: a.float(),
      originLng: a.float(),
      originQuery: a.string(),
      radiusKm: a.float(),
    })
    .returns(a.ref('ApprovedRequirementListResult'))
    .authorization(allow => [allow.guest(), allow.authenticated('identityPool'), allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  publishApprovedRequirement: a.mutation()
    .arguments({
      operationId: a.string().required(),
      shelterId: a.string().required(),
      category: a.string().required(),
      itemTitle: a.string().required(),
      quantity: a.integer().required(),
      conditionAccepted: a.string().required(),
      urgency: a.string().required(),
      deadlineLabel: a.string().required(),
      description: a.string(),
      area: a.string(),
      unit: a.string(),
      directDeliveryAllowed: a.boolean(),
      instructions: a.string(),
    })
    .returns(a.ref('PublishRequirementResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listShelterRequirements: a.query()
    .arguments({
      shelterId: a.string().required(),
    })
    .returns(a.ref('ApprovedRequirementListResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  getMyMembershipStatus: a.query()
    .returns(a.ref('OrganisationMembershipResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  submitOrganisationApplication: a.mutation()
    .arguments({
      operationId: a.string().required(),
      role: a.string().required(),
      organisationName: a.string().required(),
      registrationNumber: a.string(),
      serviceArea: a.string().required(),
      acceptedCategories: a.string().array().required(),
      addressPrivacy: a.string(),
      representativeName: a.string().required(),
      representativeTitle: a.string().required(),
      contactPhone: a.string(),
      verificationDocumentName: a.string().required(),
      verificationDocKey: a.string(),
    })
    .returns(a.ref('OrganisationMembershipResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listOrganisationApplications: a.query()
    .arguments({
      statusFilter: a.string(),
      limit: a.integer(),
    })
    .returns(a.ref('OrganisationApplicationListResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  reviewOrganisationApplication: a.mutation()
    .arguments({
      operationId: a.string().required(),
      applicantSub: a.string().required(),
      decision: a.string().required(),
      expectedVersion: a.integer().required(),
      reviewerNote: a.string(),
      approvedShelterIds: a.string().array(),
    })
    .returns(a.ref('OrganisationMembershipResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  submitLiveContribution: a.mutation()
    .arguments({
      operationId: a.string().required(),
      requirementId: a.string().required(),
      expectedReqVersion: a.integer().required(),
      method: a.string().required(),
      destinationId: a.string().required(),
      condition: a.string().required(),
      quantity: a.integer().required(),
      slotDate: a.string().required(),
      slotTime: a.string().required(),
      donorName: a.string(),
    })
    .returns(a.ref('LiveContributionResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listMyContributions: a.query()
    .arguments({ limit: a.integer() })
    .returns(a.ref('LiveContributionListResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listIncomingContributions: a.query()
    .arguments({
      destinationId: a.string().required(),
      limit: a.integer(),
    })
    .returns(a.ref('LiveContributionListResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  recordContributionIntake: a.mutation()
    .arguments({
      operationId: a.string().required(),
      contributionId: a.string().required(),
      expectedVersion: a.integer().required(),
      acceptedQuantity: a.integer().required(),
      shortfallReason: a.string(),
    })
    .returns(a.ref('LiveBatchResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listOrgInventoryBatches: a.query()
    .arguments({
      orgId: a.string().required(),
      limit: a.integer(),
    })
    .returns(a.ref('LiveBatchListResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  deliverAllocatedBatch: a.mutation()
    .arguments({
      operationId: a.string().required(),
      batchId: a.string().required(),
      expectedVersion: a.integer().required(),
      action: a.string().required(),
      deliveredQuantity: a.integer(),
      disputedQuantity: a.integer(),
      note: a.string(),
    })
    .returns(a.ref('LiveBatchResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  assignHubStockToRequirement: a.mutation()
    .arguments({
      operationId: a.string().required(),
      orgId: a.string().required(),
      requirementId: a.string().required(),
      expectedReqVersion: a.integer().required(),
      quantity: a.integer().required(),
    })
    .returns(a.ref('LiveBatchResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  resolveBatchDispute: a.mutation()
    .arguments({
      operationId: a.string().required(),
      batchId: a.string().required(),
      expectedVersion: a.integer().required(),
      resolution: a.string().required(),
      note: a.string(),
    })
    .returns(a.ref('LiveBatchResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  reviseRequirementDemand: a.mutation()
    .arguments({
      operationId: a.string().required(),
      requirementId: a.string().required(),
      expectedVersion: a.integer().required(),
      requested: a.integer(),
      status: a.string(),
      category: a.string(),
      itemTitle: a.string(),
      unit: a.string(),
      conditionAccepted: a.string(),
      urgency: a.string(),
      deadlineLabel: a.string(),
      directDeliveryAllowed: a.boolean(),
      instructions: a.string(),
    })
    .returns(a.ref('PublishRequirementResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  recordExternalDonation: a.mutation()
    .arguments({
      operationId: a.string().required(),
      requirementId: a.string().required(),
      expectedVersion: a.integer().required(),
      sourceLabel: a.string().required(),
      quantity: a.integer().required(),
      note: a.string(),
    })
    .returns(a.ref('ExternalDonationResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listShelterExternalDonations: a.query()
    .arguments({
      shelterId: a.string().required(),
      limit: a.integer(),
    })
    .returns(a.ref('ExternalDonationListResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  issueHandoverCredential: a.mutation()
    .arguments({
      operationId: a.string().required(),
      targetKind: a.string().required(),
      targetId: a.string().required(),
      ttlSeconds: a.integer(),
    })
    .returns(a.ref('HandoverCredentialIssueResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  inspectHandoverCredential: a.query()
    .arguments({
      code: a.string().required(),
      expectedRecipientId: a.string(),
    })
    .returns(a.ref('HandoverInspectionResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  commitVerifiedHandover: a.mutation()
    .arguments({
      operationId: a.string().required(),
      targetKind: a.string().required(),
      targetId: a.string().required(),
      expectedVersion: a.integer().required(),
      verificationMode: a.string().required(),
      handoverCode: a.string(),
      manualFallbackReason: a.string(),
      expectedRecipientId: a.string(),
      acceptedQuantity: a.integer().required(),
      disputedQuantity: a.integer(),
      shortfallReason: a.string(),
      note: a.string(),
    })
    .returns(a.ref('VerifiedHandoverResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  getContributionTracking: a.query()
    .arguments({
      contributionId: a.string().required(),
    })
    .returns(a.ref('LiveContributionResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  explainSupplyMatching: a.query()
    .arguments({
      orgId: a.string().required(),
      category: a.string().required(),
      availableUnits: a.integer().required(),
      condition: a.string(),
      itemSize: a.string(),
      transportMode: a.string(),
      earliestArrivalHours: a.integer(),
      weightsJson: a.string(),
    })
    .returns(a.ref('SupplyMatchingPlanResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  commitExplainableAllocation: a.mutation()
    .arguments({
      operationId: a.string().required(),
      orgId: a.string().required(),
      allocationsJson: a.string().required(),
    })
    .returns(a.ref('MultiBatchAllocationResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  previewMidRouteReplan: a.query()
    .arguments({
      batchId: a.string().required(),
      condition: a.string(),
      itemSize: a.string(),
      transportMode: a.string(),
    })
    .returns(a.ref('MidRouteReplanPreviewResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  commitMidRouteReplan: a.mutation()
    .arguments({
      operationId: a.string().required(),
      batchId: a.string().required(),
      expectedBatchVersion: a.integer().required(),
      sourceRequirementId: a.string().required(),
      expectedSourceVersion: a.integer().required(),
      allocationsJson: a.string().required(),
    })
    .returns(a.ref('MultiBatchAllocationResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  getOpsReliabilitySummary: a.query()
    .arguments({
      orgId: a.string(),
    })
    .returns(a.ref('OpsReliabilitySummaryResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  rerouteBatchToRequirement: a.mutation()
    .arguments({
      operationId: a.string().required(),
      batchId: a.string().required(),
      expectedBatchVersion: a.integer().required(),
      targetRequirementId: a.string().required(),
      expectedTargetVersion: a.integer().required(),
    })
    .returns(a.ref('LiveBatchResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  expireOverdueWork: a.mutation()
    .arguments({
      operationId: a.string().required(),
      contributionId: a.string().required(),
      nowIsoOverride: a.string(),
    })
    .returns(a.ref('LiveContributionResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  listMyNotifications: a.query()
    .arguments({
      limit: a.integer(),
    })
    .returns(a.ref('PrivateNotificationListResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  markNotificationRead: a.mutation()
    .arguments({
      notificationId: a.string().required(),
    })
    .returns(a.ref('PrivateNotificationItem'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  markAllNotificationsRead: a.mutation()
    .returns(a.ref('PrivateNotificationBulkResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  publishPrivateNotification: a.mutation()
    .arguments({
      eventId: a.string().required(),
      recipientSub: a.string().required(),
      kind: a.string().required(),
      referenceNumber: a.string().required(),
      title: a.string().required(),
      body: a.string().required(),
      destinationPath: a.string().required(),
    })
    .returns(a.ref('PrivateNotificationItem'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  onPrivateNotification: a.subscription()
    .for(a.ref('publishPrivateNotification'))
    .arguments({
      recipientSub: a.string().required(),
    })
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.custom({ entry: './notificationSubscription.js' })),
  reportOperationalRecovery: a.mutation()
    .arguments({
      operationId: a.string().required(),
      action: a.string().required(),
      batchId: a.string(),
      expectedVersion: a.integer(),
      reason: a.string(),
      usableQuantity: a.integer(),
      damagedQuantity: a.integer(),
      reopensAtIso: a.string(),
      departureCutoffIso: a.string(),
      reportId: a.string(),
      orgId: a.string(),
      targetName: a.string(),
      referenceId: a.string(),
    })
    .returns(a.ref('OperationalRecoveryResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  getSlotAvailability: a.query()
    .arguments({
      destinationId: a.string().required(),
      dayCount: a.integer(),
    })
    .returns(a.ref('SlotAvailabilityResult'))
    .authorization(allow => [allow.guest(), allow.authenticated('identityPool'), allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  updateLiveContribution: a.mutation()
    .arguments({
      operationId: a.string().required(),
      contributionId: a.string().required(),
      expectedVersion: a.integer().required(),
      action: a.string().required(),
      newSlotDate: a.string(),
      newSlotTime: a.string(),
    })
    .returns(a.ref('LiveContributionResult'))
    .authorization(allow => [allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  getRun: a.query()
    .arguments({
      orgId: a.string(),
      shiftId: a.string(),
      eventOffset: a.integer(),
      eventLimit: a.integer(),
    })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  exportShift: a.query()
    .arguments({ orgId: a.string(), shiftId: a.string() })
    .returns(a.ref('ShiftExportResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  restoreShift: a.mutation()
    .arguments({ orgId: a.string(), shiftId: a.string().required(), backupJson: a.string().required() })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(['Coordinator'])])
    .handler(a.handler.function(dispatch)),
  previewSplit: a.query()
    .arguments({ bundleId: a.string().required(), shelterId: a.string().required(), orgId: a.string(), shiftId: a.string() })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(['Volunteer'])])
    .handler(a.handler.function(dispatch)),
  previewCombinedPlan: a.query()
    .arguments({
      bundleId: a.string().required(),
      shelterId: a.string().required(),
      destinationShelterId: a.string().required(),
      orgId: a.string(),
      shiftId: a.string(),
    })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(['Volunteer'])])
    .handler(a.handler.function(dispatch)),
  inspectHandoffCode: a.query()
    .arguments({
      code: a.string().required(),
      shelterId: a.string(),
      orgId: a.string(),
      shiftId: a.string(),
    })
    .returns(a.ref('HandoffInspection'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  getDonorPledgeStatus: a.query()
    .arguments({
      pledgeId: a.string().required(),
      orgId: a.string(),
      shiftId: a.string(),
    })
    .returns(a.ref('DonorPledgeStatusResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  runCommand: a.mutation()
    .arguments({
      operationId: a.string().required(),
      version: a.integer().required(),
      action: a.string().required(),
      orgId: a.string(),
      shiftId: a.string(),
      bundleId: a.string(),
      shelterId: a.string(),
      requestedTotal: a.integer(),
      destinationShelterId: a.string(),
      returnReason: a.string(),
      returnedQuantity: a.integer(),
      item: a.string(),
      quantity: a.integer(),
      urgency: a.string(),
      hubName: a.string(),
      distanceKm: a.float(),
      managerGroup: a.string(),
      splitQuantity: a.integer(),
      claimId: a.string(),
      acceptingUntil: a.string(),
      temporarilyClosed: a.boolean(),
      reason: a.string(),
      acceptedQuantity: a.integer(),
      discrepancyStatus: a.string(),
      exceptionKey: a.string(),
      pickupHours: a.string(),
      landmark: a.string(),
      gateNotes: a.string(),
      lotId: a.string(),
      memberId: a.string(),
      displayName: a.string(),
      memberRole: a.string(),
      assignedHubIds: a.string().array(),
      assignedShelterIds: a.string().array(),
      nextShiftId: a.string(),
      shiftLabel: a.string(),
      physicalCount: a.integer(),
      pilotMode: a.string(),
      entrancePin: a.string(),
      handoffCode: a.string(),
      dockSlotId: a.string(),
      pledgeId: a.string(),
    })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
})

export type Schema = ClientSchema<typeof schema>

export const data = defineData({ schema, authorizationModes: { defaultAuthorizationMode: 'userPool' } })
