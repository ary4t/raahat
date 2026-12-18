import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { applyAction, initialState, type Action, type DemoState, type Urgency } from '@raahat/workflow'
import { cloud, type CloudCommand, type CloudIntent, type DispatchRoute, type Snapshot, type SplitPlan } from '../cloud.ts'
import {
  clearScopedDispatchStorage,
  loadScopedDraft,
  loadScopedPendingCommand,
  loadScopedSnapshotCache,
  saveScopedDraft,
  saveScopedPendingCommand,
  saveScopedSnapshotCache,
} from '../lib/dispatch-recovery.ts'
import { useAuth } from '../lib/auth.tsx'
import { buildAuthRedirect, Link, ROUTES, useRouter } from '../lib/router.tsx'
import { BackToTop } from '../components/ui/BackToTop.tsx'
import { CommandPalette } from '../components/ui/CommandPalette.tsx'
import { ToastBanner, type ToastMessage } from '../components/ui/ToastBanner.tsx'
import { StickyHeader, type Theme } from '../components/sections/StickyHeader.tsx'
import { HeroStage } from '../components/sections/HeroStage.tsx'
import { ShiftOperationsPanel } from '../components/sections/ShiftOperationsPanel.tsx'
import { StackTicker } from '../components/sections/StackTicker.tsx'
import { WorkflowSwitcher } from '../components/sections/WorkflowSwitcher.tsx'
import { FeatureBento } from '../components/sections/FeatureBento.tsx'
import { ScrollStory } from '../components/sections/ScrollStory.tsx'
import { InteractiveSandbox } from '../components/sections/InteractiveSandbox.tsx'
import { Footer } from '../components/sections/Footer.tsx'

type DemoAction = { action: Action; at: string } | { reset: true } | { error: string }

function reducer(model: { state: DemoState; error: string }, input: DemoAction) {
  if ('reset' in input) return { state: initialState, error: '' }
  if ('error' in input) return { ...model, error: input.error }
  const result = applyAction(model.state, input.action, input.at)
  return result.ok ? { state: result.state, error: '' } : { ...model, error: result.message }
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
  routeToBuffer: 'Supervised return assigned · Count physical stock at collection point',
  repackBundle: 'Yard bundle split for smaller shelter requests',
  expireReservation: 'Expired reservation released back to pickup location',
  updateShelterStatus: 'Shelter readiness and accepting window updated',
  ackException: 'Exception response recorded',
  partialReceive: 'Partial shelter receipt recorded; remainder held by driver',
  ackPartialCustody: 'Driver custody acknowledgement recorded',
}

const RUN_KEY = 'RUN#BR-001'

interface DispatchWorkspaceProps {
  theme: Theme
  onToggleTheme: () => void
}

export function DispatchWorkspacePage({ theme, onToggleTheme }: DispatchWorkspaceProps) {
  const { cloudMode, status, user, signOut } = useAuth()
  const { pathname, navigate } = useRouter()

  useEffect(() => {
    if (cloudMode && status === 'unauthenticated') {
      navigate(buildAuthRedirect(ROUTES.login, pathname), { replace: true })
    }
  }, [cloudMode, status, navigate, pathname])

  if (cloudMode && status !== 'authenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4 text-[15px] text-[var(--ink-secondary)]">
        Redirecting to sign in for the AWS dispatch workspace…
      </div>
    )
  }

  const scopedUserId = user?.userId ?? 'local'

  return (
    <DispatchWorkspaceInner
      key={scopedUserId}
      userId={scopedUserId}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onSignOut={cloudMode ? () => void signOut().then(() => navigate(ROUTES.home)) : undefined}
    />
  )
}

