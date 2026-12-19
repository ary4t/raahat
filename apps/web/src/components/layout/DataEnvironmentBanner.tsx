import { AlertTriangle, Cloud, FlaskConical, RefreshCw } from 'lucide-react'
import { usePlatform } from '../../lib/platform-store.tsx'
import { Button } from '../ui/Button.tsx'

export function DataEnvironmentBanner({ compact = false }: { compact?: boolean }) {
  const {
    cloudConfigured,
    dataMode,
    setDataMode,
    simulateOutage,
    setSimulateOutage,
    liveRequirementsState,
    refreshLiveRequirements,
  } = usePlatform()

  if (dataMode === 'practice') {
    return (
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[13px] text-[var(--ink-primary)] ${
          compact ? '' : 'mb-5'
        }`}
      >
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-[var(--tertiary)]" />
          <span>
            <strong>Practice environment</strong> · Sample records stored on this device only (not shared live AWS data).
          </span>
        </div>
        {cloudConfigured && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDataMode('live')}
          >
            Return to live AWS
          </Button>
        )}
      </div>
    )
  }

  if (liveRequirementsState.status === 'unavailable') {
    return (
      <div
        role="alert"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--error-ink)]/30 bg-[var(--error-bg)] px-4 py-3 text-[13.5px] text-[var(--error-ink)] ${
          compact ? '' : 'mb-5'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-semibold">Live AWS requirements unavailable</div>
            <p className="mt-0.5 text-[12.5px]">
              {liveRequirementsState.error || 'Could not reach AWS AppSync.'} Sample records are hidden so outage states stay honest.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {simulateOutage && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSimulateOutage(false)}
            >
              End simulated outage
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => void refreshLiveRequirements()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Retry live sync
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDataMode('practice')}
          >
            Open practice mode
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--tint-mint)]/55 px-3.5 py-2 text-[12.5px] text-[var(--ink-secondary)] ${
        compact ? '' : 'mb-5'
      }`}
    >
      <div className="flex items-center gap-2">
        <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--accent-mint)]" />
        <span>
          <strong className="text-[var(--ink-primary)]">Live AWS directory</strong> ·{' '}
          {liveRequirementsState.status === 'loading'
            ? 'Loading approved needs from AppSync…'
            : `${liveRequirementsState.items.length} approved live need${liveRequirementsState.items.length === 1 ? '' : 's'} synced`}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void refreshLiveRequirements()}
          className="inline-flex min-h-[30px] items-center gap-1 rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
        >
          <RefreshCw className="h-3 w-3" />
          Refresh
        </button>
        <button
          type="button"
          onClick={() => setDataMode('practice')}
          className="inline-flex min-h-[30px] items-center rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)] cursor-pointer hover:text-[var(--ink-primary)]"
        >
          Practice mode
        </button>
      </div>
    </div>
  )
}
