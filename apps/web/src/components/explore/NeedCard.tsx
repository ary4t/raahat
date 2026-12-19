import type { MouseEvent } from 'react'
import { ArrowRight, CalendarClock, MapPin } from 'lucide-react'
import { formatDistanceLabel } from '@raahat/workflow'
import { remainingOpenForRequirement, type PlatformRequirement } from '../../lib/platform-store.tsx'
import type { NeedUrgency } from '../../lib/public-data.ts'
import { Link, ROUTES, useRouter } from '../../lib/router.tsx'
import { Button } from '../ui/Button.tsx'
import { Card } from '../ui/Card.tsx'
import { ProgressBar } from '../ui/ProgressBar.tsx'
import { StatusBadge, type StatusTone } from '../ui/StatusBadge.tsx'
import { VerificationBadge } from '../ui/VerificationBadge.tsx'

const URGENCY_BADGE: Record<NeedUrgency, { label: string; tone: StatusTone }> = {
  critical: { label: 'Critical', tone: 'critical' },
  urgent: { label: 'Urgent', tone: 'urgent' },
  normal: { label: 'Open', tone: 'active' },
}

interface NeedCardProps {
  need: PlatformRequirement
  selected?: boolean
  onSelectCard?: () => void
}

export function NeedCard({ need, selected = false, onSelectCard }: NeedCardProps) {
  const { navigate } = useRouter()
  const remaining = remainingOpenForRequirement(need)
  const pipeline = need.promised + need.reserved + need.inTransit
  const shelterProfileUrl = `/shelters/${need.shelterId}`
  const contributeUrl = `${ROUTES.donate}?shelter=${encodeURIComponent(need.shelterId)}&need=${encodeURIComponent(need.id)}`
  const urgency = URGENCY_BADGE[need.urgency]

  const handleCardClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('a, button')) return
    if (onSelectCard) {
      onSelectCard()
      return
    }
    navigate(shelterProfileUrl)
  }

  const distanceText =
    need.addressPrivacy === 'protected'
      ? 'Area only · address protected'
      : typeof need.distanceKm === 'number'
        ? formatDistanceLabel(need.distanceKm, need.distanceKind ?? 'straight_line_estimate')
        : null

  return (
    <Card
      padding="none"
      interactive
      onClick={handleCardClick}
      className={`flex h-full cursor-pointer flex-col justify-between overflow-hidden ${
        selected ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/30' : ''
      }`}
    >
      <div>
        <Link to={shelterProfileUrl} className="block relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-container-low)]">
          <img
            src={need.imageUrl}
            alt={need.imageAlt}
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
            loading="lazy"
          />
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={urgency.tone} showDot>
              {urgency.label}
            </StatusBadge>
            <VerificationBadge status={need.verificationStatus} compact />
          </div>
          <span className="absolute right-3 bottom-3 rounded-[var(--radius-pill)] bg-black/65 px-2.5 py-0.5 text-[11.5px] font-medium text-white backdrop-blur-xs">
            {need.category}
          </span>
        </Link>

        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1 font-medium">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
              <span>{need.area}</span>
            </span>
            {distanceText && (
              <span className="font-mono text-[11.5px] text-[var(--ink-tertiary)]">
                {distanceText}
              </span>
            )}
          </div>

          <h2 className="mt-2 text-[18px] font-semibold leading-snug text-[var(--ink-primary)]">
            <Link to={shelterProfileUrl} className="text-inherit no-underline hover:text-[var(--primary)]">
              {need.itemTitle}
            </Link>
          </h2>
          <p className="mt-0.5 text-[14px] font-medium text-[var(--ink-secondary)]">{need.shelterName}</p>

          <dl className="mt-3 grid grid-cols-3 gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3 py-2 text-center">
            <div>
              <dt className="text-[11px] text-[var(--ink-tertiary)]">Requested</dt>
              <dd className="font-mono text-[14px] font-semibold tabular-nums text-[var(--ink-primary)]">
                {need.requested}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--ink-tertiary)]">Received</dt>
              <dd className="font-mono text-[14px] font-semibold tabular-nums text-[var(--accent-mint)]">
                {need.received}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--ink-tertiary)]">Remaining</dt>
              <dd className="font-mono text-[14px] font-semibold tabular-nums text-[var(--primary)]">
                {remaining}
              </dd>
            </div>
          </dl>

          <ProgressBar
            className="mt-3.5"
            total={need.requested}
            confirmed={need.received}
            promised={pipeline}
            showLegend
          />

          <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-[var(--ink-secondary)]">
            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-tertiary)]" />
            <span>{need.deadlineLabel}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-3.5">
        <Link to={shelterProfileUrl} className="editorial-link text-[13.5px] font-medium">
          View shelter
        </Link>
        <Button to={contributeUrl} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
          I can help
        </Button>
      </div>
    </Card>
  )
}
