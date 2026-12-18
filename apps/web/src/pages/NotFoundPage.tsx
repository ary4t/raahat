import { ROUTES } from '../lib/router.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../components/ui/Card.tsx'
import { StatusBadge } from '../components/ui/StatusBadge.tsx'

export function NotFoundPage() {
  return (
    <div className="container-grid py-16">
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <StatusBadge tone="neutral">404</StatusBadge>
        </CardHeader>
        <CardBody>
          <h1 className="type-h2 text-[var(--ink-primary)]">Page not found</h1>
          <p className="mt-2 text-[15px] text-[var(--ink-secondary)]">
            The page you opened does not exist. You can browse open shelter requirements or return to the homepage.
          </p>
        </CardBody>
        <CardFooter>
          <Button to={ROUTES.home} variant="primary">
            Back to Home
          </Button>
          <Button to={ROUTES.explore} variant="secondary">
            Explore Needs
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
