import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  WifiOff,
  Zap,
} from 'lucide-react'
import {
  ITEM_CATALOG,
  counts,
  itemShortLabel,
  type Action,
  type DemoState,
  type Item,
  type SupplyCategory,
  type Urgency,
} from '@raahat/workflow'
import type { DispatchRoute, Snapshot, SplitPlan, SplitPreviewResult } from '../../cloud.ts'
import { BOUNCY_POP, GENTLE_REVEAL, MICRO_SPRING, SMOOTH_MORPH, SNAP_SPRING } from '../../lib/motion.ts'
import { CopyBadge } from '../ui/CopyBadge.tsx'
import { InlineStickerBadge, MaskedWord, RotatingPowerWord } from '../ui/KineticText.tsx'
import { MagneticButton } from '../ui/MagneticButton.tsx'
import { MicroBurst } from '../ui/MicroBurst.tsx'
import { SvgUnderline } from '../ui/SvgUnderline.tsx'
import {
  DiscrepancyResolutionPanel,
  ExceptionQueuePanel,
  FailedHandoffForm,
  FieldToolsPanel,
  MatchRankingsPanel,
  NetworkExpansionControls,
  OrphanSurplusControls,
  PartialReceiptForm,
  ReconciliationPanel,
  RegisterAdditionalLotForm,
  RelayStorageControls,
  ReviseRequestForm,
  ShelterOpsForm,
  ShiftOperationsPanel,
  SplitControls,
  VerifyReturnForm,
  YardRepackForm,
} from './DispatchPlanControls.tsx'

type StageTab = 'Live Dispatch' | 'Field Ledger' | 'Custody Rules'
type WorkspaceRole = 'Collection point' | 'Shelter' | 'Volunteer'

const STAGE_TABS: Array<{ id: StageTab; icon: typeof Package; badge?: string }> = [
  { id: 'Live Dispatch', icon: Package, badge: 'LIVE' },
  { id: 'Field Ledger', icon: Terminal },
  { id: 'Custody Rules', icon: ShieldCheck },
]

const WORKSPACE_ROLES: Array<{ role: WorkspaceRole; step: string; hint: string }> = [
  { role: 'Collection point', step: '01', hint: 'Register stock' },
  { role: 'Shelter', step: '02', hint: 'Request & receive' },
  { role: 'Volunteer', step: '03', hint: 'Claim & carry' },
]

const SUPPLY_CATEGORIES: Array<{ id: 'All' | SupplyCategory; label: string }> = [
  { id: 'All', label: 'All supplies' },
  { id: 'Warmth & Bedding', label: 'Warmth' },
  { id: 'Food & Water', label: 'Food' },
  { id: 'Winter Apparel', label: 'Apparel' },
  { id: 'Medical & Aid', label: 'Medical' },
]

const ITEM_OPTIONS = ITEM_CATALOG

const QUANTITY_OPTIONS = [10, 20, 25, 30] as const
const URGENCY_CHOICES: Array<{ value: Urgency; label: string }> = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
]

function itemShortName(item: Item | undefined) {
  return itemShortLabel(item)
}

function itemCategoryName(item: Item | undefined) {
  return ITEM_OPTIONS.find(opt => opt.value === item)?.category ?? 'Relief Supplies'
}

const INVARIANTS = [
  {
    title: 'Unit conservation',
    desc: 'Every unit sits in exactly one bucket: available, reserved, in transit, or received.',
  },
  {
    title: 'Item and capacity match',
    desc: 'Claims succeed only when the bundle item matches the shelter request and fits remaining need.',
  },
  {
    title: 'Reversible reservations',
    desc: 'Volunteers can release a reservation before pickup, returning the bundle to available stock.',
  },
  {
    title: 'Idempotent cloud commits',
    desc: 'AWS commands include a ledger version and operationId UUID so retries never double-write.',
  },
]

const timeFormat = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Kolkata',
})

function formatSyncAge(savedAt: number | null | undefined, nowMs: number) {
  if (!savedAt) return 'Not synced yet'
  const diffSec = Math.max(0, Math.floor((nowMs - savedAt) / 1000))
  if (diffSec < 15) return 'Last synced just now'
  if (diffSec < 60) return `Last synced ${diffSec}s ago`
  const mins = Math.floor(diffSec / 60)
  return `Last synced ${mins}m ago`
}

interface HeroStageProps {
  userId?: string
  state: DemoState
  error: string
  cloudMode: boolean
  snapshot: Snapshot | null
  route?: DispatchRoute
  busy: boolean
  retrying: boolean
  isOnline?: boolean
  syncDegraded?: boolean
  lastSyncedAt?: number | null
  pendingAction?: string | null
  onAct: (action: Action) => void
  onSelectRoute: (bundleId: string, shelterId: string) => void
  onReviseRequest: (quantity: number, urgency?: Urgency) => void
  onPreviewSplit: (bundleId: string, shelterId: string) => Promise<SplitPreviewResult>
  onAcceptSplit: (plan: SplitPlan) => void
  onRequestRelay?: () => void
  onConfirmRelay?: () => void
  onRefuseRelay?: () => void
  onReportFailedHandoff?: (reason: string) => void
  onVerifyReturn?: (returnedQuantity: number) => void
  onAddPoint?: (hubName: string) => void
  onAddShelter?: (hubName: string, distanceKm: number, managerGroup: 'ShelterManager' | 'ShelterManagerB') => void
  onOverridePriority?: (bundleId: string, shelterId: string, reason?: string) => void
  onRouteToBuffer?: () => void
  onRepackBundle?: (splitQuantity: number) => void
  onExpireReservation?: () => void
  onEscalateLateTransit?: () => void
  onUpdateShelterStatus?: (shelterId: string, payload: { temporarilyClosed: boolean; reason?: string | null }) => void
  onRequestDetourConfirm?: (bundleId: string, destinationShelterId: string) => void
  onConfirmDetour?: () => void
  onDeclineDetour?: (reason?: string) => void
  onPartialReceive?: (acceptedQuantity: number, reason?: string) => void
  onAcknowledgePartialRemaining?: (status: 'in-hand' | 'disputed', reason?: string) => void
  onResolveDiscrepancy?: (status: 'available' | 'damaged' | 'missing', reason: string) => void
  onActException?: (mode: 'acknowledgeException' | 'declineException' | 'escalateException', key: string, reason?: string) => void
  onRegisterLot?: (locationId: string, item: Item, quantity: number, lotId?: string) => void
  onInviteMember?: (payload: {
    memberId: string
    displayName: string
    memberRole: 'Coordinator' | 'Volunteer' | 'ShelterManager'
    assignedShelterIds: string[]
  }) => void
  onRevokeMember?: (memberId: string) => void
  onCloseShift?: (physicalCount: number, reason?: string) => void
  onOpenNextShift?: (nextShiftId?: string, shiftLabel?: string) => void
  onExportShift?: () => Promise<import('../../cloud.ts').ShiftExportResult | null>
  onSetPilotMode?: (pilotMode: 'all' | 'blanket-only') => void
  onPreviewCombinedPlan?: (bundleId: string, shelterId: string, destinationShelterId: string) => Promise<import('../../cloud.ts').CombinedPreviewResult>
  onAcceptCombinedPlan?: (bundleId: string, shelterId: string, destinationShelterId: string) => void
  onInspectHandoffCode?: (code: string, shelterId?: string) => Promise<import('../../cloud.ts').HandoffInspection | null>
  onReceiveWithCode?: (handoffCode: string, bundleId: string, shelterId: string) => void
  onDockLease?: (mode: 'acquireDockLease' | 'renewDockLease' | 'releaseDockLease', dockSlotId: string) => void
  onPledgeDonation?: (pointId: string, shelterId: string, item: Item, quantity: number) => void
  onAcceptPledgeIntake?: (pledgeId: string, acceptedQuantity: number, reason?: string) => void
  onExpirePledge?: (pledgeId: string) => void
  onGetPledgeStatus?: (pledgeId: string) => Promise<import('../../cloud.ts').DonorPledgeStatusResult | null>
  onAcceptShiftHandover?: () => void
  onEscalateShiftHandover?: (reason?: string) => void
  onRecordPhoneReport?: (bundleId: string, summary: string) => void
  onSwitchShift?: (shiftId: string) => void
  onPageEvents?: (nextOffset: number) => void
  onSyncNow?: () => void
  onRetry: () => void
  onReset: () => void
  onOpenCommand: () => void
  onNotify?: (text: string, tone?: 'success' | 'info') => void
}

