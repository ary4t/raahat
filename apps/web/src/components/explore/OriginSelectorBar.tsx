import { useState, type FormEvent } from 'react'
import { Compass, Loader2, MapPin, X } from 'lucide-react'
import { PRESET_ORIGINS } from '@raahat/workflow'
import { usePlatform } from '../../lib/platform-store.tsx'
import { Alert } from '../ui/Alert.tsx'
import { Button } from '../ui/Button.tsx'
import { SearchInput } from '../ui/SearchInput.tsx'

interface OriginSelectorBarProps {
  className?: string
  onOriginChanged?: () => void
}

/**
 * Allows visitors to choose an origin city/neighbourhood/PIN manually or request GPS permission explicitly.
 * Never fabricates distances for unrecognised addresses and keeps GPS coords session-only.
 */
export function OriginSelectorBar({ className, onOriginChanged }: OriginSelectorBarProps) {
  const {
    origin,
    originLookupError,
    originLoadingGps,
    applyManualOrigin,
    selectPresetOrigin,
    requestGpsOrigin,
    clearOrigin,
  } = usePlatform()
  const [manualText, setManualText] = useState('')

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!manualText.trim()) {
      clearOrigin()
      onOriginChanged?.()
      return
    }
    applyManualOrigin(manualText)
    onOriginChanged?.()
  }

  return (
    <div
      className={[
        'rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5 sm:p-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)]">
          <MapPin className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <span>
            {origin
              ? `Distances from: ${origin.label}`
              : 'Choose your city, neighbourhood, or PIN to calculate straight-line distances'}
          </span>
        </div>
        {origin && (
          <div className="flex items-center gap-2">
            <span className="rounded-[var(--radius-pill)] bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--primary)]">
              {origin.source === 'gps' ? 'GPS · straight-line estimate' : 'Straight-line estimate'}
            </span>
            <button
              type="button"
              onClick={() => {
                setManualText('')
                clearOrigin()
                onOriginChanged?.()
              }}
              className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3 w-3" />
              Clear origin
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex-1">
          <SearchInput
            value={manualText}
            onChange={setManualText}
            placeholder="Enter city, neighbourhood, or 6-digit PIN (e.g. Hamirpur, 177001, Delhi, 201301)…"
            aria-label="Origin city, neighbourhood, or PIN code"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="secondary" size="sm">
            Set location
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={originLoadingGps}
            onClick={() => void requestGpsOrigin()}
            leftIcon={
              originLoadingGps ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Compass className="h-3.5 w-3.5" />
              )
            }
          >
            {originLoadingGps ? 'Locating…' : 'Use my location'}
          </Button>
        </div>
      </form>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ink-tertiary)]">
        <span>Quick origins:</span>
        {PRESET_ORIGINS.map(preset => {
          const active = origin?.id === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setManualText(preset.label)
                selectPresetOrigin(preset.id)
                onOriginChanged?.()
              }}
              aria-pressed={active}
              className={`rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-[12px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {preset.label}
            </button>
          )
        })}
      </div>

      {originLookupError && (
        <Alert tone="warning" className="mt-3" title="Location note">
          {originLookupError}
        </Alert>
      )}
    </div>
  )
}
