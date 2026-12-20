import { util, extensions } from '@aws-appsync/utils'

export function request() {
  return { payload: null }
}

export function response(ctx) {
  const callerSub = ctx.identity?.sub
  const targetSub = ctx.args?.recipientSub
  if (!callerSub || !targetSub || callerSub !== targetSub) {
    util.unauthorized()
  }
  extensions.setSubscriptionFilter(
    util.transform.toSubscriptionFilter({
      recipientSub: { eq: callerSub },
    }),
  )
  return null
}
