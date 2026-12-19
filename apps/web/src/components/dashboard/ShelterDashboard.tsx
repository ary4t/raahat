import { useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  LayoutDashboard,
  PackagePlus,
  PauseCircle,
  PlayCircle,
  Plus,
  Truck,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../lib/auth.tsx'
import {
  remainingOpenForRequirement,
  usePlatform,
  type PlatformRequirement,
} from '../../lib/platform-store.tsx'
import { NEED_CATEGORIES, SHELTER_SUMMARIES, type NeedCategory, type NeedUrgency } from '../../lib/public-data.ts'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardFooter, CardHeader } from '../ui/Card.tsx'
import { DataEnvironmentBanner } from '../layout/DataEnvironmentBanner.tsx'
import { IssueReportForm } from '../ui/IssueReportForm.tsx'
import { ProgressBar } from '../ui/ProgressBar.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'
import { VerificationBadge } from '../ui/VerificationBadge.tsx'
import { DashboardShell, type DashboardNavItem } from './DashboardShell.tsx'

type ShelterTab = 'overview' | 'requirements' | 'incoming' | 'history' | 'profile'

export function ShelterDashboard() {
  const { onboardingProfile, user } = useAuth()
  const {
    state,
    dataMode,
    liveRequirementsState,
    publishRequirement,
    publishLiveRequirement,
    reviseRequirement,
    recordOffPlatformDonation,
    confirmDirectCommitmentReceipt,
    confirmShelterDeliveryReceipt,
    reportDeliveryFailure,
  } = usePlatform()

  const shelterId = user?.groups.includes('ShelterManagerB') ? 'shelter-umeed' : 'shelter-basera'
  const shelterProfile = SHELTER_SUMMARIES[shelterId] ?? SHELTER_SUMMARIES['shelter-basera']
  const shelterName = onboardingProfile?.organisationName || shelterProfile.name
  const greetingName = onboardingProfile?.fullName || user?.email || 'Shelter team'

  const [activeTab, setActiveTab] = useState<ShelterTab>('overview')
  const [actionError, setActionError] = useState('')
  const [publishingLive, setPublishingLive] = useState(false)
  const [pendingOpId, setPendingOpId] = useState<string | null>(null)

  // Guided request form state
  const [requestFormOpen, setRequestFormOpen] = useState(false)
  const [editingReqId, setEditingReqId] = useState<string | null>(null)
  const [formCategory, setFormCategory] = useState<NeedCategory>('Blankets')
  const [formItemTitle, setFormItemTitle] = useState('')
  const [formQty, setFormQty] = useState(20)
  const [formCondition, setFormCondition] = useState('New or freshly washed clean')
  const [formUrgency, setFormUrgency] = useState<NeedUrgency>('urgent')
  const [formDeadline, setFormDeadline] = useState('Needed in 3 days')
  const [formDescription, setFormDescription] = useState('')

  // Incoming confirmation / issue state
  const [confirmingKey, setConfirmingKey] = useState<{ kind: 'commitment' | 'delivery'; id: string } | null>(null)
  const [usableInput, setUsableInput] = useState(0)
  const [damagedInput, setDamagedInput] = useState(0)
  const [receiptNote, setReceiptNote] = useState('')
  const [otpInput, setOtpInput] = useState('')
  const [reportingDeliveryId, setReportingDeliveryId] = useState<string | null>(null)
  const [issueText, setIssueText] = useState('')
  const [detailKey, setDetailKey] = useState<string | null>(null)

  // Live AWS vs. isolated Practice shelter requirements
  const requirements =
    dataMode === 'live'
      ? liveRequirementsState.items.filter(r => r.shelterId === shelterId)
      : state.requirements.filter(r => r.shelterId === shelterId)
  const [externalFormOpen, setExternalFormOpen] = useState(false)
  const [externalNeedId, setExternalNeedId] = useState(() => requirements[0]?.id ?? '')
  const [externalSource, setExternalSource] = useState('Walk-in neighbourhood donor')
  const [externalQty, setExternalQty] = useState(5)

  const incomingCommitments = state.commitments.filter(
    c => c.shelterId === shelterId && c.method === 'direct' && c.status === 'promised',
  )
  const incomingDeliveries = state.deliveries.filter(
    d =>
      d.shelterId === shelterId &&
      (d.status === 'pending_assignment' || d.status === 'accepted' || d.status === 'picked_up'),
  )
  const shelterHistory = state.history.filter(h => h.shelterId === shelterId)

  const activeRequirementsCount = requirements.filter(r => r.status === 'active').length
  const expectedDeliveriesCount = incomingCommitments.length + incomingDeliveries.length
  const totalConfirmedUnits = requirements.reduce((sum, r) => sum + r.received, 0)

  const navItems: ReadonlyArray<DashboardNavItem<ShelterTab>> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'requirements', label: 'My Requirements', icon: ClipboardList, badge: activeRequirementsCount },
    { id: 'incoming', label: 'Incoming Donations', icon: Truck, badge: expectedDeliveriesCount },
    { id: 'history', label: 'Donation History', icon: History },
    { id: 'profile', label: 'Organisation Profile', icon: Building2 },
  ]

  const openNewRequestForm = () => {
    setActionError('')
    setEditingReqId(null)
    setPendingOpId(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `req-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`,
    )
    setFormCategory('Blankets')
    setFormItemTitle('')
    setFormQty(20)
    setFormCondition('New or freshly washed clean')
    setFormUrgency('urgent')
    setFormDeadline('Needed in 3 days')
    setFormDescription('')
    setRequestFormOpen(true)
    setActiveTab('requirements')
  }

  const openEditRequestForm = (req: PlatformRequirement) => {
    setActionError('')
    setEditingReqId(req.id)
    setFormCategory(req.category)
    setFormItemTitle(req.itemTitle)
    setFormQty(req.requested)
    setFormCondition(req.conditionAccepted)
    setFormUrgency(req.urgency)
    setFormDeadline(req.deadlineLabel)
    setFormDescription(req.description ?? '')
    setRequestFormOpen(true)
    setActiveTab('requirements')
  }

  const submitRequirementForm = async (event: FormEvent) => {
    event.preventDefault()
    setActionError('')
    if (editingReqId) {
      if (dataMode === 'live') {
        setActionError('Live requirement edits arrive in M27. Publish a new live request or switch to Practice mode.')
        return
      }
      const res = reviseRequirement(editingReqId, {
        category: formCategory,
        itemTitle: formItemTitle.trim(),
        requested: formQty,
        conditionAccepted: formCondition.trim(),
        urgency: formUrgency,
        deadlineLabel: formDeadline.trim(),
        description: formDescription.trim() || undefined,
      })
      if (!res.ok) {
        setActionError(res.message)
        return
      }
    } else if (dataMode === 'live') {
      setPublishingLive(true)
      const res = await publishLiveRequirement({
        operationId: pendingOpId ?? undefined,
        shelterId,
        category: formCategory,
        itemTitle: formItemTitle,
        quantity: formQty,
        conditionAccepted: formCondition,
        urgency: formUrgency,
        deadlineLabel: formDeadline,
        description: formDescription || undefined,
        area: shelterProfile.area,
      })
      setPublishingLive(false)
      if (!res.ok) {
        setActionError(res.message)
        return
      }
      setPendingOpId(null)
    } else {
      const res = publishRequirement({
        shelterId,
        category: formCategory,
        itemTitle: formItemTitle,
        quantity: formQty,
        conditionAccepted: formCondition,
        urgency: formUrgency,
        deadlineLabel: formDeadline,
        description: formDescription,
      })
      if (!res.ok) {
        setActionError(res.message)
        return
      }
    }
    setRequestFormOpen(false)
    setEditingReqId(null)
  }

  const submitConfirmReceipt = (event: FormEvent) => {
    event.preventDefault()
    if (!confirmingKey) return
    setActionError('')
    const res =
      confirmingKey.kind === 'commitment'
        ? confirmDirectCommitmentReceipt(confirmingKey.id, usableInput, damagedInput, receiptNote, otpInput)
        : confirmShelterDeliveryReceipt(confirmingKey.id, usableInput, damagedInput, receiptNote, otpInput)

    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setConfirmingKey(null)
  }

  const submitReportIssue = (event: FormEvent) => {
    event.preventDefault()
    if (!reportingDeliveryId || !issueText.trim()) return
    const res = reportDeliveryFailure(reportingDeliveryId, issueText)
    if (!res.ok) setActionError(res.message)
    setReportingDeliveryId(null)
    setIssueText('')
  }

  const submitExternalDonation = (event: FormEvent) => {
    event.preventDefault()
    const targetId = externalNeedId || requirements[0]?.id
    if (!targetId) return
    const res = recordOffPlatformDonation(shelterId, targetId, externalSource, externalQty)
    if (!res.ok) {
      setActionError(res.message)
      return
    }
    setExternalFormOpen(false)
    setExternalQty(5)
  }

  return (
    <DashboardShell
      workspaceLabel="Shelter Dashboard"
      organisationName={shelterName}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      greetingTitle={`Hello, ${greetingName}`}
      greetingSubtitle={
        dataMode === 'live'
          ? 'Connected to live AWS AppSync & DynamoDB for verified requirement publishing.'
          : 'Practice shelter board on this device. Open Live Dispatch Workspace for shared multi-device AWS custody updates.'
      }
      headerActions={
        <Button
          variant="primary"
          size="md"
          disabled={publishingLive}
          onClick={openNewRequestForm}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Request supplies
        </Button>
      }
    >
      <DataEnvironmentBanner />
      {actionError && (
        <p role="alert" className="mb-4 rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3.5 py-2.5 text-[13.5px] font-medium text-[var(--error-ink)]">
          {actionError}
        </p>
      )}

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card variant="tinted" tint="sky">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Active requirements</p>
              <p className="mt-1 font-display text-[30px] font-bold tabular-nums text-[var(--ink-primary)]">
                {activeRequirementsCount}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Live on Explore Needs</p>
            </Card>
            <Card variant="tinted" tint="amber">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Expected deliveries</p>
              <p className="mt-1 font-display text-[30px] font-bold tabular-nums text-[var(--ink-primary)]">
                {expectedDeliveriesCount}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Direct promises &amp; hub deliveries</p>
            </Card>
            <Card variant="tinted" tint="mint">
              <p className="text-[13px] font-medium text-[var(--ink-secondary)]">Confirmed receipts</p>
              <p className="mt-1 font-display text-[30px] font-bold tabular-nums text-[var(--accent-mint)]">
                {totalConfirmedUnits}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--ink-tertiary)]">Physically verified units</p>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div>
                <h2 className="type-h3 text-[var(--ink-primary)]">Incoming deliveries &amp; donor commitments</h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)]">
                  Every physical confirmation immediately updates your public remaining need.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab('incoming')}>
                Open Incoming Donations
              </Button>
            </CardHeader>
            <CardBody className="divide-y divide-[var(--border-subtle)]">
              {expectedDeliveriesCount === 0 ? (
                <p className="py-2 text-[14px] text-[var(--ink-secondary)]">No pending incoming donations right now.</p>
              ) : (
                <>
                  {incomingDeliveries.map(del => (
                    <div key={del.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                      <div>
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {del.quantity} × {del.itemTitle}
                        </p>
                        <p className="text-[13px] text-[var(--ink-secondary)]">
                          {del.assignedVolunteerName ?? del.ngoName} · {del.expectedWindow}
                        </p>
                      </div>
                      <StatusBadge tone={del.status === 'picked_up' ? 'active' : 'pending'}>
                        {del.status === 'picked_up' ? 'In transit' : 'Assigned / awaiting pickup'}
                      </StatusBadge>
                    </div>
                  ))}
                  {incomingCommitments.map(cmt => (
                    <div key={cmt.id} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
                      <div>
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {cmt.quantity} × {cmt.itemTitle}
                        </p>
                        <p className="text-[13px] text-[var(--ink-secondary)]">
                          Direct donor: {cmt.donorName} ({cmt.referenceNumber}) · {cmt.slotDate}, {cmt.slotTime}
                        </p>
                      </div>
                      <StatusBadge tone="pending">Promised</StatusBadge>
                    </div>
                  ))}
                </>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* MY REQUIREMENTS */}
      {activeTab === 'requirements' && (
        <div className="space-y-5">
          {requestFormOpen && (
            <Card variant="elevated" padding="lg">
              <CardHeader>
                <h2 className="type-h3 text-[var(--ink-primary)]">
                  {editingReqId ? 'Edit supply requirement' : 'Publish a new supply requirement'}
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setRequestFormOpen(false)}>
                  Cancel
                </Button>
              </CardHeader>
              <form onSubmit={submitRequirementForm} className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Item category
                    <select
                      value={formCategory}
                      onChange={e => setFormCategory(e.target.value as NeedCategory)}
                      className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                    >
                      {NEED_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Quantity needed *
                    <input
                      type="number"
                      min={1}
                      value={formQty}
                      onChange={e => setFormQty(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                    />
                  </label>
                </div>

                <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                  Specific item name *
                  <input
                    type="text"
                    required
                    value={formItemTitle}
                    onChange={e => setFormItemTitle(e.target.value)}
                    placeholder="e.g. Thermal sleeping mats or Adult jackets"
                    className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                  />
                </label>

                <div className="grid gap-4 sm:grid-cols-3">
                  <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Acceptable condition
                    <input
                      type="text"
                      value={formCondition}
                      onChange={e => setFormCondition(e.target.value)}
                      className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                    />
                  </label>
                  <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Urgency
                    <select
                      value={formUrgency}
                      onChange={e => setFormUrgency(e.target.value as NeedUrgency)}
                      className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                    >
                      <option value="normal">Normal</option>
                      <option value="urgent">Urgent</option>
                      <option value="critical">Critical</option>
                    </select>
                  </label>
                  <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                    Deadline
                    <input
                      type="text"
                      value={formDeadline}
                      onChange={e => setFormDeadline(e.target.value)}
                      className="mt-1.5 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 text-[14px]"
                    />
                  </label>
                </div>

                <label className="block text-[13.5px] font-medium text-[var(--ink-primary)]">
                  Optional description
                  <textarea
                    rows={2}
                    value={formDescription}
                    onChange={e => setFormDescription(e.target.value)}
                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3 text-[14px]"
                  />
                </label>

                <div className="flex justify-end">
                  <Button type="submit" variant="primary">
                    {editingReqId ? 'Save & update public listing' : 'Publish to Explore Needs'}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {requirements.map(req => {
            const open = remainingOpenForRequirement(req)
            return (
              <Card key={req.id}>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        tone={req.status === 'active' ? 'verified' : req.status === 'paused' ? 'pending' : 'neutral'}
                      >
                        {req.status === 'active' ? 'Active (Public)' : req.status === 'paused' ? 'Paused' : 'Closed'}
                      </StatusBadge>
                      <StatusBadge
                        tone={req.urgency === 'critical' ? 'critical' : req.urgency === 'urgent' ? 'urgent' : 'active'}
                      >
                        {req.urgency}
                      </StatusBadge>
                      <span className="font-mono text-[11.5px] text-[var(--ink-tertiary)]">v{req.version}</span>
                    </div>
                    <h3 className="mt-2 text-[18px] font-semibold text-[var(--ink-primary)]">{req.itemTitle}</h3>
                    <p className="text-[13px] text-[var(--ink-secondary)]">
                      {req.conditionAccepted} · {req.deadlineLabel}
                    </p>
                  </div>
                  <span className="font-mono text-[14px] font-semibold text-[var(--primary)]">{open} open</span>
                </CardHeader>

                <CardBody>
                  <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3 text-center sm:grid-cols-6">
                    <div>
                      <p className="text-[11px] text-[var(--ink-tertiary)]">Requested</p>
                      <p className="font-mono text-[15px] font-semibold">{req.requested}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--ink-tertiary)]">Promised</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--tertiary)]">{req.promised}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--ink-tertiary)]">Reserved</p>
                      <p className="font-mono text-[15px] font-semibold">{req.reserved}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--ink-tertiary)]">In transit</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--primary)]">{req.inTransit}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--ink-tertiary)]">Received</p>
                      <p className="font-mono text-[15px] font-semibold text-[var(--accent-mint)]">{req.received}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--ink-tertiary)]">Remaining</p>
                      <p className="font-mono text-[15px] font-semibold">{open}</p>
                    </div>
                  </div>

                  <ProgressBar
                    className="mt-3.5"
                    total={req.requested}
                    confirmed={req.received}
                    promised={req.promised + req.reserved + req.inTransit}
                    showLegend
                  />
                </CardBody>

                <CardFooter>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openEditRequestForm(req)} leftIcon={<Edit3 className="h-3.5 w-3.5" />}>
                      Edit
                    </Button>
                    {req.status === 'active' && (
                      <Button variant="ghost" size="sm" onClick={() => reviseRequirement(req.id, { status: 'paused' })} leftIcon={<PauseCircle className="h-3.5 w-3.5" />}>
                        Pause
                      </Button>
                    )}
                    {req.status === 'paused' && (
                      <Button variant="ghost" size="sm" onClick={() => reviseRequirement(req.id, { status: 'active' })} leftIcon={<PlayCircle className="h-3.5 w-3.5" />}>
                        Resume
                      </Button>
                    )}
                    {req.status !== 'closed' && (
                      <Button variant="ghost" size="sm" onClick={() => reviseRequirement(req.id, { status: 'closed' })} leftIcon={<XCircle className="h-3.5 w-3.5" />}>
                        Close
                      </Button>
                    )}
                  </div>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      {/* INCOMING DONATIONS */}
      {activeTab === 'incoming' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-[var(--ink-secondary)]">
              Confirm physical receipts to convert in-transit or promised units into received stock.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExternalFormOpen(o => !o)}
              leftIcon={<PackagePlus className="h-4 w-4" />}
            >
              Record off-platform donation
            </Button>
          </div>

          {externalFormOpen && (
            <Card variant="tinted" tint="sky">
              <CardHeader>
                <h2 className="type-h3 text-[var(--ink-primary)]">Record donation received outside Raahat</h2>
                <Button variant="ghost" size="sm" onClick={() => setExternalFormOpen(false)}>
                  Cancel
                </Button>
              </CardHeader>
              <form onSubmit={submitExternalDonation} className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block text-[13px] font-medium">
                  Requirement
                  <select
                    value={externalNeedId || requirements[0]?.id || ''}
                    onChange={e => setExternalNeedId(e.target.value)}
                    className="mt-1 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  >
                    {requirements.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.itemTitle}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[13px] font-medium">
                  Source / Donor note
                  <input
                    type="text"
                    value={externalSource}
                    onChange={e => setExternalSource(e.target.value)}
                    className="mt-1 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  />
                </label>
                <label className="block text-[13px] font-medium">
                  Usable quantity received
                  <input
                    type="number"
                    min={1}
                    value={externalQty}
                    onChange={e => setExternalQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full min-h-[42px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                  />
                </label>
                <div className="sm:col-span-3 flex justify-end">
                  <Button type="submit" variant="primary" size="sm">
                    Save &amp; recalculate need
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* NGO / Volunteer Deliveries */}
          {incomingDeliveries.map(del => (
            <Card key={del.id}>
              <CardHeader>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={del.status === 'picked_up' ? 'active' : 'pending'}>
                      {del.status === 'picked_up' ? 'In transit' : 'Awaiting pickup at hub'}
                    </StatusBadge>
                    <span className="text-[12.5px] text-[var(--ink-tertiary)]">{del.ngoName}</span>
                  </div>
                  <h3 className="mt-2 text-[17px] font-semibold text-[var(--ink-primary)]">
                    {del.quantity} × {del.itemTitle}
                  </h3>
                  <p className="text-[13.5px] text-[var(--ink-secondary)]">
                    Carrier: <strong className="text-[var(--ink-primary)]">{del.assignedVolunteerName ?? 'Pending volunteer'}</strong> ·{' '}
                    {del.expectedWindow}
                  </p>
                </div>
              </CardHeader>

              {detailKey === del.id && (
                <CardBody className="rounded-[var(--radius-sm)] bg-[var(--surface-container-low)] p-3 text-[13px] text-[var(--ink-secondary)]">
                  {del.handoverInstructions}
                </CardBody>
              )}

              {confirmingKey?.kind === 'delivery' && confirmingKey.id === del.id && (
                <form onSubmit={submitConfirmReceipt} className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-4">
                  <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    Confirm physical receipt (expected {del.quantity} · OTP hint: <span className="font-mono">{del.handoffOtp}</span>)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <label className="text-[12.5px] font-medium">
                      Single-use OTP *
                      <input
                        type="text"
                        required
                        value={otpInput}
                        onChange={e => setOtpInput(e.target.value)}
                        placeholder="6-digit OTP"
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 font-mono"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Usable received
                      <input
                        type="number"
                        min={0}
                        value={usableInput}
                        onChange={e => setUsableInput(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Damaged / unusable
                      <input
                        type="number"
                        min={0}
                        value={damagedInput}
                        onChange={e => setDamagedInput(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Note (optional)
                      <input
                        type="text"
                        value={receiptNote}
                        onChange={e => setReceiptNote(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setConfirmingKey(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm">
                      Confirm receipt
                    </Button>
                  </div>
                </form>
              )}

              {reportingDeliveryId === del.id && (
                <div className="mt-4 space-y-3">
                  <form onSubmit={submitReportIssue} className="flex flex-wrap gap-2 rounded-[var(--radius-md)] bg-[var(--error-bg)]/40 p-3">
                    <input
                      type="text"
                      required
                      value={issueText}
                      onChange={e => setIssueText(e.target.value)}
                      placeholder="Describe discrepancy or failed handoff…"
                      className="flex-1 min-w-[200px] min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 text-[13.5px]"
                    />
                    <Button type="submit" variant="danger" size="sm">
                      Submit issue
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setReportingDeliveryId(null)}>
                      Cancel
                    </Button>
                  </form>
                  <IssueReportForm
                    targetName={del.ngoName}
                    referenceId={del.id}
                    defaultCategory="missing_items"
                    onClose={() => setReportingDeliveryId(null)}
                  />
                </div>
              )}

              <CardFooter>
                <Button variant="ghost" size="sm" onClick={() => setDetailKey(k => (k === del.id ? null : del.id))}>
                  {detailKey === del.id ? 'Hide details' : 'View Details'}
                </Button>
                {del.status === 'picked_up' && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setReportingDeliveryId(del.id)}
                      leftIcon={<AlertTriangle className="h-3.5 w-3.5" />}
                    >
                      Report Issue
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setConfirmingKey({ kind: 'delivery', id: del.id })
                        setUsableInput(del.quantity)
                        setDamagedInput(0)
                        setReceiptNote('')
                        setOtpInput('')
                      }}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    >
                      Confirm Receipt
                    </Button>
                  </div>
                )}
              </CardFooter>
            </Card>
          ))}

          {/* Direct Donor Commitments */}
          {incomingCommitments.map(cmt => (
            <Card key={cmt.id}>
              <CardHeader>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone="pending">Direct donor promise</StatusBadge>
                    <span className="font-mono text-[12px] text-[var(--primary)]">{cmt.referenceNumber}</span>
                  </div>
                  <h3 className="mt-2 text-[17px] font-semibold text-[var(--ink-primary)]">
                    {cmt.quantity} × {cmt.itemTitle}
                  </h3>
                  <p className="text-[13.5px] text-[var(--ink-secondary)]">
                    From <strong className="text-[var(--ink-primary)]">{cmt.donorName}</strong> · {cmt.slotDate}, {cmt.slotTime}
                  </p>
                </div>
              </CardHeader>

              {confirmingKey?.kind === 'commitment' && confirmingKey.id === cmt.id && (
                <form onSubmit={submitConfirmReceipt} className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--tint-sky)] p-4">
                  <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    Confirm direct donor receipt (promised {cmt.quantity} · OTP hint: <span className="font-mono">{cmt.handoffOtp}</span>)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <label className="text-[12.5px] font-medium">
                      Single-use OTP *
                      <input
                        type="text"
                        required
                        value={otpInput}
                        onChange={e => setOtpInput(e.target.value)}
                        placeholder="6-digit OTP"
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 font-mono"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Usable received
                      <input
                        type="number"
                        min={0}
                        value={usableInput}
                        onChange={e => setUsableInput(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Damaged
                      <input
                        type="number"
                        min={0}
                        value={damagedInput}
                        onChange={e => setDamagedInput(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                    <label className="text-[12.5px] font-medium">
                      Note
                      <input
                        type="text"
                        value={receiptNote}
                        onChange={e => setReceiptNote(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setConfirmingKey(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm">
                      Confirm physical receipt
                    </Button>
                  </div>
                </form>
              )}

              <CardFooter>
                <span className="text-[12.5px] text-[var(--ink-tertiary)]">Direct reception desk drop-off</span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setConfirmingKey({ kind: 'commitment', id: cmt.id })
                    setUsableInput(cmt.quantity)
                    setDamagedInput(0)
                    setReceiptNote('')
                    setOtpInput('')
                  }}
                  leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                >
                  Confirm Receipt
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* DONATION HISTORY */}
      {activeTab === 'history' && (
        <Card>
          <CardHeader>
            <h2 className="type-h3 text-[var(--ink-primary)]">Confirmed receipt log ({shelterHistory.length})</h2>
          </CardHeader>
          <CardBody className="divide-y divide-[var(--border-subtle)]">
            {shelterHistory.map(item => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[var(--ink-primary)]">
                      {item.usableQuantity} × {item.itemTitle}
                    </p>
                    <StatusBadge tone={item.sourceType === 'outside_raahat' ? 'neutral' : 'verified'}>
                      {item.sourceType === 'outside_raahat' ? 'Outside Raahat' : 'Verified receipt'}
                    </StatusBadge>
                  </div>
                  <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                    {item.sourceLabel} · {item.recordedAt}
                    {item.note ? ` · ${item.note}` : ''}
                  </p>
                </div>
                {item.damagedQuantity > 0 && <StatusBadge tone="urgent">{item.damagedQuantity} damaged</StatusBadge>}
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {/* ORGANISATION PROFILE */}
      {activeTab === 'profile' && (
        <Card>
          <CardHeader>
            <div>
              <h2 className="type-h3 text-[var(--ink-primary)]">{shelterName}</h2>
              <p className="text-[13.5px] text-[var(--ink-secondary)]">{shelterProfile.area}</p>
            </div>
            <VerificationBadge
              status={shelterProfile.verificationStatus ?? (shelterProfile.verified ? 'verified' : 'pending_verification')}
            />
          </CardHeader>
          <CardBody className="space-y-2.5 text-[14px] text-[var(--ink-secondary)]">
            <p>
              <strong className="text-[var(--ink-primary)]">Receiving hours:</strong> {shelterProfile.directDeliveryHours}
            </p>
            <p>
              <strong className="text-[var(--ink-primary)]">Condition policy:</strong> {shelterProfile.conditionPolicy}
            </p>
            <p>
              <strong className="text-[var(--ink-primary)]">Authorised partner NGOs:</strong>{' '}
              {shelterProfile.partnerNgos.map(p => p.name).join(', ')}
            </p>
          </CardBody>
        </Card>
      )}
    </DashboardShell>
  )
}
