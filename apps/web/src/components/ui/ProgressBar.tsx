import { useI18nOptional } from '../../lib/i18n.tsx'

interface ProgressBarProps {
  total: number
  confirmed: number
  promised?: number
  inTransit?: number
  label?: string
  showLegend?: boolean
  showBreakdown?: boolean
  className?: string
}

export function ProgressBar({
  total,
  confirmed,
  promised = 0,
  inTransit = 0,
  label,
  showLegend = false,
  showBreakdown = true,
  className = '',
}: ProgressBarProps) {
  const { lang, t } = useI18nOptional()
  const fmt = (n: number) => new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : 'en-IN').format(n)
  const safeTotal = Math.max(0, total)
  const safeConfirmed = Math.min(safeTotal, Math.max(0, confirmed))
  const combinedIncoming = Math.max(0, promised) + Math.max(0, inTransit)
  const safeIncoming = Math.min(Math.max(0, safeTotal - safeConfirmed), combinedIncoming)
  const remaining = Math.max(0, safeTotal - safeConfirmed - safeIncoming)
  const physicallyOutstanding = Math.max(0, safeTotal - safeConfirmed)

  const confirmedPct = safeTotal > 0 ? Math.round((safeConfirmed / safeTotal) * 100) : 0
  const incomingPct = safeTotal > 0 ? Math.round((safeIncoming / safeTotal) * 100) : 0
  const incomingLabel =
    inTransit > 0 && promised === 0
      ? `${fmt(safeIncoming)} ${t('progress.incomingLabel')}`
      : `${fmt(safeIncoming)} ${t('progress.promisedLabel')}`

  const receivedPhrase =
    lang === 'hi'
      ? `${fmt(safeTotal)} में से ${fmt(safeConfirmed)} ${t('progress.receivedLabel')}`
      : `${fmt(safeConfirmed)} of ${fmt(safeTotal)} ${t('progress.receivedLabel')}`

  const ariaValueText = `${receivedPhrase} (${confirmedPct}%), ${incomingLabel}, ${fmt(remaining)} ${t('progress.openLabel')}, ${fmt(physicallyOutstanding)} ${t('progress.outstandingLabel')}`

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
          <span className="font-medium text-[var(--ink-secondary)]">{label}</span>
          <span className="font-mono tabular-nums text-[var(--ink-primary)]">{receivedPhrase}</span>
        </div>
      )}

      <div
        role="progressbar"
        aria-label={label ?? 'Supply fulfilment progress'}
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={safeConfirmed}
        aria-valuetext={ariaValueText}
        className="flex h-2.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--surface-container)]"
      >
        {confirmedPct > 0 && (
          <div
            className="h-full bg-[var(--accent-mint)] transition-all duration-300"
            style={{ width: `${confirmedPct}%` }}
          />
        )}
        {incomingPct > 0 && (
          <div
            className="h-full bg-[var(--accent-yellow)] transition-all duration-300"
            style={{ width: `${incomingPct}%` }}
          />
        )}
      </div>

      {showLegend && (
        <div className="mt-2 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent-mint)]" />
              <span className="font-medium text-[var(--ink-primary)]">{receivedPhrase}</span>
            </span>
            {safeIncoming > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
                <span>{incomingLabel}</span>
              </span>
            )}
            <span className="ml-auto font-mono text-[11.5px] font-semibold tabular-nums text-[var(--primary)]">
              {fmt(remaining)} {t('progress.openLabel')}
            </span>
          </div>
          {showBreakdown && safeTotal > 0 && (
            <p className="text-[11.5px] text-[var(--ink-tertiary)]">
              {confirmedPct}% {t('progress.arrivedLabel')} · {fmt(physicallyOutstanding)} {t('progress.outstandingLabel')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
