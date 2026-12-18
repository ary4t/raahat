import { AlertTriangle, Clock, ShieldCheck } from 'lucide-react'
import type { VerificationState } from '../../lib/public-data.ts'
import { StatusBadge } from './StatusBadge.tsx'

export function VerificationBadge({
  status,
  compact = false,
}: {
  status: VerificationState
  compact?: boolean
}) {
  if (status === 'verified') {
    return (
      <StatusBadge tone="verified" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
        Verified
      </StatusBadge>
    )
  }

  if (status === 'action_required') {
    return (
      <StatusBadge tone="critical" icon={<AlertTriangle className="h-3.5 w-3.5" />}>
        {compact ? 'Action needed' : 'Action Required'}
      </StatusBadge>
    )
  }

  return (
    <StatusBadge tone="pending" icon={<Clock className="h-3.5 w-3.5" />}>
      {compact ? 'Pending' : 'Pending Verification'}
    </StatusBadge>
  )
}
