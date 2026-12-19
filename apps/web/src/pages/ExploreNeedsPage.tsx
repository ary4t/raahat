import { useMemo, useState } from 'react'
import { ArrowRight, ChevronDown, ChevronUp, LayoutGrid, Map as MapIcon, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useI18n } from '../lib/i18n.tsx'
import { usePlatform } from '../lib/platform-store.tsx'
import {
  NEED_CATEGORIES,
  type NeedCategory,
  type NeedUrgency,
} from '../lib/public-data.ts'
import { ROUTES, useRouter } from '../lib/router.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody } from '../components/ui/Card.tsx'
import { DataEnvironmentBanner } from '../components/layout/DataEnvironmentBanner.tsx'
import { FilterChips, type FilterOption } from '../components/ui/FilterChips.tsx'
import { SearchInput } from '../components/ui/SearchInput.tsx'
import { SkeletonCard } from '../components/ui/Skeleton.tsx'
import { ExploreMapView } from '../components/explore/ExploreMapView.tsx'
import { NeedCard } from '../components/explore/NeedCard.tsx'

type CategoryFilter = 'All' | NeedCategory
type DistanceFilter = 'all' | '3' | '5' | '10'
type UrgencyFilter = 'all' | 'critical' | 'urgent_or_critical'
type DeadlineFilter = 'all' | '48' | '168'
type SortMode = 'nearest' | 'urgent' | 'recent'
type ViewMode = 'list' | 'map'

const URGENCY_RANK: Record<NeedUrgency, number> = {
  critical: 0,
  urgent: 1,
  normal: 2,
}

