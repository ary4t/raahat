import type { ReactNode } from 'react'

export type StatusTone = 'verified' | 'pending' | 'urgent' | 'critical' | 'active' | 'fulfilled' | 'neutral'

interface StatusBadgeProps {
  tone?: StatusTone
  children: ReactNode
  icon?: ReactNode
  showDot?: boolean
  className?: string
}

const TONE_CLASSES: Record<StatusTone, string> = {
  verified: 'bg-[var(--tint-mint)] text-[var(--accent-mint)] border-[var(--accent-mint)]/25',
  fulfilled: 'bg-[var(--tint-mint)] text-[var(--accent-mint)] border-[var(--accent-mint)]/25',
  active: 'bg-[var(--tint-sky)] text-[var(--primary)] border-[var(--primary)]/25',
  pending: 'bg-[var(--tint-amber)] text-[var(--tertiary)] border-[var(--tertiary)]/25',
  urgent: 'bg-[var(--tint-peach)] text-[var(--accent-coral)] border-[var(--accent-coral)]/25',
  critical: 'bg-[var(--error-bg)] text-[var(--error-ink)] border-[var(--error-ink)]/25',
  neutral: 'bg-[var(--surface-container-low)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
}

export function StatusBadge({
  tone = 'neutral',
  children,
  icon,
  showDot = false,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-[12px] font-semibold leading-5 ${TONE_CLASSES[tone]} ${className}`}
    >
      {showDot && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  )
}
