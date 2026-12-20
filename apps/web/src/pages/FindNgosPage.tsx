import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Building2, Clock, LayoutGrid, Map as MapIcon, MapPin } from 'lucide-react'
import { computeOriginDistance, formatDistanceLabel, projectCoordinatesToMap } from '@raahat/workflow'
import {
  NEARBY_COLLECTION_CENTRES,
  NEED_CATEGORIES,
  type CollectionCentreSummary,
  type NeedCategory,
} from '../lib/public-data.ts'
import { useI18n } from '../lib/i18n.tsx'
import { usePlatform } from '../lib/platform-store.tsx'
import { Link, ROUTES, useRouter } from '../lib/router.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { FilterChips, type FilterOption } from '../components/ui/FilterChips.tsx'
import { SearchInput } from '../components/ui/SearchInput.tsx'
import { VerificationBadge } from '../components/ui/VerificationBadge.tsx'
import { OriginSelectorBar } from '../components/explore/OriginSelectorBar.tsx'

type NgoCategoryFilter = 'All' | NeedCategory

export function FindNgosPage() {
  const { searchParams } = useRouter()
  const { t } = useI18n()
  const { origin } = usePlatform()
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '')
  const [category, setCategory] = useState<NgoCategoryFilter>('All')
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list')

  const centresWithDistance = useMemo(() => {
    return NEARBY_COLLECTION_CENTRES.map(ngo => {
      const { distanceKm, distanceKind } = computeOriginDistance(
        origin?.coords ?? null,
        ngo.publicCoordinates ?? null,
        'public',
      )
      return { ...ngo, distanceKm, distanceKind }
    })
  }, [origin?.coords])

  const matchingByQuery = useMemo(() => {
    const q = query.trim().toLowerCase()
    return centresWithDistance.filter(ngo => {
      if (!q) return true
      const hay = [
        ngo.name,
        ngo.area,
        ngo.about,
        ...ngo.acceptedCategories,
        ...ngo.searchKeywords,
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [centresWithDistance, query])

  const categoryOptions: Array<FilterOption<NgoCategoryFilter>> = useMemo(() => {
    return [
      { id: 'All', label: 'All Centres', count: matchingByQuery.length },
      ...NEED_CATEGORIES.map(cat => ({
        id: cat,
        label: cat,
        count: matchingByQuery.filter(n => n.acceptedCategories.includes(cat)).length,
      })),
    ]
  }, [matchingByQuery])

  const visibleNgos = useMemo(() => {
    const list =
      category === 'All'
        ? matchingByQuery
        : matchingByQuery.filter(ngo => ngo.acceptedCategories.includes(category))
    return [...list].sort((a, b) => {
      const da = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY
      const db = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY
      return da - db || a.name.localeCompare(b.name)
    })
  }, [matchingByQuery, category])

  const [selectedId, setSelectedId] = useState<string>(() => visibleNgos[0]?.id ?? '')

  useEffect(() => {
    if (!visibleNgos.some(n => n.id === selectedId)) {
      setSelectedId(visibleNgos[0]?.id ?? '')
    }
  }, [visibleNgos, selectedId])

  const selectedNgo = visibleNgos.find(n => n.id === selectedId) ?? visibleNgos[0]
  const projectedNgos = useMemo(
    () =>
      projectCoordinatesToMap(
        visibleNgos.map(n => ({ id: n.id, coords: n.publicCoordinates })),
        origin?.coords ?? null,
      ),
    [visibleNgos, origin?.coords],
  )

  return (
    <div className="container-stage py-10 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="type-eyebrow text-[var(--ink-tertiary)]">{t('ngos.eyebrow')}</p>
          <h1 className="type-h2 mt-1.5 text-[var(--ink-primary)]">{t('ngos.title')}</h1>
          <p className="type-body mt-2 text-[var(--ink-secondary)]">
            Cannot deliver directly to a shelter? Drop items at an NGO hub below—once accepted, they handle sorting and
            onward delivery.
          </p>
        </div>

        {/* Full-Width Mobile List / Map Toggle */}
        <div
          role="group"
          aria-label="Mobile view mode"
          className="grid w-full grid-cols-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-0.5 lg:hidden"
        >
          <button
            type="button"
            onClick={() => setMobileView('list')}
            aria-pressed={mobileView === 'list'}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-xs)] px-3 text-[13px] font-medium cursor-pointer ${
              mobileView === 'list'
                ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>List</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileView('map')}
            aria-pressed={mobileView === 'map'}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-xs)] px-3 text-[13px] font-medium cursor-pointer ${
              mobileView === 'map'
                ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>Map</span>
          </button>
        </div>
      </div>

      {/* Origin + Search by items accepted + Category chips */}
      <div className="mt-6 space-y-4">
        <OriginSelectorBar />
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search by items you want to donate (e.g. winter clothes, blankets, dry food) or area…"
          aria-label="Search NGOs by accepted items or location"
        />
        <FilterChips
          options={categoryOptions}
          selected={category}
          onSelect={setCategory}
          ariaLabel="Filter NGOs by accepted item category"
        />
      </div>

      {visibleNgos.length === 0 ? (
        <Card variant="tinted" tint="sky" padding="lg" className="mt-8 text-center">
          <CardBody className="mx-auto max-w-lg">
            <h2 className="type-h3 text-[var(--ink-primary)]">No collection centres matched your search</h2>
            <p className="mt-2 text-[14.5px] text-[var(--ink-secondary)]">
              Try clearing your search or checking all accepted categories to see nearby drop-off hubs.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button
                variant="primary"
                onClick={() => {
                  setQuery('')
                  setCategory('All')
                }}
              >
                Show all NGOs
              </Button>
              <Button to={ROUTES.explore} variant="secondary">
                Browse shelter needs
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        <div className="mt-7 grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
          {/* Scrollable NGO List (always visible on desktop, toggled on mobile) */}
          <div
            className={`space-y-4 lg:max-h-[640px] lg:overflow-y-auto lg:pr-2 ${
              mobileView === 'map' ? 'hidden lg:block' : 'block'
            }`}
          >
            {visibleNgos.map(ngo => {
              const isSelected = selectedNgo?.id === ngo.id
              return (
                <NgoListCard
                  key={ngo.id}
                  ngo={ngo}
                  selected={isSelected}
                  onSelect={() => setSelectedId(ngo.id)}
                />
              )
            })}
          </div>

          {/* Interactive Map Panel (always visible on desktop, toggled on mobile) */}
          <div className={`lg:sticky lg:top-24 ${mobileView === 'list' ? 'hidden lg:block' : 'block'}`}>
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-card)]">
              <div className="relative h-[320px] w-full bg-[var(--surface-container-low)] sm:h-[360px]">
                <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full opacity-55">
                  <defs>
                    <pattern id="raahat-ngo-grid" width="10" height="10" patternUnits="userSpaceOnUse">
                      <path d="M 10 0 L 0 0 0 10" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="0.35" />
                    </pattern>
                  </defs>
                  <rect width="100" height="100" fill="url(#raahat-ngo-grid)" />
                  <path d="M 10 30 Q 45 45, 88 32" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.9" />
                  <path d="M 14 70 Q 52 54, 90 72" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.9" />
                  <path d="M 60 6 C 64 34, 70 64, 76 96" fill="none" stroke="var(--primary)" strokeOpacity="0.22" strokeWidth="2.2" />
                </svg>

                <div className="absolute top-3 left-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]/90 px-3 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)]">
                  Click a hub pin or card to inspect drop-off details
                </div>

                {visibleNgos.map(ngo => {
                  const active = selectedNgo?.id === ngo.id
                  const pos = projectedNgos[ngo.id] ?? ngo.mapPosition
                  return (
                    <button
                      key={ngo.id}
                      type="button"
                      onClick={() => setSelectedId(ngo.id)}
                      aria-label={`Select ${ngo.name}`}
                      aria-pressed={active}
                      style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2.5 py-1 text-[12px] font-semibold shadow-md transition-transform cursor-pointer ${
                        active
                          ? 'z-20 scale-110 bg-[var(--primary)] text-[var(--on-primary)] ring-3 ring-[var(--surface-container-lowest)]'
                          : 'z-10 bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] border border-[var(--border-strong)] hover:scale-105'
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[110px] truncate">{ngo.name.split(' ')[0]}</span>
                    </button>
                  )
                })}
              </div>

              {selectedNgo && (
                <div className="border-t border-[var(--border-subtle)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">{selectedNgo.name}</h2>
                    <VerificationBadge
                      status={selectedNgo.verificationStatus ?? (selectedNgo.verified ? 'verified' : 'pending_verification')}
                    />
                  </div>
                  <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                    {selectedNgo.dropOffAddress}
                    {typeof selectedNgo.distanceKm === 'number'
                      ? ` · ${formatDistanceLabel(selectedNgo.distanceKm, selectedNgo.distanceKind ?? 'straight_line_estimate')}`
                      : ''}
                  </p>
                  <p className="mt-1 text-[13px] text-[var(--ink-tertiary)]">{selectedNgo.hours}</p>

                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <Button to={`/ngos/${selectedNgo.id}`} variant="secondary" size="sm">
                      View NGO profile
                    </Button>
                    <Button
                      to={`${ROUTES.donate}?ngo=${encodeURIComponent(selectedNgo.id)}&general=1&mode=supplies`}
                      variant="primary"
                      size="sm"
                      rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                    >
                      Donate here
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NgoListCard({
  ngo,
  selected,
  onSelect,
}: {
  ngo: CollectionCentreSummary
  selected: boolean
  onSelect: () => void
}) {
  return (
    <Card
      onClick={onSelect}
      interactive
      className={`cursor-pointer ${selected ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/20' : ''}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        <img
          src={ngo.imageUrl}
          alt={ngo.imageAlt}
          className="h-28 w-full shrink-0 rounded-[var(--radius-md)] object-cover sm:h-24 sm:w-28"
          loading="lazy"
        />

        <div className="min-w-0 flex-1">
          <CardHeader>
            <div>
              <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">
                <Link to={`/ngos/${ngo.id}`} className="text-inherit no-underline hover:text-[var(--primary)]">
                  {ngo.name}
                </Link>
              </h2>
              <p className="mt-0.5 inline-flex items-center gap-1 text-[13px] text-[var(--ink-secondary)]">
                <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" />
                {ngo.area}
                {typeof ngo.distanceKm === 'number'
                  ? ` · ${formatDistanceLabel(ngo.distanceKm, ngo.distanceKind ?? 'straight_line_estimate')}`
                  : ''}
              </p>
            </div>
            <VerificationBadge
              status={ngo.verificationStatus ?? (ngo.verified ? 'verified' : 'pending_verification')}
              compact
            />
          </CardHeader>

          <CardBody className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ink-secondary)]">
              <Clock className="h-3.5 w-3.5 text-[var(--ink-tertiary)]" />
              {ngo.hours} · <span className="font-medium text-[var(--primary)]">{ngo.capacityStatus}</span>
            </p>

            <div className="flex flex-wrap gap-1.5">
              {ngo.acceptedCategories.map(cat => (
                <span
                  key={cat}
                  className="rounded-[var(--radius-xs)] bg-[var(--surface-container-low)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-secondary)]"
                >
                  {cat}
                </span>
              ))}
            </div>
          </CardBody>

          <CardFooter>
            <Link to={`/ngos/${ngo.id}`} className="editorial-link text-[13.5px] font-medium">
              View NGO profile
            </Link>
            <Button
              to={`${ROUTES.donate}?ngo=${encodeURIComponent(ngo.id)}&general=1&mode=supplies`}
              variant="primary"
              size="sm"
              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
            >
              Donate here
            </Button>
          </CardFooter>
        </div>
      </div>
    </Card>
  )
}
