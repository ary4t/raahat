import { useEffect, useState } from 'react'
import { ArrowRight, Building2, Clock, HandHeart, HeartHandshake, Minus, Plus, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react'
import { useAuth } from '../lib/auth.tsx'
import { remainingOpenForRequirement, usePlatform } from '../lib/platform-store.tsx'
import { buildAuthRedirect, ROUTES, useRouter } from '../lib/router.tsx'
import { CoordinatorDashboard } from '../components/dashboard/CoordinatorDashboard.tsx'
import { ShelterDashboard } from '../components/dashboard/ShelterDashboard.tsx'
import { VolunteerDashboard } from '../components/dashboard/VolunteerDashboard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { SkeletonCard } from '../components/ui/Skeleton.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'

export function DashboardPage({ section }: { section?: 'volunteer' | 'shelter' | 'coordinator' }) {
  const { cloudMode, status, user, onboardingProfile } = useAuth()
  const { pathname, navigate } = useRouter()
  const { state, cloudDiscovery, modifyCommitmentQuantity, cancelUserCommitment, expireCommitment } = usePlatform()
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') {
      navigate(buildAuthRedirect(ROUTES.login, pathname), { replace: true })
    }
  }, [status, navigate, pathname])

  if (status !== 'authenticated') {
    return (
      <div className="container-grid py-12 space-y-5">
        <div className="grid gap-5 md:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    )
  }

  if (section === 'volunteer') return <VolunteerDashboard />
  if (section === 'shelter') return <ShelterDashboard />
  if (section === 'coordinator') return <CoordinatorDashboard />

  const hasServerOrgRole =
    user?.groups.includes('Coordinator') ||
    user?.groups.includes('ShelterManager') ||
    user?.groups.includes('ShelterManagerB')

  const isPendingOrgVerification =
    onboardingProfile?.verificationStatus === 'pending_verification' && !hasServerOrgRole

  const myCommitments = state.commitments.filter(c => c.userId === user?.userId)

  return (
    <div className="container-grid py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <StatusBadge tone="verified" showDot>
            Authenticated workspace
          </StatusBadge>
          <h1 className="type-h2 mt-3 text-[var(--ink-primary)]">
            Welcome{onboardingProfile?.fullName ? `, ${onboardingProfile.fullName}` : user?.email ? `, ${user.email}` : ''}
          </h1>
          <p className="type-body mt-1 text-[var(--ink-secondary)]">
            Sample pledge &amp; dashboard practice runs are saved on this device; open Live Dispatch Workspace for shared AWS stock.
          </p>
        </div>

        <Button
          to={ROUTES.dispatch}
          variant="primary"
          size="lg"
          leftIcon={<ShieldCheck className="h-4.5 w-4.5" />}
          rightIcon={<ArrowRight className="h-4 w-4" />}
        >
          Open Live Dispatch Workspace
        </Button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-secondary)]">
        <span>Connection:</span>
        <StatusBadge tone="neutral">
          Sample/practice tabs: this device only
        </StatusBadge>
        {cloudMode && (
          <StatusBadge tone="active">
            AWS dispatch available at /dispatch
          </StatusBadge>
        )}
        {cloudDiscovery && (
          <StatusBadge tone="verified">
            AWS public directory ({cloudDiscovery.shelterNeeds.length} shelter requests)
          </StatusBadge>
        )}
        {user?.groups.length ? (
          user.groups.map(group => (
            <StatusBadge key={group} tone="neutral">
              Role: {group}
            </StatusBadge>
          ))
        ) : (
          <StatusBadge tone="neutral">Standard member account</StatusBadge>
        )}
      </div>

      {isPendingOrgVerification && onboardingProfile && (
        <Card variant="tinted" tint="amber" className="mt-6">
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <Clock className="h-5 w-5 text-[var(--tertiary)]" />
              <h2 className="type-h3 text-[var(--ink-primary)]">
                {onboardingProfile.organisationName ?? 'Organisation'} · Pending Verification
              </h2>
            </div>
            <StatusBadge tone="pending">Awaiting approval</StatusBadge>
          </CardHeader>
          <CardBody className="space-y-2 text-[14px] text-[var(--ink-secondary)]">
            <p>
              Your application for <strong className="text-[var(--ink-primary)]">{onboardingProfile.serviceArea}</strong>{' '}
              (reference: <span className="font-mono">{onboardingProfile.verificationDocumentName}</span>) is under review.
            </p>
            <p className="inline-flex items-center gap-2 text-[13px]">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--tertiary)]" />
              <span>
                Server-side permissions remain enforced—selecting a shelter or coordinator role during registration does
                not grant backend management rights until verified.
              </span>
            </p>
          </CardBody>
        </Card>
      )}

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        <Card variant="tinted" tint="sky">
          <CardHeader>
            <HandHeart className="h-5 w-5 text-[var(--primary)]" />
            <StatusBadge tone="neutral">Practice · this device</StatusBadge>
          </CardHeader>
          <CardBody>
            <h2 className="type-h3 text-[var(--ink-primary)]">Volunteer workspace</h2>
            <p className="mt-2 text-[14px] text-[var(--ink-secondary)]">
              Track supply donations, browse delivery opportunities, and follow step-by-step handoff instructions.
            </p>
          </CardBody>
          <CardFooter>
            <Button to={ROUTES.volunteerDashboard} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
              Open volunteer dashboard
            </Button>
          </CardFooter>
        </Card>

        <Card variant="tinted" tint="peach">
          <CardHeader>
            <Building2 className="h-5 w-5 text-[var(--tertiary)]" />
            <StatusBadge tone="neutral">Practice · this device</StatusBadge>
          </CardHeader>
          <CardBody>
            <h2 className="type-h3 text-[var(--ink-primary)]">Shelter workspace</h2>
            <p className="mt-2 text-[14px] text-[var(--ink-secondary)]">
              Publish shelter requests, monitor promised arrivals, and confirm physical receipts.
            </p>
          </CardBody>
          <CardFooter>
            <Button to={ROUTES.shelterDashboard} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
              Open shelter dashboard
            </Button>
          </CardFooter>
        </Card>

        <Card variant="tinted" tint="mint">
          <CardHeader>
            <HeartHandshake className="h-5 w-5 text-[var(--accent-mint)]" />
            <StatusBadge tone="neutral">Practice · this device</StatusBadge>
          </CardHeader>
          <CardBody>
            <h2 className="type-h3 text-[var(--ink-primary)]">Coordinator &amp; Dispatch</h2>
            <p className="mt-2 text-[14px] text-[var(--ink-secondary)]">
              Receive drop-offs, combine category stock, and allocate deliveries to matching shelters.
            </p>
          </CardBody>
          <CardFooter>
            <Button to={ROUTES.coordinatorDashboard} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
              Open coordinator dashboard
            </Button>
          </CardFooter>
        </Card>
      </div>

      {/* My Promised Contributions */}
      <section className="mt-10" aria-labelledby="my-commitments-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="my-commitments-heading" className="type-h3 text-[var(--ink-primary)]">
              Practice donations · saved on this device
            </h2>
            <p className="text-[13.5px] text-[var(--ink-secondary)]">
              Sample pledges stay on this browser only and create zero AWS dispatchable stock until M15 hub intake links.
            </p>
          </div>
          <Button to={ROUTES.explore} variant="outline" size="sm">
            Donate more supplies
          </Button>
        </div>

        {actionError && (
          <p role="alert" className="mb-3 rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
            {actionError}
          </p>
        )}

        {myCommitments.length === 0 ? (
          <Card variant="outlined">
            <CardBody>
              <p className="text-[14px] text-[var(--ink-secondary)]">
                You have no active supply commitments yet. Browse open shelter needs to contribute items.
              </p>
            </CardBody>
          </Card>
        ) : (
          <div className="space-y-3">
            {myCommitments.map(item => {
              const need = state.requirements.find(r => r.id === item.needId)
              const remainingOpen = item.isGeneralNgoDonation
                ? 200
                : need
                  ? remainingOpenForRequirement(need)
                  : 0
              const canModify = item.status === 'promised'

              return (
                <Card key={item.id} padding="md">
                  <div className="flex flex-wrap items-start justify-between gap-4">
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
                      <h3 className="mt-1 text-[16.5px] font-semibold text-[var(--ink-primary)]">
                        {item.quantity} × {item.itemTitle} → {item.shelterName}
                      </h3>
                      <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                        {item.method === 'direct'
                          ? `Direct shelter delivery (${item.destinationName})`
                          : `Drop-off at NGO (${item.destinationName})`}{' '}
                        · {item.slotDate}, {item.slotTime}
                      </p>
                    </div>

                    {canModify && user && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)]">
                          <button
                            type="button"
                            aria-label="Decrease promised quantity"
                            disabled={item.quantity <= 1}
                            onClick={() => {
                              setActionError('')
                              const res = modifyCommitmentQuantity(item.id, user.userId, item.quantity - 1)
                              if (!res.ok) setActionError(res.message)
                            }}
                            className="inline-flex h-9 w-9 items-center justify-center text-[var(--ink-primary)] disabled:opacity-40 cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-2.5 font-mono text-[13px] font-semibold">{item.quantity}</span>
                          <button
                            type="button"
                            aria-label="Increase promised quantity"
                            disabled={remainingOpen <= 0}
                            onClick={() => {
                              setActionError('')
                              const res = modifyCommitmentQuantity(item.id, user.userId, item.quantity + 1)
                              if (!res.ok) setActionError(res.message)
                            }}
                            className="inline-flex h-9 w-9 items-center justify-center text-[var(--ink-primary)] disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => expireCommitment(item.id)}
                          title="Simulate commitment expiry"
                        >
                          Expire
                        </Button>

                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => cancelUserCommitment(item.id, user.userId)}
                          leftIcon={<XCircle className="h-3.5 w-3.5" />}
                        >
                          Cancel
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
