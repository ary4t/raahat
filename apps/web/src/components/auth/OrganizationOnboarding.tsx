import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, FileCheck2, Info, ShieldAlert } from 'lucide-react'
import type { OnboardingProfile } from '../../lib/auth.tsx'
import { ROUTES } from '../../lib/router.tsx'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../ui/Card.tsx'
import { ProgressBar } from '../ui/ProgressBar.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'

interface OrganizationOnboardingFormProps {
  role: 'shelter' | 'coordinator'
  onComplete: (profile: OnboardingProfile) => void
  onBackToRoles: () => void
}

const STEP_LABELS = ['Organisation details', 'Location & representative', 'Verification documents'] as const

export function OrganizationOnboardingForm({
  role,
  onComplete,
  onBackToRoles,
}: OrganizationOnboardingFormProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [organisationName, setOrganisationName] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [serviceArea, setServiceArea] = useState('')
  const [addressPrivacy, setAddressPrivacy] = useState<'public' | 'protected'>(
    role === 'shelter' ? 'protected' : 'public',
  )
  const [fullName, setFullName] = useState('')
  const [representativeTitle, setRepresentativeTitle] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [documentName, setDocumentName] = useState('')
  const [error, setError] = useState('')

  const isShelter = role === 'shelter'
  const orgTypeLabel = isShelter ? 'shelter' : 'NGO / collection centre'

  const nextStep = () => {
    setError('')
    if (step === 1) {
      if (!organisationName.trim()) {
        setError(`Please enter your ${orgTypeLabel} name before continuing.`)
        return
      }
      setStep(2)
      return
    }
    if (step === 2) {
      if (!serviceArea.trim() || !fullName.trim() || !representativeTitle.trim()) {
        setError('Please complete the service location and authorised representative fields.')
        return
      }
      setStep(3)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!documentName.trim()) {
      setError('Please attach or reference at least one verification document for review.')
      return
    }

    onComplete({
      role,
      fullName: fullName.trim(),
      neighbourhood: serviceArea.trim(),
      canDonateSupplies: false,
      canTransportSupplies: false,
      organisationName: organisationName.trim(),
      registrationNumber: registrationNumber.trim() || undefined,
      serviceArea: serviceArea.trim(),
      addressPrivacy,
      representativeTitle: representativeTitle.trim(),
      contactPhone: contactPhone.trim() || undefined,
      verificationDocumentName: documentName.trim(),
      verificationStatus: 'pending_verification',
      updatedAt: new Date().toISOString(),
    })
  }

  return (
    <Card className="mt-6" padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToRoles}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Change role
        </button>
        <StatusBadge tone="pending">
          Step {step} of 3 · {STEP_LABELS[step - 1]}
        </StatusBadge>
      </div>

      <ProgressBar className="mt-4" total={3} confirmed={step} label={`${orgTypeLabel} verification onboarding`} />

      <div className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-md)] bg-[var(--tint-sky)] p-3.5 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
        <p className="m-0">
          <strong className="text-[var(--ink-primary)]">Why we ask for these details:</strong> Donors rely on verified
          badges to trust where their supplies go. Selecting a role here creates a verification request—privileged{' '}
          {isShelter ? 'shelter' : 'coordinator'} permissions are only enabled after administrative approval.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {step === 1 && (
          <>
            <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
              {isShelter ? 'Shelter name' : 'NGO / collection centre name'} *
              <input
                type="text"
                value={organisationName}
                onChange={e => setOrganisationName(e.target.value)}
                placeholder={isShelter ? 'e.g. Basera Night Shelter' : 'e.g. Saanjh Relief Hub'}
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
              />
            </label>

            <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
              Registration / Trust / Municipal ID (optional)
              <input
                type="text"
                value={registrationNumber}
                onChange={e => setRegistrationNumber(e.target.value)}
                placeholder="e.g. DL/TRUST/2021/0492"
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
              />
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
              Service city &amp; neighbourhood *
              <input
                type="text"
                value={serviceArea}
                onChange={e => setServiceArea(e.target.value)}
                placeholder="e.g. Lajpat Nagar II, South Delhi"
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
              />
            </label>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">Address visibility preference</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex items-start gap-2 text-[13px] text-[var(--ink-secondary)] cursor-pointer">
                  <input
                    type="radio"
                    name="addressPrivacy"
                    checked={addressPrivacy === 'protected'}
                    onChange={() => setAddressPrivacy('protected')}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <strong className="text-[var(--ink-primary)]">Protected address</strong> (general area only until
                    confirmed)
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[13px] text-[var(--ink-secondary)] cursor-pointer">
                  <input
                    type="radio"
                    name="addressPrivacy"
                    checked={addressPrivacy === 'public'}
                    onChange={() => setAddressPrivacy('public')}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <strong className="text-[var(--ink-primary)]">Public drop-off gate</strong> (approved for direct
                    directions)
                  </span>
                </label>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                Authorised representative name *
                <input
                  type="text"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                />
              </label>

              <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                Role / Designation *
                <input
                  type="text"
                  value={representativeTitle}
                  onChange={e => setRepresentativeTitle(e.target.value)}
                  placeholder={isShelter ? 'e.g. Shelter Supervisor' : 'e.g. Hub Coordinator'}
                  className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
                />
              </label>
            </div>

            <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
              Official contact number (optional, kept private)
              <input
                type="tel"
                value={contactPhone}
                onChange={e => setContactPhone(e.target.value)}
                placeholder="+91 ..."
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
              />
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
              <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                Upload verification proof (registration certificate, municipal letter, or utility bill)
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">
                Used strictly by Raahat reviewers to verify authentic community organisations.
              </p>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) setDocumentName(file.name)
                }}
                className="mt-3 block w-full text-[13px] text-[var(--ink-secondary)]"
              />
              <label className="mt-3 block text-[12.5px] text-[var(--ink-secondary)]">
                Or enter document reference ID
                <input
                  type="text"
                  value={documentName}
                  onChange={e => setDocumentName(e.target.value)}
                  placeholder="e.g. shelter-registration-2026.pdf"
                  className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px] text-[var(--ink-primary)]"
                />
              </label>
            </div>

            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--tertiary)]/25 bg-[var(--tint-amber)] p-3.5 text-[13px] text-[var(--ink-secondary)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tertiary)]" />
              <p className="m-0">
                Submitting places your organisation in <strong className="text-[var(--ink-primary)]">Pending Verification</strong>.
                Backend permissions remain enforced by the server until approved.
              </p>
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          {step > 1 ? (
            <Button
              variant="secondary"
              onClick={() => {
                setError('')
                setStep(prev => (prev === 3 ? 2 : 1))
              }}
              leftIcon={<ArrowLeft className="h-4 w-4" />}
            >
              Previous
            </Button>
          ) : (
            <span />
          )}

          {step < 3 ? (
            <Button variant="primary" onClick={nextStep} rightIcon={<ArrowRight className="h-4 w-4" />}>
              Continue
            </Button>
          ) : (
            <Button type="submit" variant="primary" rightIcon={<FileCheck2 className="h-4 w-4" />}>
              Submit for verification
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}

export function PendingVerificationCard({
  profile,
  redirectTo,
  onContinue,
}: {
  profile: OnboardingProfile
  redirectTo: string
  onContinue: () => void
}) {
  return (
    <Card variant="tinted" tint="amber" padding="lg" className="mt-6">
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-container-lowest)] text-[var(--tertiary)] shadow-[var(--shadow-card)]">
            <Clock className="h-5 w-5" />
          </span>
          <div>
            <StatusBadge tone="pending">Pending Verification</StatusBadge>
            <h2 className="type-h3 mt-1 text-[var(--ink-primary)]">
              {profile.organisationName ?? 'Organisation'} application received
            </h2>
          </div>
        </div>
      </CardHeader>

      <CardBody className="space-y-3 text-[14px] text-[var(--ink-secondary)]">
        <p>
          Thank you, <strong className="text-[var(--ink-primary)]">{profile.fullName}</strong> ({profile.representativeTitle}).
          Your {profile.role === 'shelter' ? 'shelter' : 'NGO / collection centre'} details for{' '}
          <strong className="text-[var(--ink-primary)]">{profile.serviceArea}</strong> are queued for verification.
        </p>

        <ul className="space-y-1.5 list-none p-0 m-0 text-[13.5px]">
          <li className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-mint)]" />
            <span>Verification reference: {profile.verificationDocumentName}</span>
          </li>
          <li className="inline-flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--tertiary)]" />
            <span>
              Server-side shelter/coordinator permissions stay locked until an administrator approves your organisation.
            </span>
          </li>
        </ul>
      </CardBody>

      <CardFooter>
        <Button to={ROUTES.explore} variant="secondary" size="sm">
          Explore public needs
        </Button>
        <Button variant="primary" size="sm" onClick={onContinue} rightIcon={<ArrowRight className="h-4 w-4" />}>
          {redirectTo === ROUTES.dashboard ? 'Continue to Dashboard' : 'Return to previous page'}
        </Button>
      </CardFooter>
    </Card>
  )
}
