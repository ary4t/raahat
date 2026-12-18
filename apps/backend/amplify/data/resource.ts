import { a, defineData, defineFunction, type ClientSchema } from '@aws-amplify/backend'
import { dispatchGroups } from '../../src/dispatch-ledger'

export const dispatch = defineFunction({ entry: './handler.ts', resourceGroupName: 'data' })

const schema = a.schema({
  SplitPlan: a.customType({
    version: a.integer().required(),
    bundleId: a.string().required(),
    sourceShelterId: a.string().required(),
    sourceQuantity: a.integer().required(),
    destinationShelterId: a.string().required(),
    destinationQuantity: a.integer().required(),
  }),
  DispatchResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    snapshot: a.string().required(),
    plan: a.ref('SplitPlan'),
  }),
  PublicDiscoveryResult: a.customType({
    ok: a.boolean().required(),
    version: a.integer().required(),
    snapshot: a.string().required(),
  }),
  getPublicDiscovery: a.query()
    .returns(a.ref('PublicDiscoveryResult'))
    .authorization(allow => [allow.guest(), allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  getRun: a.query()
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  previewSplit: a.query()
    .arguments({ bundleId: a.string().required(), shelterId: a.string().required() })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(['Volunteer'])])
    .handler(a.handler.function(dispatch)),
  runCommand: a.mutation()
    .arguments({
      operationId: a.string().required(),
      version: a.integer().required(),
      action: a.string().required(),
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
      receivedQuantity: a.integer(),
      missingQuantity: a.integer(),
      temporarilyClosed: a.boolean(),
      acceptingUntil: a.string(),
      gateNotes: a.string(),
      priorityReason: a.string(),
      exceptionId: a.string(),
      exceptionDecision: a.string(),
    })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  ShiftPageResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    eventsJson: a.string().required(),
    nextCursor: a.integer(),
    totalCount: a.integer().required(),
  }),
  ShiftCommandResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    workspaceJson: a.string().required(),
    receiptJson: a.string(),
  }),
  getShiftEvents: a.query()
    .arguments({
      orgIdHint: a.string(),
      shiftId: a.string(),
      cursor: a.integer(),
      limit: a.integer(),
    })
    .returns(a.ref('ShiftPageResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  runShiftCommand: a.mutation()
    .arguments({
      operationId: a.string().required(),
      expectedVersion: a.integer().required(),
      orgIdHint: a.string(),
      commandJson: a.string().required(),
    })
    .returns(a.ref('ShiftCommandResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
})

export type Schema = ClientSchema<typeof schema>

export const data = defineData({ schema, authorizationModes: { defaultAuthorizationMode: 'userPool' } })
