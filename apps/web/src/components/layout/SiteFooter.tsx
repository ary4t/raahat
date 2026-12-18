import { Moon, Sun } from 'lucide-react'
import { Link, ROUTES } from '../../lib/router.tsx'
import { BrandMark } from '../ui/BrandMark.tsx'
import type { Theme } from '../sections/StickyHeader.tsx'

interface SiteFooterProps {
  theme: Theme
  onToggleTheme: () => void
}

export function SiteFooter({ theme, onToggleTheme }: SiteFooterProps) {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] py-12 text-[14px]">
      <div className="container-grid grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <Link to={ROUTES.home} className="inline-flex no-underline">
            <BrandMark />
          </Link>
          <p className="max-w-sm text-[13.5px] leading-relaxed text-[var(--ink-secondary)]">
            Community relief coordination connecting local donors, verified NGOs, volunteers, and shelters—tracking
            every item from promise to confirmed physical receipt.
          </p>
        </div>

        <div>
          <h2 className="type-eyebrow text-[var(--ink-tertiary)]">Discover</h2>
          <ul className="mt-3 space-y-2.5 list-none p-0 m-0">
            <li>
              <Link to={ROUTES.explore} className="editorial-link text-[14px]">
                Explore Needs
              </Link>
            </li>
            <li>
              <Link to={ROUTES.ngos} className="editorial-link text-[14px]">
                Find NGOs
              </Link>
            </li>
            <li>
              <Link to={ROUTES.howItWorks} className="editorial-link text-[14px]">
                How It Works
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="type-eyebrow text-[var(--ink-tertiary)]">Participate</h2>
          <ul className="mt-3 space-y-2.5 list-none p-0 m-0">
            <li>
              <Link to={ROUTES.register} className="editorial-link text-[14px]">
                Get Involved
              </Link>
            </li>
            <li>
              <Link to={ROUTES.login} className="editorial-link text-[14px]">
                Sign In
              </Link>
            </li>
            <li>
              <Link to={ROUTES.dashboard} className="editorial-link text-[14px]">
                Dashboard
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="type-eyebrow text-[var(--ink-tertiary)]">Accountability</h2>
          <ul className="mt-3 space-y-2.5 list-none p-0 m-0 text-[13.5px] text-[var(--ink-secondary)]">
            <li>Verified shelter &amp; NGO profiles</li>
            <li>Promised vs received clarity</li>
            <li>
              <Link to={ROUTES.dispatch} className="editorial-link text-[13.5px]">
                Operational Dispatch
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="container-grid mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6 text-[13px] text-[var(--ink-tertiary)]">
        <span>Raahat · Community relief coordination</span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--ink-primary)] cursor-pointer hover:border-[var(--border-strong)]"
        >
          {theme === 'light' ? (
            <Moon className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
          ) : (
            <Sun className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
          )}
          <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
        </button>
      </div>
    </footer>
  )
}
