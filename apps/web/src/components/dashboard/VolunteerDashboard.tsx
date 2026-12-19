import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HandHeart,
  History,
  LayoutDashboard,
  MapPin,
  Minus,
  Navigation,
  Package,
  Plus,
  QrCode,
  Truck,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../lib/auth.tsx'
import {
  remainingOpenForRequirement,
  usePlatform,
  type PlatformCommitment,
  type PlatformDelivery,
} from '../../lib/platform-store.tsx'
import type { IssuedHandoverCredentialDTO, LiveContributionDTO } from '../../services/aws-platform.ts'
import { ROUTES } from '../../lib/router.tsx'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../ui/Card.tsx'
import { HandoffQrBadge } from '../ui/HandoffQrBadge.tsx'
import { IssueReportForm } from '../ui/IssueReportForm.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'
import { DashboardShell, type DashboardNavItem } from './DashboardShell.tsx'

type VolunteerTab = 'overview' | 'donations' | 'opportunities' | 'history'

function DonationTimeline({ commitment }: { commitment: PlatformCommitment }) {
  if (commitment.status === 'cancelled' || commitment.status === 'expired') {
    return (
      <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3 py-2 text-[13px] text-[var(--ink-tertiary)]">
        {commitment.status === 'expired'
          ? 'This commitment expired before drop-off and its promised units were released.'
          : 'This commitment was cancelled before drop-off.'}
      </p>
    )
  }

  const ngoAccepted = commitment.status === 'received_by_ngo' || commitment.status === 'in_transit' || commitment.status === 'received'
  const inTransit = commitment.status === 'in_transit' || commitment.status === 'received'
  const received = commitment.status === 'received'

  const steps =
    commitment.method === 'ngo'
      ? [
          { label: 'Contribution Confirmed', done: true },
          { label: 'Dropped Off', done: ngoAccepted },
          { label: 'Received by NGO', done: ngoAccepted },
          { label: 'In Transit', done: inTransit },
          { label: 'Received by Shelter', done: received },
        ]
      : [
          { label: 'Contribution Confirmed', done: true },
          { label: 'Direct Drop-off Scheduled', done: true },
          { label: 'Received by Shelter', done: received },
        ]

  return (
    <ol className="mt-4 grid gap-2 list-none p-0 m-0 sm:grid-cols-5">
      {steps.map((step, index) => (
        <li
          key={step.label}
          className={`rounded-[var(--radius-sm)] border px-3 py-2 text-[12px] ${
            step.done
              ? 'border-[var(--accent-mint)]/35 bg-[var(--tint-mint)] text-[var(--accent-mint)] font-semibold'
              : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-tertiary)]'
          }`}
        >
          <span className="block font-mono text-[10.5px]">0{index + 1}</span>
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  )
}

export function VolunteerDashboard() {
  const { onboardingProfile, user } = useAuth()
  const {
    state,
    dataMode,
    myLiveContributions,
    refreshMyLiveContributions,
    updateLiveContribution,
    issueLiveHandoverCredential,
    modifyCommitmentQuantity,
    cancelUserCommitment,
    acceptDeliveryOpportunity,
    confirmDeliveryPickup,
    confirmShelterDeliveryReceipt,
    reportDeliveryDelay,
    reportDeliveryFailure,
    cancelVolunteerTrip,
  } = usePlatform()

  useEffect(() => {
    if (dataMode === 'live') {
      void refreshMyLiveContributions()
    }
  }, [dataMode, refreshMyLiveContributions])

  const [activeTab, setActiveTab] = useState<VolunteerTab>('overview')
  const [actionError, setActionError] = useState('')
  const [noVehicleOnly, setNoVehicleOnly] = useState(false)
  const [reviewingOppId, setReviewingOppId] = useState<string | null>(null)
  const [delayOppId, setDelayOppId] = useState<string | null>(null)
  const [delayText, setDelayText] = useState('')
  const [issueOppId, setIssueOppId] = useState<string | null>(null)
  const [issueText, setIssueText] = useState('')
  const [issuedPasses, setIssuedPasses] = useState<Record<string, IssuedHandoverCredentialDTO>>({})

  const handleIssueHandoverPass = async (contributionId: string) => {
    setActionError('')
    const res = await issueLiveHandoverCredential({ targetKind: 'contribution', targetId: contributionId })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setIssuedPasses(prev => ({ ...prev, [contributionId]: res.data }))
  }

  const userId = user?.userId ?? 'local-volunteer'
  const greetingName = onboardingProfile?.fullName || user?.email || 'Volunteer'

  const myCommitments = state.commitments.filter(c => c.userId === userId)
  const activeCommitments = myCommitments.filter(c => c.status === 'promised' || c.status === 'received_by_ngo')

  const myActiveTrips = state.deliveries.filter(
    d => d.assignedVolunteerId === userId && (d.status === 'accepted' || d.status === 'picked_up'),
  )
  const openOpportunities = state.deliveries.filter(
    d => d.status === 'pending_assignment' && (!noVehicleOnly || d.noVehicleFriendly),
  )

  const verifiedImpact = state.history.filter(
    h => !h.actorUserId || h.actorUserId === userId,
  )

  const navItems: ReadonlyArray<DashboardNavItem<VolunteerTab>> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'donations', label: 'My Donations', icon: HandHeart, badge: activeCommitments.length },
    { id: 'opportunities', label: 'Delivery Opportunities', icon: Truck, badge: openOpportunities.length },
    { id: 'history', label: 'Contribution History', icon: History },
  ]

  const handleAccept = (oppId: string) => {
    setActionError('')
    const res = acceptDeliveryOpportunity(oppId, userId, greetingName)
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setReviewingOppId(null)
  }

  const handlePickup = (oppId: string) => {
    setActionError('')
    const res = confirmDeliveryPickup(oppId, userId)
    if (!res.ok) setActionError(res.message)
  }

  const handleCompleteHandover = (trip: PlatformDelivery) => {
    setActionError('')
    const res = confirmShelterDeliveryReceipt(trip.id, trip.quantity, 0, 'Completed by volunteer')
    if (!res.ok) setActionError(res.message)
  }

  const submitDelay = (event: FormEvent) => {
    event.preventDefault()
    if (!delayOppId || !delayText.trim()) return
    reportDeliveryDelay(delayOppId, delayText)
    setDelayOppId(null)
    setDelayText('')
  }

  const submitIssue = (event: FormEvent) => {
    event.preventDefault()
    if (!issueOppId || !issueText.trim()) return
    setActionError('')
    const res = reportDeliveryFailure(issueOppId, issueText)
    if (!res.ok) setActionError(res.message)
    setIssueOppId(null)
    setIssueText('')
  }

  return (
    <DashboardShell
      workspaceLabel="Volunteer Dashboard"
      organisationName="Personal Account"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      greetingTitle={`Welcome back, ${greetingName}`}
      greetingSubtitle="Practice donor pledges and sample delivery trips on this device. Use Live Dispatch Workspace for shared live runs."
      headerActions={
        <>
          <Button to={ROUTES.explore} variant="primary" size="md" leftIcon={<Package className="h-4 w-4" />}>
            Donate supplies
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setActiveTab('opportunities')}
            leftIcon={<Truck className="h-4 w-4" />}
          >
            Find delivery opportunities
          </Button>
        </>
      }
    >
      {actionError && (
        <p role="alert" className="mb-4 rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[13.5px] font-medium text-[var(--error-ink)]">
          {actionError}
        </p>
      )}

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card variant="tinted" tint="sky">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Active supply commitments</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums">{activeCommitments.length}</p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Live status synced with recipients</p>
            </Card>
            <Card variant="tinted" tint="amber">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Upcoming deliveries</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums">{myActiveTrips.length}</p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Trips you accepted to transport</p>
            </Card>
            <Card variant="tinted" tint="mint">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Verified contributions</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums text-[var(--accent-mint)]">
                {verifiedImpact.length}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Completed donations &amp; deliveries</p>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <h2 className="type-h3 text-[var(--ink-primary)]">My active donations</h2>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab('donations')}>
                  View timeline
                </Button>
              </CardHeader>
              <CardBody>
                {activeCommitments.length === 0 ? (
                  <p className="text-[14px] text-[var(--ink-secondary)]">
                    No active supply commitments right now. Browse open shelter needs whenever you have items to share.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)] list-none p-0 m-0">
                    {activeCommitments.slice(0, 3).map(c => (
                      <li key={c.id} className="py-2.5 first:pt-0 last:pb-0">
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {c.quantity} × {c.itemTitle} → {c.shelterName}
                        </p>
                        <p className="text-[13px] text-[var(--ink-secondary)]">
                          {c.referenceNumber} · {c.slotDate}, {c.slotTime}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="type-h3 text-[var(--ink-primary)]">Upcoming deliveries &amp; open routes</h2>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab('opportunities')}>
                  Browse routes
                </Button>
              </CardHeader>
              <CardBody>
                {myActiveTrips.length > 0 ? (
                  <ul className="divide-y divide-[var(--border-subtle)] list-none p-0 m-0">
                    {myActiveTrips.map(trip => (
                      <li key={trip.id} className="py-2.5 first:pt-0 last:pb-0">
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {trip.quantity} × {trip.itemTitle} → {trip.shelterName}
                        </p>
                        <p className="text-[13px] text-[var(--ink-secondary)]">
                          {trip.status === 'picked_up' ? 'In transit · Ready for shelter handover' : `Pickup at ${trip.ngoName}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[14px] text-[var(--ink-secondary)]">
                    No delivery trips accepted. Transporting NGO supplies is completely optional—browse open routes if
                    and when you have time.
                  </p>
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* MY DONATIONS */}
      {activeTab === 'donations' && (
        <div className="space-y-4">
          {dataMode === 'live' && myLiveContributions.length > 0 && (
            <div className="space-y-3">
              <p className="text-[13px] font-semibold uppercase tracking-wide text-[var(--ink-tertiary)]">
                My live contributions
              </p>
              {myLiveContributions.map((item: LiveContributionDTO) => (
                <Card key={item.id}>
                  <CardHeader>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12.5px] font-semibold text-[var(--primary)]">
                          {item.referenceNumber}
                        </span>
                        <StatusBadge
                          tone={
                            item.status === 'received' || item.status === 'received_by_ngo'
                              ? 'verified'
                              : item.status === 'closed' || item.status === 'cancelled'
                                ? 'neutral'
                                : 'active'
                          }
                        >
                          {item.status.replace(/_/g, ' ')}
                        </StatusBadge>
                        {item.batchId && (
                          <StatusBadge tone="neutral">Batch: {item.batchId}</StatusBadge>
                        )}
                      </div>
                      <h2 className="mt-1.5 text-[17px] font-semibold text-[var(--ink-primary)]">
                        {item.promisedQuantity} × {item.itemTitle} → {item.shelterName}
                      </h2>
                      <p className="text-[13px] text-[var(--ink-secondary)]">
                        {item.method === 'direct' ? 'Direct shelter delivery' : `Via ${item.intendedDestinationName}`} ·{' '}
                        {item.slotDate} ({item.slotTime})
                        {item.acceptedQuantity > 0 ? ` · Accepted: ${item.acceptedQuantity}` : ''}
                        {item.shortfallReleased > 0 ? ` · Shortfall released: ${item.shortfallReleased}` : ''}
                      </p>
                    </div>
                  </CardHeader>
                  <CardBody className="space-y-3">
                    {item.method === 'ngo' && (
                      <p className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3 py-2 text-[12.5px] text-[var(--ink-secondary)]">
                        Pooled tracking: NGO physical intake creates usable stock earmarked toward {item.shelterName} by quantity without separate item serialization.
                      </p>
                    )}

                    {issuedPasses[item.id] && (
                      <div className="rounded-[var(--radius-sm)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-3">
                        <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--primary)]">
                          Single-use handover credential (Private — show at drop-off)
                        </p>
                        <p className="mt-1 font-mono text-[18px] font-bold text-[var(--ink-primary)]">
                          {issuedPasses[item.id].handoverCode}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                          Scoped to {issuedPasses[item.id].recipientName} · Expires {new Date(issuedPasses[item.id].expiresAtIso).toLocaleString()}
                        </p>
                      </div>
                    )}

                    {item.finalAcknowledgement && (
                      <div className="rounded-[var(--radius-sm)] border border-[var(--accent-mint)]/35 bg-[var(--tint-mint)] p-3">
                        <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--accent-mint)]">
                          Verified Final Receipt Acknowledgement
                        </p>
                        <p className="mt-1 text-[14px] font-semibold text-[var(--ink-primary)]">
                          {item.finalAcknowledgement.acceptedQuantity} units confirmed received by {item.finalAcknowledgement.organisationName}
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                          Ref {item.finalAcknowledgement.referenceNumber} · Completed {new Date(item.finalAcknowledgement.completedAt).toLocaleString()} · {item.finalAcknowledgement.routeSummary}
                        </p>
                      </div>
                    )}

                    <ol className="space-y-1.5 list-none p-0 m-0 text-[12.5px] text-[var(--ink-secondary)]">
                      {item.timeline.map((step, idx) => (
                        <li key={`${item.id}-tl-${idx}`}>
                          <strong className="text-[var(--ink-primary)]">{step.label}</strong> · {step.actor}
                          {step.at ? ` · ${new Date(step.at).toLocaleString()}` : ''}
                          {step.note ? ` — ${step.note}` : ''}
                        </li>
                      ))}
                    </ol>
                  </CardBody>
                  {item.status === 'promised' && (
                    <CardFooter>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleIssueHandoverPass(item.id)}
                        leftIcon={<QrCode className="h-3.5 w-3.5" />}
                      >
                        {issuedPasses[item.id] ? 'Refresh handover code' : 'Show handover pass'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          void updateLiveContribution({
                            contributionId: item.id,
                            expectedVersion: item.version,
                            action: 'cancel',
                          }).then(res => {
                            if (!res.ok) setActionError(res.message)
                          })
                        }
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      >
                        Cancel promise
                      </Button>
                    </CardFooter>
                  )}
                </Card>
              ))}
            </div>
          )}
          {myCommitments.length === 0 && (dataMode !== 'live' || myLiveContributions.length === 0) ? (
            <Card>
              <CardBody>
                <p className="text-[14.5px] text-[var(--ink-secondary)]">You have not committed any supply donations yet.</p>
              </CardBody>
              <CardFooter>
                <Button to={ROUTES.explore} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                  Explore shelter needs
                </Button>
              </CardFooter>
            </Card>
          ) : (
            myCommitments.map(item => {
              const need = state.requirements.find(r => r.id === item.needId)
              const remainingOpen = item.isGeneralNgoDonation
                ? 200
                : need
                  ? remainingOpenForRequirement(need)
                  : 0
              const canModify = item.status === 'promised'

              return (
                <Card key={item.id}>
                  <CardHeader>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12.5px] font-semibold text-[var(--primary)]">
                          {item.referenceNumber}
                        </span>
                        <StatusBadge
                          tone={
                            item.status === 'received' || item.status === 'received_by_ngo'
                              ? 'verified'
                              : item.status === 'cancelled' || item.status === 'expired'
                                ? 'neutral'
                                : 'pending'
                          }
                        >
                          {item.status === 'promised'
                            ? 'Promised'
                            : item.status === 'received_by_ngo'
                              ? 'Received by NGO'
                              : item.status === 'received'
                                ? 'Received by Shelter'
                                : item.status === 'expired'
                                  ? 'Expired'
                                  : 'Cancelled'}
                        </StatusBadge>
                      </div>
                      <h2 className="mt-1.5 text-[17px] font-semibold text-[var(--ink-primary)]">
                        {item.quantity} × {item.itemTitle} → {item.shelterName}
                      </h2>
                      <p className="text-[13px] text-[var(--ink-secondary)]">
                        {item.method === 'ngo'
                          ? `Via NGO (${item.destinationName})`
                          : `Direct to ${item.destinationName}`}{' '}
                        · {item.slotDate}, {item.slotTime}
                      </p>
                    </div>

                    {canModify && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)]">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            disabled={item.quantity <= 1}
                            onClick={() => modifyCommitmentQuantity(item.id, userId, item.quantity - 1)}
                            className="inline-flex h-9 w-9 items-center justify-center disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-2.5 font-mono text-[13px] font-semibold">{item.quantity}</span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            disabled={remainingOpen <= 0}
                            onClick={() => modifyCommitmentQuantity(item.id, userId, item.quantity + 1)}
                            className="inline-flex h-9 w-9 items-center justify-center disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => cancelUserCommitment(item.id, userId)}
                          leftIcon={<XCircle className="h-3.5 w-3.5" />}
                        >
                          Cancel
                        </Button>
                      </div>
                    )}
                  </CardHeader>

                  <DonationTimeline commitment={item} />

                  {item.finalAcknowledgement && (
                    <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--accent-mint)]/30 bg-[var(--tint-mint)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent-mint)]">
                      {item.finalAcknowledgement}
                    </div>
                  )}

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1 text-[12.5px] text-[var(--ink-secondary)]">
                      <p className="font-semibold text-[var(--ink-primary)]">Event timeline</p>
                      {item.timeline.map(ev => (
                        <p key={ev.id}>
                          <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">{ev.at}</span> ·{' '}
                          <strong className="text-[var(--ink-primary)]">{ev.actorOrg}</strong> — {ev.label}
                        </p>
                      ))}
                    </div>

                    {item.status === 'promised' && (
                      <HandoffQrBadge
                        reference={item.referenceNumber}
                        otp={item.handoffOtp}
                        consumed={item.otpConsumed}
                      />
                    )}
                  </div>
                </Card>
              )
            })
          )}
        </div>
      )}

      {/* DELIVERY OPPORTUNITIES */}
      {activeTab === 'opportunities' && (
        <div className="space-y-6">
          {myActiveTrips.length > 0 && (
            <div className="space-y-4">
              <h2 className="type-h3 text-[var(--ink-primary)]">Your active delivery trips</h2>
              {myActiveTrips.map(trip => (
                <Card key={trip.id} variant="elevated" className="border-[var(--primary)]/35">
                  <CardHeader>
                    <div>
                      <StatusBadge tone={trip.status === 'picked_up' ? 'active' : 'pending'}>
                        {trip.status === 'picked_up' ? 'In transit to shelter' : 'Accepted · Ready for pickup'}
                      </StatusBadge>
                      <h3 className="mt-2 text-[18px] font-semibold text-[var(--ink-primary)]">
                        {trip.quantity} × {trip.itemTitle}
                      </h3>
                      <p className="text-[13.5px] text-[var(--ink-secondary)]">
                        {trip.ngoName} → {trip.shelterName} (~{trip.distanceKm} km) · {trip.expectedWindow}
                      </p>
                      {trip.delayNote && (
                        <p className="mt-1.5 text-[13px] text-[var(--tertiary)]">Delay note sent: {trip.delayNote}</p>
                      )}
                    </div>
                  </CardHeader>

                  <CardBody>
                    <ol className="grid gap-3 list-none p-0 m-0 md:grid-cols-3">
                      <li
                        className={`rounded-[var(--radius-md)] border p-3.5 ${
                          trip.status === 'picked_up'
                            ? 'border-[var(--accent-mint)]/35 bg-[var(--tint-mint)]'
                            : 'border-[var(--primary)]/35 bg-[var(--tint-sky)]'
                        }`}
                      >
                        <p className="font-mono text-[11px] font-semibold">STEP 1 · COLLECTION CENTRE</p>
                        <p className="mt-1 text-[13.5px] font-semibold text-[var(--ink-primary)]">{trip.pickupLocation}</p>
                        <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">{trip.pickupInstructions}</p>
                      </li>
                      <li className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
                        <p className="font-mono text-[11px] font-semibold text-[var(--ink-tertiary)]">STEP 2 · ROUTE</p>
                        <p className="mt-1 inline-flex items-center gap-1 text-[13.5px] font-semibold text-[var(--ink-primary)]">
                          <Navigation className="h-3.5 w-3.5 text-[var(--primary)]" />
                          {trip.shelterArea}
                        </p>
                        <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">
                          Approx. {trip.distanceKm} km · {trip.reimbursementInfo}
                        </p>
                      </li>
                      <li className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
                        <p className="font-mono text-[11px] font-semibold text-[var(--ink-tertiary)]">STEP 3 · HANDOVER</p>
                        <p className="mt-1 text-[13.5px] font-semibold text-[var(--ink-primary)]">{trip.shelterName}</p>
                        <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">{trip.handoverInstructions}</p>
                      </li>
                    </ol>

                    {delayOppId === trip.id && (
                      <form onSubmit={submitDelay} className="mt-4 flex flex-wrap gap-2 rounded-[var(--radius-sm)] bg-[var(--tint-amber)] p-3">
                        <input
                          type="text"
                          required
                          value={delayText}
                          onChange={e => setDelayText(e.target.value)}
                          placeholder="e.g. Heavy traffic, ~20 mins late"
                          className="flex-1 min-w-[200px] min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                        />
                        <Button type="submit" variant="primary" size="sm">
                          Send delay update
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setDelayOppId(null)}>
                          Cancel
                        </Button>
                      </form>
                    )}

                    {issueOppId === trip.id && (
                      <div className="mt-4 space-y-3">
                        <form onSubmit={submitIssue} className="flex flex-wrap gap-2 rounded-[var(--radius-sm)] bg-[var(--error-bg)]/50 p-3">
                          <input
                            type="text"
                            required
                            value={issueText}
                            onChange={e => setIssueText(e.target.value)}
                            placeholder="e.g. Shelter gate closed — returning bundle to hub"
                            className="flex-1 min-w-[200px] min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                          />
                          <Button type="submit" variant="danger" size="sm">
                            Report failed handoff
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setIssueOppId(null)}>
                            Cancel
                          </Button>
                        </form>
                        <IssueReportForm
                          targetName={trip.shelterName}
                          referenceId={trip.id}
                          defaultCategory="unavailable_recipient"
                          onClose={() => setIssueOppId(null)}
                        />
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 text-[12px] text-[var(--ink-secondary)]">
                        {trip.timeline.map(ev => (
                          <p key={ev.id}>
                            <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">{ev.at}</span> ·{' '}
                            <strong className="text-[var(--ink-primary)]">{ev.actorOrg}</strong> — {ev.label}
                          </p>
                        ))}
                      </div>
                      <HandoffQrBadge
                        reference={trip.id}
                        otp={trip.handoffOtp}
                        consumed={trip.otpConsumed}
                      />
                    </div>
                  </CardBody>

                  <CardFooter>
                    <div className="flex flex-wrap gap-2">
                      {trip.status === 'accepted' && (
                        <Button variant="ghost" size="sm" onClick={() => cancelVolunteerTrip(trip.id, userId)}>
                          Cancel trip
                        </Button>
                      )}
                      <Button variant="secondary" size="sm" onClick={() => setDelayOppId(trip.id)}>
                        Report delay
                      </Button>
                      {trip.status === 'picked_up' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setIssueOppId(trip.id)}
                          leftIcon={<AlertTriangle className="h-3.5 w-3.5" />}
                        >
                          Report failed handoff
                        </Button>
                      )}
                    </div>

                    {trip.status === 'accepted' ? (
                      <Button variant="primary" size="sm" onClick={() => handlePickup(trip.id)}>
                        Confirm pickup
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleCompleteHandover(trip)}
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      >
                        Complete handover
                      </Button>
                    )}
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="type-h3 text-[var(--ink-primary)]">Available NGO transport requests</h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)]">
                  Live allocations created by NGO coordinators appear here automatically.
                </p>
              </div>
              <label className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3.5 text-[13px] font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={noVehicleOnly}
                  onChange={e => setNoVehicleOnly(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span>No vehicle needed only</span>
              </label>
            </div>

            {openOpportunities.map(opp => {
              const reviewing = reviewingOppId === opp.id
              return (
                <Card key={opp.id}>
                  <CardHeader>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={opp.noVehicleFriendly ? 'verified' : 'active'}>
                          {opp.noVehicleFriendly ? 'No vehicle needed' : opp.vehicleRequirement}
                        </StatusBadge>
                        <span className="font-mono text-[12px] text-[var(--ink-tertiary)]">~{opp.distanceKm} km</span>
                      </div>
                      <h3 className="mt-2 text-[17.5px] font-semibold text-[var(--ink-primary)]">
                        {opp.quantity} × {opp.itemTitle}
                      </h3>
                      <p className="mt-0.5 text-[13.5px] text-[var(--ink-secondary)]">
                        <strong className="text-[var(--ink-primary)]">Pickup:</strong> {opp.ngoName} ({opp.pickupLocation}) →{' '}
                        <strong className="text-[var(--ink-primary)]">Destination:</strong> {opp.shelterName} ({opp.shelterArea})
                      </p>
                    </div>
                  </CardHeader>

                  <CardBody className="space-y-2 text-[13.5px] text-[var(--ink-secondary)]">
                    <p className="inline-flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[var(--ink-tertiary)]" />
                      <span>{opp.expectedWindow}</span>
                    </p>
                    <p>
                      <strong className="text-[var(--ink-primary)]">Reimbursement:</strong> {opp.reimbursementInfo}
                    </p>

                    {reviewing && (
                      <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-4 space-y-2">
                        <p className="font-semibold text-[var(--ink-primary)]">Full journey preview</p>
                        <p>
                          <strong>1. Pickup:</strong> {opp.pickupInstructions}
                        </p>
                        <p>
                          <strong>2. Handover:</strong> {opp.handoverInstructions}
                        </p>
                        <div className="pt-2 flex flex-wrap justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => setReviewingOppId(null)}>
                            Close preview
                          </Button>
                          <Button variant="primary" size="sm" onClick={() => handleAccept(opp.id)}>
                            Accept delivery responsibility
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardBody>

                  {!reviewing && (
                    <CardFooter>
                      <span className="inline-flex items-center gap-1 text-[12.5px] text-[var(--ink-tertiary)]">
                        <MapPin className="h-3.5 w-3.5" />
                        {opp.vehicleRequirement}
                      </span>
                      <Button variant="primary" size="sm" onClick={() => setReviewingOppId(opp.id)}>
                        Review full journey
                      </Button>
                    </CardFooter>
                  )}
                </Card>
              )
            })}
          </div>
        </div>
      )}

      {/* CONTRIBUTION HISTORY */}
      {activeTab === 'history' && (
        <Card>
          <CardHeader>
            <div>
              <h2 className="type-h3 text-[var(--ink-primary)]">Your verified contribution history</h2>
              <p className="text-[13.5px] text-[var(--ink-secondary)]">
                A quiet record of confirmed supplies donated and deliveries completed.
              </p>
            </div>
            <StatusBadge tone="verified">{verifiedImpact.length} verified actions</StatusBadge>
          </CardHeader>
          <CardBody className="divide-y divide-[var(--border-subtle)]">
            {verifiedImpact.map(item => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[var(--ink-primary)]">
                      {item.usableQuantity} × {item.itemTitle}
                    </p>
                    <StatusBadge tone={item.sourceType === 'delivery' ? 'verified' : 'active'}>
                      {item.sourceType === 'delivery' ? 'Delivery trip' : 'Verified receipt'}
                    </StatusBadge>
                  </div>
                  <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                    {item.sourceLabel} · {item.recordedAt}
                    {item.note ? ` · ${item.note}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}
    </DashboardShell>
  )
}
