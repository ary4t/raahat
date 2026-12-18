import { ArrowRight, CheckCircle2, PackageCheck, Truck } from 'lucide-react'
import { useI18n } from '../lib/i18n.tsx'
import { ROUTES } from '../lib/router.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardHeader } from '../components/ui/Card.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'

const STEPS = [
  {
    step: '01',
    title: 'Discover a verified need',
    description:
      'Browse nearby shelters or NGO collection centres publicly—see exact quantities still needed before committing.',
    icon: PackageCheck,
    tint: 'sky' as const,
  },
  {
    step: '02',
    title: 'Deliver directly or via an NGO',
    description:
      'Sign in only when ready to commit supplies or volunteer for transport. Choose direct shelter drop-off or a nearby collection centre.',
    icon: Truck,
    tint: 'peach' as const,
  },
  {
    step: '03',
    title: 'Physical receipt confirmed',
    description:
      'Promised items stay clearly separate from received stock until the recipient physically verifies delivery.',
    icon: CheckCircle2,
    tint: 'mint' as const,
  },
]

export function HowItWorksPage() {
  const { t } = useI18n()
  return (
    <div className="container-grid py-12">
      <div className="max-w-2xl">
        <p className="type-eyebrow text-[var(--ink-tertiary)]">{t('how.eyebrow')}</p>
        <h1 className="type-h2 mt-2 text-[var(--ink-primary)]">{t('how.title')}</h1>
        <p className="type-body mt-2 text-[var(--ink-secondary)]">
          Raahat keeps every donation transparent—from an open shelter request to confirmed receipt—without exposing
          complex dispatch internals to public visitors.
        </p>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {STEPS.map(item => {
          const Icon = item.icon
          return (
            <Card key={item.step} variant="tinted" tint={item.tint}>
              <CardHeader>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--surface-container-lowest)] text-[var(--primary)] shadow-[var(--shadow-card)]">
                  <Icon className="h-5 w-5" />
                </span>
                <StatusBadge tone="neutral">Step {item.step}</StatusBadge>
              </CardHeader>
              <CardBody>
                <h2 className="type-h3 text-[var(--ink-primary)]">{item.title}</h2>
                <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--ink-secondary)]">{item.description}</p>
              </CardBody>
            </Card>
          )
        })}
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-3">
        <Button to={ROUTES.explore} variant="primary" size="lg" rightIcon={<ArrowRight className="h-4 w-4" />}>
          Explore Needs
        </Button>
        <Button to={ROUTES.register} variant="secondary" size="lg">
          Get Involved
        </Button>
      </div>
    </div>
  )
}
