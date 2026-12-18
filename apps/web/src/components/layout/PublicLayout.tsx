import type { ReactNode } from 'react'
import { BackToTop } from '../ui/BackToTop.tsx'
import { ConnectivityBanner } from './ConnectivityBanner.tsx'
import { Navbar } from './Navbar.tsx'
import { SiteFooter } from './SiteFooter.tsx'
import type { Theme } from '../sections/StickyHeader.tsx'

interface PublicLayoutProps {
  theme: Theme
  onToggleTheme: () => void
  children: ReactNode
}

export function PublicLayout({ theme, onToggleTheme, children }: PublicLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--ink-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-sm)] focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-[var(--on-primary)]"
      >
        Skip to main content
      </a>
      <div aria-hidden="true" className="noise-overlay" />
      <Navbar theme={theme} onToggleTheme={onToggleTheme} />
      <ConnectivityBanner />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <SiteFooter theme={theme} onToggleTheme={onToggleTheme} />
      <BackToTop />
    </div>
  )
}