export function HeroStage({
  userId = 'local-anon',
  state,
  error,
  cloudMode,
  snapshot,
  route,
  busy,
  retrying,
  isOnline = true,
  syncDegraded = false,
  lastSyncedAt = null,
  pendingAction = null,
  onAct,
  onSelectRoute,
  onReviseRequest,
  onPreviewSplit,
  onAcceptSplit,
  onRequestRelay,
  onConfirmRelay,
  onRefuseRelay,
  onReportFailedHandoff,
  onVerifyReturn,
  onAddPoint,
  onAddShelter,
  onOverridePriority,
  onRouteToBuffer,
  onRepackBundle,
  onExpireReservation,
  onEscalateLateTransit,
  onUpdateShelterStatus,
  onRequestDetourConfirm,
  onConfirmDetour,
  onDeclineDetour,
  onPartialReceive,
  onAcknowledgePartialRemaining,
  onResolveDiscrepancy,
  onActException,
  onRegisterLot,
  onInviteMember,
  onRevokeMember,
  onCloseShift,
  onOpenNextShift,
  onExportShift,
  onSetPilotMode,
  onPreviewCombinedPlan,
  onAcceptCombinedPlan,
  onInspectHandoffCode,
  onReceiveWithCode,
  onDockLease,
  onPledgeDonation,
  onAcceptPledgeIntake,
  onExpirePledge,
  onGetPledgeStatus,
  onAcceptShiftHandover,
  onEscalateShiftHandover,
  onRecordPhoneReport,
  onSwitchShift,
  onPageEvents,
  onSyncNow,
  onRetry,
  onReset,
  onOpenCommand,
  onNotify,
}: HeroStageProps) {
  const [activeTab, setActiveTab] = useState<StageTab>('Live Dispatch')
  const [selectedRole, setRole] = useState<WorkspaceRole>('Collection point')
  const [selectedCategory, setSelectedCategory] = useState<'All' | SupplyCategory>('All')
  const [selectedItem, setSelectedItem] = useState<Item>('BLANKET')
  const [selectedQty, setSelectedQty] = useState<number>(20)
  const [reqCategory, setReqCategory] = useState<'All' | SupplyCategory>('All')
  const [reqItem, setReqItem] = useState<Item>('BLANKET')
  const [reqQty, setReqQty] = useState<number>(20)
  const [reqUrgency, setReqUrgency] = useState<Urgency>('NORMAL')
  const [burstKey, setBurstKey] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const reduced = useReducedMotion()

  useEffect(() => {
    const ticker = window.setInterval(() => setNowMs(Date.now()), 10_000)
    return () => window.clearInterval(ticker)
  }, [])

  const { bundle, request, events } = state
  const totals = counts(state)
  const demand = route?.demand ?? totals
  const bundleId = route?.bundleId ?? 'BR-001'
  const pointInfo = snapshot?.points?.find(item => item.id === bundleId || bundleId.startsWith(`${item.id}-`))
  const shelter = snapshot?.shelters.find(item => item.id === route?.shelterId)
  const shelterName = shelter?.name ?? 'Community night shelter'
  const assignedElsewhere = Boolean(route?.bundleAtAnotherShelter)
  const surplus = route?.surplusInTransit ?? 0
  const orphanSurplus = route?.orphanSurplus ?? 0
  const isSplitDelivery = route?.deliveryBundleId != null && route.deliveryBundleId !== bundleId
  const relayHeldQty = route?.relayHeldQuantity ?? 0
  const matchRankings = route?.matchRankings ?? []
  const isAvailableYardBundle = Boolean(
    bundle?.status === 'available'
    && !isSplitDelivery
    && !route?.heldAtShelterId
    && !route?.bufferPool
    && !bundleId.endsWith('-P1')
    && !bundleId.endsWith('-P2'),
  )
  const heldAtShelterName = route?.heldAtShelterId
    ? snapshot?.shelters.find(item => item.id === route.heldAtShelterId)?.name ?? `Shelter ${route.heldAtShelterId}`
    : null
  const allowedRoles = WORKSPACE_ROLES.filter(({ role: workspace }) =>
    !cloudMode || (workspace === 'Collection point' ? snapshot?.canRegister
      : workspace === 'Volunteer' ? snapshot?.canVolunteer : shelter?.canManage))
  const canOpen = (workspace: WorkspaceRole) => allowedRoles.some(item => item.role === workspace)
  const role = canOpen(selectedRole) ? selectedRole : allowedRoles[0]?.role

  const hasBundle = Boolean(bundle)
  const hasRequest = Boolean(request)
  const bundleItem = bundle?.item
  const bundleQty = bundle?.quantity
  useEffect(() => {
    if (hasBundle && !hasRequest && bundleItem && bundleQty != null) {
      setReqItem(bundleItem)
      setReqQty(bundleQty)
    }
  }, [bundleId, route?.shelterId, hasBundle, hasRequest, bundleItem, bundleQty])

  const triggerAct = (action: Action) => {
    setBurstKey(prev => prev + 1)
    onAct(action)
  }

  const custodyBlocked = Boolean(cloudMode && (!route || busy || retrying || !isOnline || syncDegraded || pendingAction != null))
  const ttlMinutes = snapshot?.reservationTtlMinutes ?? 45
  const mobileFocusTitle = role === 'Volunteer'
    ? (bundle?.status === 'in transit' || bundle?.status === 'return-pending' || bundle?.status === 'delivered' ? 'My delivery' : 'My pickup')
    : role === 'Shelter'
      ? 'My delivery'
      : 'Collection point'

  const handleReset = () => {
    onReset()
    setRole('Collection point')
    setSelectedCategory('All')
    setSelectedItem('BLANKET')
    setSelectedQty(20)
    setReqCategory('All')
    setReqItem('BLANKET')
    setReqQty(20)
    setReqUrgency('NORMAL')
  }

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = STAGE_TABS.findIndex(t => t.id === activeTab)
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      setActiveTab(STAGE_TABS[(idx + 1) % STAGE_TABS.length].id)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setActiveTab(STAGE_TABS[(idx - 1 + STAGE_TABS.length) % STAGE_TABS.length].id)
    } else if (/^[1-3]$/.test(event.key)) {
      event.preventDefault()
      setActiveTab(STAGE_TABS[Number(event.key) - 1].id)
    }
  }

  const nextWorkspace: WorkspaceRole | null = !bundle
    ? 'Collection point'
    : bundle.status === 'delivered'
      ? null
      : !request
        ? 'Shelter'
        : bundle.status === 'available' || bundle.status === 'reserved'
          ? 'Volunteer'
          : 'Shelter'

  const stageLabel = !bundle
    ? 'Step 1 · Register stock'
    : !request
      ? 'Step 2 · Open request'
      : bundle.status === 'available'
        ? 'Step 3 · Ready to claim'
        : bundle.status === 'reserved'
          ? 'Step 3 · Confirm pickup'
          : bundle.status === 'in transit'
            ? 'Step 4 · Confirm receipt'
            : bundle.status === 'return-pending'
              ? 'Return pending verification'
              : bundle.status === 'damaged'
                ? 'Written off · Damaged'
                : 'Run complete'

  const flowSteps: Array<{
    id: string
    label: string
    done: boolean
    active: boolean
    targetRole: WorkspaceRole
  }> = [
    { id: '1', label: 'Register stock', done: Boolean(bundle), active: !bundle, targetRole: 'Collection point' },
    { id: '2', label: 'Open request', done: Boolean(request), active: Boolean(bundle && !request), targetRole: 'Shelter' },
    {
      id: '3',
      label: 'Claim & pick up',
      done: bundle?.status === 'in transit' || bundle?.status === 'delivered',
      active: Boolean(bundle && request && (bundle.status === 'available' || bundle.status === 'reserved')),
      targetRole: 'Volunteer',
    },
    { id: '4', label: 'Confirm receipt', done: bundle?.status === 'delivered', active: bundle?.status === 'in transit', targetRole: 'Shelter' },
  ]

  const damagedTotal = snapshot?.damagedTotal ?? totals.damaged ?? 0
  const conservedTotal = totals.available + totals.reserved + totals.inTransit + (totals.returnPending ?? 0) + totals.received
  const canClaimMatch = Boolean(
    bundle?.status === 'available' &&
      request &&
      bundle.item === request.item &&
      bundle.quantity <= demand.needed,
  )
  const preferredRankedId = matchRankings.find(item => item.eligible)?.shelterId
  const alternativeMatch = cloudMode && !canClaimMatch
    ? (preferredRankedId
        ? snapshot?.routes.find(item => item.bundleId === bundleId && item.shelterId === preferredRankedId)
        : undefined)
      ?? snapshot?.routes.find(item =>
        (item.bundleId !== bundleId || item.shelterId !== route?.shelterId)
        && item.state.bundle?.status === 'available'
        && item.state.request
        && item.state.bundle.item === item.state.request.item
        && item.state.bundle.quantity <= item.demand.needed)
    : undefined
  const alternativeShelterName = alternativeMatch
    ? snapshot?.shelters.find(item => item.id === alternativeMatch.shelterId)?.name ?? alternativeMatch.shelterId
    : ''

  return (
    <section
      id="top"
      className="relative overflow-x-clip border-b border-[var(--border-subtle)] bg-dot-grid pt-12 pb-20 sm:pt-16 sm:pb-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full opacity-10 blur-3xl"
        style={{
          background: 'radial-gradient(circle, var(--primary) 0%, var(--accent-coral) 45%, transparent 72%)',
        }}
      />

      <div className="container-stage relative">
        <div className="mx-auto max-w-[820px] text-center">
          <motion.a
            href="#dispatch"
            initial={reduced ? false : { y: -10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ ...BOUNCY_POP, delay: 0.04 }}
            className="shimmer-pill type-eyebrow inline-flex min-h-[36px] items-center gap-2 rounded-full border border-[var(--border-subtle)] px-4 py-1.5 text-[var(--ink-primary)] no-underline shadow-[var(--rim-light)]"
          >
            <span className="h-2 w-2 rounded-full bg-[var(--accent-coral)]" />
            <span>Winter Hacks · {cloudMode ? 'Live AWS Ledger' : 'Local Simulation (In-Browser Only)'}</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.75} />
          </motion.a>

          <h1 className="type-hero mt-6 text-[var(--ink-primary)]">
            <MaskedWord delay={0.05}>Coordinate</MaskedWord>{' '}
            <InlineStickerBadge bg="var(--tint-sky)" color="var(--primary)" rotate={-6} delay={0.14}>
              <Package className="h-[0.52em] w-[0.52em]" strokeWidth={1.75} />
            </InlineStickerBadge>
            <span className="relative inline-block">
              <MaskedWord delay={0.1} className="font-serif-italic font-normal text-[var(--primary)]">
                every supply,
              </MaskedWord>
              <SvgUnderline color="var(--accent-coral)" delay={0.35} />
            </span>{' '}
            <br className="hidden sm:inline" />
            <MaskedWord delay={0.16}>verified</MaskedWord>{' '}
            <InlineStickerBadge bg="var(--tint-amber)" color="var(--tertiary)" rotate={5} delay={0.22}>
              <Zap className="h-[0.52em] w-[0.52em]" strokeWidth={1.75} />
            </InlineStickerBadge>
            <RotatingPowerWord
              words={['on time.', 'with proof.', 'zero loss.']}
              className="text-[var(--tertiary)]"
            />
          </h1>

          <motion.p
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...GENTLE_REVEAL, delay: 0.2 }}
            className="type-lead mx-auto mt-6 max-w-[58ch] text-[var(--ink-secondary)]"
          >
            Track relief bundles from collection yard registration through volunteer pickup to confirmed night-shelter receipt—with strict unit conservation.
          </motion.p>

          <motion.div
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...GENTLE_REVEAL, delay: 0.26 }}
            className="mt-8 flex flex-wrap items-center justify-center gap-3.5"
          >
            <MagneticButton href="#dispatch" variant="primary" className="!min-h-[46px] !px-5 !py-3 !text-[15px] !font-semibold">
              <span>Start relief dispatch</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </MagneticButton>
            <MagneticButton href="#sandbox" variant="secondary" className="!min-h-[46px] !px-5 !py-3 !text-[15px]">
              <Terminal className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} />
              <span>Estimate trip plan</span>
            </MagneticButton>
          </motion.div>
        </div>

        {/* Clean Interactive Product Stage */}
        <div id="dispatch" className="relative mt-12 min-w-0 scroll-mt-24 sm:mt-14">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...GENTLE_REVEAL, delay: 0.22 }}
            className="min-w-0 rounded-[20px] bg-[var(--surface-container-low)] p-1.5 shadow-[var(--shadow-stage)] sm:p-2"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-t-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-2.5 sm:gap-3 sm:px-4">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F56]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#27C93F]" />
                <CopyBadge value={bundleId} label={bundleId} className="ml-1.5 hidden sm:inline-flex" />
              </div>

              <div
                className="mask-fade-x flex w-full min-w-0 max-w-full items-center gap-1 overflow-x-auto px-1 pb-0.5 sm:w-auto"
                role="tablist"
                aria-label="Dispatch views (press 1 to 3)"
                onKeyDown={handleTabKeyDown}
              >
                {STAGE_TABS.map(tab => {
                  const Icon = tab.icon
                  const active = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                        active ? 'text-[var(--on-primary)]' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="hero-stage-tab"
                          transition={SMOOTH_MORPH}
                          className="absolute inset-0 rounded-[7px] bg-[var(--primary)] shadow-[var(--rim-accent)]"
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5" strokeWidth={1.75} />
                      <span className="relative z-10">{tab.id}</span>
                      {tab.badge && (
                        <span
                          className={`relative z-10 rounded-[4px] px-1.5 py-0.5 font-mono text-[12px] font-semibold leading-none ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                          }`}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              <div className="hidden items-center gap-2 xl:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--tint-mint)] px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums text-[var(--accent-mint)]">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {conservedTotal}/{bundle?.quantity ?? 0} conserved
                </span>
                <motion.button
                  type="button"
                  whileTap={reduced ? undefined : { scale: 0.97 }}
                  transition={MICRO_SPRING}
                  onClick={onOpenCommand}
                  aria-label="Open command menu"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2.5 py-1 font-mono text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  ⌘K
                </motion.button>
              </div>
            </div>

            <div className="mt-2 min-h-[450px] min-w-0 rounded-b-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5 sm:p-6">
              <AnimatePresence mode="wait">
                {activeTab === 'Live Dispatch' && (
                  <motion.div
                    key="live-dispatch"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -4 }}
                    transition={SNAP_SPRING}
                    className="flex min-w-0 flex-col gap-5"
                  >
                    <div className="order-1 mb-1 flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono tabular-nums text-[var(--ink-secondary)]">
                      <span className="inline-flex items-center gap-1.5">
                        {!isOnline || syncDegraded ? (
                          <WifiOff className="h-3.5 w-3.5 text-[var(--accent-coral)]" strokeWidth={1.75} />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.75} />
                        )}
                        {cloudMode ? formatSyncAge(lastSyncedAt, nowMs) : 'Local interactive engine · Instant'}
                      </span>
                      {cloudMode && onSyncNow && (
                        <button
                          type="button"
                          onClick={onSyncNow}
                          disabled={busy}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)] disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                          Sync now
                        </button>
                      )}
                    </div>

                    {cloudMode && (!isOnline || syncDegraded || retrying || pendingAction != null) && (
                      <div
                        role="status"
                        aria-live="polite"
                        className="order-2 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border-strong)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[13.5px] text-[var(--ink-primary)]"
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold">
                            {!isOnline || syncDegraded
                              ? `Offline — showing last confirmed plan (${shelterName}, ${bundle ? `${bundle.quantity} ${itemShortName(bundle.item)}` : 'standby'}).`
                              : `Action (${pendingAction ?? 'command'}) awaiting confirmation.`}
                          </div>
                          <div className="text-[12.5px] text-[var(--ink-secondary)]">
                            You can read cached details and edit drafts offline; custody changes unlock once synced.
                          </div>
                        </div>
                        {onSyncNow && (
                          <button
                            type="button"
                            onClick={onSyncNow}
                            disabled={busy}
                            className="min-h-[44px] rounded-[8px] bg-[var(--primary)] px-3.5 py-2 font-mono text-[12px] font-semibold text-[var(--on-primary)] cursor-pointer disabled:opacity-50"
                          >
                            {pendingAction || retrying ? 'Retry & reconcile' : 'Check connection'}
                          </button>
                        )}
                      </div>
                    )}

                    {route && snapshot && (
                      <div className="order-4 lg:order-3 grid min-w-0 gap-3 sm:grid-cols-2">
                        <label className="grid min-w-0 gap-1 text-sm font-semibold">
                          Pickup bundle
                          <select
                            id="dispatch-bundle-select"
                            name="bundleId"
                            value={bundleId}
                            onChange={event => onSelectRoute(event.target.value, route.shelterId)}
                            className="min-h-[44px] w-full min-w-0 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-sm"
                          >
                            {[...new Set(snapshot.routes.filter(item => item.shelterId === route.shelterId)
                              .map(item => item.bundleId))].map(id => <option key={id} value={id}>{id}</option>)}
                          </select>
                        </label>
                        <label className="grid min-w-0 gap-1 text-sm font-semibold">
                          Shelter
                          <select
                            id="dispatch-shelter-select"
                            name="shelterId"
                            value={route.shelterId}
                            onChange={event => onSelectRoute(bundleId, event.target.value)}
                            className="min-h-[44px] w-full min-w-0 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-sm"
                          >
                            {snapshot.shelters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                          </select>
                        </label>
                      </div>
                    )}
                    {/* Guided 4-Step Flow Bar */}
                    <div className="order-5 lg:order-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {flowSteps.map(step => (
                        <button
                          key={step.id}
                          type="button"
                          disabled={!canOpen(step.targetRole)}
                          onClick={() => setRole(step.targetRole)}
                          className={`flex min-h-[44px] items-center gap-2.5 rounded-[10px] border px-3 py-2 text-left transition-colors duration-150 cursor-pointer ${
                            step.active
                              ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                              : step.done
                                ? 'border-[var(--border-subtle)] bg-[var(--tint-mint)] text-[var(--accent-mint)]'
                                : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {step.done ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          )}
                          <span className="text-[13px] font-semibold">
                            <span className="mr-1 font-mono">{step.id}.</span>
                            {step.label}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* 4 Conservation KPI Cards */}
                    <div className="order-6 lg:order-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                      {([
                        ['Available', totals.available, 'var(--tint-sky)', 'var(--primary)'],
                        ['Reserved', totals.reserved, 'var(--tint-amber)', 'var(--tertiary)'],
                        ['In transit', totals.inTransit, 'var(--tint-lavender)', 'var(--accent-violet)'],
                        ['Received', totals.received, 'var(--tint-mint)', 'var(--accent-mint)'],
                      ] as const).map(([label, value, tint, accent]) => {
                        const isActive =
                          (bundle?.status === 'delivered' ? 'Received' : bundle?.status)?.toLowerCase() ===
                          label.toLowerCase()
                        return (
                          <div
                            key={label}
                            className="relative overflow-hidden rounded-[12px] border border-[var(--border-subtle)] p-4 text-left transition-colors duration-150"
                            style={{ backgroundColor: isActive ? tint : 'var(--surface-container-low)' }}
                          >
                            {isActive && (
                              <motion.div
                                layoutId="kpi-active-bar"
                                transition={SMOOTH_MORPH}
                                className="absolute inset-x-0 top-0 h-[3px]"
                                style={{ backgroundColor: accent }}
                              />
                            )}
                            <div className="flex items-center justify-between text-[13px] font-medium text-[var(--ink-secondary)]">
                              <span>{label}</span>
                              {isActive && (
                                <span
                                  className="rounded-full px-2 py-0.5 font-mono text-[12px] font-semibold leading-none text-white"
                                  style={{ backgroundColor: accent }}
                                >
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 font-display text-[30px] font-bold tracking-[-0.03em] tabular-nums text-[var(--ink-primary)]">
                              {cloudMode && !snapshot ? '—' : value}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    {((totals.returnPending ?? 0) > 0 || damagedTotal > 0) && (
                      <div className="order-6 lg:order-5 flex flex-wrap items-center gap-2 text-[12.5px] font-mono tabular-nums">
                        {(totals.returnPending ?? 0) > 0 && (
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3 py-1 font-semibold text-[var(--tertiary)]">
                            Return pending: {totals.returnPending} {itemShortName(bundle?.item)}
                          </span>
                        )}
                        {damagedTotal > 0 && (
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--error-bg)] px-3 py-1 font-semibold text-[var(--error-ink)]">
                            Damaged / written off: {damagedTotal}
                          </span>
                        )}
                      </div>
                    )}

                    {/* 3-Column Dispatch Engine */}
                    <div className="order-3 lg:order-6 grid grid-cols-1 gap-4 lg:grid-cols-[220px_minmax(0,1.4fr)_minmax(260px,1fr)]">
                      <nav aria-label="Workspaces" className="order-2 lg:order-none rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-2.5">
                        <div className="type-eyebrow px-2.5 py-1 text-[var(--ink-tertiary)]">1. Choose role</div>
                        <div className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
                          {allowedRoles.map(item => {
                            const selected = role === item.role
                            const hasNext = nextWorkspace === item.role
                            return (
                              <button
                                key={item.role}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setRole(item.role)}
                                className={`relative flex min-h-[52px] flex-col items-start rounded-[8px] px-3 py-2 text-left transition-colors duration-150 cursor-pointer ${
                                  selected
                                    ? 'text-[var(--primary)]'
                                    : 'text-[var(--ink-primary)] hover:bg-[var(--surface-container)]'
                                }`}
                              >
                                {selected && (
                                  <motion.span
                                    layoutId="workspace-rail-pill"
                                    transition={SMOOTH_MORPH}
                                    className="absolute inset-0 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] shadow-[var(--rim-light),0_1px_3px_rgba(28,25,23,0.06)]"
                                  />
                                )}
                                <span className="relative z-10 flex w-full items-center justify-between gap-2 text-[14px] font-semibold">
                                  <span>
                                    <span className="mr-1.5 font-mono text-[12px] text-[var(--ink-tertiary)]">
                                      {item.step}
                                    </span>
                                    {item.role}
                                  </span>
                                  {hasNext && (
                                    <span className="rounded-full bg-[var(--tint-peach)] px-2 py-0.5 font-mono text-[12px] font-semibold text-[var(--accent-coral)]">
                                      Next
                                    </span>
                                  )}
                                </span>
                                <span className="relative z-10 text-[12px] text-[var(--ink-secondary)]">
                                  {item.hint}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </nav>

                      <div className="order-first lg:order-none relative min-w-0 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5 sm:p-6 text-left">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                          <div>
                            <span className="lg:hidden block font-display text-[17px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                              {mobileFocusTitle}
                            </span>
                            <span className="type-eyebrow text-[var(--ink-tertiary)]">{role ?? 'Dispatch'}</span>
                          </div>
                          <span className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--tint-sky)] px-2.5 py-0.5 font-mono text-[12px] font-semibold text-[var(--primary)]">
                            {cloudMode && !snapshot ? 'Connecting to AWS'
                              : assignedElsewhere ? 'Assigned to another shelter'
                              : surplus > 0 ? 'Split review needed'
                              : isSplitDelivery && bundle?.status === 'in transit' ? 'Split delivery in transit'
                              : stageLabel}
                          </span>
                        </div>

                        {route && (route.overcommitted > 0 || surplus > 0 || relayHeldQty > 0 || route.relayStatus === 'refused') && (
                          <div role="status" className="mt-3 space-y-1 rounded-[8px] bg-[var(--tint-amber)] p-3 text-sm">
                            {route.overcommitted > 0 && <p>{route.overcommitted} {itemShortName(bundle?.item)} committed beyond shelter demand.</p>}
                            {surplus > 0 && <p>{surplus} surplus {itemShortName(bundle?.item)} are still with the volunteer.</p>}
                            {route.relayStatus === 'refused' && surplus > 0 && (
                              <p>Temporary relay storage declined by {shelterName}. Surplus remains with volunteer for coordinator review or direct split.</p>
                            )}
                            {relayHeldQty > 0 && (
                              <p>Holding {relayHeldQty} transferable {itemShortName(bundle?.item)} at {shelterName} for relay pickup.</p>
                            )}
                          </div>
                        )}
                        <div className="mt-4 min-w-0">
                          <AnimatePresence mode="wait">
                            {role === 'Collection point' && (
                              <motion.div
                                key="cp"
                                initial={reduced ? false : { opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                                transition={SNAP_SPRING}
                                className="space-y-4"
                              >
                                <h2 className="type-h3 text-[var(--ink-primary)]">
                                  {pointInfo?.name ?? (route?.bufferPool ? 'Emergency yard buffer' : 'Community collection point')}
                                </h2>

                                {cloudMode && snapshot?.canRegister && onAddPoint && onAddShelter && (
                                  <NetworkExpansionControls
                                    blocked={custodyBlocked}
                                    pointsCount={snapshot.points?.length ?? 2}
                                    sheltersCount={snapshot.shelters.length}
                                    onAddPoint={onAddPoint}
                                    onAddShelter={onAddShelter}
                                  />
                                )}

                                {assignedElsewhere ? (
                                  <p className="text-sm">This bundle already has a delivery at another shelter.</p>
                                ) : !bundle ? (
                                  <>
                                    <p className="type-body max-w-[48ch] text-[var(--ink-secondary)]">
                                      Pick the relief item and bundle size ready at the yard, then register it to start the run.
                                    </p>

                                    <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
                                      <div>
                                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                                          <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                                            Supply category &amp; item
                                          </span>
                                          <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
                                            {itemCategoryName(selectedItem)}
                                          </span>
                                        </div>
                                        <div className="mb-2 flex flex-wrap gap-1">
                                          {SUPPLY_CATEGORIES.map(cat => (
                                            <button
                                              key={cat.id}
                                              type="button"
                                              onClick={() => {
                                                setSelectedCategory(cat.id)
                                                if (cat.id !== 'All') {
                                                  const firstMatch = ITEM_OPTIONS.find(opt => opt.category === cat.id)
                                                  if (firstMatch && firstMatch.category !== itemCategoryName(selectedItem)) {
                                                    setSelectedItem(firstMatch.value)
                                                  }
                                                }
                                              }}
                                              className={`min-h-[30px] rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                                                selectedCategory === cat.id
                                                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                                                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                                              }`}
                                            >
                                              {cat.label}
                                            </button>
                                          ))}
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                          {ITEM_OPTIONS.filter(opt => selectedCategory === 'All' || opt.category === selectedCategory).map(opt => (
                                            <button
                                              key={opt.value}
                                              type="button"
                                              onClick={() => setSelectedItem(opt.value)}
                                              className={`min-h-[36px] rounded-[7px] border px-3 py-1 text-[13px] font-medium cursor-pointer transition-colors ${
                                                selectedItem === opt.value
                                                  ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                                                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                                              }`}
                                            >
                                              {opt.label}
                                            </button>
                                          ))}
                                        </div>
                                      </div>

                                      <div>
                                        <div className="mb-1.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
                                          Bundle quantity
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                          {QUANTITY_OPTIONS.map(qty => (
                                            <button
                                              key={qty}
                                              type="button"
                                              onClick={() => setSelectedQty(qty)}
                                              className={`min-h-[36px] rounded-[7px] border px-3.5 py-1 font-mono text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
                                                selectedQty === qty
                                                  ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                                                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                                              }`}
                                            >
                                              {qty} units
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="relative flex flex-wrap gap-2">
                                      <MicroBurst triggerKey={burstKey} />
                                      <MagneticButton
                                        disabled={custodyBlocked}
                                        onClick={() =>
                                          triggerAct({
                                            type: 'register',
                                            item: selectedItem,
                                            quantity: selectedQty,
                                          })
                                        }
                                        variant="primary"
                                        className="!min-h-[44px]"
                                      >
                                        Register {selectedQty} {itemShortName(selectedItem)}
                                      </MagneticButton>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <p className="type-body max-w-[48ch] text-[var(--ink-secondary)]">
                                      <strong className="text-[var(--ink-primary)]">
                                        {bundle.quantity} {itemShortName(bundle.item)}
                                      </strong>{' '}
                                      registered · Current status:{' '}
                                      <span className="font-mono font-semibold text-[var(--primary)]">{bundle.status}</span>.
                                    </p>
                                    {bundle.status === 'available' && cloudMode && isAvailableYardBundle && onRepackBundle && (
                                      <YardRepackForm
                                        key={`${bundleId}-${bundle.quantity}`}
                                        total={bundle.quantity}
                                        itemLabel={itemShortName(bundle.item)}
                                        blocked={custodyBlocked}
                                        draftKey={`raahat-draft-repack:${userId}:${bundleId}`}
                                        onRepack={onRepackBundle}
                                      />
                                    )}
                                    {bundle.status === 'available' && cloudMode && matchRankings.length > 0 && route && (
                                      <MatchRankingsPanel
                                        bundleId={route.deliveryBundleId ?? bundleId}
                                        activeShelterId={route.shelterId}
                                        rankings={matchRankings}
                                        canOverride={Boolean(snapshot?.canRegister)}
                                        blocked={custodyBlocked}
                                        onSelectShelter={nextShelterId => onSelectRoute(bundleId, nextShelterId)}
                                        onOverride={onOverridePriority}
                                      />
                                    )}
                                    {bundle.status === 'reserved' && (
                                      <div className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)]">
                                        <p>
                                          {cloudMode ? 'Claimed by a volunteer.' : 'Claimed by Arya. Awaiting pickup confirmation.'}
                                          {route?.claimExpiresAt && (
                                            <span className="ml-1.5 font-mono text-[12px] text-[var(--ink-secondary)] tabular-nums">
                                              {route.reservationExpired || Date.parse(route.claimExpiresAt) <= nowMs
                                                ? `· ${ttlMinutes}m pickup hold expired`
                                                : `· ${Math.min(ttlMinutes, Math.max(1, Math.ceil((Date.parse(route.claimExpiresAt) - nowMs) / 60_000)))}m left`}
                                            </span>
                                          )}
                                        </p>
                                        {cloudMode && (route?.reservationExpired || (route?.claimExpiresAt && Date.parse(route.claimExpiresAt) <= nowMs)) && onExpireReservation && (
                                          <MagneticButton disabled={custodyBlocked} onClick={onExpireReservation} variant="secondary" className="!min-h-[44px]">
                                            Release expired reservation
                                          </MagneticButton>
                                        )}
                                      </div>
                                    )}
                                    {bundle.status === 'in transit' && (route?.lateInTransit || route?.escalatedToHuman) && (
                                      <div role="status" className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)]">
                                        <p className="font-semibold">
                                          {route.escalatedToHuman
                                            ? 'Late trip escalated to coordinator for human follow-up'
                                            : `Trip exceeded ${ttlMinutes}m hold window — stock remains in volunteer custody`}
                                        </p>
                                        {!route.escalatedToHuman && onEscalateLateTransit && (
                                          <MagneticButton disabled={custodyBlocked} onClick={onEscalateLateTransit} variant="secondary" className="!min-h-[44px]">
                                            Escalate late trip
                                          </MagneticButton>
                                        )}
                                      </div>
                                    )}
                                    {cloudMode && orphanSurplus > 0 && (
                                      <OrphanSurplusControls
                                        surplus={orphanSurplus}
                                        itemLabel={itemShortName(bundle.item)}
                                        fullCancellation={orphanSurplus === bundle.quantity}
                                        canRouteToBuffer={Boolean(snapshot?.canRegister)}
                                        blocked={custodyBlocked}
                                        onRouteToBuffer={onRouteToBuffer}
                                      />
                                    )}
                                    {bundle.status === 'return-pending' && route?.discrepancy && (
                                      <DiscrepancyResolutionPanel
                                        bundleId={route.deliveryBundleId ?? bundleId}
                                        itemLabel={itemShortName(bundle.item)}
                                        discrepancy={route.discrepancy}
                                        isDriver={Boolean(route.assignedToMe)}
                                        blocked={custodyBlocked}
                                        onAcknowledgeRemaining={onAcknowledgePartialRemaining}
                                        onResolveDiscrepancy={onResolveDiscrepancy}
                                      />
                                    )}
                                    {bundle.status === 'return-pending' && !route?.discrepancy && onVerifyReturn && (
                                      <VerifyReturnForm
                                        key={`${route?.deliveryBundleId ?? bundleId}-${bundle.quantity}`}
                                        total={bundle.quantity}
                                        itemLabel={itemShortName(bundle.item)}
                                        returnReason={route?.returnReason}
                                        blocked={custodyBlocked}
                                        draftKey={`raahat-draft-verify:${userId}:${route?.deliveryBundleId ?? bundleId}`}
                                        onVerify={onVerifyReturn}
                                      />
                                    )}
                                    {bundle.status === 'damaged' && (
                                      <p role="status" className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[14px] text-[var(--error-ink)]">
                                        All returned units were verified as damaged and removed from available inventory.
                                      </p>
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                      {!request && canOpen('Shelter') && (
                                        <MagneticButton onClick={() => setRole('Shelter')} variant="primary" className="!min-h-[44px]">
                                          Next: Open shelter request →
                                        </MagneticButton>
                                      )}
                                      {bundle.status === 'available' && request && canOpen('Volunteer') && (
                                        <MagneticButton onClick={() => setRole('Volunteer')} variant="primary" className="!min-h-[44px]">
                                          Next: Claim as volunteer →
                                        </MagneticButton>
                                      )}
                                      {bundle.status === 'reserved' && canOpen('Volunteer') && (
                                        <MagneticButton onClick={() => setRole('Volunteer')} variant="secondary" className="!min-h-[44px]">
                                          Go to volunteer pickup →
                                        </MagneticButton>
                                      )}
                                      {bundle.status === 'in transit' && canOpen('Shelter') && (
                                        <MagneticButton onClick={() => setRole('Shelter')} variant="secondary" className="!min-h-[44px]">
                                          Go to shelter receipt →
                                        </MagneticButton>
                                      )}
                                      {bundle.status === 'delivered' && !cloudMode && (
                                        <MagneticButton onClick={handleReset} variant="secondary" className="!min-h-[44px]">
                                          Start another run
                                        </MagneticButton>
                                      )}
                                    </div>
                                  </>
                                )}
                                {cloudMode && snapshot?.canRegister && onRegisterLot && (
                                  <RegisterAdditionalLotForm blocked={custodyBlocked} onRegisterLot={onRegisterLot} />
                                )}
                              </motion.div>
                            )}

                            {role === 'Shelter' && (
                              <motion.div
                                key="shelter"
                                initial={reduced ? false : { opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                                transition={SNAP_SPRING}
                                className="space-y-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h2 className="type-h3 text-[var(--ink-primary)]">{shelterName}</h2>
                                  {shelter?.distanceKm != null && (
                                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                                      ~{shelter.distanceKm} km est. · {request ? itemShortName(request.item) : 'open hub'}
                                      {request?.urgency && request.urgency !== 'NORMAL' ? ` · ${request.urgency}` : ''}
                                    </span>
                                  )}
                                </div>
                                {request ? (
                                  <dl className="grid grid-cols-2 gap-2.5">
                                    {[
                                      ['Requested', demand.requested],
                                      ['Incoming', demand.incoming],
                                      ['Received', demand.received],
                                      ['Still needed', demand.needed],
                                    ].map(([k, v]) => (
                                      <div
                                        key={String(k)}
                                        className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 py-2.5"
                                      >
                                        <dt className="text-[12px] font-medium text-[var(--ink-secondary)]">{k}</dt>
                                        <dd className="font-display text-[20px] font-bold tabular-nums text-[var(--ink-primary)]">
                                          {v}
                                        </dd>
                                      </div>
                                    ))}
                                  </dl>
                                ) : (
                                  <>
                                    <p className="type-body max-w-[48ch] text-[var(--ink-secondary)]">
                                      Open tonight’s shelter request so a volunteer can match and deliver the bundle.
                                    </p>

                                    <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                                          Requested item, units &amp; urgency
                                        </span>
                                        {bundle && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setReqItem(bundle.item)
                                              setReqQty(bundle.quantity)
                                            }}
                                            className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--tint-sky)] px-2.5 py-1 font-mono text-[12px] font-semibold text-[var(--primary)] cursor-pointer"
                                          >
                                            Match yard ({bundle.quantity} {itemShortName(bundle.item)})
                                          </button>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {SUPPLY_CATEGORIES.map(cat => (
                                          <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() => {
                                              setReqCategory(cat.id)
                                              if (cat.id !== 'All') {
                                                const firstMatch = ITEM_OPTIONS.find(opt => opt.category === cat.id)
                                                if (firstMatch && firstMatch.category !== itemCategoryName(reqItem)) {
                                                  setReqItem(firstMatch.value)
                                                }
                                              }
                                            }}
                                            className={`min-h-[30px] rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                                              reqCategory === cat.id
                                                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                                                : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                                            }`}
                                          >
                                            {cat.label}
                                          </button>
                                        ))}
                                      </div>
                                      <div className="flex flex-wrap gap-1.5">
                                        {ITEM_OPTIONS.filter(opt => reqCategory === 'All' || opt.category === reqCategory).map(opt => (
                                          <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => setReqItem(opt.value)}
                                            className={`min-h-[36px] rounded-[7px] border px-3 py-1 text-[13px] font-medium cursor-pointer transition-colors ${
                                              reqItem === opt.value
                                                ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                                                : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                                            }`}
                                          >
                                            {opt.label}
                                          </button>
                                        ))}
                                      </div>
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap gap-1.5">
                                          {QUANTITY_OPTIONS.map(qty => (
                                            <button
                                              key={qty}
                                              type="button"
                                              onClick={() => setReqQty(qty)}
                                              className={`min-h-[36px] rounded-[7px] border px-3.5 py-1 font-mono text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
                                                reqQty === qty
                                                  ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                                                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                                              }`}
                                            >
                                              {qty} units
                                            </button>
                                          ))}
                                        </div>
                                        <div className="flex flex-wrap gap-1" role="group" aria-label="Priority urgency">
                                          {URGENCY_CHOICES.map(choice => (
                                            <button
                                              key={choice.value}
                                              type="button"
                                              onClick={() => setReqUrgency(choice.value)}
                                              className={`min-h-[32px] rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                                                reqUrgency === choice.value
                                                  ? choice.value === 'CRITICAL'
                                                    ? 'border-[var(--accent-coral)] bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                                                    : 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                                                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                                              }`}
                                            >
                                              {choice.label}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    </div>
                                  </>
                                )}

                                {cloudMode && shelter?.canManage && onUpdateShelterStatus && (
                                  <ShelterOpsForm
                                    temporarilyClosed={Boolean(shelter.temporarilyClosed)}
                                    closureReason={shelter.closureReason}
                                    blocked={custodyBlocked}
                                    onSave={payload => onUpdateShelterStatus(shelter.id, payload)}
                                  />
                                )}
                                {cloudMode && shelter?.canManage && route?.detourOffer?.shelterId === shelter.id && route.detourOffer.status === 'requested' && onConfirmDetour && onDeclineDetour && (
                                  <div role="status" className="space-y-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--tint-sky)] p-3.5 text-sm text-[var(--ink-primary)]">
                                    <p className="font-semibold">
                                      Pre-detour check: can {shelterName} accept {route.detourOffer.quantity} {itemShortName(bundle?.item ?? request?.item)}?
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                      <MagneticButton disabled={custodyBlocked} onClick={onConfirmDetour} variant="primary" className="!min-h-[44px]">
                                        Confirm capacity ({route.detourOffer.quantity})
                                      </MagneticButton>
                                      <MagneticButton disabled={custodyBlocked} onClick={() => onDeclineDetour('Shelter cannot receive detour tonight')} variant="secondary" className="!min-h-[44px]">
                                        Decline detour
                                      </MagneticButton>
                                    </div>
                                  </div>
                                )}
                                {cloudMode && shelter?.canManage && bundle?.status === 'in transit'
                                  && route?.relayStatus === 'requested' && surplus > 0 && onConfirmRelay && onRefuseRelay && (
                                  <RelayStorageControls
                                    blocked={custodyBlocked}
                                    retained={bundle.quantity - surplus}
                                    surplus={surplus}
                                    itemLabel={itemShortName(bundle.item)}
                                    shelterLabel={shelterName}
                                    onConfirm={onConfirmRelay}
                                    onRefuse={onRefuseRelay}
                                  />
                                )}
                                {cloudMode && shelter?.canManage && request && (
                                  <ReviseRequestForm
                                    key={`${shelter.id}-${demand.requested}-${request.urgency ?? 'NORMAL'}`}
                                    current={demand.requested}
                                    currentUrgency={request.urgency ?? 'NORMAL'}
                                    received={demand.received}
                                    blocked={custodyBlocked}
                                    itemLabel={itemShortName(bundle?.item ?? request?.item)}
                                    draftKey={`raahat-draft-revise:${userId}:${shelter.id}`}
                                    onRevise={onReviseRequest}
                                  />
                                )}
                                <div className="relative flex flex-wrap gap-2">
                                  <MicroBurst triggerKey={burstKey} />
                                  {!request && (
                                    <MagneticButton
                                      disabled={custodyBlocked}
                                      onClick={() =>
                                        triggerAct({
                                          type: 'request',
                                          item: reqItem,
                                          quantity: reqQty,
                                          urgency: reqUrgency,
                                        })
                                      }
                                      variant="primary"
                                      className="!min-h-[44px]"
                                    >
                                      Request {reqQty} {itemShortName(reqItem)}
                                    </MagneticButton>
                                  )}
                                  {request && !bundle && canOpen('Collection point') && (
                                    <MagneticButton onClick={() => setRole('Collection point')} variant="primary" className="!min-h-[44px]">
                                      Next: Register yard stock →
                                    </MagneticButton>
                                  )}
                                  {request && bundle?.status === 'available' && canOpen('Volunteer') && (
                                    <MagneticButton onClick={() => setRole('Volunteer')} variant="primary" className="!min-h-[44px]">
                                      Next: Open volunteer claim →
                                    </MagneticButton>
                                  )}
                                  {bundle?.status === 'reserved' && (
                                    <div className="w-full space-y-2.5">
                                      <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)]">
                                        Pickup is reserved. Receipt unlocks after the volunteer confirms pickup.
                                      </p>
                                      {canOpen('Volunteer') && (
                                        <MagneticButton onClick={() => setRole('Volunteer')} variant="secondary" className="!min-h-[44px]">
                                          Go to volunteer pickup →
                                        </MagneticButton>
                                      )}
                                    </div>
                                  )}
                                  {bundle?.status === 'in transit' && surplus === 0 && (!cloudMode || route?.deliveryBundleId) && (
                                    <div className="w-full space-y-3">
                                      <MagneticButton disabled={custodyBlocked} onClick={() => triggerAct({ type: 'receive' })} variant="primary" className="!min-h-[44px]">
                                        Confirm receipt of {bundle.quantity} {itemShortName(bundle.item)}
                                      </MagneticButton>
                                      {cloudMode && shelter?.canManage && onPartialReceive && (
                                        <PartialReceiptForm
                                          total={bundle.quantity}
                                          itemLabel={itemShortName(bundle.item)}
                                          blocked={custodyBlocked}
                                          onPartialReceive={onPartialReceive}
                                        />
                                      )}
                                    </div>
                                  )}
                                  {bundle?.status === 'delivered' && (
                                    <div className="w-full space-y-3">
                                      <p
                                        role="status"
                                        className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-mint)] px-3.5 py-2.5 text-[15px] font-semibold text-[var(--ink-primary)]"
                                      >
                                        Delivery complete. All {bundle.quantity} {itemShortName(bundle.item)} received.
                                      </p>
                                      {!cloudMode && (
                                        <MagneticButton onClick={handleReset} variant="secondary" className="!min-h-[44px]">
                                          <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                                          <span>Start another run</span>
                                        </MagneticButton>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </motion.div>
                            )}

                            {role === 'Volunteer' && (
                              <motion.div
                                key="volunteer"
                                initial={reduced ? false : { opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                                transition={SNAP_SPRING}
                                className="space-y-4"
                              >
                                <h2 className="type-h3 text-[var(--ink-primary)]">
                                  {cloudMode ? 'Volunteer courier run' : 'Arya’s courier run'}
                                </h2>

                                {assignedElsewhere && <p className="text-sm">Choose the shelter assigned to this bundle.</p>}
                                {!assignedElsewhere && (!bundle || !request) && (
                                  <div className="space-y-3">
                                    <p className="type-body max-w-[48ch] text-[var(--ink-secondary)]">
                                      Complete both prerequisites below before claiming a pickup:
                                    </p>
                                    <div className="space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 py-2.5">
                                        <span className="flex items-center gap-2 text-[14px] font-medium text-[var(--ink-primary)]">
                                          {bundle ? (
                                            <Check className="h-4 w-4 text-[var(--accent-mint)]" strokeWidth={2} />
                                          ) : (
                                            <Circle className="h-4 w-4 text-[var(--ink-tertiary)]" strokeWidth={1.75} />
                                          )}
                                          1. Stock registered at collection point
                                        </span>
                                        {!bundle && canOpen('Collection point') && (
                                          <button
                                            type="button"
                                            onClick={() => setRole('Collection point')}
                                            className="rounded-[7px] bg-[var(--primary)] px-3 py-1.5 text-[13px] font-medium text-[var(--on-primary)] cursor-pointer"
                                          >
                                            Register now →
                                          </button>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 py-2.5">
                                        <span className="flex items-center gap-2 text-[14px] font-medium text-[var(--ink-primary)]">
                                          {request ? (
                                            <Check className="h-4 w-4 text-[var(--accent-mint)]" strokeWidth={2} />
                                          ) : (
                                            <Circle className="h-4 w-4 text-[var(--ink-tertiary)]" strokeWidth={1.75} />
                                          )}
                                          2. Night shelter request opened
                                        </span>
                                        {!request && canOpen('Shelter') && (
                                          <button
                                            type="button"
                                            onClick={() => setRole('Shelter')}
                                            className="rounded-[7px] bg-[var(--primary)] px-3 py-1.5 text-[13px] font-medium text-[var(--on-primary)] cursor-pointer"
                                          >
                                            Open request →
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {bundle?.status === 'available' && (request || matchRankings.length > 0) && (
                                  <div className="space-y-4">
                                    {cloudMode && matchRankings.length > 0 && route && (
                                      <MatchRankingsPanel
                                        bundleId={route.deliveryBundleId ?? bundleId}
                                        activeShelterId={route.shelterId}
                                        rankings={matchRankings}
                                        canOverride={Boolean(snapshot?.canRegister)}
                                        blocked={custodyBlocked}
                                        onSelectShelter={nextShelterId => onSelectRoute(bundleId, nextShelterId)}
                                        onOverride={onOverridePriority}
                                      />
                                    )}
                                    {request && (
                                      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5 text-[14px]">
                                        <div className="font-semibold text-[var(--ink-primary)]">
                                          Route: {heldAtShelterName ? `${heldAtShelterName} (relay stock)` : route?.bufferPool ? `${bundleId} (yard buffer)` : cloudMode ? (route?.deliveryBundleId ?? bundleId) : 'Community collection point'} → {shelterName}
                                        </div>
                                        <div className="mt-1 text-[13px] text-[var(--ink-secondary)]">
                                          {heldAtShelterName ? 'Relay bundle at shelter' : route?.bufferPool ? 'Emergency yard buffer' : 'Yard bundle'}:{' '}
                                          <strong>{bundle.quantity} {itemShortName(bundle.item)}</strong> · Shelter need:{' '}
                                          <strong>{demand.needed} {itemShortName(request.item)}</strong>
                                        </div>
                                      </div>
                                    )}

                                    {request && !canClaimMatch && (
                                      <div className="space-y-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)]">
                                        <p>
                                          {bundle.item !== request.item
                                            ? `Smart match blocked: yard has ${itemShortName(bundle.item)} while shelter requested ${itemShortName(request.item)}.`
                                            : 'Quantity mismatch: the whole bundle must fit inside the shelter’s remaining need.'}
                                        </p>
                                        {cloudMode && !alternativeMatch && (
                                          <p className="text-[13px] text-[var(--ink-secondary)]">
                                            Ask a shelter manager to update their requested total to at least {bundle.quantity}, ask the coordinator to split this bundle before pickup, or choose a matching route.
                                          </p>
                                        )}
                                      </div>
                                    )}

                                    <div className="relative flex flex-wrap gap-2">
                                      <MicroBurst triggerKey={burstKey} />
                                      {(!cloudMode || canClaimMatch) && (
                                        <MagneticButton disabled={custodyBlocked} onClick={() => triggerAct({ type: 'claim' })} variant="primary" className="!min-h-[44px]">
                                          Claim {bundle.quantity} {itemShortName(bundle.item)}
                                        </MagneticButton>
                                      )}
                                      {alternativeMatch && (
                                        <MagneticButton
                                          onClick={() => onSelectRoute(alternativeMatch.bundleId, alternativeMatch.shelterId)}
                                          variant="primary"
                                          className="!min-h-[44px]"
                                        >
                                          Switch to {alternativeMatch.bundleId} → {alternativeShelterName} (needs {alternativeMatch.demand.needed})
                                        </MagneticButton>
                                      )}
                                      {!canClaimMatch && !cloudMode && (
                                        <MagneticButton onClick={handleReset} variant="secondary" className="!min-h-[44px]">
                                          Reset &amp; match
                                        </MagneticButton>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {bundle?.status === 'reserved' && (!cloudMode || route?.assignedToMe) && (
                                  <div className="space-y-4">
                                    <p className="type-body max-w-[48ch] text-[var(--ink-secondary)]">
                                      Bundle claimed. Confirm pickup once all {bundle.quantity} {itemShortName(bundle.item)} are in your custody, or release if delayed.
                                      {route?.claimExpiresAt && (
                                        <span className="mt-1 block font-mono text-[12px] text-[var(--ink-tertiary)] tabular-nums">
                                          {route.reservationExpired || Date.parse(route.claimExpiresAt) <= nowMs
                                            ? `${ttlMinutes}-minute reservation window expired — release or re-claim once available.`
                                            : `${ttlMinutes}-minute pickup hold · ${Math.min(ttlMinutes, Math.max(1, Math.ceil((Date.parse(route.claimExpiresAt) - nowMs) / 60_000)))}m remaining before auto-release eligibility`}
                                        </span>
                                      )}
                                    </p>
                                    {route?.pickupInstructions && (
                                      <div className="space-y-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-sky)] px-3.5 py-2.5 text-[12.5px] text-[var(--ink-primary)]">
                                        <p>
                                          <strong>Pickup instructions (assigned volunteer):</strong>{' '}
                                          {route.pickupInstructions.pickupHours} · {route.pickupInstructions.landmark} · {route.pickupInstructions.gateNotes}
                                        </p>
                                        {route.pickupInstructions.entrancePin && (
                                          <p className="flex flex-wrap items-center gap-2 text-[11.5px]">
                                            <span className="font-mono">Entrance pin: {route.pickupInstructions.entrancePin}</span>
                                            <a
                                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(route.pickupInstructions.entrancePin)}`}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="font-medium text-[var(--primary)] underline-offset-4 hover:underline"
                                            >
                                              Open directions →
                                            </a>
                                            {route.handoffCode && (
                                              <span className="font-mono rounded bg-[var(--surface-container-lowest)] px-1.5 py-0.5">
                                                Code: {route.handoffCode}
                                              </span>
                                            )}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                    <div className="relative flex flex-wrap gap-2">
                                      <MicroBurst triggerKey={burstKey} />
                                      <MagneticButton disabled={custodyBlocked} onClick={() => triggerAct({ type: 'pickup' })} variant="primary" className="!min-h-[44px]">
                                        Confirm pickup
                                      </MagneticButton>
                                      <MagneticButton disabled={custodyBlocked} onClick={() => triggerAct({ type: 'release' })} variant="secondary" className="!min-h-[44px]">
                                        Release claim
                                      </MagneticButton>
                                      {cloudMode && (route?.reservationExpired || (route?.claimExpiresAt && Date.parse(route.claimExpiresAt) <= nowMs)) && onExpireReservation && (
                                        <MagneticButton disabled={custodyBlocked} onClick={onExpireReservation} variant="secondary" className="!min-h-[44px]">
                                          Release expired hold
                                        </MagneticButton>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {bundle?.status === 'reserved' && cloudMode && !route?.assignedToMe && (
                                  <div className="space-y-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)]">
                                    <p>
                                      Another volunteer holds this assignment.
                                      {route?.claimExpiresAt && (
                                        <span className="ml-1.5 font-mono text-[12px] text-[var(--ink-secondary)] tabular-nums">
                                          {route.reservationExpired || Date.parse(route.claimExpiresAt) <= nowMs
                                            ? `· ${ttlMinutes}m pickup hold expired`
                                            : `· ${Math.min(ttlMinutes, Math.max(1, Math.ceil((Date.parse(route.claimExpiresAt) - nowMs) / 60_000)))}m hold left`}
                                        </span>
                                      )}
                                    </p>
                                    {(route?.reservationExpired || (route?.claimExpiresAt && Date.parse(route.claimExpiresAt) <= nowMs)) && onExpireReservation && (
                                      <MagneticButton disabled={custodyBlocked} onClick={onExpireReservation} variant="secondary" className="!min-h-[44px]">
                                        Release expired reservation
                                      </MagneticButton>
                                    )}
                                  </div>
                                )}

                                {bundle?.status === 'in transit' && (
                                  <div className="space-y-3">
                                    <p className="type-body max-w-[48ch] text-[var(--ink-secondary)]">
                                      {cloudMode && !route?.assignedToMe
                                        ? 'Another volunteer is carrying this bundle.'
                                        : `Carrying ${bundle.quantity} ${itemShortName(bundle.item)}.`}
                                      <span className="mt-0.5 block font-mono text-[11.5px] text-[var(--ink-tertiary)]">
                                        In volunteer custody · Exempt from {ttlMinutes}m reservation expiry timer
                                      </span>
                                    </p>
                                    {(route?.lateInTransit || route?.escalatedToHuman) && (
                                      <div role="status" className="space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[13.5px] text-[var(--ink-primary)]">
                                        <p className="font-semibold">
                                          {route.escalatedToHuman
                                            ? 'Escalated to coordinator for human follow-up'
                                            : `Trip exceeded ${ttlMinutes}m window — stock stays in volunteer custody`}
                                        </p>
                                        {!route.escalatedToHuman && onEscalateLateTransit && (
                                          <MagneticButton disabled={custodyBlocked} onClick={onEscalateLateTransit} variant="secondary" className="!min-h-[44px]">
                                            Escalate late trip
                                          </MagneticButton>
                                        )}
                                      </div>
                                    )}
                                    {route?.assignedToMe && surplus > 0 && !isSplitDelivery && snapshot && orphanSurplus === 0 && (
                                      <SplitControls
                                        key={`${route.bundleId}-${route.shelterId}`}
                                        version={snapshot.version}
                                        blocked={custodyBlocked}
                                        itemLabel={itemShortName(bundle?.item)}
                                        surplus={surplus}
                                        fullCancellation={surplus === bundle.quantity}
                                        shelterLabel={shelterName}
                                        relayStatus={route.relayStatus ?? null}
                                        detourOffer={route.detourOffer ?? null}
                                        shelterName={id => snapshot.shelters.find(item => item.id === id)?.name ?? id}
                                        onPreview={() => onPreviewSplit(route.bundleId, route.shelterId)}
                                        onAccept={onAcceptSplit}
                                        onRequestRelay={onRequestRelay}
                                        onRequestDetourConfirm={onRequestDetourConfirm}
                                      />
                                    )}
                                    {route?.assignedToMe && orphanSurplus > 0 && !isSplitDelivery && (
                                      <OrphanSurplusControls
                                        surplus={orphanSurplus}
                                        itemLabel={itemShortName(bundle?.item)}
                                        fullCancellation={orphanSurplus === bundle.quantity}
                                        canRouteToBuffer={false}
                                        blocked={custodyBlocked}
                                      />
                                    )}
                                    {canOpen('Shelter') && surplus === 0 && (
                                      <MagneticButton onClick={() => setRole('Shelter')} variant="primary" className="!min-h-[44px]">
                                        Next: Confirm receipt at shelter →
                                      </MagneticButton>
                                    )}
                                    {(!cloudMode || route?.assignedToMe) && onReportFailedHandoff && (
                                      <FailedHandoffForm
                                        blocked={custodyBlocked}
                                        draftKey={`raahat-draft-handoff:${userId}:${route?.deliveryBundleId ?? bundleId}`}
                                        onReport={onReportFailedHandoff}
                                      />
                                    )}
                                  </div>
                                )}

                                {bundle?.status === 'return-pending' && (
                                  <div className="space-y-3">
                                    {route?.discrepancy ? (
                                      <DiscrepancyResolutionPanel
                                        bundleId={route.deliveryBundleId ?? bundleId}
                                        itemLabel={itemShortName(bundle.item)}
                                        discrepancy={route.discrepancy}
                                        isDriver={Boolean(route.assignedToMe)}
                                        blocked={custodyBlocked}
                                        onAcknowledgeRemaining={onAcknowledgePartialRemaining}
                                        onResolveDiscrepancy={onResolveDiscrepancy}
                                      />
                                    ) : (
                                      <div role="status" className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)]">
                                        <strong>Custody preserved · Return pending ({bundle.quantity} {itemShortName(bundle.item)})</strong>
                                        {route?.returnReason && <span> · {route.returnReason}</span>}
                                        <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
                                          Stock stays in volunteer custody until the coordinator verifies its physical return and condition at the collection point.
                                        </p>
                                      </div>
                                    )}
                                    {canOpen('Collection point') && (
                                      <MagneticButton onClick={() => setRole('Collection point')} variant="primary" className="!min-h-[44px]">
                                        Next: Verify return at collection point →
                                      </MagneticButton>
                                    )}
                                  </div>
                                )}

                                {bundle?.status === 'damaged' && (
                                  <div className="space-y-3">
                                    <p role="status" className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--error-ink)]">
                                      Returned stock was marked damaged and written off from available inventory.
                                    </p>
                                    {!cloudMode && (
                                      <MagneticButton onClick={handleReset} variant="secondary" className="!min-h-[44px]">
                                        <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                                        <span>Start another run</span>
                                      </MagneticButton>
                                    )}
                                  </div>
                                )}

                                {bundle?.status === 'delivered' && (
                                  <div className="space-y-3">
                                    <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--tint-mint)] px-3.5 py-2.5 text-[15px] font-semibold text-[var(--ink-primary)]">
                                      Shelter receipt confirmed. All {bundle.quantity} {itemShortName(bundle.item)} delivered.
                                    </p>
                                    {!cloudMode && (
                                      <MagneticButton onClick={handleReset} variant="secondary" className="!min-h-[44px]">
                                        <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                                        <span>Start another run</span>
                                      </MagneticButton>
                                    )}
                                  </div>
                                )}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>

                        {error && (
                          <p role="alert" className="mt-4 rounded-[8px] bg-[var(--error-bg)] px-3.5 py-2.5 text-[14px] font-medium text-[var(--error-ink)]">
                            {error}
                          </p>
                        )}
                        {retrying && (
                          <MagneticButton onClick={onRetry} disabled={busy} variant="secondary" className="mt-3 !min-h-[44px]">
                            Retry last action
                          </MagneticButton>
                        )}
                      </div>

                      <aside className="order-3 lg:order-none rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 text-left">
                        <div className="flex items-center justify-between">
                          <span className="text-[14px] font-semibold text-[var(--ink-primary)]">Run timeline</span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-[var(--surface-container-high)] px-2.5 py-0.5 font-mono text-[12px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                              {events.length}
                            </span>
                            {!cloudMode && events.length > 0 && (
                              <button
                                type="button"
                                onClick={handleReset}
                                title="Reset demo run"
                                aria-label="Reset demo run"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 space-y-2" role="log" aria-label="Delivery activity">
                          {events.length === 0 ? (
                            <p className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-container-lowest)] p-3.5 text-[14px] leading-[1.5] text-[var(--ink-secondary)]">
                              No events yet. Start at <strong className="text-[var(--ink-primary)]">01 Collection point</strong> to register stock.
                            </p>
                          ) : (
                            <ol className="m-0 list-none space-y-2 p-0">
                              {events.map((event, idx) => (
                                <motion.li
                                  key={`${event.label}-${idx}`}
                                  initial={reduced ? false : { opacity: 0, x: -6 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  transition={SNAP_SPRING}
                                  className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-2.5"
                                >
                                  <div className="text-[14px] font-medium text-[var(--ink-primary)]">{event.label}</div>
                                  <div className="mt-1 flex items-center justify-between gap-2">
                                    <span className="rounded-[4px] bg-[var(--surface-container)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-secondary)]">
                                      {event.actor}
                                    </span>
                                    <time dateTime={event.at} className="font-mono text-[12px] tabular-nums text-[var(--ink-tertiary)]">
                                      {timeFormat.format(new Date(event.at))}
                                    </time>
                                  </div>
                                </motion.li>
                              ))}
                            </ol>
                          )}
                        </div>
                      </aside>
                    </div>

                    <div className="order-8 lg:order-7">
                      <ReconciliationPanel
                        summary={snapshot?.reconciliation ?? {
                          groups: bundle ? [{
                            rootId: 'BR-001',
                            pointName: 'Community collection point',
                            item: bundle.item,
                            states: {
                              available: totals.available,
                              reserved: totals.reserved,
                              inTransit: totals.inTransit,
                              returnPending: totals.returnPending ?? 0,
                              delivered: totals.received,
                            },
                            leaves: [{
                              bundleId: 'BR-001',
                              quantity: bundle.quantity,
                              status: bundle.status,
                              holder: bundle.status === 'reserved' || bundle.status === 'in transit' || bundle.status === 'return-pending'
                                ? 'Arya (volunteer)'
                                : bundle.status === 'delivered'
                                  ? 'Community night shelter'
                                  : 'Community collection point',
                              location: bundle.status === 'available' || bundle.status === 'return-pending'
                                ? 'Community collection point'
                                : 'Community night shelter',
                              assignedToMe: true,
                            }],
                            lastEvent: events.at(-1) ?? null,
                            nextAction: stageLabel,
                          }] : [],
                          shelterNeeds: request ? [{
                            shelterId: 'A',
                            shelterName: 'Community night shelter',
                            distanceKm: 1.4,
                            item: request.item,
                            requested: demand.requested,
                            incoming: demand.incoming,
                            received: demand.received,
                            needed: demand.needed,
                            urgency: request.urgency ?? 'NORMAL',
                          }] : [],
                        }}
                        damagedTotal={damagedTotal}
                        missingTotal={snapshot?.missingTotal ?? 0}
                        disputedTotal={snapshot?.disputedTotal ?? 0}
                        cloudMode={cloudMode}
                      />
                    </div>
                    {cloudMode && snapshot && (
                      <div className="order-9 lg:order-8">
                        <ExceptionQueuePanel
                          exceptions={snapshot.exceptions ?? []}
                          handoffSummary={snapshot.handoffSummary}
                          blocked={custodyBlocked}
                          onActException={onActException}
                        />
                      </div>
                    )}
                    {cloudMode && snapshot && (
                      <div className="order-10 lg:order-9">
                        <ShiftOperationsPanel
                          snapshot={snapshot}
                          blocked={custodyBlocked}
                          onSwitchShift={onSwitchShift}
                          onPageEvents={onPageEvents}
                          onCloseShift={onCloseShift}
                          onOpenNextShift={onOpenNextShift}
                          onExportShift={onExportShift}
                          onSetPilotMode={onSetPilotMode}
                          onInviteMember={onInviteMember}
                          onRevokeMember={onRevokeMember}
                          onAcceptShiftHandover={onAcceptShiftHandover}
                          onEscalateShiftHandover={onEscalateShiftHandover}
                          onRecordPhoneReport={onRecordPhoneReport}
                        />
                      </div>
                    )}
                    {cloudMode && snapshot && (
                      <div className="order-11 lg:order-10">
                        <FieldToolsPanel
                          snapshot={snapshot}
                          route={route}
                          blocked={custodyBlocked}
                          onPreviewCombinedPlan={onPreviewCombinedPlan}
                          onAcceptCombinedPlan={onAcceptCombinedPlan}
                          onInspectHandoffCode={onInspectHandoffCode}
                          onReceiveWithCode={onReceiveWithCode}
                          onDockLease={onDockLease}
                          onPledgeDonation={onPledgeDonation}
                          onAcceptPledgeIntake={onAcceptPledgeIntake}
                          onExpirePledge={onExpirePledge}
                          onGetPledgeStatus={onGetPledgeStatus}
                        />
                      </div>
                    )}
                  </motion.div>
                )}

                {activeTab === 'Field Ledger' && (() => {
                  const ledgerPayload = JSON.stringify(
                    { version: snapshot?.version ?? events.length + 1, bundle, request, totals, events },
                    null,
                    2,
                  )
                  const exportJson = () => {
                    const blob = new Blob([ledgerPayload], { type: 'application/json' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = `raahat-run-${route?.deliveryBundleId ?? bundleId}.json`
                    a.click()
                    URL.revokeObjectURL(url)
                    onNotify?.(`Exported ${a.download}`, 'success')
                  }
                  return (
                    <motion.div
                      key="ledger"
                      initial={reduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? undefined : { opacity: 0, y: -4 }}
                      transition={SNAP_SPRING}
                      className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-5 text-left font-mono text-[13px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3 text-[var(--ink-secondary)]">
                        <div>
                          <span>LEDGER STREAM · {cloudMode ? 'DYNAMODB + APPSYNC' : 'LOCAL REDUCER'}</span>
                          <span className="ml-3 tabular-nums text-[var(--ink-tertiary)]">
                            v{snapshot?.version ?? events.length + 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CopyBadge value={ledgerPayload} label="Copy JSON" />
                          <button
                            type="button"
                            onClick={exportJson}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1 font-mono text-[12px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5 text-[var(--primary)]" strokeWidth={1.75} />
                            <span>Export JSON</span>
                          </button>
                        </div>
                      </div>
                      <pre className="mt-3 max-h-[320px] overflow-auto text-[13px] leading-6 text-[var(--ink-primary)]">
                        {ledgerPayload}
                      </pre>
                    </motion.div>
                  )
                })()}

                {activeTab === 'Custody Rules' && (
                  <motion.div
                    key="rules"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -4 }}
                    transition={SNAP_SPRING}
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-left"
                  >
                    {INVARIANTS.map((rule, idx) => (
                      <div
                        key={rule.title}
                        className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-5"
                      >
                        <div className="font-mono text-[12px] font-bold text-[var(--primary)]">0{idx + 1}</div>
                        <h3 className="type-h3 mt-1.5 text-[var(--ink-primary)]">{rule.title}</h3>
                        <p className="type-body mt-1.5 text-[var(--ink-secondary)]">{rule.desc}</p>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
