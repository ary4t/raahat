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
  remainingOpen: number
  urgency: NeedUrgency
  deadlineLabel: string
  description?: string
  verified: boolean
  verificationStatus: 'verified'
  status: 'active'
  version: number
  updatedAt: string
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
  }) => Promise<{
    ok: boolean
    code: string
    message: string
    requirementJson: string | null
  }>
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
  }
}
