import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Authenticator } from '@aws-amplify/ui-react'
import { MotionConfig } from 'motion/react'
import { applyAction, initialState, type Action, type DemoState, type Urgency } from '@raahat/workflow'
import { cloud, type CloudCommand, type CloudIntent, type DispatchRoute, type Snapshot, type SplitPlan } from './cloud.ts'
import { BackToTop } from './components/ui/BackToTop.tsx'
import { CommandPalette } from './components/ui/CommandPalette.tsx'
import { ToastBanner, type ToastMessage } from './components/ui/ToastBanner.tsx'
import { StickyHeader, type Theme } from './components/sections/StickyHeader.tsx'
import { HeroStage } from './components/sections/HeroStage.tsx'
import { StackTicker } from './components/sections/StackTicker.tsx'
import { WorkflowSwitcher } from './components/sections/WorkflowSwitcher.tsx'
import { FeatureBento } from './components/sections/FeatureBento.tsx'
import { ScrollStory } from './components/sections/ScrollStory.tsx'
import { InteractiveSandbox } from './components/sections/InteractiveSandbox.tsx'
import { Footer } from './components/sections/Footer.tsx'
import '@aws-amplify/ui-react/styles.css'
import '@fontsource-variable/red-hat-display'
import '@fontsource-variable/commissioner'
import '@fontsource-variable/red-hat-mono'
import '@fontsource/instrument-serif/400-italic.css'
import './styles.css'

type DemoAction = { action: Action; at: string } | { reset: true } | { error: string }

