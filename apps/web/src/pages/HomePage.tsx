import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  HandHeart,
  HeartHandshake,
  Loader2,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import { useI18n } from '../lib/i18n.tsx'
import { remainingOpenForRequirement, usePlatform } from '../lib/platform-store.tsx'
import { NEARBY_COLLECTION_CENTRES, type NeedUrgency } from '../lib/public-data.ts'
import { Link, ROUTES, useRouter } from '../lib/router.tsx'
import { DataEnvironmentBanner } from '../components/layout/DataEnvironmentBanner.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { ProgressBar } from '../components/ui/ProgressBar.tsx'
import { SearchInput } from '../components/ui/SearchInput.tsx'
import { StatusBadge, type StatusTone } from '../components/ui/StatusBadge.tsx'

const URGENCY_META: Record<NeedUrgency, { label: string; tone: StatusTone }> = {
  critical: { label: 'Critical need', tone: 'critical' },
  urgent: { label: 'Urgent', tone: 'urgent' },
  normal: { label: 'Open request', tone: 'active' },
}

const QUICK_TOPICS = ['Blankets', 'Winter jackets', 'Ration kits', 'Medicines'] as const

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Discover a nearby need',
    body: 'Browse verified shelter requirements or find an NGO collection centre close to your neighbourhood—no account required.',
    icon: PackageCheck,
  },
  {
    number: '02',
    title: 'Choose how to contribute',
    body: 'Deliver directly to a shelter, drop off supplies at a local NGO hub, or sign up to help transport items.',
    icon: Truck,
  },
  {
    number: '03',
    title: 'Confirmed physical handover',
    body: 'Promised items stay clearly separate from received stock until the recipient physically verifies delivery.',
    icon: CheckCircle2,
  },
] as const

