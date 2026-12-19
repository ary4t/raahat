import { useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  FileCheck2,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import type { OnboardingProfile } from '../../lib/auth.tsx'
import { NEED_CATEGORIES } from '../../lib/public-data.ts'
import { ROUTES } from '../../lib/router.tsx'
import type { OrganisationMembershipDTO } from '../../services/aws-platform.ts'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../ui/Card.tsx'
import { ProgressBar } from '../ui/ProgressBar.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'

interface OrganizationOnboardingFormProps {
  role: 'shelter' | 'coordinator'
  initialProfile?: OnboardingProfile | null
  submitting?: boolean
  submitError?: string
  onComplete: (profile: OnboardingProfile, file?: File | null) => void | Promise<void>
  onBackToRoles: () => void
}

const STEP_LABELS = [
  'Organisation details',
  'Representative, area & categories',
  'Supporting documents',
  'Review & submit',
] as const

export function OrganizationOnboardingForm({
  role,
  initialProfile,
  submitting = false,
  submitError = '',
  onComplete,
  onBackToRoles,
}: OrganizationOnboardingFormProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [organisationName, setOrganisationName] = useState(initialProfile?.organisationName ?? '')
  const [registrationNumber, setRegistrationNumber] = useState(initialProfile?.registrationNumber ?? '')
  const [serviceArea, setServiceArea] = useState(initialProfile?.serviceArea ?? '')
  const [acceptedCategories, setAcceptedCategories] = useState<string[]>(
    initialProfile?.acceptedCategories?.length ? initialProfile.acceptedCategories : ['Blankets', 'Food'],
  )
  const [addressPrivacy, setAddressPrivacy] = useState<'public' | 'protected'>(
    initialProfile?.addressPrivacy ?? (role === 'shelter' ? 'protected' : 'public'),
  )
  const [fullName, setFullName] = useState(initialProfile?.fullName ?? '')
  const [representativeTitle, setRepresentativeTitle] = useState(initialProfile?.representativeTitle ?? '')
  const [contactPhone, setContactPhone] = useState(initialProfile?.contactPhone ?? '')
  const [documentName, setDocumentName] = useState(initialProfile?.verificationDocumentName ?? '')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [error, setError] = useState('')

  const isShelter = role === 'shelter'
  const orgTypeLabel = isShelter ? 'shelter' : 'NGO / collection centre'

  const toggleCategory = (category: string) => {
    setAcceptedCategories(prev =>
      prev.includes(category) ? prev.filter(item => item !== category) : [...prev, category],
    )
  }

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
      if (acceptedCategories.length === 0) {
        setError('Select at least one supply category your organisation manages.')
        return
      }
      setStep(3)
      return
    }
    if (step === 3) {
      if (!documentName.trim()) {
        setError('Please upload a supporting verification file or provide a document reference before reviewing.')
        return
      }
      setStep(4)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!documentName.trim()) {
      setError('Please attach or reference at least one verification document for review.')
      return
    }

    void onComplete(
      {
        role,
        fullName: fullName.trim(),
        neighbourhood: serviceArea.trim(),
        canDonateSupplies: false,
        canTransportSupplies: false,
        organisationName: organisationName.trim(),
        registrationNumber: registrationNumber.trim() || undefined,
        serviceArea: serviceArea.trim(),
        acceptedCategories,
        addressPrivacy,
        representativeTitle: representativeTitle.trim(),
        contactPhone: contactPhone.trim() || undefined,
        verificationDocumentName: documentName.trim(),
        verificationStatus: 'pending_verification',
        updatedAt: new Date().toISOString(),
      },
      selectedFile,
    )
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
          Step {step} of 4 · {STEP_LABELS[step - 1]}
        </StatusBadge>
      </div>

      <ProgressBar className="mt-4" total={4} confirmed={step} label={`${orgTypeLabel} verification onboarding`} />

      <div className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-md)] bg-[var(--tint-sky)] p-3.5 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
        <p className="m-0">
          <strong className="text-[var(--ink-primary)]">Why we collect each field:</strong> Registration IDs, representative contact numbers, and verification documents stay strictly inside private encrypted reviewer storage visible only to authorised Raahat reviewers—never exposed on public shelter or NGO profiles.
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
              Registration / Trust / Municipal ID (optional, reviewer-only)
              <input
                type="text"
                value={registrationNumber}
                onChange={e => setRegistrationNumber(e.target.value)}
                placeholder="e.g. DL/TRUST/2021/0492"
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
              />
              <span className="mt-1 block text-[12px] text-[var(--ink-tertiary)]">
                Why: Confirms authentic legal or municipal standing during reviewer checks without publishing private numbers.
              </span>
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
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                Supply categories you handle *
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {NEED_CATEGORIES.map(category => {
                  const selected = acceptedCategories.includes(category)
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => toggleCategory(category)}
                      className={`rounded-full border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer transition-colors ${
                        selected
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {category}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
              <p className="text-[13px] font-semibold text-[var(--ink-primary)]">Address visibility preference</p>
              <p className="mt-0.5 text-[12px] text-[var(--ink-tertiary)]">
                Why: Protects vulnerable residents by hiding exact shelter street coordinates until a donation is scheduled.
              </p>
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
                    <strong className="text-[var(--ink-primary)]">Protected address</strong> (general area only until confirmed)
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
                    <strong className="text-[var(--ink-primary)]">Public drop-off gate</strong> (approved for direct directions)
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
              Official contact number (optional, private reviewer check only)
              <input
                type="tel"
                value={contactPhone}
                onChange={e => setContactPhone(e.target.value)}
                placeholder="+91 ..."
                className="mt-1.5 w-full min-h-[44px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 text-[14.5px] text-[var(--ink-primary)]"
              />
              <span className="mt-1 block text-[12px] text-[var(--ink-tertiary)]">
                Why: Only reviewers call to confirm authorised handover staff; never published to donors or maps.
              </span>
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
              <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                Supporting verification document * (private S3 storage)
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">
                Why: Registration certificates or municipal letters go into private <code className="text-[12px]">verification-docs/</code> S3 storage restricted to you and authorised reviewers—completely separate from approved <code className="text-[12px]">public-media/</code> photos.
              </p>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={e => {
                  const file = e.target.files?.[0] ?? null
                  setSelectedFile(file)
                  if (file) setDocumentName(file.name)
                }}
                className="mt-3 block w-full text-[13px] text-[var(--ink-secondary)]"
              />
              <label className="mt-3 block text-[12.5px] text-[var(--ink-secondary)]">
                Document reference / filename *
                <input
                  type="text"
                  value={documentName}
                  onChange={e => setDocumentName(e.target.value)}
                  placeholder="e.g. shelter-registration-2026.pdf"
                  className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px] text-[var(--ink-primary)]"
                />
              </label>
            </div>
          </>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 text-[13.5px] space-y-2">
              <p className="font-semibold text-[var(--ink-primary)]">Review application details</p>
              <div className="grid gap-2 sm:grid-cols-2 text-[var(--ink-secondary)]">
                <div><strong className="text-[var(--ink-primary)]">Organisation:</strong> {organisationName}</div>
                <div><strong className="text-[var(--ink-primary)]">Type:</strong> {isShelter ? 'Shelter' : 'NGO / Collection centre'}</div>
                <div><strong className="text-[var(--ink-primary)]">Service area:</strong> {serviceArea}</div>
                <div><strong className="text-[var(--ink-primary)]">Address mode:</strong> {addressPrivacy === 'protected' ? 'Protected area' : 'Public gate'}</div>
                <div><strong className="text-[var(--ink-primary)]">Categories:</strong> {acceptedCategories.join(', ')}</div>
                <div><strong className="text-[var(--ink-primary)]">Representative:</strong> {fullName} ({representativeTitle})</div>
                <div><strong className="text-[var(--ink-primary)]">Verification doc:</strong> {documentName}</div>
                {registrationNumber && <div><strong className="text-[var(--ink-primary)]">Reg ID:</strong> {registrationNumber}</div>}
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--tertiary)]/25 bg-[var(--tint-amber)] p-3.5 text-[13px] text-[var(--ink-secondary)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tertiary)]" />
              <p className="m-0">
                Submitting creates a server-enforced <strong className="text-[var(--ink-primary)]">Pending Verification</strong> application. Selecting a role here never grants publishing or approval permissions until an authorised reviewer approves your application.
              </p>
            </div>
          </div>
        )}

        {(error || submitError) && (
          <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
            {error || submitError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          {step > 1 ? (
            <Button
              variant="secondary"
              onClick={() => {
                setError('')
                setStep(prev => (prev === 4 ? 3 : prev === 3 ? 2 : 1))
              }}
              leftIcon={<ArrowLeft className="h-4 w-4" />}
            >
              Previous
            </Button>
          ) : (
            <span />
          )}

          {step < 4 ? (
            <Button variant="primary" onClick={nextStep} rightIcon={<ArrowRight className="h-4 w-4" />}>
              Continue
            </Button>
          ) : (
            <Button type="submit" variant="primary" disabled={submitting} rightIcon={<FileCheck2 className="h-4 w-4" />}>
              {submitting ? 'Submitting application...' : 'Submit for verification'}
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}

export function PendingVerificationCard({
  profile,
  membership,
  redirectTo,
  onContinue,
  onRevise,
}: {
  profile?: OnboardingProfile | null
  membership?: OrganisationMembershipDTO | null
  redirectTo: string
  onContinue: () => void
  onRevise?: () => void
}) {
  const status =
    membership?.status ??
    (profile?.verificationStatus === 'active'
      ? 'approved'
      : profile?.verificationStatus === 'correction_requested'
        ? 'correction_requested'
        : profile?.verificationStatus === 'suspended'
          ? 'suspended'
          : profile?.verificationStatus === 'rejected'
            ? 'rejected'
            : 'pending')

  const orgName = membership?.organisationName ?? profile?.organisationName ?? 'Organisation'
  const repName = membership?.representativeName ?? profile?.fullName ?? 'Representative'
  const repTitle = membership?.representativeTitle ?? profile?.representativeTitle ?? 'Team lead'
  const serviceArea = membership?.serviceArea ?? profile?.serviceArea ?? 'Service area'
  const docName = membership?.verificationDocumentName ?? profile?.verificationDocumentName ?? 'Verification proof'
  const orgRole = membership?.role ?? profile?.role ?? 'shelter'

  const statusConfig = {
    pending: {
      tint: 'amber' as const,
      tone: 'pending' as const,
      badge: 'Pending Verification',
      title: `${orgName} · Awaiting reviewer approval`,
      Icon: Clock,
    },
    correction_requested: {
      tint: 'amber' as const,
      tone: 'urgent' as const,
      badge: 'Correction Requested',
      title: `${orgName} · Reviewer requested updates`,
      Icon: RefreshCw,
    },
    approved: {
      tint: 'mint' as const,
      tone: 'verified' as const,
      badge: 'Verified Organisation',
      title: `${orgName} · Approved`,
      Icon: ShieldCheck,
    },
    suspended: {
      tint: 'amber' as const,
      tone: 'urgent' as const,
      badge: 'Suspended',
      title: `${orgName} · Permissions suspended`,
      Icon: Ban,
    },
    rejected: {
      tint: 'amber' as const,
      tone: 'urgent' as const,
      badge: 'Rejected',
      title: `${orgName} · Application not approved`,
      Icon: Ban,
    },
    none: {
      tint: 'amber' as const,
      tone: 'pending' as const,
      badge: 'Pending Verification',
      title: `${orgName} application received`,
      Icon: Clock,
    },
  }[status]

  const StatusIcon = statusConfig.Icon

  return (
    <Card variant="tinted" tint={statusConfig.tint} padding="lg" className="mt-6">
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-container-lowest)] text-[var(--primary)] shadow-[var(--shadow-card)]">
            <StatusIcon className="h-5 w-5" />
          </span>
          <div>
            <StatusBadge tone={statusConfig.tone}>{statusConfig.badge}</StatusBadge>
            <h2 className="type-h3 mt-1 text-[var(--ink-primary)]">{statusConfig.title}</h2>
          </div>
        </div>
      </CardHeader>

      <CardBody className="space-y-3 text-[14px] text-[var(--ink-secondary)]">
        <p>
          Thank you, <strong className="text-[var(--ink-primary)]">{repName}</strong> ({repTitle}). Your{' '}
          {orgRole === 'shelter' ? 'shelter' : 'NGO / collection centre'} record for{' '}
          <strong className="text-[var(--ink-primary)]">{serviceArea}</strong> has status{' '}
          <strong className="text-[var(--ink-primary)]">{statusConfig.badge}</strong>.
        </p>

        {membership?.reviewerNote && (
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3 text-[13px]">
            <strong className="text-[var(--ink-primary)]">Reviewer note:</strong> {membership.reviewerNote}
          </div>
        )}

        <ul className="space-y-1.5 list-none p-0 m-0 text-[13.5px]">
          <li className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-mint)]" />
            <span>
              Verification reference: {docName}
              {membership?.verificationDocKey ? ' · Encrypted private S3 upload' : ''}
            </span>
          </li>
          {status !== 'approved' && (
            <li className="inline-flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--tertiary)]" />
              <span>
                Server-side shelter and coordinator mutations remain blocked until an authorised reviewer grants approval.
              </span>
            </li>
          )}
        </ul>
      </CardBody>

      <CardFooter>
        <Button to={ROUTES.explore} variant="secondary" size="sm">
          Explore public needs
        </Button>
        {status === 'correction_requested' && onRevise && (
          <Button variant="secondary" size="sm" onClick={onRevise}>
            Update &amp; resubmit details
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={onContinue} rightIcon={<ArrowRight className="h-4 w-4" />}>
          {redirectTo === ROUTES.dashboard ? 'Continue to Dashboard' : 'Return to previous page'}
        </Button>
      </CardFooter>
    </Card>
  )
}
