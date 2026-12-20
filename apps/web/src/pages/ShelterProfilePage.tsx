import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  EyeOff,
  Flag,
  HandHeart,
  MapPin,
  PackageCheck,
  Truck,
} from 'lucide-react'
import { formatDistanceLabel } from '@raahat/workflow'
import { remainingOpenForRequirement, usePlatform } from '../lib/platform-store.tsx'
import { SHELTER_SUMMARIES, type NeedUrgency, type ShelterSummary } from '../lib/public-data.ts'
import { Link, ROUTES, useRouter } from '../lib/router.tsx'
import { DataEnvironmentBanner } from '../components/layout/DataEnvironmentBanner.tsx'
import { Alert } from '../components/ui/Alert.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { IssueReportForm } from '../components/ui/IssueReportForm.tsx'
import { ProgressBar } from '../components/ui/ProgressBar.tsx'
import { StatusBadge, type StatusTone } from '../components/ui/StatusBadge.tsx'
import { VerificationBadge } from '../components/ui/VerificationBadge.tsx'

const URGENCY_BADGE: Record<NeedUrgency, { label: string; tone: StatusTone }> = {
  critical: { label: 'Critical', tone: 'critical' },
  urgent: { label: 'Urgent', tone: 'urgent' },
  normal: { label: 'Open', tone: 'active' },
}

