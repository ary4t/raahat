import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring } from 'motion/react'
import { ArrowRight, Command, Menu, Moon, Sun, WifiOff, X } from 'lucide-react'
import { MICRO_SPRING, SNAP_SPRING } from '../../lib/motion.ts'
import { BrandMark } from '../ui/BrandMark.tsx'
import { MagneticButton } from '../ui/MagneticButton.tsx'

export type Theme = 'light' | 'dark'

interface StickyHeaderProps {
  theme: Theme
  onToggleTheme: () => void
  onOpenCommand: () => void
  cloudMode: boolean
  onSignOut?: () => void
}

const NAV_LINKS = [
  { label: 'Dispatch', href: '#dispatch' },
  { label: 'Views', href: '#views' },
  { label: 'Custody', href: '#custody' },
  { label: 'Estimator', href: '#sandbox' },
] as const

export function StickyHeader({ theme, onToggleTheme, onOpenCommand, cloudMode, onSignOut }: StickyHeaderProps) {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const reduced = useReducedMotion()
  const { scrollY, scrollYProgress } = useScroll()
  const progressX = useSpring(scrollYProgress, { stiffness: 320, damping: 36, restDelta: 0.001 })

  useMotionValueEvent(scrollY, 'change', latest => {
    setScrolled(latest > 24)
  })

  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  return (
    <header
      className={`glass-surface sticky top-0 z-40 transition-colors duration-150 ${
        scrolled
          ? 'border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-container-lowest)_86%,transparent)]'
          : 'border-b border-transparent bg-[color-mix(in_srgb,var(--background)_82%,transparent)]'
      }`}
    >
      {/* Subtle 2px top reading-progress bar */}
      <motion.div
        aria-hidden="true"
        className="h-[2px] w-full origin-left bg-[var(--primary)]/80"
        style={{ scaleX: reduced ? scrollYProgress : progressX }}
      />

      <div className="container-stage flex h-16 items-center justify-between gap-4">
        <a href="#top" className="flex min-h-[44px] items-center no-underline">
          <BrandMark />
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map(link => (
            <a
              key={link.href}
              href={link.href}
              className="inline-flex min-h-[40px] items-center text-[14px] font-medium text-[var(--ink-secondary)] no-underline transition-colors duration-150 hover:text-[var(--ink-primary)]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {!online ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--error-bg)] px-2.5 py-1 font-mono text-[12px] font-semibold text-[var(--error-ink)]">
              <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
              Offline
            </span>
          ) : (
            <span className="hidden items-center gap-1.5 pr-1 font-mono text-[12px] text-[var(--ink-tertiary)] lg:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  cloudMode ? 'bg-[var(--accent-mint)]' : 'bg-[var(--accent-coral)]'
                }`}
              />
              {cloudMode ? 'AWS live' : 'Local simulation'}
            </span>
          )}

          <motion.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.96 }}
            transition={MICRO_SPRING}
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme (T)`}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Sun className="h-4 w-4" strokeWidth={1.75} />
            )}
          </motion.button>

          {onSignOut && (
            <MagneticButton variant="ghost" onClick={onSignOut} className="!min-h-[40px] !px-3 !py-1.5 !text-[13.5px]">
              Sign out
            </MagneticButton>
          )}

          <div className="hidden sm:inline-block">
            <MagneticButton href="#dispatch" variant="primary" className="!min-h-[40px] !px-4 !py-2 !text-[13.5px]">
              <span>Open dispatch</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </MagneticButton>
          </div>

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileOpen(o => !o)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] md:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-4 w-4" strokeWidth={1.75} /> : <Menu className="h-4 w-4" strokeWidth={1.75} />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={SNAP_SPRING}
            className="overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] md:hidden"
          >
            <nav aria-label="Mobile navigation" className="container-stage flex flex-col gap-1 py-3">
              {NAV_LINKS.map(link => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[44px] items-center justify-between rounded-[8px] px-3 py-2 text-[15px] font-medium text-[var(--ink-primary)] no-underline hover:bg-[var(--surface-container-low)]"
                >
                  <span>{link.label}</span>
                  <ArrowRight className="h-4 w-4 text-[var(--ink-tertiary)]" strokeWidth={1.75} />
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false)
                  onOpenCommand()
                }}
                className="mt-1 flex min-h-[44px] items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-2 text-[14px] font-medium text-[var(--ink-primary)] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Command className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} />
                  Quick command menu
                </span>
                <span className="font-mono text-[12px] text-[var(--ink-tertiary)]">⌘K</span>
              </button>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
