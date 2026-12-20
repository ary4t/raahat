import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { formatDistanceLabel } from '@raahat/workflow'
import { useI18n } from '../lib/i18n.tsx'
import { remainingOpenForRequirement, usePlatform, type PlatformRequirement } from '../lib/platform-store.tsx'
import {
  NEED_CATEGORIES,
  SHELTER_SUMMARIES,
  type NeedCategory,
  type NeedUrgency,
} from '../lib/public-data.ts'
import { Link, ROUTES, useRouter } from '../lib/router.tsx'
import { Alert } from '../components/ui/Alert.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { DataEnvironmentBanner } from '../components/layout/DataEnvironmentBanner.tsx'
import { FilterChips, type FilterOption } from '../components/ui/FilterChips.tsx'
import { ProgressBar } from '../components/ui/ProgressBar.tsx'
import { SearchInput } from '../components/ui/SearchInput.tsx'
import { SkeletonCard } from '../components/ui/Skeleton.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'
import { VerificationBadge } from '../components/ui/VerificationBadge.tsx'
import { ExploreMapView } from '../components/explore/ExploreMapView.tsx'
import { NeedCard } from '../components/explore/NeedCard.tsx'
import { OriginSelectorBar } from '../components/explore/OriginSelectorBar.tsx'

type CategoryFilter = 'All' | NeedCategory
type DistanceFilter = 'all' | '5' | '10' | '25'
type UrgencyFilter = 'all' | 'critical' | 'urgent_or_critical'
type DeadlineFilter = 'all' | '48' | '168'
type UsedItemFilter = 'all' | 'accepts_used' | 'new_only'
type SortMode = 'nearest' | 'urgent' | 'recent'
type ViewMode = 'list' | 'map'
type GroupMode = 'needs' | 'shelters'

const EXPLORE_FILTER_STORAGE_KEY = 'raahat-explore-filters-v1'
const PAGE_SIZE = 6

const URGENCY_RANK: Record<NeedUrgency, number> = {
  critical: 0,
  urgent: 1,
  normal: 2,
}

interface SavedExploreFilters {
  query: string
  category: CategoryFilter
  distance: DistanceFilter
  urgency: UrgencyFilter
  deadline: DeadlineFilter
  verifiedOnly: boolean
  usedFilter: UsedItemFilter
  sortBy: SortMode
  viewMode: ViewMode
  groupBy: GroupMode
  page: number
}

function loadSavedExploreFilters(): Partial<SavedExploreFilters> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.sessionStorage.getItem(EXPLORE_FILTER_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Partial<SavedExploreFilters>) : {}
  } catch {
    return {}
  }
}

