import { useState, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../../lib/auth.tsx'
import { usePlatform, type IssueCategory } from '../../lib/platform-store.tsx'
import { Button } from './Button.tsx'
import { Card } from './Card.tsx'

const ISSUE_CATEGORIES: Array<{ value: IssueCategory; label: string }> = [
  { value: 'missing_items', label: 'Missing items' },
  { value: 'damaged_donations', label: 'Damaged donations' },
  { value: 'unavailable_recipient', label: 'Unavailable recipient' },
  { value: 'suspicious_organisation', label: 'Suspicious organisation' },
  { value: 'failed_delivery', label: 'Failed delivery' },
]

export function IssueReportForm({
  targetName,
  referenceId,
  defaultCategory = 'missing_items',
  onClose,
}: {
  targetName: string
  referenceId?: string
  defaultCategory?: IssueCategory
  onClose?: () => void
}) {
  const { user, onboardingProfile } = useAuth()
  const { reportPlatformIssue } = usePlatform()
  const [category, setCategory] = useState<IssueCategory>(defaultCategory)
  const [description, setDescription] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!description.trim()) return
    reportPlatformIssue({
      category,
      targetName,
      referenceId,
      description,
      reportedBy: onboardingProfile?.fullName || user?.email || 'Community visitor',
    })
    setSubmitted(true)
  }

  if (submitted) {
    return (
      <Card variant="tinted" tint="mint" padding="md">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-mint)]" />
          <div>
            <p className="font-semibold text-[var(--ink-primary)]">Issue report recorded</p>
            <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
              Coordinators have been notified about {targetName}. Thank you for helping keep Raahat trustworthy.
            </p>
            {onClose && (
              <Button variant="secondary" size="sm" className="mt-3" onClick={onClose}>
                Close
              </Button>
            )}
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card variant="tinted" tint="peach" padding="md">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-[14.5px] font-semibold text-[var(--ink-primary)]">
          <AlertTriangle className="h-4.5 w-4.5 text-[var(--accent-coral)]" />
          Report a problem · {targetName}
        </p>
        {onClose && (
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <label className="block text-[13px] font-medium text-[var(--ink-primary)]">
          Issue type
          <select
            value={category}
            onChange={e => setCategory(e.target.value as IssueCategory)}
            className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
          >
            {ISSUE_CATEGORIES.map(c => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[13px] font-medium text-[var(--ink-primary)]">
          What happened?
          <textarea
            rows={2}
            required
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Share clear details so a coordinator can review or reroute…"
            className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] p-2.5 text-[13.5px]"
          />
        </label>

        <div className="flex justify-end">
          <Button type="submit" variant="danger" size="sm">
            Submit report
          </Button>
        </div>
      </form>
    </Card>
  )
}
