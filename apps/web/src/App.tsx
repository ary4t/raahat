import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { MotionConfig } from 'motion/react'
import { AuthProvider } from './lib/auth.tsx'
import { I18nProvider, useI18n } from './lib/i18n.tsx'
import { PlatformProvider } from './lib/platform-store.tsx'
import { RouterProvider, ROUTES, useRouter } from './lib/router.tsx'
import { PublicLayout } from './components/layout/PublicLayout.tsx'
import { SkeletonCard } from './components/ui/Skeleton.tsx'
import type { Theme } from './components/sections/StickyHeader.tsx'
import { HomePage } from './pages/HomePage.tsx'

const ExploreNeedsPage = lazy(() =>
  import('./pages/ExploreNeedsPage.tsx').then(m => ({ default: m.ExploreNeedsPage })),
)
const FindNgosPage = lazy(() =>
  import('./pages/FindNgosPage.tsx').then(m => ({ default: m.FindNgosPage })),
)
const HowItWorksPage = lazy(() =>
  import('./pages/HowItWorksPage.tsx').then(m => ({ default: m.HowItWorksPage })),
)
const AuthPage = lazy(() =>
  import('./pages/AuthPages.tsx').then(m => ({ default: m.AuthPage })),
)
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.tsx').then(m => ({ default: m.DashboardPage })),
)
const DispatchWorkspacePage = lazy(() =>
  import('./pages/DispatchWorkspacePage.tsx').then(m => ({ default: m.DispatchWorkspacePage })),
)
const DonatePage = lazy(() =>
  import('./pages/DonatePage.tsx').then(m => ({ default: m.DonatePage })),
)
const NgoProfilePage = lazy(() =>
  import('./pages/NgoProfilePage.tsx').then(m => ({ default: m.NgoProfilePage })),
)
const ShelterProfilePage = lazy(() =>
  import('./pages/ShelterProfilePage.tsx').then(m => ({ default: m.ShelterProfilePage })),
)
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage.tsx').then(m => ({ default: m.NotFoundPage })),
)

function RouteFallback() {
  const { t } = useI18n()
  return (
    <div className="container-grid py-12" role="status" aria-busy="true" aria-label={t('route.loading')}>
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  )
}

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('raahat-theme')
      if (saved === 'light' || saved === 'dark') return saved
    } catch {
      // Ignore storage errors in restricted environments.
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#131416' : '#FAF9F6')
    try {
      localStorage.setItem('raahat-theme', theme)
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [theme])

  const toggle = useCallback(() => {
    setTheme(current => (current === 'light' ? 'dark' : 'light'))
  }, [])

  return [theme, toggle]
}

const PAGE_TITLES: Record<string, string> = {
  [ROUTES.home]: 'Raahat · Community relief & shelter support',
  [ROUTES.explore]: 'Explore Needs · Raahat',
  [ROUTES.ngos]: 'Find NGOs · Raahat',
  [ROUTES.howItWorks]: 'How It Works · Raahat',
  [ROUTES.login]: 'Sign In · Raahat',
  [ROUTES.register]: 'Get Involved · Raahat',
  [ROUTES.donate]: 'Contribute Supplies · Raahat',
  [ROUTES.dashboard]: 'Dashboard · Raahat',
  [ROUTES.volunteerDashboard]: 'Volunteer Dashboard · Raahat',
  [ROUTES.shelterDashboard]: 'Shelter Dashboard · Raahat',
  [ROUTES.coordinatorDashboard]: 'Coordinator Dashboard · Raahat',
}

function AppRoutes({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  const { pathname } = useRouter()

  useEffect(() => {
    if (pathname !== ROUTES.dispatch) {
      if (pathname.startsWith('/shelters/')) {
        document.title = 'Shelter Profile · Raahat'
      } else if (pathname.startsWith('/ngos/')) {
        document.title = 'NGO Profile · Raahat'
      } else {
        document.title = PAGE_TITLES[pathname] ?? 'Page not found · Raahat'
      }
    }
  }, [pathname])

  if (pathname === ROUTES.dispatch) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <DispatchWorkspacePage theme={theme} onToggleTheme={onToggleTheme} />
      </Suspense>
    )
  }

  let page = <NotFoundPage />
  if (pathname === ROUTES.home) page = <HomePage />
  else if (pathname === ROUTES.explore) page = <ExploreNeedsPage />
  else if (pathname === ROUTES.ngos) page = <FindNgosPage />
  else if (pathname === ROUTES.howItWorks) page = <HowItWorksPage />
  else if (pathname === ROUTES.donate) page = <DonatePage />
  else if (pathname === ROUTES.login) page = <AuthPage mode="login" />
  else if (pathname === ROUTES.register) page = <AuthPage mode="register" />
  else if (pathname === ROUTES.dashboard) page = <DashboardPage />
  else if (pathname === ROUTES.volunteerDashboard) page = <DashboardPage section="volunteer" />
  else if (pathname === ROUTES.shelterDashboard) page = <DashboardPage section="shelter" />
  else if (pathname === ROUTES.coordinatorDashboard) page = <DashboardPage section="coordinator" />
  else if (pathname.startsWith('/shelters/')) {
    const shelterId = decodeURIComponent(pathname.slice('/shelters/'.length))
    page = <ShelterProfilePage shelterId={shelterId} />
  } else if (pathname.startsWith('/ngos/')) {
    const ngoId = decodeURIComponent(pathname.slice('/ngos/'.length))
    page = <NgoProfilePage ngoId={ngoId} />
  }

  return (
    <PublicLayout theme={theme} onToggleTheme={onToggleTheme}>
      <Suspense fallback={<RouteFallback />}>{page}</Suspense>
    </PublicLayout>
  )
}

export function App() {
  const [theme, toggleTheme] = useTheme()

  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <AuthProvider>
          <PlatformProvider>
            <RouterProvider>
              <AppRoutes theme={theme} onToggleTheme={toggleTheme} />
            </RouterProvider>
          </PlatformProvider>
        </AuthProvider>
      </I18nProvider>
    </MotionConfig>
  )
}