export function HomePage() {
  const { navigate } = useRouter()
  const { t } = useI18n()
  const { publicRequirements } = usePlatform()
  const [query, setQuery] = useState('')
  const [locationState, setLocationState] = useState<'idle' | 'requesting' | 'ready' | 'denied'>('idle')
  const [locationLabel, setLocationLabel] = useState('')

  const handleSearch = (event: FormEvent) => {
    event.preventDefault()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (locationState === 'ready') params.set('near', '1')
    const qs = params.toString()
    navigate(qs ? `${ROUTES.explore}?${qs}` : ROUTES.explore)
  }

  const requestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationState('denied')
      setLocationLabel('Location detection is unavailable in this browser.')
      return
    }
    setLocationState('requesting')
    setLocationLabel('')
    navigator.geolocation.getCurrentPosition(
      position => {
        setLocationState('ready')
        setLocationLabel(
          `Nearby area enabled (${position.coords.latitude.toFixed(2)}, ${position.coords.longitude.toFixed(2)})`,
        )
      },
      () => {
        setLocationState('denied')
        setLocationLabel('Location permission declined—you can still type your city or neighbourhood.')
      },
      { timeout: 8000, maximumAge: 300000 },
    )
  }

  const featuredNeeds = publicRequirements.slice(0, 3)
  const [primaryNeed, ...secondaryNeeds] = featuredNeeds

  return (
    <div>
      {/* 1. Expressive Hero Section */}
      <section className="container-stage pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-20">
        <DataEnvironmentBanner />
        <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12">
          <div>
            <StatusBadge tone="active" showDot>
              {t('hero.badge')}
            </StatusBadge>

            <h1 className="type-hero mt-5 text-[var(--ink-primary)]">
              {t('hero.titleLead')}{' '}
              <span className="font-serif-italic font-normal text-[var(--primary)]">{t('hero.titleAccent')}</span>
            </h1>

            <p className="type-lead mt-4 max-w-xl text-[var(--ink-secondary)]">
              {t('hero.subtitle')}
            </p>

            <form onSubmit={handleSearch} className="mt-7 max-w-xl space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="flex-1">
                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder={t('hero.searchPlaceholder')}
                    aria-label="Search shelter needs by location, item, or organisation"
                    actionSlot={
                      <button
                        type="button"
                        onClick={requestLocation}
                        disabled={locationState === 'requesting'}
                        title="Use my current location"
                        aria-label="Detect my location"
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-[12.5px] font-medium transition-colors cursor-pointer ${
                          locationState === 'ready'
                            ? 'bg-[var(--tint-mint)] text-[var(--accent-mint)]'
                            : 'bg-[var(--surface-container-low)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {locationState === 'requesting' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Compass className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {locationState === 'ready' ? 'Near me' : 'Use location'}
                        </span>
                      </button>
                    }
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="shrink-0"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  {t('hero.ctaFind')}
                </Button>
              </div>

              {locationLabel && (
                <p
                  role="status"
                  className={`text-[12.5px] ${
                    locationState === 'ready' ? 'text-[var(--accent-mint)]' : 'text-[var(--ink-tertiary)]'
                  }`}
                >
                  {locationLabel}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1 text-[12.5px] text-[var(--ink-tertiary)]">
                <span>Popular:</span>
                {QUICK_TOPICS.map(topic => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => navigate(`${ROUTES.explore}?q=${encodeURIComponent(topic)}`)}
                    className="rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1 text-[12.5px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </form>
          </div>

          {/* Right column: Authentic community relief photography */}
          <div className="relative">
            <div className="overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] shadow-[var(--shadow-stage)]">
              <img
                src="/images/hero-community-relief.jpg"
                alt="Volunteers in a sunlit Indian community centre folding warm woollen blankets and packing care boxes together"
                className="aspect-[16/11] w-full object-cover object-center"
                loading="eager"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-4 py-3 shadow-[var(--shadow-card)] sm:mx-4 sm:-mt-7 sm:relative sm:z-10">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--tint-mint)] text-[var(--accent-mint)]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <p className="text-[13px] leading-snug text-[var(--ink-secondary)]">
                  <strong className="font-semibold text-[var(--ink-primary)]">Every item counted once</strong> · Confirmed
                  receipts stay separate from promises
                </p>
              </div>
              <Link to={ROUTES.howItWorks} className="editorial-link text-[13px] font-medium shrink-0">
                Learn how
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Three Visually Distinct Role Participation Cards */}
      <section className="container-grid pb-14 sm:pb-16" aria-labelledby="participation-heading">
        <div className="mb-6">
          <p className="type-eyebrow text-[var(--ink-tertiary)]">Choose how you want to participate</p>
          <h2 id="participation-heading" className="type-h2 mt-1 text-[var(--ink-primary)]">
            Three ways to be part of Raahat
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <Card
            variant="tinted"
            tint="sky"
            interactive
            className="flex flex-col justify-between border-t-4 border-t-[var(--primary)]"
          >
            <div>
              <CardHeader>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface-container-lowest)] text-[var(--primary)] shadow-[var(--shadow-card)]">
                  <HandHeart className="h-5.5 w-5.5" />
                </span>
                <StatusBadge tone="active">Donor or Volunteer</StatusBadge>
              </CardHeader>
              <CardBody>
                <h3 className="type-h3 text-[var(--ink-primary)]">I want to help</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                  Find shelters that need blankets, clothing, or food near you—or help transport supplies from local
                  collection hubs.
                </p>
              </CardBody>
            </div>
            <CardFooter>
              <Button to={ROUTES.explore} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                Browse open needs
              </Button>
            </CardFooter>
          </Card>

          <Card
            variant="tinted"
            tint="peach"
            interactive
            className="flex flex-col justify-between border-t-4 border-t-[var(--accent-coral)]"
          >
            <div>
              <CardHeader>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface-container-lowest)] text-[var(--accent-coral)] shadow-[var(--shadow-card)]">
                  <Building2 className="h-5.5 w-5.5" />
                </span>
                <StatusBadge tone="urgent">Shelter Team</StatusBadge>
              </CardHeader>
              <CardBody>
                <h3 className="type-h3 text-[var(--ink-primary)]">I represent a shelter</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                  Publish your exact item requirements, set acceptable conditions and timings, and confirm deliveries as
                  they arrive.
                </p>
              </CardBody>
            </div>
            <CardFooter>
              <Button
                to={`${ROUTES.register}?role=shelter`}
                variant="secondary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Register a shelter
              </Button>
            </CardFooter>
          </Card>

          <Card
            variant="tinted"
            tint="mint"
            interactive
            className="flex flex-col justify-between border-t-4 border-t-[var(--accent-mint)]"
          >
            <div>
              <CardHeader>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface-container-lowest)] text-[var(--accent-mint)] shadow-[var(--shadow-card)]">
                  <HeartHandshake className="h-5.5 w-5.5" />
                </span>
                <StatusBadge tone="verified">NGO &amp; Hub</StatusBadge>
              </CardHeader>
              <CardBody>
                <h3 className="type-h3 text-[var(--ink-primary)]">I represent an NGO</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                  Receive community drop-offs at your collection centre, combine donations, and match stock to verified
                  shelters.
                </p>
              </CardBody>
            </div>
            <CardFooter>
              <Button
                to={`${ROUTES.register}?role=coordinator`}
                variant="secondary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Join as an NGO
              </Button>
            </CardFooter>
          </Card>
        </div>
      </section>

      {/* 3. Featured Shelter Requirements (Asymmetric Editorial Layout) */}
      <section className="container-grid pb-16" aria-labelledby="featured-needs-heading">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-eyebrow text-[var(--ink-tertiary)]">Featured shelter requirements</p>
            <h2 id="featured-needs-heading" className="type-h2 mt-1 text-[var(--ink-primary)]">
              Needs open for help right now
            </h2>
          </div>
          <Link to={ROUTES.explore} className="editorial-link inline-flex items-center gap-1.5 text-[14.5px] font-medium">
            View all needs <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {primaryNeed && (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            {/* Primary Featured Need with Photograph */}
            <Card padding="none" interactive className="overflow-hidden flex flex-col justify-between">
              <div>
                {primaryNeed.imageUrl && (
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--surface-container-low)]">
                    <img
                      src={primaryNeed.imageUrl}
                      alt={primaryNeed.imageAlt ?? primaryNeed.shelterName}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    <div className="absolute top-3 left-3 flex flex-wrap gap-2">
                      <StatusBadge tone={URGENCY_META[primaryNeed.urgency].tone} showDot>
                        {URGENCY_META[primaryNeed.urgency].label}
                      </StatusBadge>
                      {primaryNeed.verified && (
                        <StatusBadge tone="verified" icon={<ShieldCheck className="h-3 w-3" />}>
                          Verified shelter
                        </StatusBadge>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--ink-secondary)]">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" />
                      {primaryNeed.area}
                    </span>
                    {typeof primaryNeed.distanceKm === 'number' && (
                      <span className="font-mono text-[12px] text-[var(--ink-tertiary)]">
                        ~{primaryNeed.distanceKm} km away
                      </span>
                    )}
                  </div>

                  <h3 className="type-h3 mt-2 text-[var(--ink-primary)]">
                    {primaryNeed.itemTitle} · {primaryNeed.shelterName}
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                    Accepted condition: {primaryNeed.conditionAccepted} · {primaryNeed.deadlineLabel}
                  </p>

                  <ProgressBar
                    className="mt-5"
                    total={primaryNeed.requested}
                    confirmed={primaryNeed.received}
                    promised={primaryNeed.promised + primaryNeed.reserved + primaryNeed.inTransit}
                    label={`${primaryNeed.requested} requested`}
                    showLegend
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-4 sm:px-6">
                <span className="text-[13px] text-[var(--ink-secondary)]">
                  Direct shelter drop-off or via Saanjh Hub
                </span>
                <Button
                  to={`${ROUTES.donate}?shelter=${encodeURIComponent(primaryNeed.shelterId)}&need=${encodeURIComponent(primaryNeed.id)}`}
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                >
                  I can help
                </Button>
              </div>
            </Card>

            {/* Secondary Compact Requirement Rows */}
            <div className="flex flex-col gap-4">
              {secondaryNeeds.map(need => {
                const remaining = remainingOpenForRequirement(need)
                const urgencyMeta = URGENCY_META[need.urgency]
                return (
                  <Card key={need.id} interactive className="flex flex-col justify-between">
                    <div>
                      <CardHeader>
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ink-secondary)]">
                          <MapPin className="h-3.5 w-3.5 text-[var(--ink-tertiary)]" />
                          {need.area}
                          {typeof need.distanceKm === 'number' ? ` · ~${need.distanceKm} km` : ''}
                        </span>
                        <StatusBadge tone={urgencyMeta.tone} showDot>
                          {urgencyMeta.label}
                        </StatusBadge>
                      </CardHeader>

                      <CardBody>
                        <h3 className="text-[17px] font-semibold leading-snug text-[var(--ink-primary)]">
                          {need.itemTitle}
                        </h3>
                        <p className="mt-0.5 text-[13.5px] text-[var(--ink-secondary)]">
                          {need.shelterName} · {need.deadlineLabel}
                        </p>

                        <ProgressBar
                          className="mt-3.5"
                          total={need.requested}
                          confirmed={need.received}
                          promised={need.promised + need.reserved + need.inTransit}
                          showLegend
                        />
                      </CardBody>
                    </div>

                    <CardFooter>
                      <span className="text-[12.5px] text-[var(--ink-tertiary)]">
                        {remaining} still needed
                      </span>
                      <Button
                        to={`${ROUTES.donate}?shelter=${encodeURIComponent(need.shelterId)}&need=${encodeURIComponent(need.id)}`}
                        variant="outline"
                        size="sm"
                      >
                        I can help
                      </Button>
                    </CardFooter>
                  </Card>
                )
              })}

              <Card variant="outlined" className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14.5px] font-semibold text-[var(--ink-primary)]">Have other essentials?</p>
                  <p className="text-[13px] text-[var(--ink-secondary)]">
                    Filter by blankets, clothes, dry food, or hygiene kits.
                  </p>
                </div>
                <Button to={ROUTES.explore} variant="secondary" size="sm" className="shrink-0">
                  All needs
                </Button>
              </Card>
            </div>
          </div>
        )}
      </section>

      {/* 4. Nearby Collection Centres (Split Band for Visual Rhythm) */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--surface-container-low)] py-14 sm:py-16">
        <div className="container-grid grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div className="lg:sticky lg:top-24">
            <p className="type-eyebrow text-[var(--ink-tertiary)]">Nearby collection centres</p>
            <h2 className="type-h2 mt-1 text-[var(--ink-primary)]">
              Can&apos;t travel to a shelter directly?
            </h2>
            <p className="type-body mt-3 text-[var(--ink-secondary)]">
              Drop off supplies at a verified local NGO hub. Once the NGO accepts your items, their volunteers handle
              sorting and onward delivery to partner shelters.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button to={ROUTES.ngos} variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
                Find NGOs near you
              </Button>
              <Button to={ROUTES.howItWorks} variant="ghost">
                How custody works
              </Button>
            </div>
          </div>

          <div className="space-y-3.5">
            {NEARBY_COLLECTION_CENTRES.map(centre => (
              <Card key={centre.id} interactive padding="md">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[17px] font-semibold text-[var(--ink-primary)]">{centre.name}</h3>
                      {centre.verified && (
                        <StatusBadge tone="verified" icon={<ShieldCheck className="h-3 w-3" />}>
                          Verified NGO
                        </StatusBadge>
                      )}
                    </div>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-[13.5px] text-[var(--ink-secondary)]">
                      <MapPin className="h-3.5 w-3.5 text-[var(--ink-tertiary)]" />
                      {centre.area} · ~{centre.distanceKm} km
                    </p>
                  </div>

                  <span className="rounded-[var(--radius-pill)] bg-[var(--tint-sky)] px-2.5 py-1 text-[12px] font-medium text-[var(--primary)]">
                    {centre.capacityStatus}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-[13px] text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[var(--ink-tertiary)]" />
                    {centre.hours}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {centre.acceptedCategories.map(cat => (
                      <span
                        key={cat}
                        className="rounded-[var(--radius-xs)] bg-[var(--surface-container-low)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-secondary)]"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Simple How It Works Section (Horizontal Stepper Rhythm) */}
      <section className="container-grid py-14 sm:py-16" aria-labelledby="how-it-works-heading">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-eyebrow text-[var(--ink-tertiary)]">How Raahat works</p>
            <h2 id="how-it-works-heading" className="type-h2 mt-1 text-[var(--ink-primary)]">
              Three clear steps from shelf to shelter
            </h2>
          </div>
          <Button to={ROUTES.howItWorks} variant="outline" size="sm">
            Read full guide
          </Button>
        </div>

        <ol className="relative grid gap-8 list-none p-0 m-0 md:grid-cols-3">
          {HOW_IT_WORKS_STEPS.map(step => {
            const Icon = step.icon
            return (
              <li
                key={step.number}
                className="relative rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-[13px] font-semibold text-[var(--ink-tertiary)]">
                    Step {step.number}
                  </span>
                </div>
                <h3 className="type-h3 mt-4 text-[var(--ink-primary)]">{step.title}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">{step.body}</p>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