function DispatchWorkspaceInner({
  userId,
  theme,
  onToggleTheme,
  onSignOut,
}: {
  userId: string
  theme: Theme
  onToggleTheme: () => void
  onSignOut?: () => void
}) {
  const [commandOpen, setCommandOpen] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimer = useRef<number | null>(null)
  const [{ state: localState, error }, dispatch] = useReducer(reducer, { state: initialState, error: '' })
  const initialCache = useRef(cloud ? loadScopedSnapshotCache(userId, RUN_KEY) : null)
  const initialPending = useRef(cloud ? loadScopedPendingCommand(userId, RUN_KEY) : null)
  const hydratedFromCache = useRef(Boolean(initialCache.current))
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => initialCache.current?.snapshot ?? null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => initialCache.current?.savedAt ?? null)
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [syncDegraded, setSyncDegraded] = useState(false)
  const [selectedRoute, setSelectedRoute] = useState<Pick<DispatchRoute, 'bundleId' | 'shelterId'> | null>(null)
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(() => Boolean(initialPending.current))
  const pending = useRef<CloudCommand | null>(initialPending.current?.command ?? null)
  const [pendingAction, setPendingAction] = useState<CloudCommand['action'] | null>(
    () => initialPending.current?.command.action ?? null,
  )
  const [offlineDraft, setOfflineDraft] = useState(() => loadScopedDraft(userId, RUN_KEY))
  const sending = useRef(false)
  const syncDegradedRef = useRef(false)
  const reconciledOnMount = useRef(false)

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
    const now = Date.now()
    const replaceCache = hydratedFromCache.current
    hydratedFromCache.current = false
    setSnapshot(previous => (!previous || replaceCache || latest.version >= previous.version ? latest : previous))
    setLastSyncedAt(now)
    setSyncDegraded(false)
    syncDegradedRef.current = false
    saveScopedSnapshotCache(userId, RUN_KEY, latest, now)
  }, [userId])

  const setPendingCommand = useCallback((command: CloudCommand | null) => {
    pending.current = command
    setPendingAction(command?.action ?? null)
    saveScopedPendingCommand(userId, RUN_KEY, command)
  }, [userId])

  const handleOfflineDraftChange = useCallback(
    (note: string) => {
      setOfflineDraft(note)
      saveScopedDraft(userId, RUN_KEY, note)
    },
    [userId],
  )

  const notify = useCallback((text: string, tone: 'success' | 'info' = 'info') => {
    setToast({ id: Date.now(), text, tone })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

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
        onToggleTheme()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onToggleTheme])

  const refreshNow = useCallback(async (clearErrors = false) => {
    const service = cloud
    if (!service) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false)
      setSyncDegraded(true)
      syncDegradedRef.current = true
      return
    }
    try {
      const latest = await service.read()
      const wasDegraded = syncDegradedRef.current
      updateSnapshot(latest)
      setIsOnline(true)
      if (wasDegraded || clearErrors) {
        dispatch({ error: '' })
      }
    } catch {
      setSyncDegraded(true)
      syncDegradedRef.current = true
      dispatch({ error: 'Offline or unstable signal — showing last confirmed dispatch state until connection recovers.' })
    }
  }, [updateSnapshot])

  useEffect(() => {
    const service = cloud
    if (!service) return
    let active = true
    const poll = async () => {
      if (!active) return
      await refreshNow()
    }
    const onOnline = () => {
      setIsOnline(true)
      void refreshNow()
    }
    const onOffline = () => {
      setIsOnline(false)
      setSyncDegraded(true)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    void poll()
    const timer = window.setInterval(poll, 4000)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refreshNow])

  const send = useCallback(async (command: CloudCommand) => {
    if (!cloud || sending.current) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false)
      setSyncDegraded(true)
      syncDegradedRef.current = true
      setRetrying(true)
      dispatch({ error: 'Offline — write queued with unchanged operation ID for safe reconciliation once connected.' })
      return
    }
    sending.current = true
    setBusy(true)
    try {
      const result = await cloud.send(command)
      updateSnapshot(result.snapshot)
      if (result.code !== 'RETRY') setPendingCommand(null)
      setRetrying(result.code === 'RETRY')
      if (result.code === 'CLAIM_RELEASED') {
        const msg = result.message || 'Claim released. Leave the bundle at the pickup point.'
        dispatch({ error: msg })
        notify(msg, 'info')
      } else {
        dispatch({ error: command.action === 'acceptSplit' && result.code === 'CONFLICT'
          ? 'The plan changed. Refresh and review the latest state before accepting.'
          : result.code === 'CONFLICT'
            ? (result.message || 'The run changed. Refresh and review the latest state.')
            : result.message })
        if (result.ok && result.code === 'OK') {
          dispatch({ error: '' })
          notify(ACTION_TOAST[command.action], 'success')
        }
      }
      // Always pull latest snapshot after reload reconciliation or settled commit
      await refreshNow(result.ok && result.code === 'OK')
    } catch {
      setSyncDegraded(true)
      syncDegradedRef.current = true
      setRetrying(true)
      dispatch({ error: 'The outcome is unknown. Retry to reconcile the same action.' })
    } finally {
      sending.current = false
      setBusy(false)
    }
  }, [updateSnapshot, setPendingCommand, notify, refreshNow])

  useEffect(() => {
    if (!cloud || reconciledOnMount.current) return
    reconciledOnMount.current = true
    if (pending.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void send(pending.current)
    }
  }, [send])

  useEffect(() => {
    const onOfflineReconcile = () => {
      setIsOnline(false)
      setSyncDegraded(true)
      syncDegradedRef.current = true
    }
    const onOnlineReconcile = () => {
      setIsOnline(true)
      if (pending.current) void send(pending.current)
    }
    window.addEventListener('offline', onOfflineReconcile)
    window.addEventListener('online', onOnlineReconcile)
    return () => {
      window.removeEventListener('offline', onOfflineReconcile)
      window.removeEventListener('online', onOnlineReconcile)
    }
  }, [send])

  const submitCloud = (intent: CloudIntent) => {
    if (!cloud || pending.current || sending.current) return
    const command = { ...intent, operationId: crypto.randomUUID() }
    setPendingCommand(command)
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

  const verifyReturn = (returnedQuantity: number, evidenceNote?: string) => {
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
      ...(evidenceNote?.trim() ? { returnReason: evidenceNote.trim() } : {}),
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

  const overridePriority = (targetBundleId: string, targetShelterId: string, priorityReason?: string) => {
    if (!snapshot) return
    submitCloud({
      action: 'overridePriority',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: targetShelterId,
      ...(priorityReason?.trim() ? { priorityReason: priorityReason.trim() } : {}),
    })
  }

  const updateShelterStatus = (patch: { temporarilyClosed?: boolean; acceptingUntil?: string | null; gateNotes?: string | null }) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'updateShelterStatus',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      ...patch,
    })
  }

  const ackException = (exceptionId: string, exceptionDecision: 'acknowledged' | 'declined', bundleKey?: string, shelterKey?: string | null) => {
    if (!snapshot) return
    submitCloud({
      action: 'ackException',
      version: snapshot.version,
      bundleId: bundleKey ?? route?.bundleId ?? 'BR-001',
      shelterId: shelterKey ?? route?.shelterId ?? 'A',
      exceptionId,
      exceptionDecision,
    })
  }

  const partialReceive = (receivedQuantity: number) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'partialReceive',
      version: snapshot.version,
      bundleId: route.deliveryBundleId ?? route.bundleId,
      shelterId: route.shelterId,
      receivedQuantity,
    })
  }

  const ackPartialCustody = (missingQuantity?: number, note?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'ackPartialCustody',
      version: snapshot.version,
      bundleId: route.deliveryBundleId ?? route.bundleId,
      shelterId: route.shelterId,
      ...(missingQuantity !== undefined ? { missingQuantity } : {}),
      ...(note?.trim() ? { returnReason: note.trim() } : {}),
    })
  }

  const routeToBuffer = () => {
    if (!snapshot || !route) return
    submitCloud({ action: 'routeToBuffer', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId })
  }

  const repackBundle = (splitQuantity: number) => {
    if (!snapshot || !route) return
    submitCloud({ action: 'repackBundle', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId, splitQuantity })
  }

  const expireReservation = () => {
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({ action: 'expireReservation', version: snapshot.version, bundleId: targetBundleId, shelterId: route.shelterId })
  }

  const syncNow = () => {
    if (pending.current) void send(pending.current)
    else void refreshNow(true)
  }

  const retry = () => {
    if (pending.current) void send(pending.current)
  }

  const reset = () => {
    dispatch({ reset: true })
    notify('Local simulation reset', 'info')
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--ink-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[8px] focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-[var(--on-primary)]"
      >
        Skip to main content
      </a>
      <div aria-hidden="true" className="noise-overlay" />

      <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)] py-2 text-[13px]">
        <div className="container-stage flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link
              to={ROUTES.home}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Public site
            </Link>
            <Link
              to={ROUTES.dashboard}
              className="font-medium text-[var(--primary)] no-underline hover:underline"
            >
              Dashboard
            </Link>
          </div>
          <span className="font-mono text-[11.5px] text-[var(--ink-tertiary)]">
            Operational Dispatch Workspace
          </span>
        </div>
      </div>

      <StickyHeader
        theme={theme}
        onToggleTheme={onToggleTheme}
        onOpenCommand={() => setCommandOpen(true)}
        cloudMode={Boolean(cloud)}
        onSignOut={
          onSignOut
            ? () => {
                clearScopedDispatchStorage(userId)
                onSignOut()
              }
            : undefined
        }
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
          isOnline={isOnline}
          syncDegraded={syncDegraded}
          lastSyncedAt={lastSyncedAt}
          pendingAction={pendingAction}
          offlineDraft={offlineDraft}
          onChangeOfflineDraft={handleOfflineDraftChange}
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
          onUpdateShelterStatus={updateShelterStatus}
          onAckException={ackException}
          onPartialReceive={partialReceive}
          onAckPartialCustody={ackPartialCustody}
          onRouteToBuffer={routeToBuffer}
          onRepackBundle={repackBundle}
          onExpireReservation={expireReservation}
          onSyncNow={syncNow}
          onRetry={retry}
          onReset={reset}
          onOpenCommand={() => setCommandOpen(true)}
          onNotify={notify}
        />
        <ShiftOperationsPanel userId={userId} onNotify={notify} />
        <StackTicker />
        <WorkflowSwitcher />
        <FeatureBento />
        <ScrollStory />
        <InteractiveSandbox />
      </main>
      <Footer
        theme={theme}
        onToggleTheme={onToggleTheme}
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
        onToggleTheme={onToggleTheme}
        canReset={!cloud && state.events.length > 0}
        onReset={reset}
      />
    </div>
  )
}
