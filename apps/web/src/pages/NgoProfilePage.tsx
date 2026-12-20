import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Building2, Clock, Flag, HeartHandshake, MapPin, PackageCheck } from 'lucide-react'
import { NEARBY_COLLECTION_CENTRES } from '../lib/public-data.ts'
import { Link, ROUTES } from '../lib/router.tsx'
import { DataEnvironmentBanner } from '../components/layout/DataEnvironmentBanner.tsx'
import { Alert } from '../components/ui/Alert.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { IssueReportForm } from '../components/ui/IssueReportForm.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'
import { VerificationBadge } from '../components/ui/VerificationBadge.tsx'

export function NgoProfilePage({ ngoId }: { ngoId: string }) {
  const ngo = NEARBY_COLLECTION_CENTRES.find(item => item.id === ngoId)
  const [reportOpen, setReportOpen] = useState(false)

  useEffect(() => {
    if (ngo) {
      document.title = `${ngo.name} · Raahat`
    }
  }, [ngo])

  if (!ngo) {
    return (
      <div className="container-grid py-16">
        <Card className="mx-auto max-w-lg">
          <CardBody>
            <h1 className="type-h2 text-[var(--ink-primary)]">Organisation not found</h1>
            <p className="mt-2 text-[14.5px] text-[var(--ink-secondary)]">
              This NGO or collection centre profile is unavailable.
            </p>
          </CardBody>
          <CardFooter>
            <Button to={ROUTES.ngos} variant="primary">
              Back to Find NGOs
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  const generalDonateUrl = `${ROUTES.donate}?ngo=${encodeURIComponent(ngo.id)}&general=1&mode=supplies`
  const isFullCentre = Boolean(ngo.capacityFull)

  return (
    <div className="container-grid py-8 sm:py-12">
      <DataEnvironmentBanner />

      <Link
        to={ROUTES.ngos}
        className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Find NGOs
      </Link>

      {isFullCentre && (
        <Alert
          tone="warning"
          className="mt-4"
          title="Collection centre currently at full capacity"
          action={
            <Button to={ROUTES.ngos} variant="secondary" size="sm">
              Find open nearby hubs
            </Button>
          }
        >
          New general drop-offs at {ngo.name} are paused while existing shelves clear. You can deliver directly to a
          partner shelter below or choose another open NGO hub.
        </Alert>
      )}

      <section className="mt-5 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-stage)]">
        <img src={ngo.imageUrl} alt={ngo.imageAlt} className="aspect-[16/9] max-h-[360px] w-full object-cover" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <VerificationBadge
              status={ngo.verificationStatus ?? (ngo.verified ? 'verified' : 'pending_verification')}
            />
            {isFullCentre && <StatusBadge tone="urgent">At full capacity</StatusBadge>}
            <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-secondary)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" />
              {ngo.area}
              {typeof ngo.distanceKm === 'number' ? ` · ~${ngo.distanceKm.toFixed(1)} km` : ''}
            </span>
          </div>
          {ngo.verificationNote && (
            <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--error-bg)]/45 px-3.5 py-2 text-[13px] font-medium text-[var(--error-ink)]">
              {ngo.verificationNote}
            </p>
          )}

          <h1 className="type-h2 mt-3 text-[var(--ink-primary)]">{ngo.name}</h1>
          <p className="type-lead mt-2 max-w-3xl text-[var(--ink-secondary)]">{ngo.about}</p>
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.4fr_0.9fr] lg:items-start">
        <div className="space-y-6">
          {/* What Happens After Intake & Custody Clarity */}
          <Card variant="tinted" tint="sky">
            <CardHeader>
              <div className="flex items-center gap-2">
                <HeartHandshake className="h-5 w-5 text-[var(--primary)]" />
                <h2 className="type-h3 text-[var(--ink-primary)]">What happens after intake &amp; custody transfer</h2>
              </div>
            </CardHeader>
            <CardBody className="space-y-3 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">
              <p>{ngo.custodyNote}</p>
              <ol className="space-y-1.5 list-decimal pl-5 m-0 text-[13.5px]">
                <li>Desk coordinator inspects item condition and confirms physical intake.</li>
                <li>Accepted supplies enter {ngo.name}&apos;s managed inventory (separate from shelter receipts).</li>
                <li>Stock is allocated to partner shelter requests below and confirmed on shelter delivery.</li>
              </ol>
            </CardBody>
          </Card>

          {/* Accepted Categories, Service Areas & Drop-off Hours */}
          <Card>
            <CardHeader>
              <h2 className="type-h3 text-[var(--ink-primary)]">Accepted donations, capacity &amp; drop-off details</h2>
            </CardHeader>
            <CardBody className="space-y-4 text-[14px] text-[var(--ink-secondary)]">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-[var(--ink-primary)]">Accepted item categories</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ngo.acceptedCategories.map(cat => (
                      <StatusBadge key={cat} tone="active">
                        {cat}
                      </StatusBadge>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="font-semibold text-[var(--ink-primary)]">Service areas &amp; capacity</p>
                  <p className="mt-1 text-[13.5px]">{ngo.serviceAreas ?? ngo.area}</p>
                  <p className="mt-0.5 text-[13px] font-medium text-[var(--primary)]">{ngo.capacityStatus}</p>
                </div>
              </div>

              <div className="grid gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-2">
                <p className="inline-flex items-start gap-2">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <span>
                    <strong className="text-[var(--ink-primary)]">Opening hours:</strong> {ngo.hours}
                  </span>
                </p>
                <p className="inline-flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <span>
                    <strong className="text-[var(--ink-primary)]">Drop-off desk:</strong> {ngo.dropOffAddress}
                  </span>
                </p>
              </div>
              <p className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] px-3.5 py-2.5 text-[13.5px]">
                {ngo.directions}
              </p>
            </CardBody>
          </Card>

          {/* Targeted Shelter Partnerships vs General Inventory */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[var(--primary)]" />
                <h2 className="type-h3 text-[var(--ink-primary)]">
                  Targeted partner shelters ({ngo.partnerShelters.length})
                </h2>
              </div>
            </CardHeader>
            <CardBody>
              <p className="mb-3 text-[13px] text-[var(--ink-secondary)]">
                Choose a specific shelter below to tie your donation directly to an open shelter need, or use the
                general inventory option in the panel.
              </p>
              <ul className="divide-y divide-[var(--border-subtle)] list-none p-0 m-0">
                {ngo.partnerShelters.map(shelter => (
                  <li key={shelter.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                    <div>
                      <p className="font-semibold text-[var(--ink-primary)]">{shelter.name}</p>
                      <p className="text-[13px] text-[var(--ink-secondary)]">{shelter.area}</p>
                    </div>
                    <Button to={`/shelters/${shelter.id}`} variant="ghost" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                      View targeted shelter needs
                    </Button>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>

          <div>
            {reportOpen ? (
              <IssueReportForm
                targetName={ngo.name}
                referenceId={ngo.id}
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
          </div>
        </div>

        {/* Sticky Right Action Panel */}
        <aside className="lg:sticky lg:top-24">
          <Card variant="elevated" padding="lg">
            <p className="type-eyebrow text-[var(--ink-tertiary)]">Drop off supplies</p>
            <h2 className="type-h3 mt-1 text-[var(--ink-primary)]">Donate via {ngo.name}</h2>
            <p className="mt-2 text-[14px] text-[var(--ink-secondary)]">
              {ngo.capacityStatus}. {ngo.hours}.
            </p>

            <div className="mt-5 space-y-3">
              <Button
                to={isFullCentre ? undefined : generalDonateUrl}
                disabled={isFullCentre}
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={<PackageCheck className="h-4.5 w-4.5" />}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {isFullCentre ? 'Centre full — intake paused' : 'Donate to general inventory'}
              </Button>
              <Button to={ROUTES.explore} variant="secondary" size="md" fullWidth>
                Or pick a targeted shelter request
              </Button>
            </div>

            <p className="mt-4 text-[12.5px] leading-relaxed text-[var(--ink-tertiary)]">
              General inventory stays with {ngo.name} until allocated to a matching shelter—unlike targeted pledges
              which immediately reserve open shelter capacity.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  )
}
