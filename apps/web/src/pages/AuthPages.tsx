import { useEffect, useState, type FormEvent } from 'react'
import {
  confirmResetPassword,
  confirmSignUp,
  resendSignUpCode,
  resetPassword,
  signIn,
  signUp,
} from 'aws-amplify/auth'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  HandHeart,
  HeartHandshake,
  KeyRound,
  Lock,
  MailCheck,
} from 'lucide-react'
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

type CognitoStep = 'signin' | 'signup' | 'verify_email' | 'forgot_request' | 'forgot_confirm'

const ROLE_OPTIONS: Array<{
  id: DemoRole
  title: string
  subtitle: string
  description: string
  icon: typeof HandHeart
}> = [
  {
    id: 'volunteer',
    title: 'Individual',
    subtitle: 'One account · donate & deliver',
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
    title: 'NGO',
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

function mapCognitoError(error: unknown): { code: string; message: string } {
  const errObj = error as { name?: string; message?: string } | null
  const name = errObj?.name ?? ''
  const raw = errObj?.message ?? 'Authentication could not be completed.'

  if (name === 'UserNotConfirmedException') {
    return {
      code: name,
      message: 'Your email is not verified yet. Enter the verification code sent to your inbox.',
    }
  }
  if (name === 'NotAuthorizedException') {
    return {
      code: name,
      message: 'Incorrect email or password. Double-check your details or reset your password below.',
    }
  }
  if (name === 'UserNotFoundException') {
    return {
      code: name,
      message: 'No account found with that email. Use Create account to register first.',
    }
  }
  if (name === 'UsernameExistsException') {
    return {
      code: name,
      message: 'An account already exists with this email. Sign in below instead.',
    }
  }
  if (name === 'InvalidPasswordException') {
    return {
      code: name,
      message: 'Password must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.',
    }
  }
  if (name === 'CodeMismatchException') {
    return {
      code: name,
      message: 'That verification code does not match. Check the latest email or request a new code.',
    }
  }
  if (name === 'ExpiredCodeException') {
    return {
      code: name,
      message: 'That verification code has expired. Request a fresh code below.',
    }
  }
  if (name === 'LimitExceededException') {
    return {
      code: name,
      message: 'Too many attempts. Wait a minute before requesting another verification code.',
    }
  }
  if (/SignUp is not permitted/i.test(raw)) {
    return {
      code: 'SIGNUP_DISABLED',
      message:
        'Self-registration is currently restricted by the deployed account directory. Sign in with an approved account or try again later.',
    }
  }
  return { code: name || 'AUTH_ERROR', message: raw }
}

export function AuthPage({ mode }: AuthPageProps) {
  const {
    cloudMode,
    status,
    onboardingProfile,
    membership,
    refreshAuth,
    submitOrgApplication,
    signInLocalDemo,
    saveOnboardingProfile,
  } = useAuth()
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
  const [pendingOrgProfile, setPendingOrgProfile] = useState<OnboardingProfile | null>(null)
  const [pendingOrgFile, setPendingOrgFile] = useState<File | null>(null)
  const [submittedPendingProfile, setSubmittedPendingProfile] = useState<OnboardingProfile | null>(null)
  const [submittingOrg, setSubmittingOrg] = useState(false)
  const [orgSubmitError, setOrgSubmitError] = useState('')

  // Cognito form states
  const [cognitoStep, setCognitoStep] = useState<CognitoStep>(mode === 'register' ? 'signup' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authInfo, setAuthInfo] = useState('')

  useEffect(() => {
    setCognitoStep(mode === 'register' ? 'signup' : 'signin')
    setAuthError('')
    setAuthInfo('')
  }, [mode])

  useEffect(() => {
    if (queryRedirect && queryRedirect !== ROUTES.dashboard) {
      saveAuthReturnIntent(redirectTarget, describeRedirect(redirectTarget))
    }
  }, [queryRedirect, redirectTarget])

  useEffect(() => {
    if (status === 'authenticated' && !submittedPendingProfile && !submittingOrg) {
      if (
        mode === 'register' &&
        (onboardingProfile?.verificationStatus === 'pending_verification' ||
          membership?.status === 'pending' ||
          membership?.status === 'correction_requested' ||
          membership?.status === 'suspended' ||
          membership?.status === 'rejected')
      ) {
        setSubmittedPendingProfile(
          onboardingProfile ?? {
            role: membership?.role === 'coordinator' ? 'coordinator' : 'shelter',
            fullName: membership?.representativeName ?? '',
            neighbourhood: membership?.serviceArea ?? '',
            canDonateSupplies: false,
            canTransportSupplies: false,
            organisationName: membership?.organisationName,
            serviceArea: membership?.serviceArea,
            verificationDocumentName: membership?.verificationDocumentName,
            verificationStatus:
              membership?.status === 'correction_requested'
                ? 'correction_requested'
                : membership?.status === 'suspended'
                  ? 'suspended'
                  : membership?.status === 'rejected'
                    ? 'rejected'
                    : 'pending_verification',
            updatedAt: membership?.updatedAt ?? new Date().toISOString(),
          },
        )
        return
      }
      clearAuthReturnIntent()
      navigate(redirectTarget, { replace: true })
    }
  }, [status, mode, navigate, redirectTarget, submittedPendingProfile, submittingOrg, onboardingProfile, membership])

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
      setCognitoStep('signup')
    } else {
      signInLocalDemo('volunteer')
      clearAuthReturnIntent()
      navigate(redirectTarget, { replace: true })
    }
  }

  const finishOrgOnboarding = async (profile: OnboardingProfile, file?: File | null) => {
    setOrgSubmitError('')
    saveOnboardingProfile(profile)
    setPendingOrgProfile(profile)
    setPendingOrgFile(file ?? null)

    if (!cloudMode) {
      signInLocalDemo(profile.role)
      setSubmittedPendingProfile(profile)
      return
    }

    if (status === 'authenticated') {
      setSubmittingOrg(true)
      const res = await submitOrgApplication(profile, file ?? null)
      setSubmittingOrg(false)
      if (!res.ok) {
        setOrgSubmitError(res.message)
        return
      }
      setSubmittedPendingProfile(profile)
      setAwaitingAccountStep(false)
      return
    }

    setAwaitingAccountStep(true)
    setCognitoStep('signup')
  }

  const finalizeSignedInSession = async () => {
    await refreshAuth()
    if (pendingOrgProfile) {
      setSubmittingOrg(true)
      const orgRes = await submitOrgApplication(pendingOrgProfile, pendingOrgFile)
      setSubmittingOrg(false)
      if (!orgRes.ok) {
        setAuthError(
          `Signed in, but saving your organisation verification details did not complete: ${orgRes.message}. You can retry from your dashboard.`,
        )
      }
      setSubmittedPendingProfile(pendingOrgProfile)
      setAwaitingAccountStep(false)
      return
    }
    clearAuthReturnIntent()
    navigate(redirectTarget, { replace: true })
  }

  const handleCognitoSignIn = async (event: FormEvent) => {
    event.preventDefault()
    setAuthError('')
    setAuthInfo('')
    if (!email.trim() || !password) {
      setAuthError('Enter both your email address and password.')
      return
    }
    setAuthBusy(true)
    try {
      const res = await signIn({ username: email.trim(), password })
      if (res.isSignedIn) {
        await finalizeSignedInSession()
        return
      }
      if (res.nextStep.signInStep === 'CONFIRM_SIGN_UP') {
        setCognitoStep('verify_email')
        setAuthInfo('Enter the verification code emailed to you to finish activating your account.')
      } else if (res.nextStep.signInStep === 'RESET_PASSWORD') {
        setCognitoStep('forgot_request')
        setAuthInfo('Your account requires a password reset before signing in.')
      } else {
        setAuthError(`Additional sign-in verification required: ${res.nextStep.signInStep}`)
      }
    } catch (error) {
      const mapped = mapCognitoError(error)
      setAuthError(mapped.message)
      if (mapped.code === 'UserNotConfirmedException') {
        setCognitoStep('verify_email')
      }
    } finally {
      setAuthBusy(false)
    }
  }

  const handleCognitoSignUp = async (event: FormEvent) => {
    event.preventDefault()
    setAuthError('')
    setAuthInfo('')
    if (!email.trim() || !password) {
      setAuthError('Enter a valid email address and password.')
      return
    }
    setAuthBusy(true)
    try {
      const res = await signUp({
        username: email.trim(),
        password,
        options: {
          userAttributes: { email: email.trim() },
        },
      })
      if (res.isSignUpComplete) {
        const signInRes = await signIn({ username: email.trim(), password })
        if (signInRes.isSignedIn) {
          await finalizeSignedInSession()
        }
      } else {
        setCognitoStep('verify_email')
        setAuthInfo(`Verification code sent to ${email.trim()}. Enter it below to verify your email.`)
      }
    } catch (error) {
      setAuthError(mapCognitoError(error).message)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleConfirmEmail = async (event: FormEvent) => {
    event.preventDefault()
    setAuthError('')
    setAuthInfo('')
    if (!email.trim() || !verificationCode.trim()) {
      setAuthError('Enter your email and the 6-digit verification code.')
      return
    }
    setAuthBusy(true)
    try {
      await confirmSignUp({
        username: email.trim(),
        confirmationCode: verificationCode.trim(),
      })
      if (password) {
        const signInRes = await signIn({ username: email.trim(), password })
        if (signInRes.isSignedIn) {
          await finalizeSignedInSession()
          return
        }
      }
      setCognitoStep('signin')
      setAuthInfo('Email verified. Sign in with your password to continue.')
    } catch (error) {
      setAuthError(mapCognitoError(error).message)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleResendCode = async () => {
    setAuthError('')
    setAuthInfo('')
    if (!email.trim()) {
      setAuthError('Enter your email address first so we know where to resend the code.')
      return
    }
    setAuthBusy(true)
    try {
      await resendSignUpCode({ username: email.trim() })
      setAuthInfo(`A fresh verification code was sent to ${email.trim()}.`)
    } catch (error) {
      setAuthError(mapCognitoError(error).message)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleResetPasswordRequest = async (event: FormEvent) => {
    event.preventDefault()
    setAuthError('')
    setAuthInfo('')
    if (!email.trim()) {
      setAuthError('Enter your registered email address.')
      return
    }
    setAuthBusy(true)
    try {
      await resetPassword({ username: email.trim() })
      setCognitoStep('forgot_confirm')
      setAuthInfo(`Password reset code sent to ${email.trim()}.`)
    } catch (error) {
      setAuthError(mapCognitoError(error).message)
    } finally {
      setAuthBusy(false)
    }
  }

  const handleConfirmResetPassword = async (event: FormEvent) => {
    event.preventDefault()
    setAuthError('')
    setAuthInfo('')
    if (!verificationCode.trim() || !newPassword) {
      setAuthError('Enter the verification code and a new password.')
      return
    }
    setAuthBusy(true)
    try {
      await confirmResetPassword({
        username: email.trim(),
        confirmationCode: verificationCode.trim(),
        newPassword,
      })
      setPassword(newPassword)
      setVerificationCode('')
      setNewPassword('')
      setCognitoStep('signin')
      setAuthInfo('Password updated. Sign in with your new password.')
    } catch (error) {
      setAuthError(mapCognitoError(error).message)
    } finally {
      setAuthBusy(false)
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
            {cloudMode ? 'Verified account sign-in' : 'Local practice sign-in'}
          </StatusBadge>
          <h1 className="type-h2 mt-3 text-[var(--ink-primary)]">
            {isRegister ? 'How would you like to participate?' : 'Sign in to continue'}
          </h1>
          <p className="type-body mt-2 text-[var(--ink-secondary)]">
            {isRegister
              ? 'Individuals get one account to donate supplies or help deliver. Shelters and NGOs submit a brief verification stepper.'
              : 'Sign in to confirm donations, manage shelter requests, verify organisations, or coordinate deliveries.'}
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

        {/* PENDING / REVIEW STATUS SCREEN */}
        {isRegister && submittedPendingProfile && !awaitingAccountStep && (
          <PendingVerificationCard
            profile={submittedPendingProfile}
            membership={membership}
            redirectTo={redirectTarget}
            onRevise={() => {
              setSubmittedPendingProfile(null)
              setSelectedRole(submittedPendingProfile.role === 'coordinator' ? 'coordinator' : 'shelter')
            }}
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
                      setOrgSubmitError('')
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
                    <h2 className="type-h3 text-[var(--ink-primary)]">Individual account setup</h2>
                    <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                      One account works for both donating supplies and volunteering trips.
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
                      {cloudMode ? 'Continue to email credentials' : 'Create individual account'}
                    </Button>
                  </form>
                </CardBody>
              </Card>
            )}

            {(selectedRole === 'shelter' || selectedRole === 'coordinator') && (
              <OrganizationOnboardingForm
                role={selectedRole}
                initialProfile={onboardingProfile}
                submitting={submittingOrg}
                submitError={orgSubmitError}
                onComplete={finishOrgOnboarding}
                onBackToRoles={() => setSelectedRole(null)}
              />
            )}
          </>
        )}

        {/* COGNITO / LOCAL LOGIN & CREDENTIALS BOX */}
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
              <div className="space-y-4">
                {authInfo && (
                  <div role="status" className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-[var(--tint-sky)] px-3.5 py-2.5 text-[13px] text-[var(--ink-primary)]">
                    <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <span>{authInfo}</span>
                  </div>
                )}

                {authError && (
                  <div role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--error-ink)]">
                    {authError}
                  </div>
                )}

                {(cognitoStep === 'signin' || cognitoStep === 'signup') && (
                  <form onSubmit={cognitoStep === 'signin' ? handleCognitoSignIn : handleCognitoSignUp} className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="type-h3 text-[var(--ink-primary)]">
                        {cognitoStep === 'signin' ? 'Sign in to Raahat' : 'Create your Raahat account'}
                      </h2>
                      <div className="flex gap-2 text-[12.5px]">
                        <button
                          type="button"
                          onClick={() => {
                            setCognitoStep(cognitoStep === 'signin' ? 'signup' : 'signin')
                            setAuthError('')
                          }}
                          className="font-medium text-[var(--primary)] underline cursor-pointer"
                        >
                          {cognitoStep === 'signin' ? 'New account?' : 'Have an account?'}
                        </button>
                      </div>
                    </div>

                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Email address *
                      <input
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="you@example.org"
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                      />
                    </label>

                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Password *
                      <input
                        type="password"
                        autoComplete={cognitoStep === 'signin' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="Minimum 8 chars (A-z, 0-9, symbol)"
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                      />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <button
                        type="button"
                        onClick={() => {
                          setCognitoStep('forgot_request')
                          setAuthError('')
                          setAuthInfo('')
                        }}
                        className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Forgot password?
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCognitoStep('verify_email')
                          setAuthError('')
                        }}
                        className="text-[var(--ink-secondary)] hover:underline cursor-pointer"
                      >
                        Have a verification code?
                      </button>
                    </div>

                    <Button type="submit" variant="primary" size="lg" fullWidth disabled={authBusy}>
                      {authBusy
                        ? 'Signing you in...'
                        : cognitoStep === 'signin'
                          ? 'Sign In'
                          : 'Create Account & Verify Email'}
                    </Button>
                  </form>
                )}

                {cognitoStep === 'verify_email' && (
                  <form onSubmit={handleConfirmEmail} className="space-y-4">
                    <h2 className="type-h3 text-[var(--ink-primary)]">Verify your email</h2>
                    <p className="text-[13.5px] text-[var(--ink-secondary)]">
                      Enter the confirmation code sent to your email to verify your account before signing in.
                    </p>
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Email address *
                      <input
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                      />
                    </label>
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Verification code *
                      <input
                        type="text"
                        inputMode="numeric"
                        value={verificationCode}
                        onChange={e => setVerificationCode(e.target.value)}
                        placeholder="6-digit code"
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 font-mono text-[15px] text-[var(--ink-primary)]"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" variant="primary" disabled={authBusy}>
                        {authBusy ? 'Verifying...' : 'Confirm email'}
                      </Button>
                      <Button variant="secondary" disabled={authBusy} onClick={() => void handleResendCode()}>
                        Resend code
                      </Button>
                      <Button variant="ghost" onClick={() => setCognitoStep('signin')}>
                        Back to Sign In
                      </Button>
                    </div>
                  </form>
                )}

                {cognitoStep === 'forgot_request' && (
                  <form onSubmit={handleResetPasswordRequest} className="space-y-4">
                    <h2 className="type-h3 text-[var(--ink-primary)]">Reset your password</h2>
                    <p className="text-[13.5px] text-[var(--ink-secondary)]">
                      We will email you a recovery code to set a new password.
                    </p>
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Registered email *
                      <input
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" variant="primary" disabled={authBusy}>
                        {authBusy ? 'Sending code...' : 'Send recovery code'}
                      </Button>
                      <Button variant="ghost" onClick={() => setCognitoStep('signin')}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {cognitoStep === 'forgot_confirm' && (
                  <form onSubmit={handleConfirmResetPassword} className="space-y-4">
                    <h2 className="type-h3 text-[var(--ink-primary)]">Set a new password</h2>
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      Recovery code *
                      <input
                        type="text"
                        inputMode="numeric"
                        value={verificationCode}
                        onChange={e => setVerificationCode(e.target.value)}
                        placeholder="Code from email"
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 font-mono text-[15px] text-[var(--ink-primary)]"
                      />
                    </label>
                    <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                      New password *
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        placeholder="Minimum 8 chars (A-z, 0-9, symbol)"
                        className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" variant="primary" disabled={authBusy}>
                        {authBusy ? 'Updating password...' : 'Update password'}
                      </Button>
                      <Button variant="ghost" onClick={() => setCognitoStep('signin')}>
                        Back to Sign In
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div>
                <CardHeader>
                  <div>
                    <h2 className="type-h3 text-[var(--ink-primary)]">Local workspace sign-in</h2>
                    <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                      Live account config is inactive—choose a local practice account to preview workspaces.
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
                        Sign in: {role.title}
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
