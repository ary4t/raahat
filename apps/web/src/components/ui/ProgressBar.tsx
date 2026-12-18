interface ProgressBarProps {
  total: number
  confirmed: number
  promised?: number
  label?: string
  showLegend?: boolean
  className?: string
}

export function ProgressBar({
  total,
  confirmed,
  promised = 0,
  label,
  showLegend = false,
  className = '',
}: ProgressBarProps) {
  const safeTotal = Math.max(0, total)
  const safeConfirmed = Math.min(safeTotal, Math.max(0, confirmed))
  const safePromised = Math.min(Math.max(0, safeTotal - safeConfirmed), Math.max(0, promised))
  const remaining = Math.max(0, safeTotal - safeConfirmed - safePromised)

  const confirmedPct = safeTotal > 0 ? Math.round((safeConfirmed / safeTotal) * 100) : 0
  const promisedPct = safeTotal > 0 ? Math.round((safePromised / safeTotal) * 100) : 0

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
          <span className="font-medium text-[var(--ink-secondary)]">{label}</span>
          <span className="font-mono tabular-nums text-[var(--ink-primary)]">
            {safeConfirmed}/{safeTotal}
          </span>
        </div>
      )}

      <div
        role="progressbar"
        aria-label={label ?? 'Fulfillment progress'}
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={safeConfirmed}
        className="flex h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--surface-container)]"
      >
        {confirmedPct > 0 && (
          <div
            className="h-full bg-[var(--accent-mint)] transition-all duration-300"
            style={{ width: `${confirmedPct}%` }}
          />
        )}
        {promisedPct > 0 && (
          <div
            className="h-full bg-[var(--accent-yellow)] transition-all duration-300"
            style={{ width: `${promisedPct}%` }}
          />
        )}
      </div>

      {showLegend && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent-mint)]" />
            <span>{safeConfirmed} received</span>
          </span>
          {safePromised > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
              <span>{safePromised} promised</span>
            </span>
          )}
          <span className="ml-auto font-mono tabular-nums text-[var(--ink-primary)]">
            {remaining} still needed
          </span>
        </div>
      )}
    </div>
  )
}