export function ShelterProfilePage({ shelterId }: { shelterId: string }) {
  const { searchParams } = useRouter()
  const { publicRequirements } = usePlatform()

  const requirements = useMemo(
    () => publicRequirements.filter(item => item.shelterId === shelterId),
    [publicRequirements, shelterId],
  )

  const shelter: ShelterSummary | undefined = useMemo(() => {
    const known = SHELTER_SUMMARIES[shelterId]
    if (known) return known
    if (requirements.length === 0) return undefined
    const first = requirements[0]
    const isProtected = first.addressPrivacy === 'protected'
    return {
      id: shelterId,
      name: first.shelterName,
      area: first.area,
      distanceKm: first.distanceKm,
      distanceKind: first.distanceKind,
      addressPrivacy: first.addressPrivacy ?? 'public',
      publicCoordinates: isProtected ? null : (first.publicCoordinates ?? null),
      verified: first.verified,
      verificationStatus: first.verificationStatus,
      operationalStatus: 'open',
      intro: first.description || `Approved community relief shelter in ${first.area}.`,
      aboutDetails:
        first.instructions ||
        'All contributions are checked by authorised shelter staff at arrival; verification documents remain strictly private.',
      servingSummary: `Verified partner shelter · ${first.area}`,
      acceptsUsedItems: first.acceptsUsed ?? true,
      conditionPolicy: first.conditionAccepted,
      acceptedCategories: Array.from(new Set(requirements.map(r => r.category))),
      directDeliveryAvailable: first.directDeliveryAllowed ?? true,
      directDeliveryHours: 'Daily · 9:00 AM – 6:30 PM',
      partnerNgos: [{ id: 'ngo-saanjh', name: 'Saanjh Relief Hub', area: 'Connaught Place, Delhi' }],
      publicAddressApproved: !isProtected,
      publicLocationNote: isProtected ? `General neighbourhood: ${first.area}` : `${first.shelterName}, ${first.area}`,
      directionsText: isProtected
        ? 'Exact street address is shared only after a verified donation slot is booked, or you may drop off via a partner NGO.'
        : 'Confirm your donation slot to receive full reception desk check-in directions.',
      privacyNote: 'Beneficiary records, private contacts, and verification documents are never published on public profiles.',
      coverImageUrl: first.imageUrl,
      gallery: [{ url: first.imageUrl, alt: first.imageAlt, caption: 'Approved shelter intake area' }],
    }
  }, [shelterId, requirements])

  const initialNeed = searchParams.get('contribute')
  const [selectedNeedId, setSelectedNeedId] = useState<string>(() => {
    if (initialNeed && requirements.some(r => r.id === initialNeed)) return initialNeed
    return requirements[0]?.id ?? ''
  })
  const [activePhotoIdx, setActivePhotoIdx] = useState(0)
  const [helpChooserOpen, setHelpChooserOpen] = useState(Boolean(initialNeed))
  const [reportOpen, setReportOpen] = useState(false)

  useEffect(() => {
    setActivePhotoIdx(0)
    const nextNeed = searchParams.get('contribute')
    if (nextNeed && requirements.some(r => r.id === nextNeed)) {
      setSelectedNeedId(nextNeed)
      setHelpChooserOpen(true)
    } else {
      setSelectedNeedId(requirements[0]?.id ?? '')
      setHelpChooserOpen(false)
    }
  }, [shelterId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (shelter) {
      document.title = `${shelter.name} · Raahat`
    }
  }, [shelter])

  if (!shelter) {
    return (
      <div className="container-grid py-16">
        <Card className="mx-auto max-w-lg">
          <CardBody>
            <h1 className="type-h2 text-[var(--ink-primary)]">Shelter not found</h1>
            <p className="mt-2 text-[14.5px] text-[var(--ink-secondary)]">
              This shelter profile may have moved or is no longer active.
            </p>
          </CardBody>
          <CardFooter>
            <Button to={ROUTES.explore} variant="primary">
              Back to Explore Needs
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  const isClosedShelter = shelter.operationalStatus === 'closed'
  const selectedNeed = requirements.find(req => req.id === selectedNeedId) ?? requirements[0]
  const activePhoto = shelter.gallery[activePhotoIdx] ?? {
    url: shelter.coverImageUrl,
    alt: shelter.name,
    caption: shelter.name,
  }
  const donateSuppliesUrl = `${ROUTES.donate}?shelter=${encodeURIComponent(shelter.id)}&need=${encodeURIComponent(selectedNeed?.id ?? '')}&mode=supplies`
  const donateChoiceUrl = `${ROUTES.donate}?shelter=${encodeURIComponent(shelter.id)}&need=${encodeURIComponent(selectedNeed?.id ?? '')}`
  const isProtected = !shelter.publicAddressApproved || shelter.addressPrivacy === 'protected'
  const receivingParty = shelter.directDeliveryAvailable && !isClosedShelter
    ? `${shelter.name} intake desk (direct) or ${shelter.partnerNgos[0]?.name ?? 'partner NGO'}`
    : `${shelter.partnerNgos[0]?.name ?? 'Partner NGO hub'} (onward delivery)`

  return (
    <div className="container-grid py-8 sm:py-12">
      <DataEnvironmentBanner />

      <Link
        to={ROUTES.explore}
        className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Explore Needs
      </Link>

      {isClosedShelter && (
        <Alert
          tone="critical"
          className="mt-4"
          title="Shelter currently closed for direct drop-offs"
          action={
            shelter.partnerNgos[0] ? (
              <Button to={`/ngos/${shelter.partnerNgos[0].id}`} variant="secondary" size="sm">
                Donate via {shelter.partnerNgos[0].name}
              </Button>
            ) : undefined
          }
        >
          {shelter.closureReason || 'Direct intake at this shelter is paused. Please contribute through an authorised partner NGO.'}
        </Alert>
      )}

      {isProtected && (
        <Alert tone="info" className="mt-4" title="Protected shelter address">
          This organisation serves vulnerable residents. Only its general neighbourhood ({shelter.area}) is shown publicly — exact street gates are protected and never published in public feeds.
        </Alert>
      )}

      {/* Header + Cover Photograph + Approved Gallery */}
      <section className="mt-5 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-stage)]">
        <div className="relative aspect-[16/9] max-h-[380px] w-full overflow-hidden bg-[var(--surface-container-low)]">
          <img
            src={activePhoto.url}
            alt={activePhoto.alt}
            className="h-full w-full object-cover"
          />
          <div className="absolute bottom-3 left-3 rounded-[var(--radius-pill)] bg-black/65 px-3 py-1 text-[12px] text-white backdrop-blur-xs">
            {activePhoto.caption} · Resident privacy protected
          </div>
        </div>

        <div className="p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <VerificationBadge
                status={shelter.verificationStatus ?? (shelter.verified ? 'verified' : 'pending_verification')}
              />
              {isClosedShelter && <StatusBadge tone="critical">Closed temporarily</StatusBadge>}
              <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-secondary)]">
                <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" />
                {shelter.area}
                {isProtected
                  ? ' · Address protected'
                  : typeof shelter.distanceKm === 'number'
                    ? ` · ${formatDistanceLabel(shelter.distanceKm, shelter.distanceKind ?? 'straight_line_estimate')}`
                    : ''}
              </span>
            </div>

            <span className="text-[13px] font-medium text-[var(--ink-tertiary)]">{shelter.servingSummary}</span>
          </div>
          {shelter.verificationNote && (
            <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--tint-amber)] px-3.5 py-2 text-[13px] text-[var(--ink-secondary)]">
              {shelter.verificationNote}
            </p>
          )}

          <h1 className="type-h2 mt-3 text-[var(--ink-primary)]">{shelter.name}</h1>
          <p className="type-lead mt-2 max-w-3xl text-[var(--ink-secondary)]">{shelter.intro}</p>

          {shelter.gallery.length > 1 && (
            <div className="mt-6">
              <p className="type-eyebrow text-[var(--ink-tertiary)]">Approved activity gallery</p>
              <div className="mt-2.5 flex flex-wrap gap-3">
                {shelter.gallery.map((photo, index) => {
                  const active = index === activePhotoIdx
                  return (
                    <button
                      key={`${photo.url}-${index}`}
                      type="button"
                      onClick={() => setActivePhotoIdx(index)}
                      aria-label={`View photo: ${photo.caption}`}
                      aria-pressed={active}
                      className={`group overflow-hidden rounded-[var(--radius-md)] border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/25'
                          : 'border-[var(--border-subtle)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={photo.url}
                        alt={photo.alt}
                        className="h-16 w-24 object-cover sm:h-20 sm:w-28"
                      />
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Two-column layout: Wider Left Details + Narrower Sticky Contribution Panel */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[1.45fr_0.9fr] lg:items-start">
        {/* Left Column */}
        <div className="space-y-8">
          {/* About & Operations */}
          <section aria-labelledby="about-shelter-heading">
            <h2 id="about-shelter-heading" className="type-h3 text-[var(--ink-primary)]">
              About {shelter.name}
            </h2>
            <p className="type-body mt-2 text-[var(--ink-secondary)]">{shelter.aboutDetails}</p>
          </section>

          {/* Individual Active Requirements */}
          <section aria-labelledby="requirements-heading" className="space-y-4">
            <div>
              <h2 id="requirements-heading" className="type-h3 text-[var(--ink-primary)]">
                Active requirements ({requirements.length})
              </h2>
              <p className="mt-0.5 text-[13.5px] text-[var(--ink-secondary)]">
                Check accepted condition, receiving party, and open quantity before contributing.
              </p>
            </div>

            {requirements.length === 0 ? (
              <Card variant="outlined">
                <CardBody className="text-[14px] text-[var(--ink-secondary)]">
                  {isClosedShelter
                    ? 'Direct requirements are paused while this shelter is temporarily closed.'
                    : 'No open individual requirements are currently listed for direct contribution.'}
                </CardBody>
              </Card>
            ) : (
              requirements.map(req => {
                const remaining = remainingOpenForRequirement(req)
                const urgency = URGENCY_BADGE[req.urgency]
                const isSelected = selectedNeed?.id === req.id
                const acceptsUsed = req.acceptsUsed ?? shelter.acceptsUsedItems

                return (
                  <Card
                    key={req.id}
                    className={isSelected ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/15' : ''}
                  >
                    <CardHeader>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={urgency.tone} showDot>
                            {urgency.label}
                          </StatusBadge>
                          <StatusBadge tone="neutral">{req.category}</StatusBadge>
                          <StatusBadge tone={acceptsUsed ? 'verified' : 'pending'}>
                            {acceptsUsed ? 'Used items qualify if clean' : 'New / sealed only'}
                          </StatusBadge>
                        </div>
                        <h3 className="mt-2 text-[18px] font-semibold text-[var(--ink-primary)]">{req.itemTitle}</h3>
                      </div>

                      <div className="text-right">
                        <span className="font-mono text-[13px] font-semibold text-[var(--primary)]">
                          {remaining} open
                        </span>
                        <p className="text-[12px] text-[var(--ink-tertiary)]">of {req.requested} requested</p>
                      </div>
                    </CardHeader>

                    <CardBody>
                      <ProgressBar
                        total={req.requested}
                        confirmed={req.received}
                        promised={req.promised + req.reserved + req.inTransit}
                        showLegend
                      />

                      <div className="mt-4 grid gap-2 text-[13px] text-[var(--ink-secondary)] sm:grid-cols-2">
                        <p className="inline-flex items-center gap-1.5">
                          <PackageCheck className="h-4 w-4 shrink-0 text-[var(--ink-tertiary)]" />
                          <span>
                            <strong className="text-[var(--ink-primary)]">Condition rule:</strong> {req.conditionAccepted}
                          </span>
                        </p>
                        <p className="inline-flex items-center gap-1.5">
                          <CalendarClock className="h-4 w-4 shrink-0 text-[var(--ink-tertiary)]" />
                          <span>
                            <strong className="text-[var(--ink-primary)]">Deadline:</strong> {req.deadlineLabel}
                          </span>
                        </p>
                      </div>
                    </CardBody>

                    <CardFooter>
                      <span className="text-[12.5px] text-[var(--ink-tertiary)]">
                        Receiving party: {receivingParty}
                      </span>
                      <Button
                        variant={isSelected ? 'primary' : 'secondary'}
                        size="sm"
                        disabled={isClosedShelter}
                        onClick={() => {
                          setSelectedNeedId(req.id)
                          setHelpChooserOpen(true)
                        }}
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        {isClosedShelter ? 'Closed' : 'I can help'}
                      </Button>
                    </CardFooter>
                  </Card>
                )
              })
            )}
          </section>

          {/* Contribution Rules & Partner NGOs */}
          <section aria-labelledby="guidelines-heading">
            <h2 id="guidelines-heading" className="type-h3 text-[var(--ink-primary)]">
              Donation rules &amp; authorised partner NGOs
            </h2>
            <Card variant="tinted" tint="sky" className="mt-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-[13px] font-semibold text-[var(--ink-primary)]">Used items policy</p>
                  <p className="mt-1 text-[14px] text-[var(--ink-secondary)]">
                    {shelter.acceptsUsedItems
                      ? 'Yes — gently used items (such as clean washed blankets) qualify when intact and free of stains.'
                      : 'No — this shelter currently accepts new or factory-sealed items only.'}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--ink-primary)]">Required condition</p>
                  <p className="mt-1 text-[14px] text-[var(--ink-secondary)]">{shelter.conditionPolicy}</p>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--ink-primary)]">Direct delivery</p>
                  <p className="mt-1 text-[14px] text-[var(--ink-secondary)]">
                    {isClosedShelter
                      ? 'Temporarily closed — donate through a partner NGO below.'
                      : shelter.directDeliveryAvailable
                        ? `Permitted during receiving hours (${shelter.directDeliveryHours}).`
                        : 'Not available directly — please drop off at an authorised NGO.'}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    Eligible NGOs receiving on {shelter.name}&apos;s behalf
                  </p>
                  <ul className="mt-1 space-y-1 list-none p-0 m-0 text-[14px] text-[var(--ink-secondary)]">
                    {shelter.partnerNgos.map(ngo => (
                      <li key={ngo.id}>
                        <Link to={`/ngos/${encodeURIComponent(ngo.id)}`} className="editorial-link">
                          {ngo.name}
                        </Link>{' '}
                        <span className="text-[12.5px] text-[var(--ink-tertiary)]">· {ngo.area}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          </section>

          {/* Privacy-Safe Location & Directions */}
          <section aria-labelledby="location-heading">
            <h2 id="location-heading" className="type-h3 text-[var(--ink-primary)]">
              Location &amp; privacy
            </h2>
            <Card className="mt-3">
              <CardHeader>
                <div className="flex items-center gap-2">
                  {shelter.publicAddressApproved ? (
                    <MapPin className="h-5 w-5 text-[var(--primary)]" />
                  ) : (
                    <EyeOff className="h-5 w-5 text-[var(--tertiary)]" />
                  )}
                  <p className="text-[15px] font-semibold text-[var(--ink-primary)]">{shelter.publicLocationNote}</p>
                </div>
                <StatusBadge tone={shelter.publicAddressApproved ? 'verified' : 'pending'}>
                  {shelter.publicAddressApproved ? 'Public reception' : 'Protected address'}
                </StatusBadge>
              </CardHeader>
              <CardBody>
                <p className="text-[14px] leading-relaxed text-[var(--ink-secondary)]">{shelter.directionsText}</p>
                <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3.5 py-2.5 text-[13px] text-[var(--ink-secondary)]">
                  {shelter.privacyNote}
                </p>
              </CardBody>
            </Card>
          </section>

          <section aria-label="Report a concern">
            {reportOpen ? (
              <IssueReportForm
                targetName={shelter.name}
                referenceId={shelter.id}
                defaultCategory="suspicious_organisation"
                onClose={() => setReportOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-tertiary)] hover:text-[var(--error-ink)] cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5" />
                Report a concern without exposing private contacts
              </button>
            )}
          </section>
        </div>

        {/* Right Column: Sticky Action Panel on Desktop, Clean Stacked Section on Mobile */}
        <aside className="lg:sticky lg:top-24">
          <Card variant="elevated" padding="lg">
            <p className="type-eyebrow text-[var(--ink-tertiary)]">Contribution panel</p>
            <h2 className="type-h3 mt-1 text-[var(--ink-primary)]">Support {shelter.name}</h2>

            {requirements.length > 0 && selectedNeed && (
              <div className="mt-4">
                <label className="block text-[12.5px] font-medium text-[var(--ink-secondary)]">
                  Selected requirement
                  <select
                    value={selectedNeed.id}
                    onChange={e => setSelectedNeedId(e.target.value)}
                    className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px] font-medium text-[var(--ink-primary)]"
                  >
                    {requirements.map(req => (
                      <option key={req.id} value={req.id}>
                        {req.itemTitle} ({remainingOpenForRequirement(req)} open)
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <dl className="mt-5 space-y-3 border-t border-[var(--border-subtle)] pt-4 text-[13.5px]">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <div>
                  <dt className="font-semibold text-[var(--ink-primary)]">Permitted donation hours</dt>
                  <dd className="text-[var(--ink-secondary)]">
                    {isClosedShelter ? 'Closed temporarily' : shelter.directDeliveryHours}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-mint)]" />
                <div>
                  <dt className="font-semibold text-[var(--ink-primary)]">Used-item eligibility</dt>
                  <dd className="text-[var(--ink-secondary)]">
                    {shelter.acceptedCategories.join(', ')} ·{' '}
                    {shelter.acceptsUsedItems ? 'Clean, gently used items qualify' : 'New or sealed items only'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <div>
                  <dt className="font-semibold text-[var(--ink-primary)]">Receiving party &amp; delivery</dt>
                  <dd className="text-[var(--ink-secondary)]">{receivingParty}</dd>
                </div>
              </div>
            </dl>

            <div className="mt-6">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={isClosedShelter || !selectedNeed}
                onClick={() => setHelpChooserOpen(open => !open)}
                leftIcon={<HandHeart className="h-4.5 w-4.5" />}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {isClosedShelter ? 'Direct drop-offs closed' : 'I can help'}
              </Button>
            </div>

            {!isClosedShelter && helpChooserOpen && selectedNeed && (
              <div className="mt-4 space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
                <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Proceed with {selectedNeed.itemTitle}:
                </p>
                <Button
                  to={donateSuppliesUrl}
                  variant="primary"
                  size="sm"
                  fullWidth
                  leftIcon={<PackageCheck className="h-4 w-4" />}
                >
                  Donate supplies
                </Button>
                <Button
                  to={donateChoiceUrl}
                  variant="secondary"
                  size="sm"
                  fullWidth
                  leftIcon={<Truck className="h-4 w-4" />}
                >
                  Help with delivery
                </Button>
                <p className="text-[11.5px] leading-snug text-[var(--ink-tertiary)]">
                  Retains {shelter.name} and {selectedNeed.itemTitle} across all 4 steps.
                </p>
              </div>
            )}
          </Card>
        </aside>
      </div>
    </div>
  )
}
