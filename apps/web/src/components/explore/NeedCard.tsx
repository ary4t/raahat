import type { MouseEvent } from 'react'
import { ArrowRight, CalendarClock, MapPin } from 'lucide-react'
import { formatDistanceLabel } from '@raahat/workflow'
import { useI18nOptional } from '../../lib/i18n.tsx'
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
  onQuickSaveReturn?: () => void
}

export function NeedCard({ need, selected = false, onSelectCard, onQuickSaveReturn }: NeedCardProps) {
  const { navigate } = useRouter()
  const { t } = useI18nOptional()
  const remaining = remainingOpenForRequirement(need)
  const pipeline = need.promised + need.reserved + need.inTransit
  const shelterProfileUrl = `/shelters/${need.shelterId}`
  const contributeUrl = `${ROUTES.donate}?shelter=${encodeURIComponent(need.shelterId)}&need=${encodeURIComponent(need.id)}`
  const urgency = URGENCY_BADGE[need.urgency]
  const urgencyLabel = t(`status.${need.urgency}`)
  const isFulfilled = remaining <= 0

  const handleCardClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('a, button')) return
    if (onSelectCard) {
      onSelectCard()
      return
    }
    onQuickSaveReturn?.()
    navigate(shelterProfileUrl)
  }

  const distanceText =
    need.addressPrivacy === 'protected'
      ? t('need.protectedArea')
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
        <Link
          to={shelterProfileUrl}
          onClick={() => onQuickSaveReturn?.()}
          className="block relative h-36 sm:h-40 w-full overflow-hidden bg-[var(--surface-container-low)]"
        >
          <img
            src={need.imageUrl}
            alt={need.imageAlt}
            width={1080}
            height={720}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
            loading="lazy"
          />
          <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={isFulfilled ? 'verified' : urgency.tone} showDot={!isFulfilled}>
              {isFulfilled ? t('need.fulfilledJustNow') : urgencyLabel}
            </StatusBadge>
            <VerificationBadge status={need.verificationStatus} compact />
          </div>
          <span className="absolute right-2.5 bottom-2.5 rounded-[var(--radius-pill)] bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {need.category}
          </span>
        </Link>

        <div className="p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-1 font-medium truncate max-w-full">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
              <span className="truncate">{need.area}</span>
            </span>
            {distanceText && (
              <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
                {distanceText}
              </span>
            )}
          </div>

          <h2 className="mt-1.5 text-[16.5px] font-semibold leading-snug text-[var(--ink-primary)]">
            <Link
              to={shelterProfileUrl}
              onClick={() => onQuickSaveReturn?.()}
              className="text-inherit no-underline hover:text-[var(--primary)]"
            >
              {need.itemTitle}
            </Link>
          </h2>
          <p className="mt-0.5 text-[13px] font-medium text-[var(--ink-secondary)] truncate">{need.shelterName}</p>

          <ProgressBar
            className="mt-3"
            total={need.requested}
            confirmed={need.received}
            promised={pipeline}
            showLegend
          />

          <p className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)]">
            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-tertiary)]" />
            <span>{need.deadlineLabel}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3.5 py-3 sm:px-4">
        <Link
          to={shelterProfileUrl}
          onClick={() => onQuickSaveReturn?.()}
          className="editorial-link text-[13px] font-medium"
        >
          {t('need.viewShelter')}
        </Link>
        {isFulfilled ? (
          <Button
            to={`${ROUTES.ngos}?q=${encodeURIComponent(need.category)}`}
            variant="secondary"
            size="sm"
          >
            {t('need.seeAlternatives')}
          </Button>
        ) : (
          <Button to={contributeUrl} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
            {t('need.iCanHelp')}
          </Button>
        )}
      </div>
    </Card>
  )
}
