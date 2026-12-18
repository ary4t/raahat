import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchAuthSession, getCurrentUser, signOut as amplifySignOut } from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'
import { cloud } from '../cloud.ts'
import { clearScopedDispatchStorage } from './dispatch-recovery.ts'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'
export type DemoRole = 'volunteer' | 'shelter' | 'coordinator'

export interface AuthUser {
  userId: string
  username: string
  email?: string
  groups: string[]
  demoRole?: DemoRole
}

export interface OnboardingProfile {
  role: DemoRole
  fullName: string
  neighbourhood: string
  canDonateSupplies: boolean
  canTransportSupplies: boolean
  organisationName?: string
  registrationNumber?: string
  serviceArea?: string
  addressPrivacy?: 'public' | 'protected'
  representativeTitle?: string
  contactPhone?: string
  verificationDocumentName?: string
  verificationStatus: 'active' | 'pending_verification'
  updatedAt: string
}

interface AuthContextValue {
  cloudMode: boolean
  status: AuthStatus
  user: AuthUser | null
  onboardingProfile: OnboardingProfile | null
  refreshAuth: () => Promise<void>
  signOut: () => Promise<void>
  signInLocalDemo: (role: DemoRole, email?: string, options?: { approvedDemo?: boolean }) => void
  saveOnboardingProfile: (profile: OnboardingProfile) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)
const LOCAL_AUTH_KEY = 'raahat-local-session-v1'
const ONBOARDING_PROFILE_KEY = 'raahat-onboarding-profile-v1'
const PENDING_INTENT_KEY = 'raahat-auth-intent-v1'

function loadLocalSession(): AuthUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_AUTH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthUser | null
    return parsed?.userId ? parsed : null
  } catch {
    return null
  }
}

function loadOnboardingProfile(userKey: string | null): OnboardingProfile | null {
  if (!userKey) return null
  try {
    const raw = localStorage.getItem(`${ONBOARDING_PROFILE_KEY}:${userKey}`)
    if (!raw) {
      const draft = localStorage.getItem(`${ONBOARDING_PROFILE_KEY}:draft`)
      return draft ? (JSON.parse(draft) as OnboardingProfile) : null
    }
    return JSON.parse(raw) as OnboardingProfile
  } catch {
    return null
  }
}

export function saveAuthReturnIntent(returnTo: string, label?: string) {
  try {
    sessionStorage.setItem(PENDING_INTENT_KEY, JSON.stringify({ returnTo, label: label ?? '' }))
  } catch {
    // Ignore storage restrictions.
  }
}

export function loadAuthReturnIntent(): { returnTo: string; label: string } | null {
  try {
    const raw = sessionStorage.getItem(PENDING_INTENT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { returnTo?: string; label?: string } | null
    if (parsed?.returnTo && parsed.returnTo.startsWith('/') && !parsed.returnTo.startsWith('//')) {
      return { returnTo: parsed.returnTo, label: parsed.label ?? '' }
    }
  } catch {
    // Ignore storage restrictions.
  }
  return null
}

export function clearAuthReturnIntent() {
  try {
    sessionStorage.removeItem(PENDING_INTENT_KEY)
  } catch {
    // Ignore storage restrictions.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const cloudMode = Boolean(cloud)
  const [status, setStatus] = useState<AuthStatus>(() => (cloudMode ? 'loading' : 'unauthenticated'))
  const [user, setUser] = useState<AuthUser | null>(() => (cloudMode ? null : loadLocalSession()))
  const [onboardingProfile, setOnboardingProfile] = useState<OnboardingProfile | null>(() =>
    loadOnboardingProfile(user?.userId ?? 'draft'),
  )

  const syncProfileForUser = useCallback((nextUser: AuthUser | null) => {
    setOnboardingProfile(loadOnboardingProfile(nextUser?.userId ?? 'draft'))
  }, [])

  const refreshAuth = useCallback(async () => {
    if (!cloudMode) {
      const local = loadLocalSession()
      setUser(local)
      setStatus(local ? 'authenticated' : 'unauthenticated')
      syncProfileForUser(local)
      return
    }

    try {
      const current = await getCurrentUser()
      const session = await fetchAuthSession()
      const payload = session.tokens?.idToken?.payload
      const rawGroups = payload?.['cognito:groups']
      const groups = Array.isArray(rawGroups) ? rawGroups.filter((g): g is string => typeof g === 'string') : []
      const email = typeof payload?.email === 'string' ? payload.email : current.signInDetails?.loginId

      const nextUser: AuthUser = {
        userId: current.userId,
        username: current.username,
        email,
        groups,
      }
      setUser(nextUser)
      setStatus('authenticated')
      syncProfileForUser(nextUser)
    } catch {
      setUser(null)
      setStatus('unauthenticated')
      syncProfileForUser(null)
    }
  }, [cloudMode, syncProfileForUser])

  useEffect(() => {
    void refreshAuth()
    if (!cloudMode) return

    const unsubscribe = Hub.listen('auth', ({ payload }) => {
      if (payload.event === 'signedIn' || payload.event === 'signedOut' || payload.event === 'tokenRefresh') {
        void refreshAuth()
      }
    })

    return unsubscribe
  }, [cloudMode, refreshAuth])

  const signOut = useCallback(async () => {
    const signedOutUserId = user?.userId
    if (cloudMode) {
      await amplifySignOut()
      clearScopedDispatchStorage(signedOutUserId)
      setUser(null)
      setStatus('unauthenticated')
      setOnboardingProfile(null)
      return
    }
    try {
      localStorage.removeItem(LOCAL_AUTH_KEY)
    } catch {
      // Ignore storage errors.
    }
    clearScopedDispatchStorage(signedOutUserId)
    setUser(null)
    setStatus('unauthenticated')
    setOnboardingProfile(null)
  }, [cloudMode, user?.userId])

  const signInLocalDemo = useCallback(
    (role: DemoRole, email?: string, options?: { approvedDemo?: boolean }) => {
      if (cloudMode) return
      // Registration onboarding starts unprivileged (pending_verification);
      // explicit local demo login can preview existing local dispatch groups.
      const groupMap: Record<DemoRole, string[]> = {
        volunteer: ['Volunteer'],
        shelter: options?.approvedDemo ? ['ShelterManager'] : [],
        coordinator: options?.approvedDemo ? ['Coordinator'] : [],
      }
      const nextUser: AuthUser = {
        userId: `local-${role}`,
        username: email?.trim() || `${role}@raahat.local`,
        email: email?.trim() || `${role}@raahat.local`,
        groups: groupMap[role],
        demoRole: role,
      }
      try {
        localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(nextUser))
      } catch {
        // Ignore storage errors.
      }
      setUser(nextUser)
      setStatus('authenticated')
      syncProfileForUser(nextUser)
    },
    [cloudMode, syncProfileForUser],
  )

  const saveOnboardingProfile = useCallback(
    (profile: OnboardingProfile) => {
      const storageKey = user?.userId ?? 'draft'
      try {
        localStorage.setItem(`${ONBOARDING_PROFILE_KEY}:${storageKey}`, JSON.stringify(profile))
        if (user?.userId) {
          localStorage.removeItem(`${ONBOARDING_PROFILE_KEY}:draft`)
        }
      } catch {
        // Ignore storage errors.
      }
      setOnboardingProfile(profile)
    },
    [user?.userId],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      cloudMode,
      status,
      user,
      onboardingProfile,
      refreshAuth,
      signOut,
      signInLocalDemo,
      saveOnboardingProfile,
    }),
    [cloudMode, status, user, onboardingProfile, refreshAuth, signOut, signInLocalDemo, saveOnboardingProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
