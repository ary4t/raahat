import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  HeartHandshake,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import { evaluateDestinationSchedule, type DestinationAvailabilityResult } from '@raahat/workflow'
import { useAuth } from '../lib/auth.tsx'
import { useI18nOptional } from '../lib/i18n.tsx'
import {
  clearDonationDraft,
  loadDonationDraft,
  saveDonationDraft,
  type ContributionMethod,
  type ItemCondition,
} from '../lib/contributions.ts'
import type { LiveContributionDTO } from '../services/aws-platform.ts'
import { DataEnvironmentBanner } from '../components/layout/DataEnvironmentBanner.tsx'
import {
  remainingOpenForRequirement,
  usePlatform,
  type PlatformCommitment,
} from '../lib/platform-store.tsx'
import {
  NEARBY_COLLECTION_CENTRES,
  SHELTER_SUMMARIES,
  type NeedCategory,
} from '../lib/public-data.ts'
import { buildAuthRedirect, Link, ROUTES, useRouter } from '../lib/router.tsx'
import { Alert } from '../components/ui/Alert.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { HandoffQrBadge } from '../components/ui/HandoffQrBadge.tsx'
import { ProgressBar } from '../components/ui/ProgressBar.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'

const STEP_TITLES = [
  'Quantity & condition',
  'Contribution method',
  'Date & time',
  'Review & confirm',
] as const