function reducer(model: { state: DemoState; error: string }, input: DemoAction) {
  if ('reset' in input) return { state: initialState, error: '' }
  if ('error' in input) return { ...model, error: input.error }
  const result = applyAction(model.state, input.action, input.at)
  return result.ok ? { state: result.state, error: '' } : { ...model, error: result.message }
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

const ACTION_TOAST: Record<CloudCommand['action'], string> = {
  register: 'Checked stock registered at collection point',
  request: 'Night shelter request opened',
  claim: 'Bundle pickup claimed',
  release: 'Claim released back to available stock',
  pickup: 'Pickup confirmed · Bundle is now in transit',
  receive: 'Shelter receipt confirmed',
  reviseRequest: 'Shelter request updated',
  acceptSplit: 'Split accepted · Both deliveries are in transit',
  requestRelay: 'Relay storage requested at original shelter',
  confirmRelay: 'Shelter confirmed delivery and relay storage',
  refuseRelay: 'Temporary storage declined · Stock stays in volunteer custody',
  reportFailedHandoff: 'Failed handoff reported · Return pending at yard',
  verifyReturn: 'Physical return verified at collection yard',
  addPoint: 'New collection hub added to network',
  addShelter: 'Night shelter authorized and added to network',
  overridePriority: 'Coordinator pinned manual priority destination',
  routeToBuffer: 'Orphan surplus routed back to yard buffer pool',
  repackBundle: 'Yard bundle split for smaller shelter requests',
}

function App({ signOut }: { signOut?: () => void }) {
  const [theme, toggleTheme] = useTheme()
  const [commandOpen, setCommandOpen] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimer = useRef<number | null>(null)
  const [{ state: localState, error }, dispatch] = useReducer(reducer, { state: initialState, error: '' })
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [selectedRoute, setSelectedRoute] = useState<Pick<DispatchRoute, 'bundleId' | 'shelterId'> | null>(null)
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const pending = useRef<CloudCommand | null>(null)
  const sending = useRef(false)

  const route = snapshot?.routes.find(item =>
    item.bundleId === selectedRoute?.bundleId && item.shelterId === selectedRoute?.shelterId
  ) ?? snapshot?.routes.find(item => item.assignedToMe
    && (item.state.bundle?.status === 'reserved'
      || item.state.bundle?.status === 'in transit'
      || item.state.bundle?.status === 'return-pending'))
    ?? snapshot?.routes.find(item => item.state.bundle?.status === 'return-pending')
    ?? snapshot?.routes[0]
  const state = route?.state ?? localState
  const bundleId = route?.bundleId ?? 'BR-001'

  const updateSnapshot = useCallback((latest: Snapshot) => {
    setSnapshot(previous => !previous || latest.version >= previous.version ? latest : previous)
  }, [])

  const notify = useCallback((text: string, tone: 'success' | 'info' = 'info') => {
    setToast({ id: Date.now(), text, tone })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  // Dynamic browser tab title reflecting live run status
  useEffect(() => {
    const status = state.bundle?.status
    document.title = status ? `Raahat · ${bundleId} (${status})` : 'Raahat · Winter relief dispatch'
  }, [bundleId, state.bundle?.status])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandOpen(open => !open)
      } else if (event.key === 'Escape') {
        setCommandOpen(false)
      } else if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 't') {
        toggleTheme()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleTheme])

  useEffect(() => {
    const service = cloud
    if (!service) return
    let active = true
    const refresh = async () => {
      try {
        const latest = await service.read()
        if (active) updateSnapshot(latest)
      } catch {
        if (active) dispatch({ error: 'Could not refresh the AWS run. Check your connection and demo role.' })
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 4000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [updateSnapshot])

  const send = async (command: CloudCommand) => {
    if (!cloud || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      const result = await cloud.send(command)
      updateSnapshot(result.snapshot)
      if (result.code !== 'RETRY') pending.current = null
      setRetrying(result.code === 'RETRY')
      dispatch({ error: command.action === 'acceptSplit' && result.code === 'CONFLICT'
        ? 'The plan changed. Refresh the split plan before accepting.'
        : result.message })
      if (result.ok) notify(ACTION_TOAST[command.action], 'success')
    } catch {
      setRetrying(true)
      dispatch({ error: 'The outcome is unknown. Retry to check the same action.' })
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const submitCloud = (intent: CloudIntent) => {
    if (!cloud || pending.current || sending.current) return
    const command = { ...intent, operationId: crypto.randomUUID() }
    pending.current = command
    void send(command)
  }

  const act = (action: Action) => {
    if (!cloud) {
      const at = new Date().toISOString()
      const preview = applyAction(localState, action, at)
      dispatch({ action, at })
      if (preview.ok) notify(ACTION_TOAST[action.type], 'success')
      return
    }
    if (!snapshot || !route) return
    const targetBundleId = action.type === 'register' || action.type === 'request'
      ? route.bundleId
      : (route.deliveryBundleId ?? route.bundleId)
    if (!targetBundleId) return
    if (action.type === 'register') {
      submitCloud({
        action: 'register',
        version: snapshot.version,
        bundleId: targetBundleId,
        shelterId: route.shelterId,
        item: action.item,
        quantity: action.quantity,
      })
      return
    }
    if (action.type === 'request') {
      submitCloud({
        action: 'request',
        version: snapshot.version,
        bundleId: targetBundleId,
        shelterId: route.shelterId,
        item: action.item,
        quantity: action.quantity,
        urgency: action.urgency ?? 'NORMAL',
      })
      return
    }
    submitCloud({
      action: action.type,
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
    })
  }

  const reviseRequest = (requestedTotal: number, urgency?: Urgency) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'reviseRequest',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      requestedTotal,
      ...(urgency ? { urgency } : {}),
    })
  }

  const previewSplit = async (bundle: string, shelter: string) => {
    if (!cloud) throw new Error('Split previews require the AWS sandbox.')
    const result = await cloud.previewSplit(bundle, shelter)
    updateSnapshot(result.snapshot)
    return result
  }

  const acceptSplit = (plan: SplitPlan) => {
    submitCloud({
      action: 'acceptSplit',
      version: plan.version,
      bundleId: plan.bundleId,
      shelterId: plan.sourceShelterId,
      destinationShelterId: plan.destinationShelterId,
    })
  }

  const requestRelay = () => {
    if (!snapshot || !route) return
    submitCloud({ action: 'requestRelay', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId })
  }

  const confirmRelay = () => {
    if (!snapshot || !route) return
    submitCloud({ action: 'confirmRelay', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId })
  }

  const refuseRelay = () => {
    if (!snapshot || !route) return
    submitCloud({ action: 'refuseRelay', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId })
  }

  const reportFailedHandoff = (returnReason: string) => {
    if (!cloud) {
      act({ type: 'reportFailedHandoff', reason: returnReason })
      return
    }
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({
      action: 'reportFailedHandoff',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
      returnReason,
    })
  }

  const verifyReturn = (returnedQuantity: number) => {
    if (!cloud) {
      act({ type: 'verifyReturn', returnedQuantity })
      return
    }
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({
      action: 'verifyReturn',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
      returnedQuantity,
    })
  }

  const addPoint = (hubName: string) => {
    if (!snapshot || !route) return
    submitCloud({ action: 'addPoint', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId, hubName })
  }

  const addShelter = (hubName: string, distanceKm: number, managerGroup: 'ShelterManager' | 'ShelterManagerB') => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'addShelter',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      hubName,
      distanceKm,
      managerGroup,
    })
  }

  const overridePriority = (targetBundleId: string, targetShelterId: string) => {
    if (!snapshot) return
    submitCloud({ action: 'overridePriority', version: snapshot.version, bundleId: targetBundleId, shelterId: targetShelterId })
  }

  const routeToBuffer = () => {
    if (!snapshot || !route) return
    submitCloud({ action: 'routeToBuffer', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId })
  }

  const repackBundle = (splitQuantity: number) => {
    if (!snapshot || !route) return
    submitCloud({ action: 'repackBundle', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId, splitQuantity })
  }

  const retry = () => {
    if (pending.current) void send(pending.current)
  }

  const reset = () => {
    dispatch({ reset: true })
    notify('Local simulation reset', 'info')
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[var(--background)] text-[var(--ink-primary)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[8px] focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-[var(--on-primary)]"
        >
          Skip to main content
        </a>
        <div aria-hidden="true" className="noise-overlay" />
        <StickyHeader
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenCommand={() => setCommandOpen(true)}
          cloudMode={Boolean(cloud)}
          onSignOut={signOut}
        />
        <main id="main-content">
          <HeroStage
            state={state}
            error={error}
            cloudMode={Boolean(cloud)}
            snapshot={snapshot}
            route={route}
            busy={busy}
            retrying={retrying}
            onAct={act}
            onSelectRoute={(nextBundleId, nextShelterId) => {
              setSelectedRoute({ bundleId: nextBundleId, shelterId: nextShelterId })
              if (!pending.current) dispatch({ error: '' })
            }}
            onReviseRequest={reviseRequest}
            onPreviewSplit={previewSplit}
            onAcceptSplit={acceptSplit}
            onRequestRelay={requestRelay}
            onConfirmRelay={confirmRelay}
            onRefuseRelay={refuseRelay}
            onReportFailedHandoff={reportFailedHandoff}
            onVerifyReturn={verifyReturn}
            onAddPoint={addPoint}
            onAddShelter={addShelter}
            onOverridePriority={overridePriority}
            onRouteToBuffer={routeToBuffer}
            onRepackBundle={repackBundle}
            onRetry={retry}
            onReset={reset}
            onOpenCommand={() => setCommandOpen(true)}
            onNotify={notify}
          />
          <StackTicker />
          <WorkflowSwitcher />
          <FeatureBento />
          <ScrollStory />
          <InteractiveSandbox />
        </main>
        <Footer
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenCommand={() => setCommandOpen(true)}
          cloudMode={Boolean(cloud)}
          canReset={!cloud && state.events.length > 0}
          onReset={reset}
        />
        <BackToTop />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          theme={theme}
          onToggleTheme={toggleTheme}
          canReset={!cloud && state.events.length > 0}
          onReset={reset}
        />
      </div>
    </MotionConfig>
  )
}

createRoot(document.getElementById('root')!).render(
  cloud
    ? <Authenticator hideSignUp>{({ signOut, user }) => <App key={user?.userId} signOut={signOut} />}</Authenticator>
    : <App />,
)
