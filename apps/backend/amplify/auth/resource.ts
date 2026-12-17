import { defineAuth } from '@aws-amplify/backend'
import { dispatchGroups } from '../../src/dispatch-ledger'

export const auth = defineAuth({
  loginWith: { email: true },
  groups: dispatchGroups,
})