export function ExploreNeedsPage() {
  const { searchParams } = useRouter()
  const { t } = useI18n()
  const { dataMode, liveRequirementsState, publicRequirements, refreshLiveRequirements } = usePlatform()
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '')
  const [locationQuery, setLocationQuery] = useState(() => searchParams.get('loc') ?? '')
  const [category, setCategory] = useState<CategoryFilter>('All')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [distance, setDistance] = useState<DistanceFilter>('all')
  const [urgency, setUrgency] = useState<UrgencyFilter>('all')
  const [deadline, setDeadline] = useState<DeadlineFilter>('all')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [sortBy, setSortBy] = useState<SortMode>('nearest')
  const [viewMode, setViewMode] = useState<ViewMode>('list')

  const activeAdvancedCount =
    (distance !== 'all' ? 1 : 0) +
    (urgency !== 'all' ? 1 : 0) +
    (deadline !== 'all' ? 1 : 0) +
    (verifiedOnly ? 1 : 0)

  const matchesNonCategory = useMemo(() => {
    const q = query.trim().toLowerCase()
    return publicRequirements.filter(item => {
      if (q) {
        const hay = `${item.shelterName} ${item.area} ${item.category} ${item.itemTitle}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      const loc = locationQuery.trim().toLowerCase()
      if (loc) {
        const locHay = `${item.area} ${item.shelterName}`.toLowerCase()
        if (!locHay.includes(loc)) return false
      }
      if (distance !== 'all') {
        const maxKm = Number(distance)
        if (item.distanceKm === null || item.distanceKm > maxKm) return false
      }
      if (urgency === 'critical' && item.urgency !== 'critical') return false
      if (urgency === 'urgent_or_critical' && item.urgency === 'normal') return false
      if (deadline !== 'all' && item.deadlineHours > Number(deadline)) return false
      if (verifiedOnly && !item.verified) return false
    return true
    })
  }, [publicRequirements, query, locationQuery, distance, urgency, deadline, verifiedOnly])

  const categoryOptions: Array<FilterOption<CategoryFilter>> = useMemo(() => {
    return [
      { id: 'All', label: 'All Needs', count: matchesNonCategory.length },
      ...NEED_CATEGORIES.map(cat => ({
        id: cat,
        label: cat,
        count: matchesNonCategory.filter(item => item.category === cat).length,
      })),
    ]
  }, [matchesNonCategory])

  const visibleNeeds = useMemo(() => {
    const filtered =
      category === 'All' ? matchesNonCategory : matchesNonCategory.filter(item => item.category === category)

    return [...filtered].sort((a, b) => {
      if (sortBy === 'nearest') {
        return (a.distanceKm ?? 999) - (b.distanceKm ?? 999)
      }
      if (sortBy === 'urgent') {
        const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]
        return rankDiff !== 0 ? rankDiff : a.deadlineHours - b.deadlineHours
      }
      return a.addedDaysAgo - b.addedDaysAgo
    })
  }, [matchesNonCategory, category, sortBy])

  const resetAll = () => {
    setQuery('')
    setLocationQuery('')
    setCategory('All')
    setDistance('all')
    setUrgency('all')
    setDeadline('all')
    setVerifiedOnly(false)
  }

  const ngoFallbackQuery = category !== 'All' ? category : query.trim()

  return (
    <div className="container-grid py-10 sm:py-12">
      <DataEnvironmentBanner />
      <div className="max-w-2xl">
        <p className="type-eyebrow text-[var(--ink-tertiary)]">{t('explore.eyebrow')}</p>
        <h1 className="type-h2 mt-1.5 text-[var(--ink-primary)]">{t('explore.title')}</h1>
        <p className="type-body mt-2 text-[var(--ink-secondary)]">
          Search by neighbourhood, shelter name, or item category. Confirmed receipts and promised donations are shown
          separately so you always see what is still needed.
        </p>
      </div>

      {/* Search + Category Chips */}
      <div className="mt-7 space-y-4">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search location, shelter name, or item (e.g. blankets, Kashmere Gate)…"
          aria-label="Search shelter needs by location, shelter name, or category"
        />

        {locationQuery && (
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3 py-1 font-medium text-[var(--primary)]">
              Location filter: {locationQuery}
              <button
                type="button"
                onClick={() => setLocationQuery('')}
                aria-label="Clear location filter"
                className="ml-1 rounded-full px-1 text-[12px] font-bold hover:bg-[var(--primary)] hover:text-white cursor-pointer"
              >
                ×
              </button>
            </span>
          </div>
        )}

        <FilterChips
          options={categoryOptions}
          selected={category}
          onSelect={setCategory}
          ariaLabel="Filter needs by category"
        />
      </div>

      {/* Toolbar: Advanced Filter Toggle, Sort & List/Map Switch */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border-subtle)] py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setFiltersOpen(open => !open)}
            aria-expanded={filtersOpen}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-sm)] border px-3.5 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
              filtersOpen || activeAdvancedCount > 0
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Filters</span>
            {activeAdvancedCount > 0 && (
              <span className="rounded-full bg-[var(--primary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--on-primary)]">
                {activeAdvancedCount}
              </span>
            )}
            {filtersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          <span role="status" aria-live="polite" className="text-[13px] text-[var(--ink-tertiary)]">
            Showing <strong className="font-semibold text-[var(--ink-primary)]">{visibleNeeds.length}</strong>{' '}
            {visibleNeeds.length === 1 ? 'requirement' : 'requirements'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 text-[13px] text-[var(--ink-secondary)]">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as SortMode)}
              aria-label="Sort shelter requirements"
              className="min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-[13.5px] font-medium text-[var(--ink-primary)] cursor-pointer"
            >
              <option value="nearest">Nearest first</option>
              <option value="urgent">Most urgent</option>
              <option value="recent">Recently added</option>
            </select>
          </label>

          <div
            role="group"
            aria-label="View mode"
            className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-xs)] px-3 text-[13px] font-medium transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-xs)] px-3 text-[13px] font-medium transition-colors cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Map</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Advanced Filters */}
      {filtersOpen && (
        <Card className="mt-4" padding="md">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-[var(--ink-secondary)]">Distance</span>
              <select
                value={distance}
                onChange={e => setDistance(e.target.value as DistanceFilter)}
                className="min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                <option value="all">Any distance</option>
                <option value="3">Within 3 km</option>
                <option value="5">Within 5 km</option>
                <option value="10">Within 10 km</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-[var(--ink-secondary)]">Urgency</span>
              <select
                value={urgency}
                onChange={e => setUrgency(e.target.value as UrgencyFilter)}
                className="min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                <option value="all">All urgencies</option>
                <option value="critical">Critical only</option>
                <option value="urgent_or_critical">Urgent &amp; Critical</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-[var(--ink-secondary)]">Deadline</span>
              <select
                value={deadline}
                onChange={e => setDeadline(e.target.value as DeadlineFilter)}
                className="min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                <option value="all">Any deadline</option>
                <option value="48">Within 48 hours</option>
                <option value="168">Within this week</option>
              </select>
            </label>

            <div className="flex flex-col justify-end gap-2">
              <label className="inline-flex min-h-[42px] items-center gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={e => setVerifiedOnly(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span>Verified organisations only</span>
              </label>
            </div>
          </div>

          {activeAdvancedCount > 0 && (
            <div className="mt-4 flex justify-end border-t border-[var(--border-subtle)] pt-3">
              <Button variant="ghost" size="sm" onClick={resetAll} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
                Reset all filters
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Results Area or Meaningful Empty / Outage State */}
      <div className="mt-7">
        {dataMode === 'live' && liveRequirementsState.status === 'loading' ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : dataMode === 'live' && liveRequirementsState.status === 'unavailable' ? (
          <Card variant="outlined" padding="lg" className="text-center">
            <CardBody className="mx-auto max-w-xl">
              <h2 className="type-h3 text-[var(--ink-primary)]">Live shelter needs could not be loaded</h2>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                {liveRequirementsState.error} Practice records are intentionally kept separate so failed live queries never show sample supplies as active needs.
              </p>
              <div className="mt-5 flex justify-center">
                <Button variant="primary" size="md" onClick={() => void refreshLiveRequirements()}>
                  Retry live requirements
                </Button>
              </div>
            </CardBody>
          </Card>
        ) : visibleNeeds.length === 0 ? (
          <Card variant="tinted" tint="sky" padding="lg" className="text-center">
            <CardBody className="mx-auto max-w-xl">
              <h2 className="type-h3 text-[var(--ink-primary)]">
                No nearby shelter matches
                {category !== 'All' ? ` ${category.toLowerCase()}` : ''}
                {query.trim() ? ` for "${query.trim()}"` : ''} right now
              </h2>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                Try expanding your search distance, clearing active filters, or dropping supplies off at a verified NGO
                collection centre that accepts{' '}
                {category !== 'All' ? category.toLowerCase() : 'community donations'} on behalf of shelters.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {distance !== 'all' && (
                  <Button variant="primary" size="md" onClick={() => setDistance('all')}>
                    Expand distance to any
                  </Button>
                )}
                <Button variant="secondary" size="md" onClick={resetAll} leftIcon={<RotateCcw className="h-4 w-4" />}>
                  Remove all filters
                </Button>
                <Button
                  to={ngoFallbackQuery ? `${ROUTES.ngos}?q=${encodeURIComponent(ngoFallbackQuery)}` : ROUTES.ngos}
                  variant="outline"
                  size="md"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Explore nearby NGOs{category !== 'All' ? ` accepting ${category}` : ''}
                </Button>
              </div>
            </CardBody>
          </Card>
        ) : viewMode === 'map' ? (
          <ExploreMapView needs={visibleNeeds} />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleNeeds.map(need => (
              <NeedCard key={need.id} need={need} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
