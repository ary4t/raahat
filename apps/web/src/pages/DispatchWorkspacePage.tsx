import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { applyAction, initialState, type Action, type DemoState, type Item, type Urgency } from '@raahat/workflow'
import { cloud, type CloudCommand, type CloudIntent, type DispatchRoute, type Snapshot, type SplitPlan } from '../cloud.ts'
import { useAuth } from '../lib/auth.tsx'
import {
  ACTIVE_RUN_ID,
  loadCachedSnapshot,
  loadPendingCommand,
  saveCachedSnapshot,
  savePendingCommand,
  stableInputDigest,
  type PendingCommandRecord,
} from '../lib/workspace-storage.ts'
import { buildAuthRedirect, Link, ROUTES, useRouter } from '../lib/router.tsx'
import { BackToTop } from '../components/ui/BackToTop.tsx'
import { CommandPalette } from '../components/ui/CommandPalette.tsx'
import { ToastBanner, type ToastMessage } from '../components/ui/ToastBanner.tsx'
import { StickyHeader, type Theme } from '../components/sections/StickyHeader.tsx'
import { HeroStage } from '../components/sections/HeroStage.tsx'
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
  expireReservation: 'Expired hold released back to available stock',
  escalateLateTransit: 'Late transit escalated to coordinator · Stock stays in volunteer custody',
  updateShelterStatus: 'Shelter open/closed status updated',
  updatePointInstructions: 'Pickup hours and gate instructions saved',
  requestDetourConfirm: 'Asked destination shelter to confirm capacity',
  confirmDetour: 'Detour capacity confirmed by destination shelter',
  declineDetour: 'Detour declined by destination shelter',
  acknowledgePartialRemaining: 'Remaining units acknowledged in volunteer custody',
  resolveDiscrepancy: 'Discrepancy resolved with linked ledger event',
  acknowledgeException: 'Exception acknowledged',
  declineException: 'Exception declined and flagged for coordinator',
  escalateException: 'Exception escalated to coordinator',
  registerLot: 'New stock lot registered at collection yard',
  inviteMember: 'Partner member invited with scoped permissions',
  revokeMember: 'Member access revoked cleanly',
  closeShift: 'Shift closed with verified physical count',
  openNextShift: 'Next night shift opened with carried-forward stock and unmet needs',
  setPilotMode: 'Shift pilot supply boundary updated',
  acceptCombinedPlan: '2-stop combined claim reserved across both shelters',
  acquireDockLease: 'Dock slot leased for 10 minutes',
  renewDockLease: 'Dock slot lease renewed',
  releaseDockLease: 'Dock slot lease released',
  pledgeDonation: 'Server-linked donor promise recorded awaiting yard intake',
  acceptPledgeIntake: 'Donor drop-off checked into yard stock and unused commitment closed',
  expirePledge: 'Expired no-show pledge released back to open shelter demand',
  acceptShiftHandover: 'Incoming coordinator accepted shift carry-forward responsibility',
  escalateShiftHandover: 'Unanswered shift handover escalated once to supervisor',
  recordUnverifiedPhoneReport: 'Unverified phone report logged without moving physical inventory',
}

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

  const activeUserId = user?.userId ?? 'local-anon'

  return (
    <DispatchWorkspaceInner
      key={activeUserId}
      userId={activeUserId}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onSignOut={() => void signOut().then(() => navigate(ROUTES.home))}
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
  const initialCache = useRef(cloud ? loadCachedSnapshot(userId) : null)
  const initialPending = useRef(cloud ? loadPendingCommand(userId) : null)
  const hydratedFromCache = useRef(Boolean(initialCache.current))
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => initialCache.current?.snapshot ?? null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => initialCache.current?.savedAt ?? null)
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [syncDegraded, setSyncDegraded] = useState(false)
  const staleSyncError = useRef(false)
  const [selectedRoute, setSelectedRoute] = useState<Pick<DispatchRoute, 'bundleId' | 'shelterId'> | null>(null)
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(() => Boolean(initialPending.current))
  const [activeOrgId] = useState('ORG#DEFAULT')
  const [activeShiftId, setActiveShiftId] = useState('SHIFT#1')
  const [eventOffset, setEventOffset] = useState(0)
  const pending = useRef<PendingCommandRecord | null>(initialPending.current)
  const [pendingAction, setPendingAction] = useState<CloudCommand['action'] | null>(() => initialPending.current?.command.action ?? null)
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
    const now = Date.now()
    const replaceCache = hydratedFromCache.current
    hydratedFromCache.current = false
    setSnapshot(previous => (!previous || replaceCache || latest.shiftId !== previous.shiftId || latest.version >= previous.version ? latest : previous))
    setLastSyncedAt(now)
    setSyncDegraded(false)
    if (staleSyncError.current && !pending.current) {
      staleSyncError.current = false
      dispatch({ error: '' })
    }
    saveCachedSnapshot(userId, latest, now)
  }, [userId])

  const setPendingCommand = useCallback((record: PendingCommandRecord | null) => {
    pending.current = record
    setPendingAction(record?.command.action ?? null)
    savePendingCommand(userId, record)
  }, [userId])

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

  const refreshNow = useCallback(async () => {
    const service = cloud
    if (!service) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false)
      setSyncDegraded(true)
      return
    }
    try {
      const latest = await service.read(activeOrgId, activeShiftId, eventOffset, 50)
      updateSnapshot(latest)
      setIsOnline(true)
    } catch {
      setSyncDegraded(true)
      staleSyncError.current = true
      dispatch({ error: 'Offline or unstable signal — showing last confirmed dispatch state until connection recovers.' })
    }
  }, [activeOrgId, activeShiftId, eventOffset, updateSnapshot])

  const send = useCallback(async (record: PendingCommandRecord) => {
    if (!cloud || sending.current) return
    if (record.userId !== userId || record.runId !== ACTIVE_RUN_ID) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false)
      setSyncDegraded(true)
      setRetrying(true)
      staleSyncError.current = true
      dispatch({ error: 'Offline — custody action saved for safe retry once connection returns.' })
      return
    }
    sending.current = true
    setBusy(true)
    try {
      const result = await cloud.send(record.command)
      updateSnapshot(result.snapshot)
      if (record.command.action === 'openNextShift' && result.ok && result.snapshot.shiftId) {
        setActiveShiftId(result.snapshot.shiftId)
        setEventOffset(0)
      }
      if (result.code !== 'RETRY') {
        setPendingCommand(null)
        staleSyncError.current = false
      }
      setRetrying(result.code === 'RETRY')
      if (result.code === 'CLAIM_RELEASED') {
        const msg = result.message || 'Claim released. Leave the bundle at the pickup point.'
        dispatch({ error: msg })
        notify(msg, 'info')
      } else {
        dispatch({ error: record.command.action === 'acceptSplit' && result.code === 'CONFLICT'
          ? 'The plan changed. Refresh and review the latest state before accepting.'
          : result.code === 'CONFLICT'
            ? (result.message || 'The run changed. Refresh and review the latest state.')
            : result.message })
        if (result.ok && result.code === 'OK') notify(ACTION_TOAST[record.command.action], 'success')
      }
    } catch {
      setSyncDegraded(true)
      setRetrying(true)
      staleSyncError.current = true
      dispatch({ error: 'Connection lost before confirmation. Retry to reconcile the same action.' })
    } finally {
      sending.current = false
      setBusy(false)
    }
  }, [notify, setPendingCommand, updateSnapshot, userId])

  useEffect(() => {
    const service = cloud
    if (!service) return
    let active = true
    const syncAndReconcile = async () => {
      if (!active) return
      if (pending.current && (typeof navigator === 'undefined' || navigator.onLine)) {
        await send(pending.current)
      }
      if (active) await refreshNow()
    }
    const onOnline = () => {
      setIsOnline(true)
      void syncAndReconcile()
    }
    const onOffline = () => {
      setIsOnline(false)
      setSyncDegraded(true)
      staleSyncError.current = true
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    void syncAndReconcile()
    const timer = window.setInterval(syncAndReconcile, 4000)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refreshNow, send])

  const submitCloud = (intent: CloudIntent) => {
    if (!cloud || sending.current) return
    if (pending.current) {
      dispatch({ error: 'Reconcile your pending action before starting another custody change.' })
      return
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false)
      setSyncDegraded(true)
      staleSyncError.current = true
      dispatch({ error: 'Offline — custody changes require a fresh server decision. Edit drafts or reconnect to continue.' })
      return
    }
    const operationId = crypto.randomUUID()
    const scopedIntent = { ...intent, orgId: intent.orgId ?? activeOrgId, shiftId: intent.shiftId ?? activeShiftId } as CloudIntent
    const command: CloudCommand = { ...scopedIntent, operationId }
    const record: PendingCommandRecord = {
      userId,
      runId: ACTIVE_RUN_ID,
      operationId,
      inputDigest: stableInputDigest(scopedIntent),
      command,
      createdAt: Date.now(),
    }
    setPendingCommand(record)
    void send(record)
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
    const result = await cloud.previewSplit(bundle, shelter, activeOrgId, activeShiftId)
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

  const overridePriority = (targetBundleId: string, targetShelterId: string, reason?: string) => {
    if (!snapshot) return
    submitCloud({
      action: 'overridePriority',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: targetShelterId,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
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
    submitCloud({
      action: 'expireReservation',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
      ...(route.claimId ? { claimId: route.claimId } : {}),
    })
  }

  const escalateLateTransit = () => {
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({
      action: 'escalateLateTransit',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
    })
  }

  const updateShelterStatus = (
    shelterId: string,
    payload: { temporarilyClosed: boolean; acceptingUntil?: string | null; reason?: string | null },
  ) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'updateShelterStatus',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId,
      temporarilyClosed: payload.temporarilyClosed,
      ...(payload.acceptingUntil ? { acceptingUntil: payload.acceptingUntil } : {}),
      ...(payload.reason?.trim() ? { reason: payload.reason.trim() } : {}),
    })
  }

  const requestDetourConfirm = (targetBundleId: string, destinationShelterId: string) => {
    if (!snapshot) return
    submitCloud({
      action: 'requestDetourConfirm',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: destinationShelterId,
    })
  }

  const confirmDetour = () => {
    if (!snapshot || !route) return
    submitCloud({ action: 'confirmDetour', version: snapshot.version, bundleId: route.bundleId, shelterId: route.shelterId })
  }

  const declineDetour = (reason?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'declineDetour',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const partialReceive = (acceptedQuantity: number, reason?: string) => {
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({
      action: 'receive',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
      acceptedQuantity,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const acknowledgePartialRemaining = (discrepancyStatus: 'in-hand' | 'disputed', reason?: string) => {
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({
      action: 'acknowledgePartialRemaining',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
      discrepancyStatus,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const resolveDiscrepancy = (discrepancyStatus: 'available' | 'damaged' | 'missing', reason: string) => {
    if (!snapshot || !route) return
    const targetBundleId = route.deliveryBundleId ?? route.bundleId
    submitCloud({
      action: 'resolveDiscrepancy',
      version: snapshot.version,
      bundleId: targetBundleId,
      shelterId: route.shelterId,
      discrepancyStatus,
      reason,
    })
  }

  const actOnException = (
    mode: 'acknowledgeException' | 'declineException' | 'escalateException',
    exceptionKey: string,
    reason?: string,
  ) => {
    if (!snapshot || !route) return
    submitCloud({
      action: mode,
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      exceptionKey,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const registerLot = (locationId: string, item: Item, quantity: number, lotId?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'registerLot',
      version: snapshot.version,
      bundleId: locationId,
      shelterId: route.shelterId,
      item,
      quantity,
      ...(lotId?.trim() ? { lotId: lotId.trim() } : {}),
    })
  }

  const inviteMember = (payload: {
    memberId: string
    displayName: string
    memberRole: 'Coordinator' | 'Volunteer' | 'ShelterManager'
    assignedShelterIds: string[]
  }) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'inviteMember',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      ...payload,
    })
  }

  const revokeMember = (memberId: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'revokeMember',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      memberId,
    })
  }

  const closeShiftAction = (physicalCount: number, reason?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'closeShift',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      physicalCount,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const openNextShiftAction = (nextShiftId?: string, shiftLabel?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'openNextShift',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      ...(nextShiftId?.trim() ? { nextShiftId: nextShiftId.trim() } : {}),
      ...(shiftLabel?.trim() ? { shiftLabel: shiftLabel.trim() } : {}),
    })
  }

  const exportShiftAction = async () => {
    if (!cloud) return null
    return cloud.exportShift(activeOrgId, activeShiftId)
  }

  const setPilotModeAction = (pilotMode: 'all' | 'blanket-only') => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'setPilotMode',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      pilotMode,
    })
  }

  const previewCombinedPlanAction = async (bundleId: string, shelterId: string, destinationShelterId: string) => {
    if (!cloud) throw new Error('Combined multi-stop previews require the AWS sandbox.')
    const result = await cloud.previewCombinedPlan(bundleId, shelterId, destinationShelterId, activeOrgId, activeShiftId)
    updateSnapshot(result.snapshot)
    return result
  }

  const acceptCombinedPlanAction = (bundleId: string, shelterId: string, destinationShelterId: string) => {
    if (!snapshot) return
    submitCloud({
      action: 'acceptCombinedPlan',
      version: snapshot.version,
      bundleId,
      shelterId,
      destinationShelterId,
    })
  }

  const inspectHandoffCodeAction = async (code: string, shelterId?: string) => {
    if (!cloud) return null
    return cloud.inspectHandoffCode(code, shelterId, activeOrgId, activeShiftId)
  }

  const receiveWithCodeAction = (handoffCode: string, bundleId: string, shelterId: string) => {
    if (!snapshot) return
    submitCloud({
      action: 'receive',
      version: snapshot.version,
      bundleId,
      shelterId,
      handoffCode,
    })
  }

  const dockLeaseAction = (mode: 'acquireDockLease' | 'renewDockLease' | 'releaseDockLease', dockSlotId: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: mode,
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      dockSlotId,
    })
  }

  const pledgeDonationAction = (pointId: string, shelterId: string, item: Item, quantity: number) => {
    if (!snapshot) return
    submitCloud({
      action: 'pledgeDonation',
      version: snapshot.version,
      bundleId: pointId,
      shelterId,
      item,
      quantity,
    })
  }

  const acceptPledgeIntakeAction = (pledgeId: string, acceptedQuantity: number, reason?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'acceptPledgeIntake',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      pledgeId,
      acceptedQuantity,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const expirePledgeAction = (pledgeId: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'expirePledge',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      pledgeId,
    })
  }

  const fetchPledgeStatusAction = async (pledgeId: string) => {
    if (!cloud) return null
    return cloud.getDonorPledgeStatus(pledgeId, activeOrgId, activeShiftId)
  }

  const acceptShiftHandoverAction = () => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'acceptShiftHandover',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
    })
  }

  const escalateShiftHandoverAction = (reason?: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'escalateShiftHandover',
      version: snapshot.version,
      bundleId: route.bundleId,
      shelterId: route.shelterId,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    })
  }

  const recordUnverifiedPhoneReportAction = (bundleId: string, summary: string) => {
    if (!snapshot || !route) return
    submitCloud({
      action: 'recordUnverifiedPhoneReport',
      version: snapshot.version,
      bundleId,
      shelterId: route.shelterId,
      reason: summary,
    })
  }

  const syncNow = () => {
    if (pending.current) void send(pending.current)
    else void refreshNow()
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
        onSignOut={onSignOut}
      />
      <main id="main-content">
        <HeroStage
          userId={userId}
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
          onExpireReservation={expireReservation}
          onEscalateLateTransit={escalateLateTransit}
          onUpdateShelterStatus={updateShelterStatus}
          onRequestDetourConfirm={requestDetourConfirm}
          onConfirmDetour={confirmDetour}
          onDeclineDetour={declineDetour}
          onPartialReceive={partialReceive}
          onAcknowledgePartialRemaining={acknowledgePartialRemaining}
          onResolveDiscrepancy={resolveDiscrepancy}
          onActException={actOnException}
          onRegisterLot={registerLot}
          onInviteMember={inviteMember}
          onRevokeMember={revokeMember}
          onCloseShift={closeShiftAction}
          onOpenNextShift={openNextShiftAction}
          onExportShift={exportShiftAction}
          onSetPilotMode={setPilotModeAction}
          onPreviewCombinedPlan={previewCombinedPlanAction}
          onAcceptCombinedPlan={acceptCombinedPlanAction}
          onInspectHandoffCode={inspectHandoffCodeAction}
          onReceiveWithCode={receiveWithCodeAction}
          onDockLease={dockLeaseAction}
          onPledgeDonation={pledgeDonationAction}
          onAcceptPledgeIntake={acceptPledgeIntakeAction}
          onExpirePledge={expirePledgeAction}
          onGetPledgeStatus={fetchPledgeStatusAction}
          onAcceptShiftHandover={acceptShiftHandoverAction}
          onEscalateShiftHandover={escalateShiftHandoverAction}
          onRecordPhoneReport={recordUnverifiedPhoneReportAction}
          onSwitchShift={shiftId => {
            setActiveShiftId(shiftId)
            setEventOffset(0)
          }}
          onPageEvents={nextOffset => setEventOffset(Math.max(0, nextOffset))}
          onSyncNow={syncNow}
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
