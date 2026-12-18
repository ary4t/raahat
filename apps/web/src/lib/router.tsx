import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'

export const ROUTES = {
  home: '/',
  explore: '/explore',
  ngos: '/ngos',
  howItWorks: '/how-it-works',
  donate: '/donate',
  login: '/login',
  register: '/register',
  dashboard: '/dashboard',
  volunteerDashboard: '/dashboard/volunteer',
  shelterDashboard: '/dashboard/shelter',
  coordinatorDashboard: '/dashboard/coordinator',
  dispatch: '/dispatch',
} as const

interface NavigateOptions {
  replace?: boolean
}

interface RouterContextValue {
  pathname: string
  search: string
  searchParams: URLSearchParams
  navigate: (to: string, options?: NavigateOptions) => void
  isActive: (path: string) => boolean
}

const RouterContext = createContext<RouterContextValue | null>(null)

function normalizePath(path: string): string {
  if (!path || path === '/') return '/'
  return path.endsWith('/') ? path.slice(0, -1) : path
}

function readLocation() {
  return {
    pathname: normalizePath(window.location.pathname),
    search: window.location.search,
  }
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState(readLocation)

  useEffect(() => {
    const onPopState = () => {
      setLoc(readLocation())
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = useCallback((to: string, options?: NavigateOptions) => {
    const url = new URL(to, window.location.origin)
    const nextPathname = normalizePath(url.pathname)
    const nextSearch = url.search
    const nextFull = `${nextPathname}${nextSearch}${url.hash}`

    if (options?.replace) {
      window.history.replaceState(null, '', nextFull)
    } else {
      window.history.pushState(null, '', nextFull)
    }

    setLoc({ pathname: nextPathname, search: nextSearch })

    if (url.hash) {
      window.requestAnimationFrame(() => {
        document.querySelector(url.hash)?.scrollIntoView({ behavior: 'smooth' })
      })
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }, [])

  const value = useMemo<RouterContextValue>(() => {
    const searchParams = new URLSearchParams(loc.search)
    return {
      pathname: loc.pathname,
      search: loc.search,
      searchParams,
      navigate,
      isActive: (path: string) => normalizePath(path) === loc.pathname,
    }
  }, [loc.pathname, loc.search, navigate])

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext)
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider')
  return ctx
}

export function buildAuthRedirect(targetPath: string, currentPath: string): string {
  const normalized = normalizePath(currentPath)
  if (normalized === ROUTES.login || normalized === ROUTES.register) {
    return targetPath
  }
  return `${targetPath}?redirect=${encodeURIComponent(currentPath)}`
}

export function sanitizeRedirect(redirectParam: string | null, fallback: string = ROUTES.dashboard): string {
  if (!redirectParam) return fallback
  if (!redirectParam.startsWith('/') || redirectParam.startsWith('//')) return fallback
  return redirectParam
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  replace?: boolean
}

export function Link({ to, replace, onClick, target, ...rest }: LinkProps) {
  const { navigate } = useRouter()

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (
      event.defaultPrevented ||
      target === '_blank' ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return
    }
    if (to.startsWith('http://') || to.startsWith('https://') || to.startsWith('mailto:')) {
      return
    }
    event.preventDefault()
    navigate(to, { replace })
  }

  return <a href={to} target={target} onClick={handleClick} {...rest} />
}