export function DonatePage() {
  const { status, user, onboardingProfile } = useAuth()
  const { searchParams, navigate } = useRouter()
  const { t } = useI18nOptional()
  const {
    dataMode,
    liveRequirementsState,
    publicRequirements,
    createCommitment,
    submitLiveContribution,
    getLiveSlotAvailability,
    updateLiveContribution,
  } = usePlatform()

  const draft = useMemo(() => loadDonationDraft(), [])

  const initialNeedId =
    searchParams.get('need') ??
    draft?.needId ??
    publicRequirements.find(r => r.shelterId === searchParams.get('shelter'))?.id ??
    publicRequirements[0]?.id ??
    ''

  const [selectedNeedId, setSelectedNeedId] = useState(initialNeedId)
  const selectedNeed =
    publicRequirements.find(r => r.id === selectedNeedId) ?? publicRequirements[0]
  const shelter = selectedNeed ? SHELTER_SUMMARIES[selectedNeed.shelterId] : SHELTER_SUMMARIES['shelter-basera']
  const remainingOpen = selectedNeed ? remainingOpenForRequirement(selectedNeed) : 0

  const initialModeParam = searchParams.get('mode')
  const initialGeneral = searchParams.get('general') === '1' || draft?.generalNgoDonation === true
  const [generalNgoDonation, setGeneralNgoDonation] = useState<boolean>(initialGeneral)
  const [generalCategory, setGeneralCategory] = useState<NeedCategory>('Blankets')
  const [generalItemLabel, setGeneralItemLabel] = useState<string>('Clean winter blankets / clothes')

  const [mode, setMode] = useState<'supplies' | 'delivery' | null>(() => {
    if (initialModeParam === 'supplies' || initialModeParam === 'delivery') return initialModeParam
    return draft?.mode ?? null
  })
  const [step, setStep] = useState<1 | 2 | 3 | 4>(() => (draft?.step ? draft.step : 1))
  const [snapshotVersion, setSnapshotVersion] = useState<number>(() => selectedNeed?.version ?? 1)
  const [quantity, setQuantity] = useState<number>(() => {
    const initial = draft?.quantity ?? Math.min(5, Math.max(1, remainingOpen))
    return Math.max(1, Math.min(Math.max(1, remainingOpen), initial))
  })
  const [condition, setCondition] = useState<ItemCondition>(() => {
    if (!generalNgoDonation && !shelter.acceptsUsedItems) return 'new_sealed'
    return draft?.condition ?? 'new_sealed'
  })
  const [method, setMethod] = useState<ContributionMethod>(() => {
    if (initialGeneral || !shelter.directDeliveryAvailable) return 'ngo'
    return draft?.method ?? 'direct'
  })

  const partnerNgos = useMemo(() => {
    if (generalNgoDonation) return NEARBY_COLLECTION_CENTRES
    const matched = NEARBY_COLLECTION_CENTRES.filter(c => shelter.partnerNgos.some(p => p.id === c.id))
    return matched.length > 0 ? matched : NEARBY_COLLECTION_CENTRES
  }, [generalNgoDonation, shelter.partnerNgos])

  const [selectedNgoId, setSelectedNgoId] = useState<string>(() => {
    const fromParam = searchParams.get('ngo')
    if (fromParam && partnerNgos.some(n => n.id === fromParam)) return fromParam
    if (draft?.ngoId && partnerNgos.some(n => n.id === draft.ngoId)) return draft.ngoId
    return partnerNgos[0].id
  })
  const selectedNgo = partnerNgos.find(n => n.id === selectedNgoId) ?? partnerNgos[0]
  const activeDestinationId = method === 'direct' ? shelter.id : selectedNgo.id

  const fallbackSchedule = useMemo(
    () =>
      evaluateDestinationSchedule({
        destinationId: activeDestinationId,
        nowIso: new Date().toISOString(),
        dayCount: 4,
      }),
    [activeDestinationId],
  )
  const [liveSchedule, setLiveSchedule] = useState<DestinationAvailabilityResult | null>(null)
  const schedule = dataMode === 'live' && liveSchedule ? liveSchedule : fallbackSchedule

  useEffect(() => {
    let active = true
    if (dataMode !== 'live') {
      setLiveSchedule(null)
      return
    }
    void getLiveSlotAvailability(activeDestinationId, 4).then(res => {
      if (active && res.ok) setLiveSchedule(res.data)
    })
    return () => {
      active = false
    }
  }, [dataMode, activeDestinationId, getLiveSlotAvailability])

  const [slotDate, setSlotDate] = useState<string>(
    () => draft?.slotDate || schedule.earliestFeasible?.dateIso || schedule.days[0]?.dateIso || '',
  )
  const [slotTime, setSlotTime] = useState<string>(
    () => draft?.slotTime || schedule.earliestFeasible?.slotLabel || schedule.days[0]?.slots[0]?.label || '',
  )
  const [sealedExpiryConfirmed, setSealedExpiryConfirmed] = useState(false)
  const [stepError, setStepError] = useState('')
  const [confirmed, setConfirmed] = useState<PlatformCommitment | null>(null)
  const [liveConfirmed, setLiveConfirmed] = useState<LiveContributionDTO | null>(null)
  const [submittingLive, setSubmittingLive] = useState(false)
  const [liveOpId, setLiveOpId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [availabilityNotice, setAvailabilityNotice] = useState('')
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine

  const activeCategory = generalNgoDonation ? generalCategory : (selectedNeed?.category ?? 'Blankets')
  const requiresSealedAndExpiry = activeCategory === 'Food' || activeCategory === 'Medicines'

  useEffect(() => {
    const selectedDay = schedule.days.find(d => d.dateIso === slotDate)
    const selectedSlotObj = selectedDay?.slots.find(s => s.label === slotTime)
    if ((!selectedDay || !selectedSlotObj || !selectedSlotObj.available) && schedule.earliestFeasible) {
      setSlotDate(schedule.earliestFeasible.dateIso)
      setSlotTime(schedule.earliestFeasible.slotLabel)
    }
  }, [schedule, slotDate, slotTime])

  useEffect(() => {
    if (requiresSealedAndExpiry && condition !== 'new_sealed') {
      setCondition('new_sealed')
    }
  }, [requiresSealedAndExpiry, condition])

  useEffect(() => {
    if (selectedNeed) {
      setSnapshotVersion(selectedNeed.version)
    }
    if (generalNgoDonation) {
      setAvailabilityNotice('')
      return
    }
    if (dataMode === 'live' && liveRequirementsState.status === 'loading') {
      return
    }
    if (draft?.needId && (!selectedNeed || selectedNeed.id !== draft.needId || remainingOpen <= 0)) {
      setAvailabilityNotice(
        'Your saved need changed or closed while signing in. Choose an available quantity or another open requirement below.',
      )
      return
    }
    if (draft && remainingOpen > 0 && draft.quantity > remainingOpen) {
      setQuantity(remainingOpen)
      setAvailabilityNotice(
        `Availability updated after sign-in: ${remainingOpen} units now remain open (adjusted from ${draft.quantity}).`,
      )
      return
    }
    setAvailabilityNotice('')
  }, [selectedNeed?.id, selectedNeed?.version, remainingOpen, generalNgoDonation, dataMode, liveRequirementsState.status, draft]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!generalNgoDonation && !shelter.acceptsUsedItems && condition === 'gently_used_clean') {
      setCondition('new_sealed')
    }
    if ((generalNgoDonation || !shelter.directDeliveryAvailable) && method === 'direct') {
      setMethod('ngo')
    }
    if (!partnerNgos.some(n => n.id === selectedNgoId)) {
      setSelectedNgoId(partnerNgos[0].id)
    }
  }, [generalNgoDonation, shelter, condition, method, partnerNgos, selectedNgoId])

  useEffect(() => {
    if (!generalNgoDonation) {
      setQuantity(q => Math.max(1, Math.min(Math.max(1, remainingOpen), q)))
    }
  }, [generalNgoDonation, remainingOpen])

  const activeDateLabel = schedule.days.find(d => d.dateIso === slotDate)?.label ?? slotDate

  const currentDonateUrl = generalNgoDonation
    ? `${ROUTES.donate}?ngo=${encodeURIComponent(selectedNgo.id)}&general=1&mode=supplies`
    : `${ROUTES.donate}?shelter=${encodeURIComponent(selectedNeed?.shelterId ?? shelter.id)}&need=${encodeURIComponent(selectedNeed?.id ?? '')}&mode=supplies`

  const handleConfirm = async () => {
    setError('')
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('You appear to be offline. Reconnect to confirm your supply contribution safely.')
      return
    }
    const maxAllowed = generalNgoDonation ? 200 : remainingOpen
    if (!generalNgoDonation && remainingOpen <= 0) {
      setError('This requirement has no remaining open quantity right now. Please select another open need.')
      return
    }
    if (quantity < 1 || quantity > maxAllowed) {
      setError(`Please select between 1 and ${maxAllowed} units.`)
      return
    }

    if (status !== 'authenticated' || !user) {
      saveDonationDraft({
        shelterId: selectedNeed?.shelterId ?? shelter.id,
        needId: selectedNeed?.id ?? '',
        mode: 'supplies',
        generalNgoDonation,
        step: 4,
        quantity,
        condition,
        method,
        ngoId: selectedNgo.id,
        slotDate,
        slotTime,
      })
      navigate(buildAuthRedirect(ROUTES.login, currentDonateUrl))
      return
    }

    if (dataMode === 'live' && !generalNgoDonation && selectedNeed) {
      const opId =
        liveOpId ??
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `cmt-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}-${Math.floor(Math.random() * 1_000_000)}`)
      setLiveOpId(opId)
      setSubmittingLive(true)
      const liveRes = await submitLiveContribution({
        operationId: opId,
        requirementId: selectedNeed.id,
        expectedReqVersion: snapshotVersion,
        method,
        destinationId: method === 'direct' ? selectedNeed.shelterId : selectedNgo.id,
        condition,
        quantity,
        slotDate: activeDateLabel,
        slotTime,
        donorName: onboardingProfile?.fullName || user.email || 'Community donor',
      })
      setSubmittingLive(false)
      if (!liveRes.ok) {
        setError(liveRes.message)
        if (selectedNeed) setSnapshotVersion(selectedNeed.version)
        if (liveRes.kind === 'conflict') {
          void getLiveSlotAvailability(activeDestinationId, 4).then(slotRes => {
            if (slotRes.ok) setLiveSchedule(slotRes.data)
          })
        }
        return
      }
      clearDonationDraft()
      setLiveOpId(null)
      setLiveConfirmed(liveRes.data.contribution)
      return
    }

    const result = createCommitment({
      userId: user.userId,
      donorName: onboardingProfile?.fullName || user.email || 'Community donor',
      needId: selectedNeed?.id ?? '',
      expectedVersion: generalNgoDonation ? undefined : snapshotVersion,
      isGeneralNgoDonation: generalNgoDonation,
      category: generalNgoDonation ? generalCategory : (selectedNeed?.category ?? 'Blankets'),
      itemTitle: generalNgoDonation
        ? generalItemLabel.trim() || generalCategory
        : (selectedNeed?.itemTitle ?? 'Relief supplies'),
      quantity,
      condition,
      method,
      destinationId: method === 'direct' ? shelter.id : selectedNgo.id,
      slotDate: activeDateLabel,
      slotTime,
    })

    if (!result.ok) {
      setError(result.message)
      if (selectedNeed) setSnapshotVersion(selectedNeed.version)
      return
    }

    clearDonationDraft()
    setConfirmed(result.data)
  }

  if (liveConfirmed) {
    return (
      <div className="container-grid py-12">
        <Card variant="elevated" padding="lg" className="mx-auto max-w-2xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--tint-mint)] text-[var(--accent-mint)]">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <div>
                <StatusBadge tone="verified">Live contribution · {t('status.promised')}</StatusBadge>
                <h1 className="type-h2 mt-1 text-[var(--ink-primary)]">{t('donate.confirmedTitle')}</h1>
              </div>
            </div>
            <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3 py-1.5 text-right">
              <p className="text-[11px] uppercase tracking-wider text-[var(--ink-tertiary)]">{t('donate.reference')}</p>
              <p className="font-mono text-[15px] font-bold text-[var(--primary)]">{liveConfirmed.referenceNumber}</p>
            </div>
          </CardHeader>

          <CardBody className="space-y-4 text-[14.5px] text-[var(--ink-secondary)]">
            <p>
              Your pledge of <strong className="text-[var(--ink-primary)]">{liveConfirmed.promisedQuantity} × {liveConfirmed.itemTitle}</strong>{' '}
              for <strong className="text-[var(--ink-primary)]">{liveConfirmed.shelterName}</strong> is recorded as{' '}
              <strong>promised</strong> (0 received until{' '}
              {liveConfirmed.method === 'direct' ? 'shelter confirmation' : 'NGO check-in and delivery'}).
            </p>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 space-y-2">
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">{t('donate.nextStepAppointment')}</p>
              <p className="inline-flex items-start gap-2 text-[13.5px]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>{liveConfirmed.directions}</span>
              </p>
              <p className="inline-flex items-center gap-2 text-[13.5px]">
                <Calendar className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>
                  {liveConfirmed.slotDate} · {liveConfirmed.slotTime}
                </span>
              </p>
            </div>
          </CardBody>

          <CardFooter>
            <Button to={ROUTES.explore} variant="secondary">
              {t('donate.backToExplore')}
            </Button>
            {liveConfirmed.status === 'promised' && (
              <Button
                variant="secondary"
                onClick={() =>
                  void updateLiveContribution({
                    contributionId: liveConfirmed.id,
                    expectedVersion: liveConfirmed.version,
                    action: 'cancel',
                  }).then(res => {
                    if (res.ok) setLiveConfirmed(res.data.contribution)
                  })
                }
              >
                Cancel promise
              </Button>
            )}
            <Button to={ROUTES.volunteerDashboard} variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
              Track live contribution
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (confirmed) {
    return (
      <div className="container-grid py-12">
        <Card variant="elevated" padding="lg" className="mx-auto max-w-2xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--tint-mint)] text-[var(--accent-mint)]">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <div>
                <StatusBadge tone="pending">Practice donation · saved on this device</StatusBadge>
                <h1 className="type-h2 mt-1 text-[var(--ink-primary)]">{t('donate.practiceTitle')}</h1>
              </div>
            </div>
            <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3 py-1.5 text-right">
              <p className="text-[11px] uppercase tracking-wider text-[var(--ink-tertiary)]">{t('donate.reference')}</p>
              <p className="font-mono text-[15px] font-bold text-[var(--primary)]">{confirmed.referenceNumber}</p>
            </div>
          </CardHeader>

          <CardBody className="space-y-4 text-[14.5px] text-[var(--ink-secondary)]">
            <p>
              You recorded <strong className="text-[var(--ink-primary)]">{confirmed.quantity} × {confirmed.itemTitle}</strong>{' '}
              for <strong className="text-[var(--ink-primary)]">{confirmed.shelterName}</strong> as a{' '}
              <strong>Practice donation · saved on this device</strong> (separate from AWS checked yard stock). It only
              counts as <strong>received</strong> once{' '}
              {confirmed.method === 'direct' ? confirmed.shelterName : confirmed.destinationName} physically confirms
              handover.
            </p>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 space-y-2">
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">{t('donate.dropoffDirections')}</p>
              <p className="inline-flex items-start gap-2 text-[13.5px]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>{confirmed.directions}</span>
              </p>
              <p className="inline-flex items-center gap-2 text-[13.5px]">
                <Calendar className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span>
                  {confirmed.slotDate} · {confirmed.slotTime}
                </span>
              </p>
            </div>

            <HandoffQrBadge
              reference={confirmed.referenceNumber}
              otp={confirmed.handoffOtp}
              consumed={confirmed.otpConsumed}
            />
          </CardBody>

          <CardFooter>
            <Button to={ROUTES.explore} variant="secondary">
              {t('donate.backToExplore')}
            </Button>
            <Button to={ROUTES.volunteerDashboard} variant="primary" rightIcon={<ArrowRight className="h-4 w-4" />}>
              {t('donate.viewDashboard')}
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  return (
    <div className="container-grid py-10 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link
          to={`/shelters/${shelter.id}`}
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {shelter.name}
        </Link>

        <div className="mt-4">
          <DataEnvironmentBanner compact />
          <p className="type-eyebrow mt-4 text-[var(--ink-tertiary)]">Contribute · I can help</p>
          <h1 className="type-h2 mt-1 text-[var(--ink-primary)]">How would you like to help?</h1>
          {dataMode === 'live' && liveRequirementsState.status === 'loading' && (
            <p className="mt-2 text-[13.5px] text-[var(--ink-secondary)]">
              Revalidating live requirement availability...
            </p>
          )}
          {availabilityNotice && (
            <div
              role="status"
              className="mt-3 rounded-[var(--radius-md)] border border-[var(--tertiary)]/30 bg-[var(--tint-amber)] px-4 py-2.5 text-[13.5px] text-[var(--ink-primary)]"
            >
              {availabilityNotice}
            </div>
          )}
        </div>

        {mode === null && (
          <div className="mt-7 grid gap-5 sm:grid-cols-2">
            <Card variant="tinted" tint="sky" interactive className="flex flex-col justify-between">
              <div>
                <CardHeader>
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface-container-lowest)] text-[var(--primary)] shadow-[var(--shadow-card)]">
                    <Package className="h-5.5 w-5.5" />
                  </span>
                  <StatusBadge tone="active">Have items</StatusBadge>
                </CardHeader>
                <CardBody>
                  <h2 className="type-h3 text-[var(--ink-primary)]">Donate supplies</h2>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                    I have blankets, jackets, ration kits, or essentials to contribute directly to the shelter or via a
                    nearby NGO hub.
                  </p>
                </CardBody>
              </div>
              <CardFooter>
                <Button
                  variant="primary"
                  fullWidth
                  onClick={() => {
                    setMode('supplies')
                    setStep(1)
                  }}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Continue to donate supplies
                </Button>
              </CardFooter>
            </Card>

            <Card variant="tinted" tint="mint" interactive className="flex flex-col justify-between">
              <div>
                <CardHeader>
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--surface-container-lowest)] text-[var(--accent-mint)] shadow-[var(--shadow-card)]">
                    <Truck className="h-5.5 w-5.5" />
                  </span>
                  <StatusBadge tone="verified">Transport</StatusBadge>
                </CardHeader>
                <CardBody>
                  <h2 className="type-h3 text-[var(--ink-primary)]">Help with delivery</h2>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
                    I can help pick up packed supplies from an NGO collection hub and deliver them to a verified shelter.
                  </p>
                </CardBody>
              </div>
              <CardFooter>
                <Button
                  to={
                    status === 'authenticated'
                      ? ROUTES.volunteerDashboard
                      : buildAuthRedirect(ROUTES.login, ROUTES.volunteerDashboard)
                  }
                  variant="secondary"
                  fullWidth
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  View delivery opportunities
                </Button>
              </CardFooter>
            </Card>
          </div>
        )}

        {mode === 'supplies' && (
          <Card className="mt-6" padding="lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (step === 1) setMode(null)
                  else setStep(prev => (prev - 1) as 1 | 2 | 3 | 4)
                }}
                className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {step === 1 ? 'Change help type' : 'Previous step'}
              </button>
              <StatusBadge tone="active">
                Step {step} of 4 · {STEP_TITLES[step - 1]}
              </StatusBadge>
            </div>

            <ProgressBar className="mt-4" total={4} confirmed={step} />

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3.5 py-2 text-[12.5px] text-[var(--ink-secondary)]">
              <span>
                <strong className="text-[var(--ink-primary)]">Item:</strong> {quantity} ×{' '}
                {generalNgoDonation ? generalItemLabel || generalCategory : selectedNeed?.itemTitle ?? 'Supplies'}
              </span>
              <span>
                <strong className="text-[var(--ink-primary)]">Destination:</strong>{' '}
                {method === 'direct' ? shelter.name : selectedNgo.name}
              </span>
              {step >= 3 && (
                <span>
                  <strong className="text-[var(--ink-primary)]">Slot:</strong> {activeDateLabel} · {slotTime}
                </span>
              )}
            </div>

            {step === 1 && (
              <div className="mt-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--tint-sky)] px-4 py-3">
                  <div>
                    <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {generalNgoDonation
                        ? `General donation to ${selectedNgo.name}`
                        : `Direct support for ${shelter.name}`}
                    </p>
                    <p className="text-[12.5px] text-[var(--ink-secondary)]">
                      {generalNgoDonation
                        ? 'Held in NGO inventory until allocated to a matching shelter need.'
                        : 'Targeted to a specific shelter requirement.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGeneralNgoDonation(prev => !prev)}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
                  >
                    {generalNgoDonation ? 'Switch to specific shelter' : 'Donate to NGO inventory instead'}
                  </button>
                </div>

                {generalNgoDonation ? (
                  <div className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Donation category accepted by {selectedNgo.name}
                      <select
                        value={generalCategory}
                        onChange={e => setGeneralCategory(e.target.value as NeedCategory)}
                        className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[14px]"
                      >
                        {selectedNgo.acceptedCategories.map(cat => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      What items are you contributing?
                      <input
                        type="text"
                        value={generalItemLabel}
                        onChange={e => setGeneralItemLabel(e.target.value)}
                        placeholder="e.g. Clean woollen blankets & sweaters"
                        className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[14px]"
                      />
                    </label>
                  </div>
                ) : selectedNeed ? (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[12.5px] font-medium text-[var(--ink-tertiary)]">{shelter.name}</p>
                        <h2 className="text-[18px] font-semibold text-[var(--ink-primary)]">{selectedNeed.itemTitle}</h2>
                      </div>
                      <span className="font-mono text-[13.5px] font-semibold text-[var(--primary)]">
                        {remainingOpen} still needed
                      </span>
                    </div>

                    <ProgressBar
                      className="mt-3"
                      total={selectedNeed.requested}
                      confirmed={selectedNeed.received}
                      promised={selectedNeed.promised + selectedNeed.reserved + selectedNeed.inTransit}
                      showLegend
                    />

                    {remainingOpen <= 0 && (
                      <Alert
                        tone="warning"
                        className="mt-3"
                        title="This requirement was just fulfilled while you were browsing"
                        action={
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setGeneralNgoDonation(true)}
                            >
                              Donate to NGO hub
                            </Button>
                            <Button
                              to={`${ROUTES.explore}?q=${encodeURIComponent(selectedNeed.category)}`}
                              variant="outline"
                              size="sm"
                            >
                              Find similar {selectedNeed.category.toLowerCase()} needs
                            </Button>
                          </div>
                        }
                      >
                        0 open units remain for {selectedNeed.itemTitle}. Choose another active shelter below or donate
                        to a partner NGO collection centre.
                      </Alert>
                    )}

                    <label className="mt-3 block text-[12.5px] text-[var(--ink-secondary)]">
                      Switch requirement
                      <select
                        value={selectedNeed.id}
                        onChange={e => setSelectedNeedId(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px] text-[var(--ink-primary)]"
                      >
                        {publicRequirements.map(req => (
                          <option key={req.id} value={req.id}>
                            {req.shelterName} — {req.itemTitle} ({remainingOpenForRequirement(req)} open)
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="donate-qty" className="text-[14px] font-semibold text-[var(--ink-primary)]">
                      How many units can you contribute?
                    </label>
                    {!generalNgoDonation && (
                      <span className="text-[12.5px] text-[var(--ink-secondary)]">Max open: {remainingOpen}</span>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <input
                      id="donate-qty"
                      type="number"
                      min={1}
                      max={generalNgoDonation ? 200 : Math.max(1, remainingOpen)}
                      value={quantity}
                      onChange={e => {
                        const cap = generalNgoDonation ? 200 : Math.max(1, remainingOpen)
                        setQuantity(Math.max(1, Math.min(cap, Number(e.target.value) || 1)))
                      }}
                      className="w-28 min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 font-mono text-[16px] font-semibold text-[var(--ink-primary)]"
                    />
                    <span className="text-[13.5px] text-[var(--ink-secondary)]">
                      {generalNgoDonation
                        ? `Held in ${selectedNgo.name} inventory until matched to a shelter.`
                        : `After your promise, ${Math.max(0, remainingOpen - quantity)} will remain open.`}
                    </span>
                  </div>
                </div>

                <div>
                  <p className="text-[14px] font-semibold text-[var(--ink-primary)]">Item condition</p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setCondition('new_sealed')}
                      className={`rounded-[var(--radius-md)] border p-3.5 text-left transition-colors cursor-pointer ${
                        condition === 'new_sealed'
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]'
                      }`}
                    >
                      <p className="text-[14px] font-semibold text-[var(--ink-primary)]">New or sealed</p>
                      <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">Unused items in clean packaging</p>
                    </button>

                    <button
                      type="button"
                      disabled={requiresSealedAndExpiry || (!generalNgoDonation && !shelter.acceptsUsedItems)}
                      onClick={() => setCondition('gently_used_clean')}
                      className={`rounded-[var(--radius-md)] border p-3.5 text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        condition === 'gently_used_clean'
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]'
                      }`}
                    >
                      <p className="text-[14px] font-semibold text-[var(--ink-primary)]">Gently used &amp; clean</p>
                      <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                        {requiresSealedAndExpiry
                          ? 'Food and medicines must be commercially sealed'
                          : generalNgoDonation || shelter.acceptsUsedItems
                            ? 'Freshly washed, intact zips & seams'
                            : 'Not accepted for this item/shelter'}
                      </p>
                    </button>
                  </div>
                </div>

                {requiresSealedAndExpiry && (
                  <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--tint-amber)] p-3.5 text-[13px] text-[var(--ink-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sealedExpiryConfirmed}
                      onChange={e => {
                        setSealedExpiryConfirmed(e.target.checked)
                        setStepError('')
                      }}
                      className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                    />
                    <span>
                      I confirm these {activeCategory.toLowerCase()} are commercially sealed, within expiry dates, and destined for an approved recipient.
                    </span>
                  </label>
                )}

                {stepError && (
                  <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
                    {stepError}
                  </p>
                )}

                <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
                  <Button
                    variant="primary"
                    disabled={!generalNgoDonation && remainingOpen <= 0}
                    onClick={() => {
                      setStepError('')
                      const cap = generalNgoDonation ? 200 : remainingOpen
                      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > cap) {
                        setStepError(`Enter a whole quantity between 1 and ${cap}.`)
                        return
                      }
                      if (requiresSealedAndExpiry && !sealedExpiryConfirmed) {
                        setStepError('Confirm sealed packaging and valid expiry date before continuing.')
                        return
                      }
                      setStep(2)
                    }}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Choose delivery method
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="mt-6 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={generalNgoDonation || !shelter.directDeliveryAvailable}
                    onClick={() => setMethod('direct')}
                    className={`rounded-[var(--radius-lg)] border p-5 text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      method === 'direct'
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] ring-2 ring-[var(--primary)]/20'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Building2 className="h-5 w-5 text-[var(--primary)]" />
                      <span className="font-mono text-[12px] text-[var(--ink-tertiary)]">
                        {typeof shelter.distanceKm === 'number' ? `~${shelter.distanceKm.toFixed(1)} km` : 'Direct delivery'}
                      </span>
                    </div>
                    <h2 className="mt-3 text-[16.5px] font-semibold text-[var(--ink-primary)]">
                      Deliver directly to the shelter
                    </h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                      Bring supplies directly to {shelter.name}. Receiving hours: {shelter.directDeliveryHours}.
                    </p>
                    <p className="mt-2.5 text-[12px] font-medium text-[var(--primary)]">
                      Responsibility: Shelter staff confirm physical receipt on arrival.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethod('ngo')}
                    className={`rounded-[var(--radius-lg)] border p-5 text-left transition-all cursor-pointer ${
                      method === 'ngo'
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] ring-2 ring-[var(--primary)]/20'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <HeartHandshake className="h-5 w-5 text-[var(--accent-mint)]" />
                      <span className="font-mono text-[12px] text-[var(--ink-tertiary)]">
                        {typeof selectedNgo.distanceKm === 'number' ? `~${selectedNgo.distanceKm.toFixed(1)} km` : 'Partner hub'}
                      </span>
                    </div>
                    <h2 className="mt-3 text-[16.5px] font-semibold text-[var(--ink-primary)]">
                      Drop off at a nearby NGO
                    </h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                      Drop off at an authorised collection centre ({selectedNgo.hours}).
                    </p>
                    <p className="mt-2.5 text-[12px] font-medium text-[var(--accent-mint)]">
                      Responsibility: The NGO accepts custody and coordinates onward shelter delivery.
                    </p>
                  </button>
                </div>

                {method === 'ngo' && (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
                    <label className="block text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      Select partner NGO collection centre
                      <select
                        value={selectedNgo.id}
                        onChange={e => setSelectedNgoId(e.target.value)}
                        className="mt-2 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[14px] text-[var(--ink-primary)]"
                      >
                        {partnerNgos.map(ngo => (
                          <option key={ngo.id} value={ngo.id}>
                            {ngo.name} — {ngo.area} ({typeof ngo.distanceKm === 'number' ? `~${ngo.distanceKm.toFixed(1)} km · ` : ''}{ngo.hours})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
                  <Button variant="primary" onClick={() => setStep(3)} rightIcon={<ArrowRight className="h-4 w-4" />}>
                    Pick date &amp; time
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="mt-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3.5 py-2 text-[12.5px] text-[var(--ink-secondary)]">
                  <span>
                    Destination clock: <strong className="text-[var(--ink-primary)]">{schedule.timeZone}</strong>
                  </span>
                  {schedule.earliestFeasible && (
                    <span>
                      Earliest feasible:{' '}
                      <strong className="text-[var(--primary)]">
                        {schedule.earliestFeasible.dateLabel} · {schedule.earliestFeasible.slotLabel}
                      </strong>
                    </span>
                  )}
                </div>

                <div>
                  <p className="text-[14px] font-semibold text-[var(--ink-primary)]">Select preferred date</p>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                    {schedule.days.map(day => (
                      <button
                        key={day.dateIso}
                        type="button"
                        disabled={day.closed}
                        onClick={() => {
                          setSlotDate(day.dateIso)
                          const firstOpen = day.slots.find(s => s.available)
                          if (firstOpen) setSlotTime(firstOpen.label)
                        }}
                        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3.5 text-[14px] font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          slotDate === day.dateIso
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-primary)]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Calendar className="h-4 w-4" />
                          <span>{day.label}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[14px] font-semibold text-[var(--ink-primary)]">Select arrival time window</p>
                  <div className="mt-2.5 space-y-2">
                    {(schedule.days.find(d => d.dateIso === slotDate)?.slots ?? schedule.days[0]?.slots ?? []).map(slot => {
                      const isEarliest =
                        schedule.earliestFeasible?.dateIso === slot.dateIso &&
                        schedule.earliestFeasible?.slotId === slot.slotId
                      return (
                        <button
                          key={slot.slotId}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSlotTime(slot.label)}
                          className={`flex w-full min-h-[44px] items-center justify-between gap-2.5 rounded-[var(--radius-sm)] border px-3.5 text-left text-[14px] font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            slotTime === slot.label && slot.available
                              ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-primary)]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <Clock className="h-4 w-4" />
                            <span>{slot.label}</span>
                          </span>
                          <span className="text-[12px] text-[var(--ink-tertiary)]">
                            {!slot.available
                              ? slot.reason === 'full'
                                ? 'Slot full'
                                : slot.reason === 'past_cutoff'
                                  ? 'Passed / cutoff'
                                  : slot.reason === 'outside_hours'
                                    ? 'Outside hours'
                                    : 'Closed'
                              : isEarliest
                                ? `Suggested · ${slot.remainingCapacity} left`
                                : `${slot.remainingCapacity} left`}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
                  <Button
                    variant="primary"
                    disabled={!schedule.days.find(d => d.dateIso === slotDate)?.slots.find(s => s.label === slotTime)?.available}
                    onClick={() => setStep(4)}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Review summary
                  </Button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="mt-6 space-y-5">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-5">
                  <h2 className="type-h3 text-[var(--ink-primary)]">Contribution summary</h2>
                  <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
                    <div>
                      <dt className="text-[12px] text-[var(--ink-tertiary)]">Item &amp; condition</dt>
                      <dd className="font-semibold text-[var(--ink-primary)]">
                        {quantity} × {generalNgoDonation ? generalItemLabel || generalCategory : selectedNeed?.itemTitle} (
                        {condition === 'new_sealed' ? 'New / sealed' : 'Gently used & clean'})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-[var(--ink-tertiary)]">
                        {generalNgoDonation ? 'Inventory allocation' : 'Beneficiary shelter'}
                      </dt>
                      <dd className="font-semibold text-[var(--ink-primary)]">
                        {generalNgoDonation ? `${selectedNgo.name} (General Inventory)` : shelter.name}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-[var(--ink-tertiary)]">Delivery method</dt>
                      <dd className="font-semibold text-[var(--ink-primary)]">
                        {method === 'direct'
                          ? 'Direct delivery to shelter'
                          : `Drop off at NGO (${selectedNgo.name})`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-[var(--ink-tertiary)]">Expected time</dt>
                      <dd className="font-semibold text-[var(--ink-primary)]">
                        {activeDateLabel} · {slotTime}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-2 rounded-[var(--radius-md)] bg-[var(--tint-sky)] p-3.5 text-[13px] text-[var(--ink-secondary)]">
                  <StatusBadge tone={dataMode === 'live' && !generalNgoDonation ? 'verified' : 'pending'}>
                    {dataMode === 'live' && !generalNgoDonation
                      ? 'Live pledge · stock updates upon receipt'
                      : 'Practice donation · saved on this device'}
                  </StatusBadge>
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <p className="m-0">
                      {dataMode === 'live' && !generalNgoDonation
                        ? `Confirming reserves ${quantity} promised units against ${shelter.name}'s open requirement. Received stock only updates after the recipient confirms delivery.`
                        : `Confirming saves these ${quantity} units locally on this device only (does not affect live shelter stock).`}
                    </p>
                  </div>
                </div>

                {error && (
                  <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
                    {error}
                  </p>
                )}

                <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
                  <Button
                    variant="primary"
                    size="lg"
                    disabled={isOffline || submittingLive}
                    onClick={() => void handleConfirm()}
                    rightIcon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    {submittingLive
                      ? 'Confirming on AWS...'
                      : status === 'authenticated'
                        ? 'Confirm contribution'
                        : 'Sign in to confirm contribution'}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}
