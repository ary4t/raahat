import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  LayoutDashboard,
  PackageCheck,
  PackagePlus,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react'
import { cloud } from '../../cloud.ts'
import { useAuth } from '../../lib/auth.tsx'
import {
  createAwsPlatformService,
  type LiveContributionDTO,
  type LiveInventoryBatchDTO,
  type OpsReliabilitySummaryDTO,
  type OrganisationMembershipDTO,
} from '../../services/aws-platform.ts'
import type { CoordinatorAllocationPlan, MidRouteReplanPreview } from '@raahat/workflow'
import { HUB_VOLUNTEERS } from '../../lib/coordinator-store.ts'
import { remainingOpenForRequirement, usePlatform, type DeliveryMode, type PlatformDeliveryStatus } from '../../lib/platform-store.tsx'
import { NEARBY_COLLECTION_CENTRES, NEED_CATEGORIES, type NeedCategory, type NeedUrgency } from '../../lib/public-data.ts'
import { ROUTES } from '../../lib/router.tsx'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../ui/Card.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'
import { DashboardShell, type DashboardNavItem } from './DashboardShell.tsx'
import { VerifiedHandoverScanner } from './VerifiedHandoverScanner.tsx'

type CoordinatorTab =
  | 'overview'
  | 'incoming'
  | 'inventory'
  | 'requests'
  | 'deliveries'
  | 'volunteers'
  | 'issues'
  | 'verifications'
  | 'settings'

const DELIVERY_STATUS_META: Record<PlatformDeliveryStatus, { label: string; tone: 'pending' | 'active' | 'verified' | 'urgent' | 'neutral' }> = {
  pending_assignment: { label: 'Pending assignment', tone: 'pending' },
  accepted: { label: 'Volunteer assigned', tone: 'active' },
  picked_up: { label: 'In transit', tone: 'active' },
  delivered: { label: 'Completed', tone: 'verified' },
  return_pending: { label: 'Return pending at hub', tone: 'urgent' },
  returned: { label: 'Returned to hub', tone: 'neutral' },
  issue_reported: { label: 'Issue reported', tone: 'urgent' },
}

const URGENCY_SCORE: Record<NeedUrgency, number> = { critical: 0, urgent: 1, normal: 2 }