export function ExploreNeedsPage() {
  const { searchParams } = useRouter()
  const { t } = useI18n()
  const {
    dataMode,
    liveRequirementsState,
    publicRequirements,
    refreshLiveRequirements,
    origin,
    applyManualOrigin,
    clearOrigin,
  } = usePlatform()

  const hasExplicitQueryParam = searchParams.has('q') || searchParams.has('loc')
  const savedOnMount = useMemo(() => (hasExplicitQueryParam ? {} : loadSavedExploreFilters()), [hasExplicitQueryParam])

  const [query, setQuery] = useState(() => searchParams.get('q') ?? savedOnMount.query ?? '')
  const [locationQuery, setLocationQuery] = useState(() => searchParams.get('loc') ?? '')
  const [category, setCategory] = useState<CategoryFilter>(() => savedOnMount.category ?? 'All')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [distance, setDistance] = useState<DistanceFilter>(() => savedOnMount.distance ?? 'all')
  const [urgency, setUrgency] = useState<UrgencyFilter>(() => savedOnMount.urgency ?? 'all')
  const [deadline, setDeadline] = useState<DeadlineFilter>(() => savedOnMount.deadline ?? 'all')
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(() => savedOnMount.verifiedOnly ?? false)
  const [usedFilter, setUsedFilter] = useState<UsedItemFilter>(() => savedOnMount.usedFilter ?? 'all')
  const [sortBy, setSortBy] = useState<SortMode>(() => savedOnMount.sortBy ?? 'nearest')
  const [viewMode, setViewMode] = useState<ViewMode>(() => savedOnMount.viewMode ?? 'list')
  const [groupBy, setGroupBy] = useState<GroupMode>(() => savedOnMount.groupBy ?? 'needs')
  const [page, setPage] = useState<number>(() => (typeof savedOnMount.page === 'number' && savedOnMount.page >= 1 ? savedOnMount.page : 1))
  const [selectedNeedId, setSelectedNeedId] = useState<string>('')
  const [staleCheckNote, setStaleCheckNote] = useState<string>('')

  const persistFilters = useCallback(
    (overrides?: Partial<SavedExploreFilters>) => {
      if (typeof window === 'undefined') return
      try {
        const payload: SavedExploreFilters = {
          query,
          category,
          distance,
          urgency,
          deadline,
          verifiedOnly,
          usedFilter,
          sortBy,
          viewMode,
          groupBy,
          page,
          ...overrides,
        }
        window.sessionStorage.setItem(EXPLORE_FILTER_STORAGE_KEY, JSON.stringify(payload))
      } catch {
        // Ignore storage restrictions.
      }
    },
    [query, category, distance, urgency, deadline, verifiedOnly, usedFilter, sortBy, viewMode, groupBy, page],
  )

  useEffect(() => {
    persistFilters()
  }, [persistFilters])

  useEffect(() => {
    const locParam = searchParams.get('loc')
    if (locParam && locParam.trim()) {
      applyManualOrigin(locParam)
    }
  }, [searchParams, applyManualOrigin])

  const activeAdvancedCount =
    (distance !== 'all' ? 1 : 0) +
    (urgency !== 'all' ? 1 : 0) +
    (deadline !== 'all' ? 1 : 0) +
    (usedFilter !== 'all' ? 1 : 0) +
    (verifiedOnly ? 1 : 0)

  const matchesNonCategory = useMemo(() => {
    const q = query.trim().toLowerCase()
    const loc = origin ? '' : locationQuery.trim().toLowerCase()
    return publicRequirements.filter(item => {
      if (q) {
        const hay = `${item.shelterName} ${item.area} ${item.category} ${item.itemTitle}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (loc) {
        const locHay = `${item.area} ${item.shelterName}`.toLowerCase()
        if (!locHay.includes(loc)) return false
      }
      if (distance !== 'all') {
        const maxKm = Number(distance)
        if (item.addressPrivacy === 'protected' || item.distanceKm === null || item.distanceKm > maxKm) {
          return false
        }
      }
      if (urgency === 'critical' && item.urgency !== 'critical') return false
      if (urgency === 'urgent_or_critical' && item.urgency === 'normal') return false
      if (deadline !== 'all' && item.deadlineHours > Number(deadline)) return false
      if (verifiedOnly && !item.verified) return false
      if (usedFilter === 'accepts_used' && item.acceptsUsed === false) return false
      if (usedFilter === 'new_only' && item.acceptsUsed !== false) return false
      return true
    })
  }, [publicRequirements, query, locationQuery, origin, distance, urgency, deadline, verifiedOnly, usedFilter])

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
        const da = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY
        const db = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY
        return da - db || a.deadlineHours - b.deadlineHours
      }
      if (sortBy === 'urgent') {
        const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]
        return rankDiff !== 0 ? rankDiff : a.deadlineHours - b.deadlineHours
      }
      return a.addedDaysAgo - b.addedDaysAgo
    })
  }, [matchesNonCategory, category, sortBy])

  const groupedShelters = useMemo(() => {
    const map = new Map<
      string,
      {
        shelterId: string
        shelterName: string
        area: string
        distanceKm: number | null
        distanceKind: PlatformRequirement['distanceKind']
        addressPrivacy: PlatformRequirement['addressPrivacy']
        verified: boolean
        imageUrl: string
        items: PlatformRequirement[]
      }
    >()
    for (const item of visibleNeeds) {
      const existing = map.get(item.shelterId)
      if (existing) {
        existing.items.push(item)
      } else {
        const profile = SHELTER_SUMMARIES[item.shelterId]
        map.set(item.shelterId, {
          shelterId: item.shelterId,
          shelterName: item.shelterName,
          area: item.area,
          distanceKm: item.distanceKm,
          distanceKind: item.distanceKind,
          addressPrivacy: item.addressPrivacy,
          verified: item.verified,
          imageUrl: profile?.coverImageUrl ?? item.imageUrl,
          items: [item],
        })
      }
    }
    return [...map.values()]
  }, [visibleNeeds])

  const totalUnitsInMode = groupBy === 'shelters' ? groupedShelters.length : visibleNeeds.length
  const totalPages = Math.max(1, Math.ceil(totalUnitsInMode / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)

  const pagedNeeds = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return visibleNeeds.slice(start, start + PAGE_SIZE)
  }, [visibleNeeds, safePage])

  const pagedShelters = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return groupedShelters.slice(start, start + PAGE_SIZE)
  }, [groupedShelters, safePage])

  const fulfilledWhileBrowsing = useMemo(
    () => visibleNeeds.filter(item => remainingOpenForRequirement(item) <= 0),
    [visibleNeeds],
  )

  const resetAll = () => {
    setQuery('')
    setLocationQuery('')
    setCategory('All')
    setDistance('all')
    setUrgency('all')
    setDeadline('all')
    setVerifiedOnly(false)
    setUsedFilter('all')
    setGroupBy('needs')
    setPage(1)
    clearOrigin()
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(EXPLORE_FILTER_STORAGE_KEY)
    }
  }

  const handleRefreshAvailability = async () => {
    if (dataMode === 'live') {
      await refreshLiveRequirements()
      setStaleCheckNote('Availability refreshed from verified shelter records.')
      return
    }
    setStaleCheckNote('Current pledges and received quantities are up to date.')
  }

  const ngoFallbackQuery = category !== 'All' ? category : query.trim()

  return (
    <div className="container-grid py-10 sm:py-12">
      <DataEnvironmentBanner />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="type-eyebrow text-[var(--ink-tertiary)]">{t('explore.eyebrow')}</p>
          <h1 className="type-h2 mt-1.5 text-[var(--ink-primary)]">{t('explore.title')}</h1>
          <p className="type-body mt-2 text-[var(--ink-secondary)]">
            Search approved active shelter requirements. Segmented progress bars separate arrived units, promised
            items, and open units without double-counting.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleRefreshAvailability()}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh availability
        </Button>
      </div>

      {staleCheckNote && (
        <p role="status" className="mt-3 text-[12.5px] font-medium text-[var(--primary)]">
          {staleCheckNote}
        </p>
      )}

      {fulfilledWhileBrowsing.length > 0 && (
        <Alert
          tone="info"
          className="mt-4"
          title="Some items were fulfilled during browsing"
          action={
            <Button
              to={`${ROUTES.ngos}${ngoFallbackQuery ? `?q=${encodeURIComponent(ngoFallbackQuery)}` : ''}`}
              variant="secondary"
              size="sm"
            >
              Find alternative NGOs
            </Button>
          }
        >
          {fulfilledWhileBrowsing.map(item => `${item.itemTitle} (${item.shelterName})`).join(', ')} reached 0 open
          units. Choose another active need or drop off at a partner NGO hub.
        </Alert>
      )}

      {/* Origin Location & Search + Category Chips */}
      <div className="mt-6 space-y-4">
        <OriginSelectorBar onOriginChanged={() => setPage(1)} />

        <SearchInput
          value={query}
          onChange={val => {
            setQuery(val)
            setPage(1)
          }}
          placeholder="Search shelter name, neighbourhood, or item (e.g. blankets, Kashmere Gate)…"
          aria-label="Search shelter needs by location, shelter name, or category"
        />

        {locationQuery && !origin && (
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-secondary)]">
            <span className="inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3 py-1 font-medium text-[var(--primary)]">
              Text area filter: {locationQuery}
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
          onSelect={cat => {
            setCategory(cat)
            setPage(1)
          }}
          ariaLabel="Filter needs by category"
        />
      </div>

      {/* Toolbar: Advanced Filter Toggle, Grouping Choice, Sort & Mobile List/Map Switch */}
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

          <div
            role="group"
            aria-label="Grouping mode"
            className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-0.5"
          >
            <button
              type="button"
              onClick={() => {
                setGroupBy('needs')
                setPage(1)
              }}
              aria-pressed={groupBy === 'needs'}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-xs)] px-2.5 text-[12.5px] font-medium cursor-pointer ${
                groupBy === 'needs'
                  ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Individual needs</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setGroupBy('shelters')
                setViewMode('list')
                setPage(1)
              }}
              aria-pressed={groupBy === 'shelters'}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-xs)] px-2.5 text-[12.5px] font-medium cursor-pointer ${
                groupBy === 'shelters'
                  ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] shadow-xs'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Grouped by shelter</span>
            </button>
          </div>

          <span role="status" aria-live="polite" className="text-[13px] text-[var(--ink-tertiary)]">
            {groupBy === 'shelters' ? (
              <>
                Showing <strong className="font-semibold text-[var(--ink-primary)]">{groupedShelters.length}</strong>{' '}
                {groupedShelters.length === 1 ? 'shelter' : 'shelters'} ({visibleNeeds.length} needs)
              </>
            ) : (
              <>
                Showing <strong className="font-semibold text-[var(--ink-primary)]">{visibleNeeds.length}</strong>{' '}
                {visibleNeeds.length === 1 ? 'requirement' : 'requirements'}
              </>
            )}
          </span>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center">
          <label className="inline-flex items-center gap-2 text-[13px] text-[var(--ink-secondary)]">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={e => {
                setSortBy(e.target.value as SortMode)
                setPage(1)
              }}
              aria-label="Sort shelter requirements"
              className="min-h-[40px] flex-1 sm:flex-none rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-[13.5px] font-medium text-[var(--ink-primary)] cursor-pointer"
            >
              <option value="nearest">Nearest first (chosen origin)</option>
              <option value="urgent">Most urgent</option>
              <option value="recent">Recently added</option>
            </select>
          </label>

          <div
            role="group"
            aria-label="View mode"
            className="grid w-full grid-cols-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-0.5 sm:inline-flex sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-xs)] px-3 text-[13px] font-medium transition-colors cursor-pointer ${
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
              onClick={() => {
                setGroupBy('needs')
                setViewMode('map')
              }}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-xs)] px-3 text-[13px] font-medium transition-colors cursor-pointer ${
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

      {/* Collapsible Advanced Filters (includes Used-Item Condition Filter) */}
      {filtersOpen && (
        <Card className="mt-4" padding="md">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-[var(--ink-secondary)]">Distance (straight-line)</span>
              <select
                value={distance}
                onChange={e => {
                  setDistance(e.target.value as DistanceFilter)
                  setPage(1)
                }}
                className="min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                <option value="all">All distances</option>
                <option value="5">Within 5 km</option>
                <option value="10">Within 10 km</option>
                <option value="25">Within 25 km</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-[var(--ink-secondary)]">Urgency</span>
              <select
                value={urgency}
                onChange={e => {
                  setUrgency(e.target.value as UrgencyFilter)
                  setPage(1)
                }}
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
                onChange={e => {
                  setDeadline(e.target.value as DeadlineFilter)
                  setPage(1)
                }}
                className="min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                <option value="all">Any deadline</option>
                <option value="48">Within 48 hours</option>
                <option value="168">Within this week</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-[var(--ink-secondary)]">Used-item acceptance</span>
              <select
                value={usedFilter}
                onChange={e => {
                  setUsedFilter(e.target.value as UsedItemFilter)
                  setPage(1)
                }}
                className="min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                <option value="all">All conditions</option>
                <option value="accepts_used">Accepts gently used items</option>
                <option value="new_only">New or sealed only</option>
              </select>
            </label>

            <div className="flex flex-col justify-end gap-2">
              <label className="inline-flex min-h-[42px] items-center gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] text-[var(--ink-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={e => {
                    setVerifiedOnly(e.target.checked)
                    setPage(1)
                  }}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span>Verified only</span>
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
                {liveRequirementsState.error} Practice records are intentionally kept separate so failed live queries
                never show sample supplies as active needs.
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
                No shelter matches
                {category !== 'All' ? ` ${category.toLowerCase()}` : ''}
                {origin ? ` within ${distance === 'all' ? 'this region' : `${distance} km`} of ${origin.label}` : ''}
                {query.trim() ? ` for "${query.trim()}"` : ''} right now
              </h2>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                {distance !== 'all' && !origin
                  ? 'Select a city, neighbourhood, or PIN above so distances can be calculated from your origin, or choose All distances.'
                  : 'Try increasing the search radius, changing your city or neighbourhood, or dropping items off at a verified NGO collection centre.'}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {distance !== 'all' && distance !== '25' && origin && (
                  <Button variant="primary" size="md" onClick={() => setDistance('25')}>
                    Increase radius to 25 km
                  </Button>
                )}
                {distance !== 'all' && (
                  <Button variant="secondary" size="md" onClick={() => setDistance('all')}>
                    Show all distances
                  </Button>
                )}
                <Button variant="secondary" size="md" onClick={resetAll} leftIcon={<RotateCcw className="h-4 w-4" />}>
                  Change city / reset filters
                </Button>
                <Button
                  to={ngoFallbackQuery ? `${ROUTES.ngos}?q=${encodeURIComponent(ngoFallbackQuery)}` : ROUTES.ngos}
                  variant="outline"
                  size="md"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  View NGOs accepting donations
                </Button>
              </div>
            </CardBody>
          </Card>
        ) : groupBy === 'shelters' ? (
          <div className="grid gap-5 md:grid-cols-2">
            {pagedShelters.map(group => {
              const distLabel =
                group.addressPrivacy === 'protected'
                  ? 'Area only · address protected'
                  : typeof group.distanceKm === 'number'
                    ? formatDistanceLabel(group.distanceKm, group.distanceKind ?? 'straight_line_estimate')
                    : null
              return (
                <Card key={group.shelterId} padding="md" className="flex flex-col justify-between gap-4">
                  <div>
                    <CardHeader>
                      <div className="flex items-start gap-3">
                        <img
                          src={group.imageUrl}
                          alt={group.shelterName}
                          className="h-14 w-16 shrink-0 rounded-[var(--radius-sm)] object-cover"
                          loading="lazy"
                        />
                        <div>
                          <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">
                            <Link
                              to={`/shelters/${group.shelterId}`}
                              onClick={() => persistFilters()}
                              className="text-inherit no-underline hover:text-[var(--primary)]"
                            >
                              {group.shelterName}
                            </Link>
                          </h2>
                          <p className="mt-0.5 inline-flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--ink-secondary)]">
                            <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" />
                            <span>{group.area}</span>
                            {distLabel && <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">· {distLabel}</span>}
                          </p>
                        </div>
                      </div>
                      <VerificationBadge status={group.verified ? 'verified' : 'pending_verification'} compact />
                    </CardHeader>

                    <div className="mt-3 space-y-3">
                      {group.items.map(item => {
                        const open = remainingOpenForRequirement(item)
                        return (
                          <div
                            key={item.id}
                            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[14px] font-semibold text-[var(--ink-primary)]">{item.itemTitle}</span>
                              <div className="flex items-center gap-2">
                                <StatusBadge tone={item.urgency === 'critical' ? 'critical' : item.urgency === 'urgent' ? 'urgent' : 'active'}>
                                  {item.category}
                                </StatusBadge>
                                <Button
                                  to={`${ROUTES.donate}?shelter=${encodeURIComponent(item.shelterId)}&need=${encodeURIComponent(item.id)}`}
                                  variant="primary"
                                  size="sm"
                                  disabled={open <= 0}
                                >
                                  {open <= 0 ? 'Fulfilled' : 'I can help'}
                                </Button>
                              </div>
                            </div>
                            <ProgressBar
                              className="mt-2.5"
                              total={item.requested}
                              confirmed={item.received}
                              promised={item.promised + item.reserved + item.inTransit}
                              showLegend
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <CardFooter>
                    <span className="text-[12.5px] text-[var(--ink-tertiary)]">
                      {group.items.length} active {group.items.length === 1 ? 'requirement' : 'requirements'}
                    </span>
                    <Link
                      to={`/shelters/${group.shelterId}`}
                      onClick={() => persistFilters()}
                      className="editorial-link text-[13.5px] font-medium"
                    >
                      Open shelter profile
                    </Link>
                  </CardFooter>
                </Card>
              )
            })}
          </div>
        ) : viewMode === 'list' ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {pagedNeeds.map(need => (
              <NeedCard
                key={need.id}
                need={need}
                selected={selectedNeedId === need.id}
                onQuickSaveReturn={() => persistFilters()}
              />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
            <div className="hidden lg:block lg:max-h-[680px] lg:space-y-4 lg:overflow-y-auto lg:pr-2">
              {pagedNeeds.map(need => (
                <NeedCard
                  key={need.id}
                  need={need}
                  selected={selectedNeedId === need.id}
                  onSelectCard={() => setSelectedNeedId(need.id)}
                  onQuickSaveReturn={() => persistFilters()}
                />
              ))}
            </div>
            <div className="lg:sticky lg:top-24">
              <ExploreMapView
                needs={pagedNeeds}
                selectedId={selectedNeedId || pagedNeeds[0]?.id}
                onSelectNeed={setSelectedNeedId}
                splitSideBySide
              />
            </div>
          </div>
        )}

        {/* Pagination Controls */}
        {totalUnitsInMode > PAGE_SIZE && (
          <nav aria-label="Results pagination" className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
            <span className="text-[13px] text-[var(--ink-secondary)]">
              Page <strong className="text-[var(--ink-primary)]">{safePage}</strong> of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
              >
                Next page
              </Button>
            </div>
          </nav>
        )}
      </div>
    </div>
  )
}
