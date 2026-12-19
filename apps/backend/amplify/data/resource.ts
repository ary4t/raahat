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
  }),
  PublishRequirementResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    requirementJson: a.string(),
  }),
  getPublicDiscovery: a.query()
    .returns(a.ref('PublicDiscoveryResult'))
    .authorization(allow => [allow.guest(), allow.authenticated('identityPool'), allow.authenticated()])
    .handler(a.handler.function(dispatch)),
  listApprovedRequirements: a.query()
    .arguments({
      category: a.string(),
      limit: a.integer(),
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
    })
    .returns(a.ref('PublishRequirementResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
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