export function CoordinatorDashboard() {
  const { onboardingProfile, user } = useAuth()
  const {
    state,
    dataMode,
    publicRequirements,
    listIncomingLiveContributions,
    recordLiveContributionIntake,
    listLiveOrgBatches,
    deliverLiveBatch,
    assignLiveHubStock,
    resolveLiveBatchDispute,
    rerouteLiveBatch,
    explainLiveSupplyMatching,
    commitLiveExplainableAllocation,
    previewLiveMidRouteReplan,
    commitLiveMidRouteReplan,
    getLiveOpsReliabilitySummary,
    acceptNgoDropOff,
    registerHubStock,
    allocateHubStockToShelter,
    confirmDeliveryPickup,
    confirmShelterDeliveryReceipt,
    verifyHubReturn,
    rerouteDeliveryToShelter,
    resolvePlatformIssue,
    problemsRequiringAttention,
    shiftCarryForwardSummary,
    recordUnverifiedPhoneReport,
    confirmPhoneReport,
    dismissPhoneReport,
    publishShiftHandover,
    acceptShiftHandover,
  } = usePlatform()

  const hubProfile = NEARBY_COLLECTION_CENTRES[0]
  const orgName = onboardingProfile?.organisationName || hubProfile.name
  const greetingName = onboardingProfile?.fullName || user?.email || 'Coordinator'

  const [activeTab, setActiveTab] = useState<CoordinatorTab>('overview')
  const [actionError, setActionError] = useState('')

  // Drop-off inspection
  const [inspectingId, setInspectingId] = useState<string | null>(null)
  const [acceptedQty, setAcceptedQty] = useState(0)
  const [rejectedQty, setRejectedQty] = useState(0)
  const [inspectNote, setInspectNote] = useState('')
  const [inspectOtp, setInspectOtp] = useState('')
  const [damagedQty, setDamagedQty] = useState(0)
  const [refLookupQuery, setRefLookupQuery] = useState('')
  const [historyOpenCategory, setHistoryOpenCategory] = useState<string | null>(null)
  const [incomingCoordinatorInput, setIncomingCoordinatorInput] = useState('')
  const [phoneTargetInput, setPhoneTargetInput] = useState('')
  const [phoneSummaryInput, setPhoneSummaryInput] = useState('')

  // Register new stock
  const [registerOpen, setRegisterOpen] = useState(false)
  const [regCategory, setRegCategory] = useState<NeedCategory>('Blankets')
  const [regQty, setRegQty] = useState(10)

  // Allocation
  const [allocNeedId, setAllocNeedId] = useState<string | null>(null)
  const [allocQty, setAllocQty] = useState(1)
  const [allocMode, setAllocMode] = useState<DeliveryMode>('volunteer_assist')

  // Return / reroute state
  const [returningId, setReturningId] = useState<string | null>(null)
  const [returnUsable, setReturnUsable] = useState(0)
  const [returnDamaged, setReturnDamaged] = useState(0)
  const [reroutingId, setReroutingId] = useState<string | null>(null)
  const [rerouteTargetNeedId, setRerouteTargetNeedId] = useState<string>('')

  // M18 Organisation verification reviewer queue
  const awsService = useMemo(() => createAwsPlatformService(() => cloud), [])
  const isAuthorisedReviewer = Boolean(user?.groups.includes('Coordinator'))
  const [applications, setApplications] = useState<OrganisationMembershipDTO[]>([])
  const [appsLoading, setAppsLoading] = useState(false)
  const [appsMessage, setAppsMessage] = useState('')
  const [reviewNoteBySub, setReviewNoteBySub] = useState<Record<string, string>>({})
  const [liveIncomingDrops, setLiveIncomingDrops] = useState<LiveContributionDTO[]>([])
  const [liveBatches, setLiveBatches] = useState<LiveInventoryBatchDTO[]>([])
  const [liveIntakeId, setLiveIntakeId] = useState<string | null>(null)
  const [liveAcceptedQty, setLiveAcceptedQty] = useState(0)
  const [liveShortfallReason, setLiveShortfallReason] = useState('')
  const [partialBatchId, setPartialBatchId] = useState<string | null>(null)
  const [partialDeliveredQty, setPartialDeliveredQty] = useState(0)
  const [partialDisputeQty, setPartialDisputeQty] = useState(0)
  const [partialDisputeNote, setPartialDisputeNote] = useState('')
  const [rerouteLiveBatchId, setRerouteLiveBatchId] = useState<string | null>(null)
  const [rerouteLiveTargetId, setRerouteLiveTargetId] = useState('')
  const [assignReqId, setAssignReqId] = useState('')
  const [assignQty, setAssignQty] = useState(5)
  const [matchCategory, setMatchCategory] = useState<NeedCategory>('Blankets')
  const [matchAvailableUnits, setMatchAvailableUnits] = useState(50)
  const [matchCondition, setMatchCondition] = useState<'new_sealed' | 'gently_used_clean'>('gently_used_clean')
  const [matchPlan, setMatchPlan] = useState<CoordinatorAllocationPlan | null>(null)
  const [matchFeedback, setMatchFeedback] = useState('')
  const [replanPreview, setReplanPreview] = useState<MidRouteReplanPreview | null>(null)
  const [opsSummary, setOpsSummary] = useState<OpsReliabilitySummaryDTO | null>(null)

  const refreshOpsSummary = useCallback(async () => {
    if (dataMode !== 'live' || !cloud) return
    const res = await getLiveOpsReliabilitySummary(hubProfile.id)
    if (res.ok) setOpsSummary(res.data)
  }, [dataMode, getLiveOpsReliabilitySummary, hubProfile.id])

  useEffect(() => {
    if (dataMode === 'live' && activeTab === 'overview') {
      void refreshOpsSummary()
    }
  }, [dataMode, activeTab, refreshOpsSummary])

  const refreshLiveHubOps = useCallback(async () => {
    if (dataMode !== 'live' || !cloud) return
    const [dropsRes, batchesRes] = await Promise.all([
      listIncomingLiveContributions(hubProfile.id),
      listLiveOrgBatches(hubProfile.id),
    ])
    if (dropsRes.ok) setLiveIncomingDrops(dropsRes.data)
    if (batchesRes.ok) setLiveBatches(batchesRes.data)
  }, [dataMode, hubProfile.id, listIncomingLiveContributions, listLiveOrgBatches])

  useEffect(() => {
    if (dataMode === 'live' && (activeTab === 'incoming' || activeTab === 'inventory' || activeTab === 'deliveries')) {
      void refreshLiveHubOps()
    }
  }, [dataMode, activeTab, refreshLiveHubOps])

  const submitLiveIntake = async (event: FormEvent, drop: LiveContributionDTO) => {
    event.preventDefault()
    setActionError('')
    const res = await recordLiveContributionIntake({
      contributionId: drop.id,
      expectedVersion: drop.version,
      acceptedQuantity: liveAcceptedQty,
      shortfallReason: liveAcceptedQty < drop.promisedQuantity ? liveShortfallReason : undefined,
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setLiveIntakeId(null)
    await refreshLiveHubOps()
  }

  const handleDeliverLiveBatch = async (
    batch: LiveInventoryBatchDTO,
    action: 'start_transit' | 'confirm_delivery',
  ) => {
    setActionError('')
    const res = await deliverLiveBatch({
      batchId: batch.id,
      expectedVersion: batch.version,
      action,
      ...(action === 'confirm_delivery' ? { deliveredQuantity: batch.quantity } : {}),
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    await refreshLiveHubOps()
  }

  const handleSubmitPartialLiveDelivery = async (event: FormEvent, batch: LiveInventoryBatchDTO) => {
    event.preventDefault()
    setActionError('')
    const res = await deliverLiveBatch({
      batchId: batch.id,
      expectedVersion: batch.version,
      action: 'confirm_delivery',
      deliveredQuantity: partialDeliveredQty,
      disputedQuantity: partialDisputeQty,
      ...(partialDisputeNote.trim() ? { note: partialDisputeNote.trim() } : {}),
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setPartialBatchId(null)
    await refreshLiveHubOps()
  }

  const handleResolveLiveDispute = async (
    batch: LiveInventoryBatchDTO,
    resolution: 'accept_usable' | 'release_coverage',
  ) => {
    setActionError('')
    const res = await resolveLiveBatchDispute({
      batchId: batch.id,
      expectedVersion: batch.version,
      resolution,
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    await refreshLiveHubOps()
  }

  const handleRerouteLiveBatch = async (event: FormEvent, batch: LiveInventoryBatchDTO) => {
    event.preventDefault()
    setActionError('')
    const target = publicRequirements.find(r => r.id === rerouteLiveTargetId)
    if (!target) {
      setActionError('Select an active target requirement to reroute this batch.')
      return
    }
    const res = await rerouteLiveBatch({
      batchId: batch.id,
      expectedBatchVersion: batch.version,
      targetRequirementId: target.id,
      expectedTargetVersion: target.version,
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setRerouteLiveBatchId(null)
    await refreshLiveHubOps()
  }

  const handleAssignLiveGeneralStock = async (event: FormEvent) => {
    event.preventDefault()
    setActionError('')
    const targetId = assignReqId || publicRequirements[0]?.id
    const target = publicRequirements.find(r => r.id === targetId)
    if (!target) {
      setActionError('No active live requirement selected.')
      return
    }
    const res = await assignLiveHubStock({
      orgId: hubProfile.id,
      requirementId: target.id,
      expectedReqVersion: target.version,
      quantity: assignQty,
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    await refreshLiveHubOps()
    setActiveTab('incoming')
  }

  const handleComputeMatchPlan = async (event: FormEvent) => {
    event.preventDefault()
    setActionError('')
    setMatchFeedback('')
    const res = await explainLiveSupplyMatching({
      orgId: hubProfile.id,
      category: matchCategory,
      availableUnits: matchAvailableUnits,
      condition: matchCondition,
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setMatchPlan(res.data)
  }

  const handleApproveMatchPlan = async () => {
    if (!matchPlan || matchPlan.recommendations.length === 0) return
    setActionError('')
    const res = await commitLiveExplainableAllocation({
      orgId: hubProfile.id,
      allocations: matchPlan.recommendations.map(rec => ({
        requirementId: rec.requirementId,
        expectedVersion: rec.expectedVersion,
        quantity: rec.recommendedQuantity,
      })),
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setMatchFeedback(res.message ?? 'Allocation committed.')
    setMatchPlan(null)
    await refreshLiveHubOps()
  }

  const handlePreviewReplan = async (batchId: string) => {
    setActionError('')
    const res = await previewLiveMidRouteReplan({ batchId })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setReplanPreview(res.data)
  }

  const handleCommitReplan = async () => {
    if (!replanPreview || replanPreview.reroutedLegs.length === 0) return
    setActionError('')
    const res = await commitLiveMidRouteReplan({
      batchId: replanPreview.batchId,
      expectedBatchVersion: replanPreview.batchVersion,
      sourceRequirementId: replanPreview.sourceRequirementId,
      expectedSourceVersion: replanPreview.sourceExpectedVersion,
      allocations: replanPreview.reroutedLegs.map(leg => ({
        requirementId: leg.requirementId,
        expectedVersion: leg.expectedVersion,
        quantity: leg.quantity,
      })),
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setReplanPreview(null)
    await refreshLiveHubOps()
  }

  const loadVerificationQueue = useCallback(async () => {
    if (!cloud || !isAuthorisedReviewer) return
    setAppsLoading(true)
    setAppsMessage('')
    const res = await awsService.listOrganisationApplications()
    setAppsLoading(false)
    if (res.ok) {
      setApplications(res.data)
    } else {
      setAppsMessage(res.message)
    }
  }, [awsService, isAuthorisedReviewer])

  useEffect(() => {
    if (activeTab === 'verifications') {
      void loadVerificationQueue()
    }
  }, [activeTab, loadVerificationQueue])

  const submitOrgReviewDecision = async (
    app: OrganisationMembershipDTO,
    decision: 'approved' | 'correction_requested' | 'suspended' | 'rejected',
  ) => {
    const note = reviewNoteBySub[app.applicantSub]?.trim() || undefined
    setAppsMessage('')
    const res = await awsService.reviewOrganisationApplication({
      applicantSub: app.applicantSub,
      decision,
      expectedVersion: app.version,
      reviewerNote: note,
    })
    if (!res.ok) {
      setAppsMessage(res.message)
      return
    }
    setApplications(prev => prev.map(item => (item.applicantSub === app.applicantSub ? res.data : item)))
  }

  const ngoCommitments = state.commitments.filter(c => c.method === 'ngo')
  const pendingDropOffs = ngoCommitments.filter(c => c.status === 'promised')
  const totalAvailable = state.inventory.reduce((sum, i) => sum + i.available, 0)
  const totalReserved = state.inventory.reduce((sum, i) => sum + i.reserved, 0)
  const uninspectedUnits = pendingDropOffs.reduce((sum, d) => sum + d.quantity, 0)
  const openIssues = state.issues.filter(i => i.status === 'open')
  const activeDeliveries = state.deliveries.filter(
    d => d.status === 'pending_assignment' || d.status === 'accepted' || d.status === 'picked_up' || d.status === 'return_pending',
  )
  const returnPendingDeliveries = state.deliveries.filter(d => d.status === 'return_pending')
  const unresolvedCount = problemsRequiringAttention.length

  const refQueryNormalized = refLookupQuery.trim().toLowerCase()
  const filteredNgoCommitments = refQueryNormalized
    ? ngoCommitments.filter(
        c =>
          c.referenceNumber.toLowerCase().includes(refQueryNormalized) ||
          c.donorName.toLowerCase().includes(refQueryNormalized) ||
          c.itemTitle.toLowerCase().includes(refQueryNormalized),
      )
    : ngoCommitments
  const filteredLiveIncomingDrops = refQueryNormalized
    ? liveIncomingDrops.filter(
        c =>
          c.referenceNumber.toLowerCase().includes(refQueryNormalized) ||
          c.donorName.toLowerCase().includes(refQueryNormalized) ||
          c.itemTitle.toLowerCase().includes(refQueryNormalized),
      )
    : liveIncomingDrops

  const matches = useMemo(() => {
    const byCat = new Map(state.inventory.map(e => [e.category, e]))
    return publicRequirements
      .flatMap(req => {
        const inv = byCat.get(req.category)
        const hubAvailable = inv?.available ?? 0
        const shelterNeeded = remainingOpenForRequirement(req)
        if (hubAvailable <= 0 || shelterNeeded <= 0) return []
        const distanceKm = req.distanceKm ?? 5
        const recommendedQuantity = Math.min(hubAvailable, shelterNeeded)
        return [{
          needId: req.id,
          shelterId: req.shelterId,
          shelterName: req.shelterName,
          shelterArea: req.area,
          distanceKm,
          category: req.category,
          itemTitle: req.itemTitle,
          urgency: req.urgency,
          shelterNeeded,
          hubAvailable,
          recommendedQuantity,
          sentence: `You have ${hubAvailable} ${req.category.toLowerCase()} available. ${req.shelterName} needs ${shelterNeeded} ${req.category.toLowerCase()} and is ${distanceKm.toFixed(1)} km away.`,
        }]
      })
      .sort((a, b) => URGENCY_SCORE[a.urgency] - URGENCY_SCORE[b.urgency] || a.distanceKm - b.distanceKm)
  }, [state.inventory, publicRequirements])

  const allocatingMatch = matches.find(m => m.needId === allocNeedId) ?? null

  const navItems: ReadonlyArray<DashboardNavItem<CoordinatorTab>> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'incoming', label: 'Expected Donations', icon: ClipboardCheck, badge: pendingDropOffs.length },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'requests', label: 'Shelter Requests', icon: Building2, badge: matches.length },
    { id: 'deliveries', label: 'Deliveries', icon: Truck, badge: activeDeliveries.length },
    { id: 'volunteers', label: 'Volunteers', icon: Users },
    { id: 'issues', label: 'Problems', icon: ShieldAlert, badge: unresolvedCount || undefined },
    { id: 'verifications', label: 'Org Approvals', icon: ShieldCheck, badge: applications.filter(a => a.status === 'pending').length || undefined },
    { id: 'settings', label: 'Organisation Settings', icon: Settings },
  ]

  const submitInspectDropOff = (event: FormEvent) => {
    event.preventDefault()
    if (!inspectingId) return
    setActionError('')
    const currentDrop = ngoCommitments.find(c => c.id === inspectingId)
    if (currentDrop && acceptedQty + rejectedQty + damagedQty > currentDrop.quantity) {
      setActionError(`Accepted + rejected + damaged cannot exceed ${currentDrop.quantity} expected units.`)
      return
    }
    const res = acceptNgoDropOff(inspectingId, acceptedQty, rejectedQty + damagedQty, inspectNote, inspectOtp)
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setInspectingId(null)
  }

  const submitRegisterStock = (event: FormEvent) => {
    event.preventDefault()
    if (regQty < 1) return
    registerHubStock(regCategory, regQty)
    setRegisterOpen(false)
    setRegQty(10)
  }

  const submitAllocation = (event: FormEvent) => {
    event.preventDefault()
    if (!allocatingMatch) return
    setActionError('')
    const res = allocateHubStockToShelter({
      needId: allocatingMatch.needId,
      ngoId: hubProfile.id,
      quantity: allocQty,
      mode: allocMode,
    })
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setAllocNeedId(null)
    setActiveTab('deliveries')
  }

  const submitReturnVerification = (event: FormEvent) => {
    event.preventDefault()
    if (!returningId) return
    setActionError('')
    const res = verifyHubReturn(returningId, returnUsable, returnDamaged)
    if (!res.ok) setActionError(res.message)
    setReturningId(null)
  }

  const submitReroute = (event: FormEvent) => {
    event.preventDefault()
    if (!reroutingId || !rerouteTargetNeedId) return
    setActionError('')
    const res = rerouteDeliveryToShelter(reroutingId, rerouteTargetNeedId)
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setReroutingId(null)
  }

  return (
    <DashboardShell
      workspaceLabel="Coordinator & NGO Dashboard"
      organisationName={orgName}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      greetingTitle={`Today at ${orgName}`}
      greetingSubtitle={`Signed in as ${greetingName}. Practice hub totals are saved on this device (separate from AWS Live Dispatch checked stock).`}
      headerActions={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveTab('incoming')}
            leftIcon={<ClipboardCheck className="h-4 w-4" />}
          >
            Receive donations
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setActiveTab('requests')}
            rightIcon={<ArrowRight className="h-4 w-4" />}
          >
            Arrange delivery
          </Button>
        </>
      }
    >
      {actionError && (
        <p role="alert" className="mb-4 rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[13.5px] font-medium text-[var(--error-ink)]">
          {actionError}
        </p>
      )}

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card variant="tinted" tint="amber">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Today&apos;s appointments</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums">{pendingDropOffs.length}</p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">{uninspectedUnits} uninspected items awaiting intake</p>
            </Card>
            <Card variant="tinted" tint="mint">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Unallocated stock</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums text-[var(--accent-mint)]">
                {totalAvailable}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Available across categories</p>
            </Card>
            <Card variant="tinted" tint="sky">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Active deliveries</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums text-[var(--primary)]">
                {activeDeliveries.length}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">{totalReserved} units awaiting pickup</p>
            </Card>
            <Card variant="tinted" tint="peach">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Unresolved issues</p>
              <p className="mt-1 font-display text-[28px] font-bold tabular-nums text-[var(--error-ink)]">{unresolvedCount}</p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Reports, disputes &amp; pending returns</p>
            </Card>
          </div>

          {/* Shift Handover Summary & Explicit Acceptance */}
          <Card variant="outlined">
            <CardHeader>
              <div>
                <p className="type-eyebrow text-[var(--ink-tertiary)]">Shift handover &amp; continuity</p>
                <h2 className="type-h3 text-[var(--ink-primary)]">Finish shift or accept incoming responsibility</h2>
              </div>
              {state.shiftHandover ? (
                <StatusBadge tone={state.shiftHandover.status === 'accepted' ? 'verified' : 'pending'}>
                  {state.shiftHandover.status === 'accepted' ? 'Accepted by incoming coordinator' : 'Pending explicit acceptance'}
                </StatusBadge>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => publishShiftHandover(greetingName)}>
                  Prepare shift handover
                </Button>
              )}
            </CardHeader>
            <CardBody className="space-y-3 text-[13.5px] text-[var(--ink-secondary)]">
              <p>
                Remaining available stock: <strong className="text-[var(--ink-primary)]">{totalAvailable} units</strong> ·
                Problems requiring attention: <strong className="text-[var(--ink-primary)]">{shiftCarryForwardSummary.openProblemsCount}</strong> ·
                Active trips: <strong className="text-[var(--ink-primary)]">{shiftCarryForwardSummary.activeInTransitCount}</strong> ·
                Pending returns: <strong className="text-[var(--ink-primary)]">{shiftCarryForwardSummary.returnPendingCount}</strong>
              </p>
              {state.shiftHandover && (
                <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3 space-y-2">
                  <p className="text-[13px]">
                    Prepared by <strong>{state.shiftHandover.fromCoordinator}</strong> at {state.shiftHandover.createdAt} ·{' '}
                    Carried trips: {state.shiftHandover.activeDeliveryRefs.join(', ') || 'None'}
                  </p>
                  {state.shiftHandover.status === 'accepted' ? (
                    <p className="text-[12.5px] font-semibold text-[var(--accent-mint)]">
                      Explicitly accepted by {state.shiftHandover.acceptedBy} at {state.shiftHandover.acceptedAt}.
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={incomingCoordinatorInput}
                        onChange={e => setIncomingCoordinatorInput(e.target.value)}
                        placeholder="Incoming coordinator name"
                        className="min-h-[36px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13px]"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          const res = acceptShiftHandover(incomingCoordinatorInput.trim() || 'Incoming coordinator')
                          if (!res.ok) setActionError(res.message)
                        }}
                      >
                        Accept shift handover
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => publishShiftHandover(greetingName)}>
                        Refresh summary
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          {dataMode === 'live' && (
            <Card>
              <CardHeader>
                <div>
                  <p className="type-eyebrow text-[var(--primary)]">Operational Monitoring Summary (Restricted)</p>
                  <h2 className="type-h3 text-[var(--ink-primary)]">Overdue appointments &amp; sync health</h2>
                  <p className="text-[13px] text-[var(--ink-secondary)]">
                    Redacted operational counts for {hubProfile.name} — no donor contacts or handover credentials exposed.
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => void refreshOpsSummary()}>
                  Refresh health
                </Button>
              </CardHeader>
              <CardBody>
                {opsSummary ? (
                  <div className="grid gap-3 sm:grid-cols-4 text-center">
                    <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3">
                      <p className="text-[11.5px] text-[var(--ink-tertiary)]">Overdue appointments</p>
                      <p className="font-mono text-[18px] font-bold text-[var(--tertiary)]">{opsSummary.overdueAppointments}</p>
                    </div>
                    <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3">
                      <p className="text-[11.5px] text-[var(--ink-tertiary)]">Unresolved deliveries</p>
                      <p className="font-mono text-[18px] font-bold text-[var(--primary)]">{opsSummary.unresolvedDeliveries}</p>
                    </div>
                    <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3">
                      <p className="text-[11.5px] text-[var(--ink-tertiary)]">Disputed batches</p>
                      <p className="font-mono text-[18px] font-bold">{opsSummary.disputedBatches}</p>
                    </div>
                    <div className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3">
                      <p className="text-[11.5px] text-[var(--ink-tertiary)]">Checked at</p>
                      <p className="font-mono text-[12px] font-semibold">{new Date(opsSummary.checkedAtIso).toLocaleTimeString()}</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--ink-secondary)]">
                    Live monitoring counts load once your Coordinator session connects to the live operations monitor.
                  </p>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div>
                <h2 className="type-h3 text-[var(--ink-primary)]">Recommended matches right now</h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)]">
                  Comparing your available hub stock with live open shelter requests.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('requests')}>
                See all matches
              </Button>
            </CardHeader>
            <CardBody className="space-y-3">
              {matches.slice(0, 3).map(match => (
                <div
                  key={match.needId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4"
                >
                  <div>
                    <StatusBadge
                      tone={match.urgency === 'critical' ? 'critical' : match.urgency === 'urgent' ? 'urgent' : 'active'}
                    >
                      {match.urgency}
                    </StatusBadge>
                    <p className="mt-1.5 text-[15px] font-medium text-[var(--ink-primary)]">{match.sentence}</p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setAllocNeedId(match.needId)
                      setAllocQty(match.recommendedQuantity)
                      setAllocMode('volunteer_assist')
                      setActiveTab('requests')
                    }}
                  >
                    Allocate {match.recommendedQuantity}
                  </Button>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      )}

      {/* INCOMING DONATIONS */}
      {activeTab === 'incoming' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5">
            <label className="flex-1 min-w-[220px] text-[13px] font-medium text-[var(--ink-primary)]">
              Find expected appointment by reference, donor, or item
              <input
                type="search"
                value={refLookupQuery}
                onChange={e => setRefLookupQuery(e.target.value)}
                placeholder="Enter reference (e.g. RHT-510294) or donor name…"
                className="mt-1.5 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 text-[13.5px]"
              />
            </label>
            {refLookupQuery && (
              <Button variant="ghost" size="sm" onClick={() => setRefLookupQuery('')}>
                Clear search
              </Button>
            )}
          </div>

          {dataMode === 'live' && (
            <VerifiedHandoverScanner
              destinationId={hubProfile.id}
              destinationName={orgName}
              onCommitted={refreshLiveHubOps}
            />
          )}
          {dataMode === 'live' && filteredLiveIncomingDrops.length > 0 && (
            <div className="space-y-3">
              <p className="text-[13px] font-semibold uppercase tracking-wide text-[var(--ink-tertiary)]">
                Incoming live drop-offs ({hubProfile.name})
              </p>
              {filteredLiveIncomingDrops.map(drop => (
                <Card key={drop.id}>
                  <CardHeader>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12.5px] font-semibold text-[var(--primary)]">{drop.referenceNumber}</span>
                        <StatusBadge tone={drop.status === 'promised' ? 'pending' : 'verified'}>
                          {drop.status.replace(/_/g, ' ')}
                        </StatusBadge>
                        {drop.batchId && <StatusBadge tone="neutral">Batch: {drop.batchId}</StatusBadge>}
                      </div>
                      <h2 className="mt-1.5 text-[17px] font-semibold text-[var(--ink-primary)]">
                        {drop.promisedQuantity} × {drop.itemTitle} → {drop.shelterName}
                      </h2>
                      <p className="text-[13.5px] text-[var(--ink-secondary)]">
                        Donor: {drop.donorName} · {drop.slotDate}, {drop.slotTime}
                        {drop.acceptedQuantity > 0 ? ` · Accepted usable: ${drop.acceptedQuantity}` : ''}
                        {drop.shortfallReleased > 0 ? ` · Shortfall released: ${drop.shortfallReleased}` : ''}
                      </p>
                    </div>
                  </CardHeader>
                  {liveIntakeId === drop.id && (
                    <form onSubmit={e => void submitLiveIntake(e, drop)} className="mt-3 space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-[12.5px] font-medium">
                          Accepted usable (0–{drop.promisedQuantity})
                          <input
                            type="number"
                            min={0}
                            max={drop.promisedQuantity}
                            value={liveAcceptedQty}
                            onChange={e => setLiveAcceptedQty(Math.max(0, Math.min(drop.promisedQuantity, Number(e.target.value) || 0)))}
                            className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3"
                          />
                        </label>
                        <label className="text-[12.5px] font-medium">
                          Shortfall / rejection reason {liveAcceptedQty < drop.promisedQuantity ? '*' : '(optional)'}
                          <input
                            type="text"
                            required={liveAcceptedQty < drop.promisedQuantity}
                            value={liveShortfallReason}
                            onChange={e => setLiveShortfallReason(e.target.value)}
                            placeholder="e.g. 2 damp blankets rejected"
                            className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                          />
                        </label>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setLiveIntakeId(null)}>Cancel</Button>
                        <Button type="submit" variant="primary" size="sm">Record AWS check-in &amp; create batch</Button>
                      </div>
                    </form>
                  )}
                  {drop.status === 'promised' && liveIntakeId !== drop.id && (
                    <CardFooter>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setLiveIntakeId(drop.id)
                          setLiveAcceptedQty(drop.promisedQuantity)
                          setLiveShortfallReason('')
                        }}
                      >
                        Check in physical drop-off
                      </Button>
                    </CardFooter>
                  )}
                </Card>
              ))}
              {replanPreview && (
                <Card variant="elevated" className="border-l-4 border-l-[var(--primary)] bg-[var(--tint-sky)]">
                  <CardHeader>
                    <div>
                      <p className="type-eyebrow text-[var(--primary)]">Mid-Route Demand Revision Preview (Read-only until accepted)</p>
                      <h3 className="type-h3 text-[var(--ink-primary)]">
                        Batch {replanPreview.batchId} · {replanPreview.totalInTransitUnits} total units
                      </h3>
                      <p className="text-[13px] text-[var(--ink-secondary)]">
                        Old plan: {replanPreview.oldPlan.map(p => `${p.quantity} to ${p.shelterName}`).join(', ')} · Keep {replanPreview.retainedAtSource} at {replanPreview.sourceShelterName}, surplus {replanPreview.surplusUnits}
                        {replanPreview.additionalTravelKm != null ? ` · Est. detour ${replanPreview.additionalTravelKm} km` : ' · Distance unknown for detour'}
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setReplanPreview(null)}>
                      Decline (keep custody)
                    </Button>
                  </CardHeader>
                  <CardBody className="space-y-2 text-[13px]">
                    {replanPreview.reroutedLegs.map(leg => (
                      <div key={leg.requirementId} className="rounded-[var(--radius-sm)] bg-[var(--surface-container-lowest)] px-3 py-2">
                        <strong className="text-[var(--ink-primary)]">
                          +{leg.quantity} → {leg.shelterName}
                        </strong>{' '}
                        ({leg.openBefore} open before → {leg.openAfter} open after · {leg.distanceLabel})
                        <p className="text-[12px] text-[var(--ink-secondary)]">{leg.plainReason}</p>
                      </div>
                    ))}
                    <p className="text-[12.5px] text-[var(--ink-secondary)]">{replanPreview.declineOutcome}</p>
                  </CardBody>
                  {replanPreview.feasible && replanPreview.reroutedLegs.length > 0 && (
                    <CardFooter>
                      <Button variant="primary" size="sm" onClick={() => void handleCommitReplan()}>
                        Accept split &amp; update custody
                      </Button>
                    </CardFooter>
                  )}
                </Card>
              )}
            </div>
          )}

          {dataMode === 'live' && liveBatches.length > 0 && (
            <div className="space-y-3 pt-2">
              <p className="text-[13px] font-semibold uppercase tracking-wide text-[var(--ink-tertiary)]">
                Allocated live batches (linked to contributions)
              </p>
              {liveBatches.map(batch => {
                const siblingTargets = publicRequirements.filter(r => r.id !== batch.requirementId && r.status === 'active')
                return (
                <Card key={batch.id}>
                  <CardHeader>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12.5px] font-semibold text-[var(--primary)]">{batch.id}</span>
                        <StatusBadge tone={batch.status === 'delivered' ? 'verified' : batch.status === 'disputed' ? 'urgent' : 'active'}>
                          {batch.status.replace(/_/g, ' ')}
                        </StatusBadge>
                        <StatusBadge tone="neutral">Ref: {batch.referenceNumber}</StatusBadge>
                        {(batch.disputedQuantity ?? 0) > 0 && (
                          <StatusBadge tone="urgent">{batch.disputedQuantity} disputed</StatusBadge>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-[16.5px] font-semibold text-[var(--ink-primary)]">
                        {batch.quantity} × {batch.itemTitle} → {batch.shelterName}
                      </h3>
                    </div>
                  </CardHeader>
                  {partialBatchId === batch.id && (
                    <form onSubmit={e => void handleSubmitPartialLiveDelivery(e, batch)} className="mt-3 space-y-3 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="text-[12.5px] font-medium">
                          Accepted delivered qty
                          <input
                            type="number"
                            min={0}
                            max={batch.quantity}
                            value={partialDeliveredQty}
                            onChange={e => setPartialDeliveredQty(Math.max(0, Number(e.target.value) || 0))}
                            className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                          />
                        </label>
                        <label className="text-[12.5px] font-medium">
                          Disputed / damaged qty
                          <input
                            type="number"
                            min={0}
                            max={batch.quantity}
                            value={partialDisputeQty}
                            onChange={e => setPartialDisputeQty(Math.max(0, Number(e.target.value) || 0))}
                            className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                          />
                        </label>
                        <label className="text-[12.5px] font-medium">
                          Dispute / shortfall note
                          <input
                            type="text"
                            required={partialDisputeQty > 0}
                            placeholder="Reason (required for dispute)"
                            value={partialDisputeNote}
                            onChange={e => setPartialDisputeNote(e.target.value)}
                            className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                          />
                        </label>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setPartialBatchId(null)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm">
                          Record delivery &amp; dispute
                        </Button>
                      </div>
                    </form>
                  )}
                  {rerouteLiveBatchId === batch.id && (
                    <form onSubmit={e => void handleRerouteLiveBatch(e, batch)} className="mt-3 space-y-3 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3">
                      <label className="block text-[12.5px] font-medium">
                        Reroute remaining coverage to active shelter requirement
                        <select
                          value={rerouteLiveTargetId || siblingTargets[0]?.id || ''}
                          onChange={e => setRerouteLiveTargetId(e.target.value)}
                          className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                        >
                          {siblingTargets.map(req => (
                            <option key={req.id} value={req.id}>
                              {req.shelterName} — {req.itemTitle} ({Math.max(0, req.requested - req.received - req.promised - req.reserved - req.inTransit)} open)
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setRerouteLiveBatchId(null)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm">
                          Confirm reroute
                        </Button>
                      </div>
                    </form>
                  )}
                  {batch.status === 'disputed' && (
                    <CardFooter>
                      <Button variant="secondary" size="sm" onClick={() => void handleResolveLiveDispute(batch, 'accept_usable')}>
                        Accept disputed as usable
                      </Button>
                      <Button variant="primary" size="sm" onClick={() => void handleResolveLiveDispute(batch, 'release_coverage')}>
                        Release disputed back to open
                      </Button>
                    </CardFooter>
                  )}
                  {(batch.status === 'allocated' || batch.status === 'in_transit') && (
                    <CardFooter>
                      {batch.status === 'allocated' && (
                        <Button variant="secondary" size="sm" onClick={() => void handleDeliverLiveBatch(batch, 'start_transit')}>
                          Dispatch in transit
                        </Button>
                      )}
                      <Button variant="primary" size="sm" onClick={() => void handleDeliverLiveBatch(batch, 'confirm_delivery')}>
                        Confirm {batch.quantity} delivered to shelter
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setPartialBatchId(batch.id)
                          setPartialDeliveredQty(Math.max(0, batch.quantity - 1))
                          setPartialDisputeQty(1)
                          setPartialDisputeNote('')
                        }}
                      >
                        Partial / Dispute
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handlePreviewReplan(batch.id)}
                      >
                        Mid-route replan preview
                      </Button>
                      {siblingTargets.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setRerouteLiveBatchId(batch.id)
                            setRerouteLiveTargetId(siblingTargets[0].id)
                          }}
                        >
                          Reroute surplus
                        </Button>
                      )}
                    </CardFooter>
                  )}
                </Card>
                )
              })}
            </div>
          )}

          <p className="text-[14px] text-[var(--ink-secondary)]">
            Accepting a donor drop-off moves only accepted usable items into available category stock while keeping
            rejected, damaged, and missing counts separate.
          </p>

          {filteredNgoCommitments.map(drop => {
            const missingCalc =
              inspectingId === drop.id ? Math.max(0, drop.quantity - acceptedQty - rejectedQty - damagedQty) : 0
            return (
            <Card key={drop.id}>
              <CardHeader>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12.5px] font-semibold text-[var(--primary)]">{drop.referenceNumber}</span>
                    <StatusBadge tone={drop.status === 'received_by_ngo' ? 'verified' : 'pending'}>
                      {drop.status === 'received_by_ngo' ? 'Added to inventory' : drop.status === 'promised' ? 'Awaiting drop-off' : drop.status}
                    </StatusBadge>
                  </div>
                  <h2 className="mt-1.5 text-[17px] font-semibold text-[var(--ink-primary)]">
                    {drop.quantity} × {drop.itemTitle} ({drop.category})
                  </h2>
                  <p className="text-[13.5px] text-[var(--ink-secondary)]">
                    Donor: {drop.donorName} · {drop.slotDate}, {drop.slotTime} · Destination: {drop.destinationName}
                  </p>
                </div>
              </CardHeader>

              {inspectingId === drop.id && (
                <form onSubmit={submitInspectDropOff} className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-4">
                  <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    Inspect drop-off (promised {drop.quantity} · OTP hint: <span className="font-mono">{drop.handoffOtp}</span>)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-5">
                    <label className="text-[12.5px] font-medium">
                      Single-use OTP *
                      <input
                        type="text"
                        required
                        value={inspectOtp}
                        onChange={e => setInspectOtp(e.target.value)}
                        placeholder="6-digit OTP"
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 font-mono"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Accepted usable
                      <input
                        type="number"
                        min={0}
                        max={drop.quantity}
                        value={acceptedQty}
                        onChange={e => setAcceptedQty(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Rejected
                      <input
                        type="number"
                        min={0}
                        max={drop.quantity}
                        value={rejectedQty}
                        onChange={e => setRejectedQty(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Damaged
                      <input
                        type="number"
                        min={0}
                        max={drop.quantity}
                        value={damagedQty}
                        onChange={e => setDamagedQty(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Condition note
                      <input
                        type="text"
                        value={inspectNote}
                        onChange={e => setInspectNote(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                  </div>
                  <p className="text-[12.5px] text-[var(--ink-secondary)]">
                    Only <strong className="text-[var(--ink-primary)]">{acceptedQty} usable units</strong> enter available
                    category stock · Missing / shortfall: <strong>{missingCalc}</strong>
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setInspectingId(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                      Confirm drop-off into inventory
                    </Button>
                  </div>
                </form>
              )}

              {drop.status === 'promised' && (
                <CardFooter>
                  <span className="text-[12.5px] text-[var(--ink-tertiary)]">
                    Custody transfers to {orgName} on acceptance
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setInspectingId(drop.id)
                      setAcceptedQty(drop.quantity)
                      setRejectedQty(0)
                      setDamagedQty(0)
                      setInspectNote('')
                      setInspectOtp('')
                    }}
                  >
                    Inspect &amp; Confirm Drop-off
                  </Button>
                </CardFooter>
              )}
            </Card>
            )
          })}
        </div>
      )}

      {/* INVENTORY */}
      {activeTab === 'inventory' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-[var(--ink-secondary)]">
              Each unit is counted once across available, reserved, in transit, and distributed states.
            </p>
            <Button variant="primary" size="sm" onClick={() => setRegisterOpen(o => !o)} leftIcon={<PackagePlus className="h-4 w-4" />}>
              Register new stock
            </Button>
          </div>

          {registerOpen && (
            <Card variant="tinted" tint="mint">
              <CardHeader>
                <h2 className="type-h3 text-[var(--ink-primary)]">Register checked supplies into hub inventory</h2>
                <Button variant="ghost" size="sm" onClick={() => setRegisterOpen(false)}>
                  Cancel
                </Button>
              </CardHeader>
              <form onSubmit={submitRegisterStock} className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="text-[13px] font-medium">
                  Category
                  <select
                    value={regCategory}
                    onChange={e => setRegCategory(e.target.value as NeedCategory)}
                    className="mt-1 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[14px]"
                  >
                    {NEED_CATEGORIES.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[13px] font-medium">
                  Usable quantity
                  <input
                    type="number"
                    min={1}
                    value={regQty}
                    onChange={e => setRegQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[14px]"
                  />
                </label>
                <div className="flex items-end">
                  <Button type="submit" variant="primary" fullWidth>
                    Add to available stock
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {dataMode === 'live' && publicRequirements.length > 0 && (
            <Card variant="tinted" tint="amber">
              <CardHeader>
                <div>
                  <h2 className="type-h3 text-[var(--ink-primary)]">Allocate general hub stock to live shelter request</h2>
                  <p className="text-[13px] text-[var(--ink-secondary)]">
                    Assign pooled NGO hub units atomically so promised/reserved totals increment on AWS.
                  </p>
                </div>
              </CardHeader>
              <form onSubmit={e => void handleAssignLiveGeneralStock(e)} className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-[12.5px] font-medium sm:col-span-2">
                  Target live requirement
                  <select
                    value={assignReqId || publicRequirements[0]?.id || ''}
                    onChange={e => setAssignReqId(e.target.value)}
                    className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  >
                    {publicRequirements.map(req => (
                      <option key={req.id} value={req.id}>
                        {req.shelterName} — {req.itemTitle} (v{req.version})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[12.5px] font-medium">
                  Quantity
                  <input
                    type="number"
                    min={1}
                    value={assignQty}
                    onChange={e => setAssignQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  />
                </label>
                <div className="sm:col-span-3 flex justify-end">
                  <Button type="submit" variant="primary" size="sm">
                    Allocate hub stock to shelter
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {state.inventory.map(entry => {
              const historyOpen = historyOpenCategory === entry.category
              const returnedPending = entry.returnedPending ?? 0
              return (
              <Card key={entry.category}>
                <CardHeader>
                  <div>
                    <h2 className="text-[17px] font-semibold text-[var(--ink-primary)]">{entry.category}</h2>
                    <p className="text-[13px] text-[var(--ink-secondary)]">{entry.itemLabel}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge tone={entry.available > 0 ? 'verified' : 'neutral'}>
                      {entry.available} available
                    </StatusBadge>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setHistoryOpenCategory(historyOpen ? null : entry.category)}
                    >
                      {historyOpen ? 'Hide history' : 'Open history'}
                    </Button>
                  </div>
                </CardHeader>
                <CardBody className="space-y-3">
                  <div className="grid grid-cols-4 gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-2.5 text-center text-[12px]">
                    <div>
                      <p className="text-[var(--ink-tertiary)]">Available</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--accent-mint)]">{entry.available}</p>
                    </div>
                    <div>
                      <p className="text-[var(--ink-tertiary)]">Reserved</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--tertiary)]">{entry.reserved}</p>
                    </div>
                    <div>
                      <p className="text-[var(--ink-tertiary)]">In transit</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--primary)]">{entry.inTransit}</p>
                    </div>
                    <div>
                      <p className="text-[var(--ink-tertiary)]">Returned</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--error-ink)]">{returnedPending}</p>
                    </div>
                  </div>
                  <p className="text-[12px] text-[var(--ink-tertiary)]">
                    Distributed: {entry.distributed} · Damaged/excluded: {entry.damaged}
                    {returnedPending > 0 ? ' · Returned units stay pending inspection until approved.' : ''}
                  </p>
                  {entry.sourceReferences && entry.sourceReferences.length > 0 && (
                    <p className="text-[12px] text-[var(--ink-secondary)]">
                      Retained source refs: <span className="font-mono">{entry.sourceReferences.join(', ')}</span>
                    </p>
                  )}
                  {historyOpen && (
                    <ul className="space-y-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-2.5 text-[12px] text-[var(--ink-secondary)] list-none m-0">
                      {(entry.history ?? ['No movement events yet.']).map((evt, idx) => (
                        <li key={idx}>{evt}</li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
              )
            })}
          </div>
        </div>
      )}

      {/* SHELTER REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          {dataMode === 'live' && (
            <Card variant="tinted" tint="sky">
              <CardHeader>
                <div>
                  <p className="type-eyebrow text-[var(--primary)]">Rules-based ranking (Deterministic)</p>
                  <h2 className="type-h3 text-[var(--ink-primary)]">Explainable Supply Matching</h2>
                  <p className="text-[13px] text-[var(--ink-secondary)]">
                    Excludes incompatible items, conditions, closed shelters, or tight deadlines first, then ranks by severity, unmet ratio, deadline, distance, and gaps. Requires approval before reserving stock.
                  </p>
                </div>
              </CardHeader>
              <form onSubmit={e => void handleComputeMatchPlan(e)} className="mt-3 grid gap-3 sm:grid-cols-4">
                <label className="text-[12.5px] font-medium">
                  Category
                  <select
                    value={matchCategory}
                    onChange={e => setMatchCategory(e.target.value as NeedCategory)}
                    className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  >
                    {NEED_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[12.5px] font-medium">
                  Available hub units
                  <input
                    type="number"
                    min={1}
                    value={matchAvailableUnits}
                    onChange={e => setMatchAvailableUnits(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  />
                </label>
                <label className="text-[12.5px] font-medium">
                  Condition
                  <select
                    value={matchCondition}
                    onChange={e => setMatchCondition(e.target.value as 'new_sealed' | 'gently_used_clean')}
                    className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  >
                    <option value="gently_used_clean">Gently used &amp; clean</option>
                    <option value="new_sealed">Commercially sealed / new</option>
                  </select>
                </label>
                <div className="flex items-end">
                  <Button type="submit" variant="primary" size="sm" className="w-full">
                    Compute matches
                  </Button>
                </div>
              </form>
              {matchFeedback && (
                <p role="status" className="mt-3 rounded-[var(--radius-sm)] bg-[var(--tint-mint)] px-3 py-2 text-[13px] font-medium">
                  {matchFeedback}
                </p>
              )}
              {matchPlan && (
                <div className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-4">
                  <p className="text-[14.5px] font-semibold text-[var(--ink-primary)]">{matchPlan.summarySentence}</p>
                  <p className="text-[12px] text-[var(--ink-tertiary)]">{matchPlan.methodologyLabel}</p>
                  <div className="space-y-2">
                    {matchPlan.recommendations.map(rec => (
                      <div key={rec.requirementId} className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3 text-[13px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--ink-primary)]">
                            #{rec.rank} · {rec.shelterName} — {rec.recommendedQuantity} units ({rec.itemTitle})
                          </span>
                          <span className="font-mono text-[12px] text-[var(--primary)]">
                            Score {rec.scoreBreakdown.totalScore} · v{rec.expectedVersion}
                          </span>
                        </div>
                        <p className="mt-1 text-[var(--ink-secondary)]">{rec.plainReason}</p>
                        <p className="mt-1 font-mono text-[11.5px] text-[var(--ink-tertiary)]">
                          Severity +{rec.scoreBreakdown.severityPoints} · Unmet +{rec.scoreBreakdown.unmetProportionPoints} · Deadline +{rec.scoreBreakdown.deadlinePoints} · Distance {rec.scoreBreakdown.distanceAdjustment} · Gap +{rec.scoreBreakdown.historicalGapPoints} · Feasibility +{rec.scoreBreakdown.feasibilityPoints}
                        </p>
                      </div>
                    ))}
                  </div>
                  {matchPlan.excludedCandidates.length > 0 && (
                    <div className="text-[12px] text-[var(--ink-tertiary)]">
                      <p className="font-semibold text-[var(--ink-secondary)]">Excluded candidates ({matchPlan.excludedCandidates.length}):</p>
                      <ul className="mt-1 list-disc pl-5">
                        {matchPlan.excludedCandidates.slice(0, 4).map(ex => (
                          <li key={ex.requirementId}>
                            {ex.shelterName}: {ex.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {matchPlan.recommendations.length > 0 && (
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setMatchPlan(null)}>Dismiss</Button>
                      <Button variant="primary" size="sm" onClick={() => void handleApproveMatchPlan()}>
                        Approve &amp; commit ({matchPlan.totalRecommended} units)
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
          {allocatingMatch && (
            <Card variant="elevated" padding="lg">
              <CardHeader>
                <h2 className="type-h3 text-[var(--ink-primary)]">
                  Arrange delivery to {allocatingMatch.shelterName}
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setAllocNeedId(null)}>
                  Cancel
                </Button>
              </CardHeader>
              <form onSubmit={submitAllocation} className="mt-4 space-y-4">
                <p className="text-[14px] text-[var(--ink-secondary)]">{allocatingMatch.sentence}</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Quantity to allocate (max {Math.min(allocatingMatch.hubAvailable, allocatingMatch.shelterNeeded)})
                    <input
                      type="number"
                      min={1}
                      max={Math.min(allocatingMatch.hubAvailable, allocatingMatch.shelterNeeded)}
                      value={allocQty}
                      onChange={e =>
                        setAllocQty(
                          Math.max(
                            1,
                            Math.min(
                              Math.min(allocatingMatch.hubAvailable, allocatingMatch.shelterNeeded),
                              Number(e.target.value) || 1,
                            ),
                          ),
                        )
                      }
                      className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                    />
                  </label>

                  <div className="text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Delivery option
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setAllocMode('ngo_direct')}
                        className={`min-h-[42px] rounded-[var(--radius-sm)] border px-3 text-[13px] font-medium cursor-pointer ${
                          allocMode === 'ngo_direct'
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]'
                        }`}
                      >
                        NGO direct delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllocMode('volunteer_assist')}
                        className={`min-h-[42px] rounded-[var(--radius-sm)] border px-3 text-[13px] font-medium cursor-pointer ${
                          allocMode === 'volunteer_assist'
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]'
                        }`}
                      >
                        Request volunteer
                      </button>
                    </div>
                  </div>
                </div>
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--tint-sky)] p-3 text-[13px] text-[var(--ink-secondary)]">
                  <p className="font-semibold text-[var(--ink-primary)]">Review allocation before confirmation</p>
                  <p className="mt-1">
                    Allocating <strong>{allocQty}</strong> × {allocatingMatch.itemTitle} → {allocatingMatch.shelterName} ·{' '}
                    Remaining available in category: <strong>{Math.max(0, allocatingMatch.hubAvailable - allocQty)}</strong> ·{' '}
                    Transport: <strong>{allocMode === 'ngo_direct' ? 'NGO direct transport' : 'Volunteer request'}</strong>
                  </p>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="primary">
                    Confirm allocation &amp; publish delivery
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {matches.map(match => (
            <Card key={match.needId}>
              <CardHeader>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      tone={match.urgency === 'critical' ? 'critical' : match.urgency === 'urgent' ? 'urgent' : 'active'}
                    >
                      {match.urgency}
                    </StatusBadge>
                    <span className="text-[12.5px] text-[var(--ink-tertiary)]">{match.category}</span>
                  </div>
                  <p className="mt-2 text-[16px] font-semibold text-[var(--ink-primary)]">{match.sentence}</p>
                  <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                    Item: {match.itemTitle} · {match.shelterArea}
                  </p>
                </div>
              </CardHeader>
              <CardFooter>
                <span className="text-[12.5px] text-[var(--ink-tertiary)]">
                  Recommended: {match.recommendedQuantity}
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setAllocNeedId(match.needId)
                    setAllocQty(match.recommendedQuantity)
                    setAllocMode('volunteer_assist')
                  }}
                >
                  Allocate &amp; arrange delivery
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* DELIVERIES (Organised by Awaiting pickup, In transit, Awaiting receipt, Completed) */}
      {activeTab === 'deliveries' && (
        <div className="space-y-6">
          {(
            [
              {
                key: 'awaiting_pickup',
                title: 'Awaiting pickup',
                items: state.deliveries.filter(d => d.status === 'pending_assignment' || d.status === 'accepted'),
              },
              {
                key: 'in_transit',
                title: 'In transit',
                items: state.deliveries.filter(d => d.status === 'picked_up'),
              },
              {
                key: 'awaiting_receipt',
                title: 'Awaiting receipt & return inspection',
                items: state.deliveries.filter(d => d.status === 'return_pending' || d.status === 'issue_reported'),
              },
              {
                key: 'completed',
                title: 'Completed & returned',
                items: state.deliveries.filter(d => d.status === 'delivered' || d.status === 'returned'),
              },
            ] as const
          ).map(bucket => (
            <section key={bucket.key} className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <h2 className="type-h3 text-[var(--ink-primary)]">
                  {bucket.title} ({bucket.items.length})
                </h2>
              </div>
              {bucket.items.length === 0 ? (
                <p className="text-[13px] text-[var(--ink-tertiary)]">No deliveries in this stage.</p>
              ) : (
                bucket.items.map(del => {
                  const meta = DELIVERY_STATUS_META[del.status]
                  const rerouteCandidates = publicRequirements.filter(
                    r =>
                      r.id !== del.needId &&
                      r.category === del.category &&
                      remainingOpenForRequirement(r) >= del.quantity,
                  )

                  return (
                    <Card key={del.id}>
                      <CardHeader>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            <span className="text-[12.5px] text-[var(--ink-tertiary)]">
                              {del.mode === 'ngo_direct' ? 'Direct NGO delivery' : 'Volunteer delivery'} · {del.updatedAt}
                            </span>
                            {del.sourceReferences && del.sourceReferences.length > 0 && (
                              <span className="font-mono text-[11.5px] text-[var(--primary)]">
                                Refs: {del.sourceReferences.join(', ')}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 text-[17px] font-semibold text-[var(--ink-primary)]">
                            {del.quantity} × {del.itemTitle} → {del.shelterName}
                          </h3>
                          <p className="text-[13px] text-[var(--ink-secondary)]">
                            {del.shelterArea} (~{del.distanceKm.toFixed(1)} km)
                            {del.assignedVolunteerName ? ` · Carrier: ${del.assignedVolunteerName}` : ''}
                          </p>
                          {del.issueNote && <p className="mt-1 text-[13px] text-[var(--tertiary)]">Note: {del.issueNote}</p>}
                        </div>
                      </CardHeader>

                      {returningId === del.id && (
                        <form onSubmit={submitReturnVerification} className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--tertiary)]/25 bg-[var(--tint-amber)] p-4">
                          <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                            Verify returned supplies ({del.quantity} dispatched)
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="text-[12.5px] font-medium">
                              Usable returned to available
                              <input
                                type="number"
                                min={0}
                                max={del.quantity}
                                value={returnUsable}
                                onChange={e => setReturnUsable(Math.max(0, Math.min(del.quantity, Number(e.target.value) || 0)))}
                                className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3"
                              />
                            </label>
                            <label className="text-[12.5px] font-medium">
                              Damaged
                              <input
                                type="number"
                                min={0}
                                max={del.quantity}
                                value={returnDamaged}
                                onChange={e => setReturnDamaged(Math.max(0, Math.min(del.quantity, Number(e.target.value) || 0)))}
                                className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                              />
                            </label>
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setReturningId(null)}>
                              Cancel
                            </Button>
                            <Button type="submit" variant="primary" size="sm">
                              Verify physical return
                            </Button>
                          </div>
                        </form>
                      )}

                      {reroutingId === del.id && (
                        <form onSubmit={submitReroute} className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-4">
                          <label className="block text-[13px] font-medium">
                            Reroute {del.quantity} × {del.itemTitle} to compatible shelter
                            <select
                              value={rerouteTargetNeedId}
                              onChange={e => setRerouteTargetNeedId(e.target.value)}
                              className="mt-1.5 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                            >
                              {rerouteCandidates.map(c => (
                                <option key={c.id} value={c.id}>
                                  {c.shelterName} ({remainingOpenForRequirement(c)} open{typeof c.distanceKm === 'number' ? ` · ~${c.distanceKm} km` : ''})
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setReroutingId(null)}>
                              Cancel
                            </Button>
                            <Button type="submit" variant="primary" size="sm">
                              Confirm reroute
                            </Button>
                          </div>
                        </form>
                      )}

                      <CardFooter>
                        {(del.status === 'pending_assignment' || del.status === 'accepted') && (
                          <Button variant="primary" size="sm" onClick={() => confirmDeliveryPickup(del.id, 'coord-dispatch')}>
                            Confirm pickup (In transit)
                          </Button>
                        )}
                        {(del.status === 'picked_up' || del.status === 'return_pending') && (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setReturningId(del.id)
                                setReturnUsable(del.quantity)
                                setReturnDamaged(0)
                              }}
                              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                            >
                              Verify return
                            </Button>
                            {rerouteCandidates.length > 0 && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setReroutingId(del.id)
                                  setRerouteTargetNeedId(rerouteCandidates[0].id)
                                }}
                              >
                                Reroute
                              </Button>
                            )}
                            {del.status === 'picked_up' && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => confirmShelterDeliveryReceipt(del.id, del.quantity, 0, 'Confirmed by coordinator')}
                                leftIcon={<PackageCheck className="h-3.5 w-3.5" />}
                              >
                                Mark delivered
                              </Button>
                            )}
                          </div>
                        )}
                      </CardFooter>
                    </Card>
                  )
                })
              )}
            </section>
          ))}
        </div>
      )}

      {/* PROBLEMS REQUIRING ATTENTION */}
      {activeTab === 'issues' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <h2 className="type-h3 text-[var(--ink-primary)]">
                  Problems requiring attention ({problemsRequiringAttention.length})
                </h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)]">
                  Ordered by urgency with current custody owner, last event, deadlines, and safe authorised alternatives.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('deliveries')}>
                Open delivery board
              </Button>
            </CardHeader>
            <CardBody className="divide-y divide-[var(--border-subtle)]">
              {problemsRequiringAttention.length === 0 ? (
                <p className="text-[14px] text-[var(--ink-secondary)]">No operational problems requiring attention right now.</p>
              ) : (
                problemsRequiringAttention.map(problem => (
                  <div key={problem.id} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={problem.urgency === 'critical' ? 'urgent' : problem.urgency === 'high' ? 'pending' : 'neutral'}>
                          {problem.urgency.toUpperCase()}
                        </StatusBadge>
                        <p className="text-[14.5px] font-semibold text-[var(--ink-primary)]">{problem.title}</p>
                        {problem.referenceId && (
                          <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">{problem.referenceId}</span>
                        )}
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => setActiveTab(problem.recommendedTab)}>
                        Open {problem.recommendedTab}
                      </Button>
                    </div>
                    <p className="text-[13px] text-[var(--ink-secondary)]">
                      <strong className="text-[var(--ink-primary)]">Owner:</strong> {problem.owner}
                    </p>
                    <p className="text-[13px] text-[var(--ink-secondary)]">
                      <strong className="text-[var(--ink-primary)]">Last event:</strong> {problem.lastEvent} ·{' '}
                      <strong className="text-[var(--ink-primary)]">Deadline:</strong> {problem.deadlineLabel}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {problem.safeAlternatives.map(alt => (
                        <span
                          key={alt}
                          className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2.5 py-1 text-[12px] text-[var(--ink-secondary)]"
                        >
                          Safe option: {alt}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card variant="outlined">
            <CardHeader>
              <div>
                <h3 className="type-h3 text-[var(--ink-primary)]">Unverified phone reports</h3>
                <p className="text-[13px] text-[var(--ink-secondary)]">
                  Phone calls are recorded as unverified without changing stock or shelter counts until physically confirmed.
                </p>
              </div>
            </CardHeader>
            <CardBody className="space-y-3">
              <form
                onSubmit={e => {
                  e.preventDefault()
                  if (!phoneTargetInput.trim() || !phoneSummaryInput.trim()) return
                  recordUnverifiedPhoneReport({
                    targetName: phoneTargetInput,
                    summary: phoneSummaryInput,
                    reportedBy: greetingName,
                  })
                  setPhoneTargetInput('')
                  setPhoneSummaryInput('')
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  required
                  value={phoneTargetInput}
                  onChange={e => setPhoneTargetInput(e.target.value)}
                  placeholder="Shelter or batch reference"
                  className="min-h-[38px] min-w-[180px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13px]"
                />
                <input
                  type="text"
                  required
                  value={phoneSummaryInput}
                  onChange={e => setPhoneSummaryInput(e.target.value)}
                  placeholder="What did the caller report?"
                  className="flex-1 min-h-[38px] min-w-[220px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13px]"
                />
                <Button type="submit" variant="secondary" size="sm">
                  Log unverified report
                </Button>
              </form>

              {(state.phoneReports ?? []).length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] pt-2">
                  {(state.phoneReports ?? []).map(report => (
                    <div key={report.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <StatusBadge tone={report.status === 'unverified_phone_report' ? 'pending' : report.status === 'confirmed' ? 'verified' : 'neutral'}>
                            {report.status.replace(/_/g, ' ')}
                          </StatusBadge>
                          <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">{report.targetName}</span>
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-[var(--ink-secondary)]">
                          {report.summary} · {report.createdAt}
                        </p>
                      </div>
                      {report.status === 'unverified_phone_report' && (
                        <div className="flex gap-2">
                          <Button variant="primary" size="sm" onClick={() => confirmPhoneReport(report.id)}>
                            Confirm verified
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => dismissPhoneReport(report.id)}>
                            Dismiss
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="type-h3 text-[var(--ink-primary)]">
                Reported incident log ({openIssues.length} open)
              </h3>
            </CardHeader>
            <CardBody className="divide-y divide-[var(--border-subtle)]">
              {state.issues.length === 0 ? (
                <p className="text-[14px] text-[var(--ink-secondary)]">No reported issues right now.</p>
              ) : (
                state.issues.map(issue => (
                  <div key={issue.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusBadge tone={issue.status === 'open' ? 'urgent' : 'verified'}>
                          {issue.status}
                        </StatusBadge>
                        <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                          {issue.category.replace(/_/g, ' ')} · {issue.targetName}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
                        {issue.description} — reported by {issue.reportedBy} ({issue.createdAt})
                      </p>
                    </div>
                    {issue.status === 'open' && (
                      <Button variant="secondary" size="sm" onClick={() => resolvePlatformIssue(issue.id)}>
                        Mark resolved
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          {returnPendingDeliveries.length > 0 && (
            <Card variant="tinted" tint="amber">
              <CardHeader>
                <h3 className="type-h3 text-[var(--ink-primary)]">
                  Returned supplies pending inspection ({returnPendingDeliveries.length})
                </h3>
              </CardHeader>
              <CardBody className="space-y-3">
                {returnPendingDeliveries.map(del => (
                  <div key={del.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] bg-[var(--surface-container-lowest)] p-3">
                    <div>
                      <p className="font-semibold text-[var(--ink-primary)]">
                        {del.quantity} × {del.itemTitle} ({del.shelterName})
                      </p>
                      <p className="text-[12.5px] text-[var(--ink-secondary)]">{del.issueNote || 'Awaiting return check at hub'}</p>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setActiveTab('deliveries')
                        setReturningId(del.id)
                        setReturnUsable(del.quantity)
                        setReturnDamaged(0)
                      }}
                    >
                      Inspect returned items
                    </Button>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>
      )}

      {/* VOLUNTEERS */}
      {activeTab === 'volunteers' && (
        <div className="grid gap-4 md:grid-cols-3">
          {HUB_VOLUNTEERS.map(vol => (
            <Card key={vol.id}>
              <CardHeader>
                <h2 className="text-[16.5px] font-semibold text-[var(--ink-primary)]">{vol.name}</h2>
                <StatusBadge tone={vol.availableToday ? 'verified' : 'neutral'}>
                  {vol.availableToday ? 'Available today' : 'Unavailable'}
                </StatusBadge>
              </CardHeader>
              <CardBody className="space-y-1.5 text-[13.5px] text-[var(--ink-secondary)]">
                <p>{vol.area}</p>
                <p>{vol.transportNote}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {/* ORGANISATION VERIFICATION REVIEW QUEUE (M18) */}
      {activeTab === 'verifications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="type-h3 text-[var(--ink-primary)]">Organisation verification queue</h2>
              <p className="text-[13.5px] text-[var(--ink-secondary)]">
                Only authorised Coordinator reviewers can approve, request corrections, suspend, or reject applications.
              </p>
            </div>
            {cloud && isAuthorisedReviewer && (
              <Button variant="secondary" size="sm" onClick={() => void loadVerificationQueue()} disabled={appsLoading}>
                {appsLoading ? 'Refreshing...' : 'Refresh queue'}
              </Button>
            )}
          </div>

          {!isAuthorisedReviewer && (
            <Card variant="tinted" tint="amber">
              <CardBody className="flex items-start gap-2.5 text-[14px] text-[var(--ink-secondary)]">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--tertiary)]" />
                <div>
                  <strong className="text-[var(--ink-primary)]">Reviewer permission required:</strong> This account is not an authorised Coordinator reviewer; backend queries stay locked.
                </div>
              </CardBody>
            </Card>
          )}

          {appsMessage && (
            <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[13.5px] font-medium text-[var(--error-ink)]">
              {appsMessage}
            </p>
          )}

          {isAuthorisedReviewer && applications.length === 0 && !appsLoading && (
            <Card variant="outlined">
              <CardBody className="text-[14px] text-[var(--ink-secondary)]">
                {cloud
                  ? 'No submitted organisation applications found yet.'
                  : 'Connect the live service to review pending organisation applications.'}
              </CardBody>
            </Card>
          )}

          {applications.map(app => (
            <Card key={app.applicantSub}>
              <CardHeader>
                <div>
                  <h3 className="text-[16.5px] font-semibold text-[var(--ink-primary)]">
                    {app.organisationName} ({app.role === 'shelter' ? 'Shelter' : 'NGO'})
                  </h3>
                  <p className="text-[13px] text-[var(--ink-secondary)]">
                    {app.serviceArea} · Rep: {app.representativeName} ({app.representativeTitle})
                  </p>
                </div>
                <StatusBadge
                  tone={
                    app.status === 'approved'
                      ? 'verified'
                      : app.status === 'pending'
                        ? 'pending'
                        : 'urgent'
                  }
                >
                  {app.status}
                </StatusBadge>
              </CardHeader>
              <CardBody className="space-y-3 text-[13.5px] text-[var(--ink-secondary)]">
                <p>
                  <strong className="text-[var(--ink-primary)]">Categories:</strong> {app.acceptedCategories.join(', ')} ·{' '}
                  <strong className="text-[var(--ink-primary)]">Doc:</strong> {app.verificationDocumentName}
                  {app.verificationDocKey ? ` (${app.verificationDocKey})` : ''}
                </p>
                <label className="block text-[12.5px] text-[var(--ink-primary)]">
                  Reviewer note (required for correction, suspend, or reject)
                  <input
                    type="text"
                    value={reviewNoteBySub[app.applicantSub] ?? ''}
                    onChange={e => setReviewNoteBySub(prev => ({ ...prev, [app.applicantSub]: e.target.value }))}
                    placeholder="Reason or verification check note"
                    className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 text-[13px]"
                  />
                </label>
              </CardBody>
              <CardFooter>
                <Button variant="primary" size="sm" onClick={() => void submitOrgReviewDecision(app, 'approved')}>
                  Approve
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void submitOrgReviewDecision(app, 'correction_requested')}>
                  Request correction
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void submitOrgReviewDecision(app, 'suspended')}>
                  Suspend
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void submitOrgReviewDecision(app, 'rejected')}>
                  Reject
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* SETTINGS & ADVANCED DISPATCH */}
      {activeTab === 'settings' && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <h2 className="type-h3 text-[var(--ink-primary)]">{orgName}</h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)]">{hubProfile.dropOffAddress}</p>
              </div>
              <StatusBadge tone="verified" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                Verified NGO hub
              </StatusBadge>
            </CardHeader>
            <CardBody className="space-y-2 text-[14px] text-[var(--ink-secondary)]">
              <p>
                <strong className="text-[var(--ink-primary)]">Hours:</strong> {hubProfile.hours}
              </p>
              <p>
                <strong className="text-[var(--ink-primary)]">Accepted categories:</strong>{' '}
                {hubProfile.acceptedCategories.join(', ')}
              </p>
            </CardBody>
          </Card>

          <Card variant="tinted" tint="sky">
            <CardHeader>
              <h2 className="type-h3 text-[var(--ink-primary)]">Advanced dispatch &amp; delivery ledger</h2>
              <StatusBadge tone="active">Available when needed</StatusBadge>
            </CardHeader>
            <CardBody>
              <p className="text-[14px] text-[var(--ink-secondary)]">
                Need mid-route split previews, shelter relay storage, 45-minute reservation expiry, or live unit
                reconciliation? Open the full dispatch workspace below.
              </p>
            </CardBody>
            <CardFooter>
              <Button to={ROUTES.dispatch} variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                Open Live Dispatch Workspace
              </Button>
            </CardFooter>
          </Card>
        </div>
      )}
    </DashboardShell>
  )
}
