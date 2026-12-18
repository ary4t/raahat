import { useEffect, useState, type FormEvent } from 'react'
import { Authenticator } from '@aws-amplify/ui-react'
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, HandHeart, HeartHandshake, Lock } from 'lucide-react'
import {
  clearAuthReturnIntent,
  loadAuthReturnIntent,
  saveAuthReturnIntent,
  useAuth,
  type DemoRole,
  type OnboardingProfile,
} from '../lib/auth.tsx'
import { Link, ROUTES, sanitizeRedirect, useRouter } from '../lib/router.tsx'
import { OrganizationOnboardingForm, PendingVerificationCard } from '../components/auth/OrganizationOnboarding.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardHeader } from '../components/ui/Card.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'

interface AuthPageProps {
  mode: 'login' | 'register'
}

const ROLE_OPTIONS: Array<{
  id: DemoRole
  title: string
  subtitle: string
  description: string
  icon: typeof HandHeart
}> = [
  {
    id: 'volunteer',
    title: 'Volunteer',
    subtitle: 'Short sign-up',
    description: 'Donate personal belongings, help transport supplies, or do both.',
    icon: HandHeart,
  },
  {
    id: 'shelter',
    title: 'Shelter',
    subtitle: 'Verified org onboarding',
    description: 'Publish shelter requirements and confirm incoming donations.',
    icon: Building2,
  },
  {
    id: 'coordinator',
    title: 'Coordinator (NGO)',
    subtitle: 'Verified org onboarding',
    description: 'Represent an NGO or collection centre managing and distributing supplies.',
    icon: HeartHandshake,
  },
]

function describeRedirect(path: string): string {
  if (path.startsWith('/donate')) return 'Finish confirming your supply contribution'
  if (path.startsWith('/shelters/')) return 'Return to the shelter requirement you were viewing'
  if (path === ROUTES.dispatch) return 'Continue to Live Dispatch Workspace'
  if (path === ROUTES.explore) return 'Return to Explore Needs'
  if (path === ROUTES.ngos) return 'Return to Find NGOs'
  return 'Continue to your Dashboard'
}

