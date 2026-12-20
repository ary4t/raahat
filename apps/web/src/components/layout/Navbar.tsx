import { useEffect, useState } from 'react'
import { Languages, LayoutDashboard, LogOut, Menu, Moon, Sun, X } from 'lucide-react'
import { useAuth } from '../../lib/auth.tsx'
import { useI18n } from '../../lib/i18n.tsx'
import { buildAuthRedirect, Link, ROUTES, useRouter } from '../../lib/router.tsx'
import { BrandMark } from '../ui/BrandMark.tsx'
import { Button } from '../ui/Button.tsx'
import { NotificationCentre } from './NotificationCentre.tsx'
import type { Theme } from '../sections/StickyHeader.tsx'

interface NavbarProps {
  theme: Theme
  onToggleTheme: () => void
}

const PUBLIC_LINKS = [
  { label: 'Explore Needs', to: ROUTES.explore },
  { label: 'Find NGOs', to: ROUTES.ngos },
  { label: 'How It Works', to: ROUTES.howItWorks },
] as const

export function Navbar({ theme, onToggleTheme }: NavbarProps) {
  const { pathname, isActive, navigate } = useRouter()
  const { status, user, signOut } = useAuth()
  const { lang, toggleLang, t } = useI18n()
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const navLinks = [
    { label: t('nav.explore'), to: ROUTES.explore },
    { label: t('nav.ngos'), to: ROUTES.ngos },
    { label: t('nav.howItWorks'), to: ROUTES.howItWorks },
  ] as const

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!mobileOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileOpen])

  const handleSignOut = async () => {
    await signOut()
    setMobileOpen(false)
    navigate(ROUTES.home)
  }

  const loginUrl = buildAuthRedirect(ROUTES.login, pathname)
  const registerUrl = buildAuthRedirect(ROUTES.register, pathname)

  return (
    <header
      className={`glass-surface sticky top-0 z-40 transition-all duration-150 ${
        scrolled
          ? 'border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-container-lowest)_90%,transparent)] shadow-[0_2px_12px_-4px_rgba(28,25,23,0.08)]'
          : 'border-b border-transparent bg-[color-mix(in_srgb,var(--background)_84%,transparent)]'
      }`}
    >
      <div className="container-stage flex h-16 items-center justify-between gap-4">
        <Link to={ROUTES.home} className="flex min-h-[44px] items-center no-underline" aria-label="Raahat home">
          <BrandMark />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {navLinks.map(link => {
            const active = isActive(link.to)
            return (
              <Link
                key={link.to}
                to={link.to}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-[40px] items-center rounded-[var(--radius-sm)] px-3.5 text-[14px] font-medium no-underline transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === 'en' ? 'Switch language to Hindi' : 'Switch language to English'}
            title={lang === 'en' ? 'हिंदी में देखें' : 'View in English'}
            className="hidden h-10 items-center gap-1 rounded-[var(--radius-sm)] px-2.5 text-[12.5px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] sm:inline-flex cursor-pointer"
          >
            <Languages className="h-3.5 w-3.5" />
            <span>{lang === 'en' ? 'हि' : 'EN'}</span>
          </button>

          {status === 'authenticated' && <NotificationCentre />}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Sun className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>

          <div className="hidden items-center gap-2 sm:flex">
            {status === 'authenticated' ? (
              <>
                <Button
                  to={ROUTES.dashboard}
                  variant={isActive(ROUTES.dashboard) ? 'primary' : 'secondary'}
                  size="sm"
                  leftIcon={<LayoutDashboard className="h-4 w-4" strokeWidth={1.75} />}
                >
                  {t('nav.dashboard')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleSignOut()}
                  leftIcon={<LogOut className="h-4 w-4" strokeWidth={1.75} />}
                >
                  {t('nav.signOut')}
                </Button>
              </>
            ) : (
              <>
                <Button to={loginUrl} variant="ghost" size="sm">
                  {t('nav.signIn')}
                </Button>
                <Button to={registerUrl} variant="primary" size="sm">
                  {t('nav.getInvolved')}
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(open => !open)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] md:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-4 py-4 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {navLinks.map(link => {
              const active = isActive(link.to)
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 text-[15px] font-medium no-underline ${
                    active
                      ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                      : 'text-[var(--ink-primary)] hover:bg-[var(--surface-container-low)]'
                  }`}
                >
                  {link.label}
                </Link>
              )
            })}
          </nav>

          <button
            type="button"
            onClick={toggleLang}
            className="mt-2 flex w-full min-h-[44px] items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3 text-[14px] font-medium text-[var(--ink-secondary)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Languages className="h-4 w-4" />
              Language
            </span>
            <span className="font-semibold text-[var(--primary)]">
              {lang === 'en' ? 'English → हिंदी' : 'हिंदी → English'}
            </span>
          </button>

          <div className="mt-4 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
            {status === 'authenticated' ? (
              <>
                {user?.email && (
                  <p className="px-1 text-[12.5px] text-[var(--ink-tertiary)]">
                    Signed in as <span className="font-medium text-[var(--ink-primary)]">{user.email}</span>
                  </p>
                )}
                <Button to={ROUTES.dashboard} variant="primary" fullWidth>
                  {t('nav.dashboard')}
                </Button>
                <Button variant="secondary" fullWidth onClick={() => void handleSignOut()}>
                  {t('nav.signOut')}
                </Button>
              </>
            ) : (
              <>
                <Button to={registerUrl} variant="primary" fullWidth>
                  {t('nav.getInvolved')}
                </Button>
                <Button to={loginUrl} variant="secondary" fullWidth>
                  {t('nav.signIn')}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
