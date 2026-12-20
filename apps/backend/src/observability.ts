export type LogOutcome =
  | 'OK'
  | 'FORBIDDEN'
  | 'INVALID_INPUT'
  | 'CONFLICT'
  | 'UNAVAILABLE'
  | 'ERROR'
  | 'EXPIRED_CODE'
  | 'DUPLICATE_HANDOFF'
  | 'WRONG_RECIPIENT'

const SENSITIVE_KEY_PATTERN =
  /phone|mobile|email|token|handoverCode|handoffCode|otp|pin|password|secret|verificationDoc|address|directions|representative|donorName|donorSub|contactPhone/i

export function redactSensitiveValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value
  if (typeof value === 'string') {
    if (value.length > 160) return `${value.slice(0, 157)}...`
    if (/HND-[A-Z0-9]{4,}/i.test(value)) return '[REDACTED_CREDENTIAL]'
    return value
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    return value.slice(0, 8).map(item => redactSensitiveValue(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]'
      } else {
        out[key] = redactSensitiveValue(entry, depth + 1)
      }
    }
    return out
  }
  return '[UNSERIALIZABLE]'
}

export interface StructuredOperationLog {
  namespace: 'Raahat/Reliability'
  timestamp: string
  operationType: string
  operationId: string | null
  durationMs: number
  outcome: LogOutcome | string
  metricName?: string
  detail?: Record<string, unknown>
}

export function buildStructuredOperationLog(input: {
  operationType: string
  operationId?: string | null
  durationMs: number
  outcome: string
  detail?: Record<string, unknown>
}): StructuredOperationLog {
  const safeOpId =
    typeof input.operationId === 'string' && /^[a-zA-Z0-9-_]{4,80}$/.test(input.operationId.trim())
      ? input.operationId.trim()
      : null
  const metricName =
    input.outcome === 'CONFLICT'
      ? 'TransactionConflict'
      : input.operationType === 'runExpirySweep' && (input.outcome === 'ERROR' || input.outcome === 'UNAVAILABLE')
        ? 'ExpirySweepFailure'
        : input.outcome === 'ERROR' || input.outcome === 'UNAVAILABLE'
          ? 'OperationFailure'
          : undefined

  return {
    namespace: 'Raahat/Reliability',
    timestamp: new Date().toISOString(),
    operationType: input.operationType,
    operationId: safeOpId,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    outcome: input.outcome,
    ...(metricName ? { metricName } : {}),
    ...(input.detail ? { detail: redactSensitiveValue(input.detail) as Record<string, unknown> } : {}),
  }
}

export function emitStructuredOperationLog(
  input: {
    operationType: string
    operationId?: string | null
    durationMs: number
    outcome: string
    detail?: Record<string, unknown>
  },
  sink: { log: (line: string) => void; error: (line: string) => void } = console,
): StructuredOperationLog {
  const record = buildStructuredOperationLog(input)
  const serialized = JSON.stringify(record)
  if (record.outcome === 'ERROR' || record.outcome === 'UNAVAILABLE') {
    sink.error(serialized)
  } else {
    sink.log(serialized)
  }
  return record
}
