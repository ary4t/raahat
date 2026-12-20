import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, MapPin, Shield, ShieldCheck } from 'lucide-react'
import { formatDistanceLabel, projectCoordinatesToMap } from '@raahat/workflow'
import { usePlatform, type PlatformRequirement } from '../../lib/platform-store.tsx'
import type { NeedUrgency } from '../../lib/public-data.ts'
import { ROUTES } from '../../lib/router.tsx'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../ui/Card.tsx'
import { ProgressBar } from '../ui/ProgressBar.tsx'
import { StatusBadge, type StatusTone } from '../ui/StatusBadge.tsx'

const PIN_TONE: Record<NeedUrgency, string> = {
  critical: 'bg-[var(--accent-coral)] text-white',
  urgent: 'bg-[var(--accent-yellow)] text-[#1C1B19]',
  normal: 'bg-[var(--primary)] text-[var(--on-primary)]',
}

const URGENCY_TONE: Record<NeedUrgency, { label: string; tone: StatusTone }> = {
  critical: { label: 'Critical', tone: 'critical' },
  urgent: { label: 'Urgent', tone: 'urgent' },
  normal: { label: 'Open', tone: 'active' },
}

interface ExploreMapViewProps {
  needs: PlatformRequirement[]
  selectedId?: string
  onSelectNeed?: (id: string) => void
  splitSideBySide?: boolean
}

export function ExploreMapView({
  needs,
  selectedId: controlledId,
  onSelectNeed,
  splitSideBySide = false,
}: ExploreMapViewProps) {
  const { origin } = usePlatform()
  const [internalId, setInternalId] = useState<string>(() => needs[0]?.id ?? '')
  const selectedId = controlledId !== undefined && controlledId !== '' ? controlledId : internalId

  const selectNeed = (id: string) => {
    setInternalId(id)
    onSelectNeed?.(id)
  }

  useEffect(() => {
    if (!needs.some(n => n.id === selectedId) && needs[0]?.id) {
      setInternalId(needs[0].id)
      onSelectNeed?.(needs[0].id)
    }
  }, [needs, selectedId, onSelectNeed])

  const plottableNeeds = useMemo(
    () => needs.filter(n => n.addressPrivacy !== 'protected' && n.publicCoordinates),
    [needs],
  )
  const protectedNeeds = useMemo(
    () => needs.filter(n => n.addressPrivacy === 'protected' || !n.publicCoordinates),
    [needs],
  )

  const projectedPositions = useMemo(
    () =>
      projectCoordinatesToMap(
        plottableNeeds.map(n => ({ id: n.id, coords: n.publicCoordinates })),
        origin?.coords ?? null,
      ),
    [plottableNeeds, origin?.coords],
  )

  const activeNeed = needs.find(n => n.id === selectedId) ?? needs[0]

  return (
    <div className={splitSideBySide ? 'space-y-4' : 'grid gap-5 lg:grid-cols-[1.25fr_0.75fr]'}>
      {/* Neighbourhood Interactive Map Canvas */}
      <div className="relative min-h-[340px] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] shadow-[var(--shadow-card)] sm:min-h-[400px]">
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="h-full w-full opacity-55"
        >
          <defs>
            <pattern id="raahat-map-grid" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M 10 0 L 0 0 0 10" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="0.35" />
            </pattern>
          </defs>
          <rect width="100" height="100" fill="url(#raahat-map-grid)" />
          <path d="M 8 22 Q 48 34, 88 26" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.9" />
          <path d="M 18 76 Q 54 58, 90 66" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.9" />
          <path d="M 62 6 C 65 32, 72 60, 76 96" fill="none" stroke="var(--primary)" strokeOpacity="0.22" strokeWidth="2.2" />
        </svg>

        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]/90 px-3 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] backdrop-blur-xs">
            {origin
              ? `Pins arranged relative to ${origin.label} · click to highlight card`
              : 'Select a shelter pin to highlight its requirement card'}
          </div>
          {protectedNeeds.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]/95 px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)]">
              <Shield className="h-3 w-3 text-[var(--primary)]" />
              {protectedNeeds.length} protected shelter{protectedNeeds.length > 1 ? 's' : ''} omitted from pin coords
            </span>
          )}
        </div>

        {plottableNeeds.map((need, index) => {
          const isSelected = activeNeed?.id === need.id
          const pos = projectedPositions[need.id] ?? need.mapPosition
          const offsetX =
            index % 2 === 1 && plottableNeeds.some((m, i) => i < index && m.shelterId === need.shelterId) ? 5 : 0
          return (
            <button
              key={need.id}
              type="button"
              onClick={() => selectNeed(need.id)}
              aria-label={`${need.shelterName} — ${need.itemTitle}`}
              aria-pressed={isSelected}
              style={{
                left: `${Math.min(90, pos.x + offsetX)}%`,
                top: `${pos.y}%`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-[12px] font-semibold shadow-md transition-transform cursor-pointer ${
                PIN_TONE[need.urgency]
              } ${isSelected ? 'z-20 scale-110 ring-3 ring-[var(--surface-container-lowest)]' : 'z-10 hover:scale-105'}`}
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline max-w-[120px] truncate">{need.category}</span>
            </button>
          )
        })}
      </div>

      {/* Selected Shelter Requirement Summary */}
      {activeNeed && (
        <Card className="flex flex-col justify-between">
          <div>
            <div className="overflow-hidden rounded-[var(--radius-md)] bg-[var(--surface-container-low)]">
              <img
                src={activeNeed.imageUrl}
                alt={activeNeed.imageAlt}
                className="aspect-[16/9] w-full object-cover"
              />
            </div>

            <CardHeader className="mt-4">
              <StatusBadge tone={URGENCY_TONE[activeNeed.urgency].tone} showDot>
                {URGENCY_TONE[activeNeed.urgency].label}
              </StatusBadge>
              {activeNeed.verified && (
                <StatusBadge tone="verified" icon={<ShieldCheck className="h-3 w-3" />}>
                  Verified
                </StatusBadge>
              )}
            </CardHeader>

            <CardBody>
              <h2 className="type-h3 text-[var(--ink-primary)]">{activeNeed.itemTitle}</h2>
              <p className="mt-1 text-[14px] font-medium text-[var(--ink-secondary)]">{activeNeed.shelterName}</p>
              <p className="mt-0.5 text-[13px] text-[var(--ink-tertiary)]">
                {activeNeed.area}
                {activeNeed.addressPrivacy === 'protected'
                  ? ' · Approximate neighbourhood · address protected'
                  : typeof activeNeed.distanceKm === 'number'
                    ? ` · ${formatDistanceLabel(activeNeed.distanceKm, activeNeed.distanceKind ?? 'straight_line_estimate')}`
                    : ''}
              </p>

              <ProgressBar
                className="mt-4"
                total={activeNeed.requested}
                confirmed={activeNeed.received}
                promised={activeNeed.promised + activeNeed.reserved + activeNeed.inTransit}
                label={`${activeNeed.requested} requested`}
                showLegend
              />
            </CardBody>
          </div>

          <CardFooter>
            <Button to={`/shelters/${activeNeed.shelterId}`} variant="secondary" size="sm">
              Shelter profile
            </Button>
            <Button
              to={`${ROUTES.donate}?shelter=${encodeURIComponent(activeNeed.shelterId)}&need=${encodeURIComponent(activeNeed.id)}`}
              variant="primary"
              size="sm"
              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
            >
              I can help
            </Button>
          </CardFooter>
        </Card>
      )}
    </div>
  )
}