export function AuthPage({ mode }: AuthPageProps) {
  const { cloudMode, status, onboardingProfile, signInLocalDemo, saveOnboardingProfile } = useAuth()
  const { searchParams, navigate } = useRouter()

  const queryRedirect = searchParams.get('redirect')
  const savedIntent = loadAuthReturnIntent()
  const redirectTarget = sanitizeRedirect(queryRedirect ?? savedIntent?.returnTo ?? null, ROUTES.dashboard)

  const initialRoleParam = searchParams.get('role')
  const initialRole: DemoRole | null =
    initialRoleParam === 'shelter' || initialRoleParam === 'coordinator' || initialRoleParam === 'volunteer'
      ? initialRoleParam
      : null

  const [selectedRole, setSelectedRole] = useState<DemoRole | null>(initialRole)
  const [volunteerName, setVolunteerName] = useState('')
  const [volunteerArea, setVolunteerArea] = useState('')
  const [canDonate, setCanDonate] = useState(true)
  const [canTransport, setCanTransport] = useState(false)
  const [volunteerError, setVolunteerError] = useState('')
  const [awaitingAccountStep, setAwaitingAccountStep] = useState(false)
  const [submittedPendingProfile, setSubmittedPendingProfile] = useState<OnboardingProfile | null>(null)

  useEffect(() => {
    if (queryRedirect && queryRedirect !== ROUTES.dashboard) {
      saveAuthReturnIntent(redirectTarget, describeRedirect(redirectTarget))
    }
  }, [queryRedirect, redirectTarget])

  useEffect(() => {
    if (status === 'authenticated' && !submittedPendingProfile) {
      if (mode === 'register' && onboardingProfile?.verificationStatus === 'pending_verification') {
        setSubmittedPendingProfile(onboardingProfile)
        return
      }
      clearAuthReturnIntent()
      navigate(redirectTarget, { replace: true })
    }
  }, [status, mode, navigate, redirectTarget, submittedPendingProfile, onboardingProfile])

  const isRegister = mode === 'register'
  const showReturnBanner = redirectTarget !== ROUTES.dashboard

  const finishVolunteerStep = (event: FormEvent) => {
    event.preventDefault()
    setVolunteerError('')
    if (!volunteerName.trim() || !volunteerArea.trim()) {
      setVolunteerError('Please enter your name and neighbourhood so shelters know your general area.')
      return
    }
    if (!canDonate && !canTransport) {
      setVolunteerError('Select at least one way you would like to help (you can change this later).')
      return
    }

    const profile: OnboardingProfile = {
      role: 'volunteer',
      fullName: volunteerName.trim(),
      neighbourhood: volunteerArea.trim(),
      canDonateSupplies: canDonate,
      canTransportSupplies: canTransport,
      verificationStatus: 'active',
      updatedAt: new Date().toISOString(),
    }
    saveOnboardingProfile(profile)

    if (cloudMode) {
      setAwaitingAccountStep(true)
    } else {
      signInLocalDemo('volunteer')
      clearAuthReturnIntent()
      navigate(redirectTarget, { replace: true })
    }
  }

  const finishOrgOnboarding = (profile: OnboardingProfile) => {
    saveOnboardingProfile(profile)
    if (cloudMode) {
      setSubmittedPendingProfile(profile)
      setAwaitingAccountStep(true)
    } else {
      signInLocalDemo(profile.role)
      setSubmittedPendingProfile(profile)
    }
  }

  const switchAuthUrl = (target: string) =>
    showReturnBanner ? `${target}?redirect=${encodeURIComponent(redirectTarget)}` : target

  return (
    <div className="container-grid py-10 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <Link
          to={ROUTES.home}
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to public site
        </Link>

        <div className="mt-5">
          <StatusBadge tone="active" icon={<Lock className="h-3.5 w-3.5" />}>
            {cloudMode ? 'AWS Cognito authentication' : 'Local simulation auth'}
          </StatusBadge>
          <h1 className="type-h2 mt-3 text-[var(--ink-primary)]">
            {isRegister ? 'How would you like to participate?' : 'Sign in to continue'}
          </h1>
          <p className="type-body mt-2 text-[var(--ink-secondary)]">
            {isRegister
              ? 'Choose the role that fits you. Individual volunteers complete a quick sign-up; shelters and NGOs go through a short verification flow.'
              : 'Sign in to record contributions, manage shelter requests, or coordinate NGO deliveries.'}
          </p>
        </div>

        {showReturnBanner && (
          <div className="mt-5 flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] px-4 py-3 text-[13.5px] text-[var(--ink-primary)]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--primary)]" />
            <span>
              <strong>Next step saved:</strong> {describeRedirect(redirectTarget)} right after authentication.
            </span>
          </div>
        )}

        {/* PENDING VERIFICATION SCREEN (after Shelter / NGO onboarding) */}
        {isRegister && submittedPendingProfile && !awaitingAccountStep && (
          <PendingVerificationCard
            profile={submittedPendingProfile}
            redirectTo={redirectTarget}
            onContinue={() => {
              clearAuthReturnIntent()
              navigate(redirectTarget, { replace: true })
            }}
          />
        )}

        {/* REGISTRATION ROLE PICKER + TAILORED FLOWS */}
        {isRegister && !submittedPendingProfile && !awaitingAccountStep && (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Participation role">
              {ROLE_OPTIONS.map(role => {
                const Icon = role.icon
                const active = selectedRole === role.id
                return (
                  <button
                    key={role.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSelectedRole(role.id)
                      setVolunteerError('')
                    }}
                    className={`rounded-[var(--radius-md)] border p-4 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] ring-2 ring-[var(--primary)]/20'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Icon className="h-5 w-5 text-[var(--primary)]" />
                      <span className="text-[11px] font-medium text-[var(--ink-tertiary)]">{role.subtitle}</span>
                    </div>
                    <p className="mt-2.5 text-[15px] font-semibold text-[var(--ink-primary)]">{role.title}</p>
                    <p className="mt-1 text-[12.5px] leading-snug text-[var(--ink-secondary)]">{role.description}</p>
                  </button>
                )
              })}
            </div>

            {selectedRole === 'volunteer' && (
              <Card className="mt-6" padding="lg">
                <CardHeader>
                  <div>
                    <h2 className="type-h3 text-[var(--ink-primary)]">Quick volunteer setup</h2>
                    <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                      Only the essentials—takes under a minute.
                    </p>
                  </div>
                  <StatusBadge tone="verified">Fast track</StatusBadge>
                </CardHeader>

                <CardBody>
                  <form onSubmit={finishVolunteerStep} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                        Your name *
                        <input
                          type="text"
                          value={volunteerName}
                          onChange={e => setVolunteerName(e.target.value)}
                          placeholder="Full name"
                          className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                        />
                      </label>
                      <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                        Neighbourhood / City *
                        <input
                          type="text"
                          value={volunteerArea}
                          onChange={e => setVolunteerArea(e.target.value)}
                          placeholder="e.g. Rohini, Delhi"
                          className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                        />
                      </label>
                    </div>

                    <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
                      <p className="text-[13px] font-semibold text-[var(--ink-primary)]">How do you want to help?</p>
                      <label className="flex items-center gap-2.5 text-[14px] text-[var(--ink-primary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={canDonate}
                          onChange={e => setCanDonate(e.target.checked)}
                          className="h-4 w-4 accent-[var(--primary)]"
                        />
                        <span>Donate personal supplies (blankets, clothes, food, essentials)</span>
                      </label>
                      <label className="flex items-center gap-2.5 text-[14px] text-[var(--ink-primary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={canTransport}
                          onChange={e => setCanTransport(e.target.checked)}
                          className="h-4 w-4 accent-[var(--primary)]"
                        />
                        <span>Help transport supplies from collection centres (optional)</span>
                      </label>
                    </div>

                    {volunteerError && (
                      <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
                        {volunteerError}
                      </p>
                    )}

                    <Button type="submit" variant="primary" size="lg" fullWidth rightIcon={<ArrowRight className="h-4 w-4" />}>
                      {cloudMode ? 'Continue to create account' : 'Create volunteer account'}
                    </Button>
                  </form>
                </CardBody>
              </Card>
            )}

            {(selectedRole === 'shelter' || selectedRole === 'coordinator') && (
              <OrganizationOnboardingForm
                role={selectedRole}
                onComplete={finishOrgOnboarding}
                onBackToRoles={() => setSelectedRole(null)}
              />
            )}
          </>
        )}

        {/* COGNITO / LOCAL LOGIN BOX */}
        {(!isRegister || awaitingAccountStep) && (
          <Card className="mt-6" padding="lg">
            {isRegister && awaitingAccountStep && (
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <button
                  type="button"
                  onClick={() => setAwaitingAccountStep(false)}
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to onboarding details
                </button>
                <StatusBadge tone="active">Final step · Account credentials</StatusBadge>
              </div>
            )}

            {cloudMode ? (
              <Authenticator initialState={isRegister ? 'signUp' : 'signIn'} hideSignUp={!isRegister}>
                {() => (
                  <div className="py-4 text-center text-[14px] text-[var(--ink-secondary)]">
                    Signed in. Redirecting…
                  </div>
                )}
              </Authenticator>
            ) : (
              <div>
                <CardHeader>
                  <div>
                    <h2 className="type-h3 text-[var(--ink-primary)]">Local workspace sign-in</h2>
                    <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                      AWS sandbox config is inactive—choose a local demo account to preview authenticated workspaces.
                    </p>
                  </div>
                  <StatusBadge tone="neutral">Offline demo</StatusBadge>
                </CardHeader>
                <CardBody>
                  <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                    {ROLE_OPTIONS.map(role => (
                      <Button
                        key={role.id}
                        variant={role.id === 'volunteer' ? 'primary' : 'secondary'}
                        onClick={() => {
                          signInLocalDemo(role.id, undefined, { approvedDemo: true })
                          clearAuthReturnIntent()
                          navigate(redirectTarget, { replace: true })
                        }}
                      >
                        Sign in: {role.title.split(' ')[0]}
                      </Button>
                    ))}
                  </div>
                </CardBody>
              </div>
            )}
          </Card>
        )}

        <p className="mt-5 text-center text-[14px] text-[var(--ink-secondary)]">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <Link to={switchAuthUrl(ROUTES.login)} className="editorial-link font-medium">
                Sign In
              </Link>
            </>
          ) : (
            <>
              New to Raahat?{' '}
              <Link to={switchAuthUrl(ROUTES.register)} className="editorial-link font-medium">
                Create an account
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  )
}
