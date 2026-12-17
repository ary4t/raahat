import { a, defineData, defineFunction, type ClientSchema } from '@aws-amplify/backend'
import { dispatchGroups } from '../../src/dispatch-ledger'

export const dispatch = defineFunction({ entry: './handler.ts', resourceGroupName: 'data' })

const schema = a.schema({
  DispatchResult: a.customType({
    ok: a.boolean().required(),
    code: a.string().required(),
    message: a.string().required(),
    snapshot: a.string().required(),
  }),
  getRun: a.query()
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
  runCommand: a.mutation()
    .arguments({
      operationId: a.string().required(),
      version: a.integer().required(),
      action: a.string().required(),
      bundleId: a.string(),
      shelterId: a.string(),
    })
    .returns(a.ref('DispatchResult'))
    .authorization(allow => [allow.groups(dispatchGroups)])
    .handler(a.handler.function(dispatch)),
})

export type Schema = ClientSchema<typeof schema>

export const data = defineData({ schema, authorizationModes: { defaultAuthorizationMode: 'userPool' } })
