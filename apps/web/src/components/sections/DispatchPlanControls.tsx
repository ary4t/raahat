import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ITEM_CATALOG, itemShortLabel, type Item, type Urgency } from '@raahat/workflow'
import type {
  BundleDiscrepancy,
  CombinedPreviewResult,
  CutoffAssessment,
  DetourOffer,
  DispatchRoute,
  DonorPledgeStatusResult,
  ExceptionItem,
  HandoffInspection,
  MatchRanking,
  OrgMemberSummary,
  ReconciliationSummary,
  ShiftExportResult,
  Snapshot,
  SplitPlan,
  SplitPreviewResult,
} from '../../cloud.ts'
import { fieldText, translateCustodyStatus, type DispatchLocale } from '../../lib/i18n.ts'
import { MagneticButton } from '../ui/MagneticButton.tsx'

function readDraftValue(draftKey: string | undefined): string | null {
  if (!draftKey) return null
  try {
    return localStorage.getItem(draftKey)
  } catch {
    return null
  }
}

function writeDraftValue(draftKey: string | undefined, value: string | null) {
  if (!draftKey) return
  try {
    if (value == null) localStorage.removeItem(draftKey)
    else localStorage.setItem(draftKey, value)
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
}

const URGENCY_OPTIONS: Array<{ value: Urgency; label: string }> = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
]

export function ReviseRequestForm({ current, currentUrgency = 'NORMAL', received, blocked, itemLabel = 'supplies', draftKey, onRevise }: {
  current: number
  currentUrgency?: Urgency
  received: number
  blocked: boolean
  itemLabel?: string
  draftKey?: string
  onRevise: (total: number, urgency?: Urgency) => void
}) {
  const [draft, setDraft] = useState<string | null>(() => {
    const saved = readDraftValue(draftKey)
    if (!saved) return null
    try {
      const parsed = JSON.parse(saved) as { draft?: string | null }
      return typeof parsed.draft === 'string' ? parsed.draft : null
    } catch {
      return null
    }
  })
  const [urgency, setUrgency] = useState<Urgency>(() => {
    const saved = readDraftValue(draftKey)
    if (!saved) return currentUrgency
    try {
      const parsed = JSON.parse(saved) as { urgency?: Urgency }
      return parsed.urgency ?? currentUrgency
    } catch {
      return currentUrgency
    }
  })
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  useEffect(() => {
    if (draft == null && urgency === currentUrgency) writeDraftValue(draftKey, null)
    else writeDraftValue(draftKey, JSON.stringify({ draft, urgency }))
  }, [draft, draftKey, urgency, currentUrgency])
  const value = draft ?? String(current)
  const validate = () => {
    const quantity = Number(value)
    if (value.trim() === '' || !Number.isSafeInteger(quantity) || quantity < received || quantity > 2_147_483_647) {
      return `Enter a whole number from ${received} to 2,147,483,647.`
    }
    return quantity === current && urgency === currentUrgency ? 'Change the requested total or urgency level.' : ''
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    const message = validate()
    setError(message)
    if (message) {
      input.current?.focus()
      return
    }
    writeDraftValue(draftKey, null)
    onRevise(Number(value), urgency)
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-[14px] font-semibold">Requested total</label>
        <div className="flex items-center gap-1" role="group" aria-label="Request urgency">
          {URGENCY_OPTIONS.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setUrgency(opt.value)
                setError('')
              }}
              className={`min-h-[28px] rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                urgency === opt.value
                  ? opt.value === 'CRITICAL'
                    ? 'border-[var(--accent-coral)] bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                    : 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <input
          ref={input}
          id={id}
          name="requestedTotal"
          type="number"
          required
          min={received}
          max={2_147_483_647}
          step={1}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          onChange={event => {
            setDraft(event.target.value)
            setError('')
          }}
          onBlur={() => setError(draft === null || (value === String(current) && urgency === currentUrgency) ? '' : validate())}
          className="w-32 min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-2 tabular-nums text-[var(--ink-primary)]"
        />
        <button type="submit" disabled={blocked} className="min-h-[44px] rounded-[8px] bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
          Update request
        </button>
      </div>
      <p id={`${id}-help`} role={error ? 'alert' : undefined} className={`text-sm ${error ? 'text-[var(--error-ink)]' : 'text-[var(--ink-secondary)]'}`}>
        {error || `Include any ${itemLabel} the shelter has already received.`}
      </p>
    </form>
  )
}

export function SplitControls({
  version,
  blocked,
  itemLabel = 'supplies',
  surplus = 0,
  fullCancellation = false,
  shelterLabel = 'current shelter',
  relayStatus = null,
  detourOffer = null,
  shelterName,
  onPreview,
  onAccept,
  onRequestRelay,
  onRequestDetourConfirm,
}: {
  version: number
  blocked: boolean
  itemLabel?: string
  surplus?: number
  fullCancellation?: boolean
  shelterLabel?: string
  relayStatus?: 'requested' | 'refused' | 'stored' | null
  detourOffer?: DetourOffer | null
  shelterName: (id: string) => string
  onPreview: () => Promise<SplitPreviewResult>
  onAccept: (plan: SplitPlan) => void
  onRequestRelay?: () => void
  onRequestDetourConfirm?: (bundleId: string, destinationShelterId: string) => void
}) {
  const [plan, setPlan] = useState<SplitPlan | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const stale = Boolean(plan && plan.version !== version)

  const preview = async () => {
    setLoading(true)
    setMessage('')
    setPlan(null)
    try {
      const result = await onPreview()
      if (result.ok && result.plan) setPlan(result.plan)
      else setMessage(result.message || 'Could not prepare a split or reroute plan.')
    } catch {
      setMessage('Could not preview the plan. Check the connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      {plan && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(plan.sourceQuantity === 0
            ? [[plan.destinationShelterId, plan.destinationQuantity]] as const
            : [
                [plan.sourceShelterId, plan.sourceQuantity],
                [plan.destinationShelterId, plan.destinationQuantity],
              ] as const
          ).map(([shelterId, quantity]) => (
            <div key={shelterId} className="rounded-[8px] bg-[var(--surface-container-lowest)] p-3">
              <dt className="text-sm text-[var(--ink-secondary)]">{shelterName(shelterId)}</dt>
              <dd className="font-semibold tabular-nums">
                {quantity} {itemLabel}
                {plan.sourceQuantity === 0 && ' (full reroute)'}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {stale && <p role="status" className="text-sm">The ledger changed. Refresh the plan before accepting.</p>}
      {message && <p role="alert" className="text-sm text-[var(--error-ink)]">{message}</p>}
      {relayStatus === 'requested' && (
        <p role="status" className="rounded-[8px] bg-[var(--tint-sky)] px-3 py-2 text-sm text-[var(--ink-primary)]">
          Relay requested: waiting for {shelterLabel} manager to accept holding {surplus} {itemLabel} (or accept a direct split below).
        </p>
      )}
      {relayStatus === 'refused' && (
        <p role="status" className="rounded-[8px] bg-[var(--tint-amber)] px-3 py-2 text-sm text-[var(--ink-primary)]">
          {shelterLabel} declined extra storage. Keep all {itemLabel} in your custody, use Direct Split, or contact the coordinator.
        </p>
      )}
      {detourOffer && (
        <p role="status" className="rounded-[8px] bg-[var(--tint-sky)] px-3 py-2 text-sm text-[var(--ink-primary)]">
          Detour check with {shelterName(detourOffer.shelterId)} ({detourOffer.quantity} {itemLabel}):{' '}
          <strong className="font-mono">{detourOffer.status}</strong>
          {detourOffer.reason ? ` — ${detourOffer.reason}` : ''}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {plan && !stale ? (
          <>
            <MagneticButton disabled={blocked} onClick={() => onAccept(plan)} variant="primary" className="!min-h-[44px]">
              {plan.sourceQuantity === 0 ? `Accept full reroute to ${shelterName(plan.destinationShelterId)}` : 'Accept split'}
            </MagneticButton>
            {onRequestDetourConfirm && detourOffer?.status !== 'accepted' && (
              <MagneticButton
                disabled={blocked}
                onClick={() => onRequestDetourConfirm(plan.bundleId, plan.destinationShelterId)}
                variant="secondary"
                className="!min-h-[44px]"
              >
                Ask {shelterName(plan.destinationShelterId)} to confirm
              </MagneticButton>
            )}
          </>
        ) : (
          <MagneticButton disabled={blocked || loading} onClick={() => void preview()} variant="primary" className="!min-h-[44px]">
            {loading
              ? 'Loading plan…'
              : stale || message
                ? (fullCancellation ? 'Refresh reroute plan' : 'Refresh split plan')
                : (fullCancellation ? 'Preview full reroute' : 'Preview split')}
          </MagneticButton>
        )}
        {onRequestRelay && surplus > 0 && !fullCancellation && relayStatus !== 'requested' && (
          <MagneticButton disabled={blocked} onClick={onRequestRelay} variant="secondary" className="!min-h-[44px]">
            Request relay via {shelterLabel}
          </MagneticButton>
        )}
      </div>
    </div>
  )
}

export function RelayStorageControls({
  blocked,
  retained,
  surplus,
  itemLabel = 'supplies',
  shelterLabel,
  onConfirm,
  onRefuse,
}: {
  blocked: boolean
  retained: number
  surplus: number
  itemLabel?: string
  shelterLabel: string
  onConfirm: () => void
  onRefuse: () => void
}) {
  return (
    <div role="region" aria-label="Relay storage review" className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--tint-sky)] p-3.5">
      <p className="text-sm font-medium text-[var(--ink-primary)]">
        Volunteer requested a relay handoff at {shelterLabel}: record <strong>{retained} {itemLabel}</strong> against your request and hold{' '}
        <strong>{surplus} transferable {itemLabel}</strong> for another volunteer.
      </p>
      <div className="flex flex-wrap gap-2">
        <MagneticButton disabled={blocked} onClick={onConfirm} variant="primary" className="!min-h-[44px]">
          Accept {retained} + store {surplus} for relay
        </MagneticButton>
        <MagneticButton disabled={blocked} onClick={onRefuse} variant="secondary" className="!min-h-[44px]">
          Decline extra storage
        </MagneticButton>
      </div>
    </div>
  )
}

const FAILURE_REASONS = ['Shelter closed', 'Access blocked', 'Refused delivery', 'Damaged in transit'] as const

export function FailedHandoffForm({
  blocked,
  draftKey,
  onReport,
}: {
  blocked: boolean
  draftKey?: string
  onReport: (reason: string) => void
}) {
  const [reason, setReason] = useState(() => readDraftValue(draftKey) ?? 'Shelter closed')
  const [error, setError] = useState('')
  const id = useId()

  useEffect(() => {
    if (reason === 'Shelter closed') writeDraftValue(draftKey, null)
    else writeDraftValue(draftKey, reason)
  }, [draftKey, reason])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('Enter why the delivery could not be completed.')
      return
    }
    setError('')
    writeDraftValue(draftKey, null)
    onReport(trimmed)
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <div className="text-[13px] font-semibold text-[var(--ink-primary)]">Could not hand off at shelter?</div>
      <div className="flex flex-wrap gap-1.5">
        {FAILURE_REASONS.map(preset => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              setReason(preset)
              setError('')
            }}
            className={`min-h-[32px] rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
              reason === preset
                ? 'border-[var(--accent-coral)] bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="sr-only">Failure reason</label>
        <input
          id={id}
          name="returnReason"
          type="text"
          maxLength={120}
          value={reason}
          onChange={e => {
            setReason(e.target.value)
            setError('')
          }}
          placeholder="Reason (e.g. Shelter closed)"
          className="min-h-[44px] w-full min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm text-[var(--ink-primary)] sm:w-auto sm:min-w-[180px]"
        />
        <button
          type="submit"
          disabled={blocked}
          className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer transition-colors hover:border-[var(--accent-coral)] hover:text-[var(--accent-coral)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Report failed handoff
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-[var(--error-ink)]">{error}</p>}
    </form>
  )
}

export function VerifyReturnForm({
  total,
  itemLabel = 'supplies',
  returnReason,
  blocked,
  draftKey,
  onVerify,
}: {
  total: number
  itemLabel?: string
  returnReason?: string | null
  blocked: boolean
  draftKey?: string
  onVerify: (usableQuantity: number) => void
}) {
  const [draft, setDraft] = useState(() => readDraftValue(draftKey) ?? String(total))
  const [error, setError] = useState('')
  const id = useId()
  useEffect(() => {
    if (draft === String(total)) writeDraftValue(draftKey, null)
    else writeDraftValue(draftKey, draft)
  }, [draft, draftKey, total])
  const usable = Number(draft)
  const valid = draft.trim() !== '' && Number.isSafeInteger(usable) && usable >= 0 && usable <= total

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    if (!valid) {
      setError(`Enter usable returned units between 0 and ${total}.`)
      return
    }
    setError('')
    writeDraftValue(draftKey, null)
    onVerify(usable)
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] p-3.5">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-[var(--ink-primary)]">
          Return pending ({total} {itemLabel}) · {returnReason || 'Failed handoff'}
        </p>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Inspect physical condition at the collection point before returning stock to available inventory.
        </p>
      </div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[var(--ink-primary)]">
        Usable {itemLabel} returned (0 – {total})
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          name="returnedQuantity"
          type="number"
          min={0}
          max={total}
          step={1}
          value={draft}
          onChange={e => {
            setDraft(e.target.value)
            setError('')
          }}
          className="w-28 min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-2 tabular-nums text-[var(--ink-primary)]"
        />
        <MagneticButton type="submit" disabled={blocked} variant="primary" className="!min-h-[44px]">
          Verify physical return
        </MagneticButton>
      </div>
      <p role={error ? 'alert' : 'status'} className={`text-sm tabular-nums ${error ? 'text-[var(--error-ink)]' : 'text-[var(--ink-secondary)]'}`}>
        {error || `Damaged / written off: ${valid ? total - usable : 0} ${itemLabel}`}
      </p>
    </form>
  )
}

export function NetworkExpansionControls({
  blocked,
  pointsCount,
  sheltersCount,
  onAddPoint,
  onAddShelter,
}: {
  blocked: boolean
  pointsCount: number
  sheltersCount: number
  onAddPoint: (hubName: string) => void
  onAddShelter: (hubName: string, distanceKm: number, managerGroup: 'ShelterManager' | 'ShelterManagerB') => void
}) {
  const [mode, setMode] = useState<'closed' | 'point' | 'shelter'>('closed')
  const [hubName, setHubName] = useState('')
  const [distance, setDistance] = useState('1.8')
  const [group, setGroup] = useState<'ShelterManager' | 'ShelterManagerB'>('ShelterManager')
  const [error, setError] = useState('')

  const submitPoint = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (blocked) return
    const trimmed = hubName.trim()
    if (trimmed.length < 2 || trimmed.length > 60) {
      setError('Enter a hub name between 2 and 60 characters.')
      return
    }
    setError('')
    onAddPoint(trimmed)
    setHubName('')
    setMode('closed')
  }

  const submitShelter = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (blocked) return
    const trimmed = hubName.trim()
    const dist = Number(distance)
    if (trimmed.length < 2 || trimmed.length > 60) {
      setError('Enter a shelter name between 2 and 60 characters.')
      return
    }
    if (!Number.isFinite(dist) || dist < 0.1 || dist > 100) {
      setError('Enter distance between 0.1 and 100 km.')
      return
    }
    setError('')
    onAddShelter(trimmed, dist, group)
    setHubName('')
    setMode('closed')
  }

  return (
    <div className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-semibold text-[var(--ink-secondary)]">
          Network: {pointsCount} hubs · {sheltersCount} shelters
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={blocked || pointsCount >= 8}
            onClick={() => {
              setMode(m => (m === 'point' ? 'closed' : 'point'))
              setHubName('')
              setError('')
            }}
            className="min-h-[34px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
          >
            + Add hub
          </button>
          <button
            type="button"
            disabled={blocked || sheltersCount >= 8}
            onClick={() => {
              setMode(m => (m === 'shelter' ? 'closed' : 'shelter'))
              setHubName('')
              setError('')
            }}
            className="min-h-[34px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
          >
            + Add shelter
          </button>
        </div>
      </div>

      {mode === 'point' && (
        <form onSubmit={submitPoint} className="space-y-2 pt-1">
          <div className="flex flex-wrap gap-2">
            <input
              id="network-hub-name"
              name="hubName"
              type="text"
              value={hubName}
              onChange={e => { setHubName(e.target.value); setError('') }}
              placeholder="e.g. Railway Station Relief Yard"
              aria-label="New collection hub name"
              className="min-h-[40px] w-full min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm sm:w-auto sm:min-w-[180px]"
            />
            <button type="submit" disabled={blocked} className="min-h-[40px] rounded-[8px] bg-[var(--primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--on-primary)] cursor-pointer">
              Add hub
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-[var(--error-ink)]">{error}</p>}
        </form>
      )}

      {mode === 'shelter' && (
        <form onSubmit={submitShelter} className="space-y-2 pt-1">
          <div className="flex flex-wrap gap-2">
            <input
              id="network-shelter-name"
              name="shelterName"
              type="text"
              value={hubName}
              onChange={e => { setHubName(e.target.value); setError('') }}
              placeholder="e.g. Metro Overpass Shelter"
              aria-label="New shelter name"
              className="min-h-[40px] w-full min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm sm:w-auto sm:min-w-[180px]"
            />
            <input
              id="network-shelter-distance"
              name="distanceKm"
              type="number"
              step="0.1"
              min="0.1"
              max="100"
              value={distance}
              onChange={e => { setDistance(e.target.value); setError('') }}
              aria-label="Estimated distance in km"
              title="Manual road distance estimate (km)"
              className="w-28 min-h-[40px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1.5 text-sm tabular-nums"
            />
            <span className="self-center font-mono text-[11px] text-[var(--ink-tertiary)]">est. km</span>
            <select
              id="network-shelter-group"
              name="managerGroup"
              aria-label="Authorized manager group"
              value={group}
              onChange={e => setGroup(e.target.value as 'ShelterManager' | 'ShelterManagerB')}
              className="min-h-[40px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1.5 text-sm"
            >
              <option value="ShelterManager">Manager A group</option>
              <option value="ShelterManagerB">Manager B group</option>
            </select>
            <button type="submit" disabled={blocked} className="min-h-[40px] rounded-[8px] bg-[var(--primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--on-primary)] cursor-pointer">
              Authorize
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-[var(--error-ink)]">{error}</p>}
        </form>
      )}
    </div>
  )
}

export function MatchRankingsPanel({
  bundleId,
  activeShelterId,
  rankings,
  canOverride,
  blocked,
  onSelectShelter,
  onOverride,
}: {
  bundleId: string
  activeShelterId: string
  rankings: MatchRanking[]
  canOverride: boolean
  blocked: boolean
  onSelectShelter: (shelterId: string) => void
  onOverride?: (bundleId: string, shelterId: string, reason?: string) => void
}) {
  const [overrideReason, setOverrideReason] = useState('')
  if (rankings.length === 0) return null
  return (
    <div className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
          Smart match ranking · {bundleId}
        </span>
        <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
          Open window · Item · Urgency → ETA
        </span>
      </div>
      {canOverride && onOverride && (
        <input
          type="text"
          maxLength={80}
          value={overrideReason}
          onChange={e => setOverrideReason(e.target.value)}
          placeholder="Optional coordinator override reason (e.g. Gate open now)"
          aria-label="Coordinator override reason"
          className="min-h-[40px] w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)]"
        />
      )}
      <div className="space-y-1.5">
        {rankings.map(item => (
          <div
            key={item.shelterId}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-[13px] ${
              item.rank === 1
                ? 'border-[var(--primary)] bg-[var(--tint-sky)]'
                : item.eligible
                  ? 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-container)] opacity-85'
            }`}
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                <span className="font-mono text-[11.5px] tabular-nums">
                  {item.rank != null ? `#${item.rank}` : '—'}
                </span>
                <span>{item.shelterName}</span>
                {item.urgency !== 'NORMAL' && (
                  <span className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                    item.urgency === 'CRITICAL'
                      ? 'bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                      : 'bg-[var(--tint-amber)] text-[var(--tertiary)]'
                  }`}>
                    {item.urgency}
                  </span>
                )}
                <span className="font-mono text-[11px] text-[var(--ink-tertiary)] tabular-nums">
                  {item.estMinutes ? `~${item.estMinutes}m` : `~${item.distanceKm} km est.`} · {item.distanceKm} km
                </span>
              </div>
              <p className="text-[12px] text-[var(--ink-secondary)]">{item.reason}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {item.eligible && item.shelterId !== activeShelterId && (
                <button
                  type="button"
                  onClick={() => onSelectShelter(item.shelterId)}
                  className="min-h-[44px] rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--primary)] cursor-pointer hover:border-[var(--primary)]"
                >
                  Select →
                </button>
              )}
              {canOverride && onOverride && item.eligible && item.rank !== 1 && (
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => onOverride(bundleId, item.shelterId, overrideReason)}
                  className="min-h-[44px] rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)] disabled:opacity-50"
                >
                  Pin priority
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function YardRepackForm({
  total,
  itemLabel = 'supplies',
  blocked,
  draftKey,
  onRepack,
}: {
  total: number
  itemLabel?: string
  blocked: boolean
  draftKey?: string
  onRepack: (splitQuantity: number) => void
}) {
  const defaultDraft = String(Math.floor(total / 2))
  const [draft, setDraft] = useState(() => readDraftValue(draftKey) ?? defaultDraft)
  const [error, setError] = useState('')
  const id = useId()
  useEffect(() => {
    if (draft === defaultDraft) writeDraftValue(draftKey, null)
    else writeDraftValue(draftKey, draft)
  }, [defaultDraft, draft, draftKey])
  if (total < 2) return null
  const splitQty = Number(draft)
  const valid = draft.trim() !== '' && Number.isSafeInteger(splitQty) && splitQty >= 1 && splitQty < total

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (blocked) return
    if (!valid) {
      setError(`Enter a split quantity between 1 and ${total - 1}.`)
      return
    }
    setError('')
    writeDraftValue(draftKey, null)
    onRepack(splitQty)
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <label htmlFor={id} className="block text-[13px] font-semibold text-[var(--ink-primary)]">
        Split yard bundle before pickup ({total} {itemLabel})
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          name="splitQuantity"
          type="number"
          min={1}
          max={total - 1}
          step={1}
          value={draft}
          onChange={e => { setDraft(e.target.value); setError('') }}
          className="w-24 min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 tabular-nums text-sm"
        />
        <button type="submit" disabled={blocked} className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50">
          Split {valid ? `${splitQty} + ${total - splitQty}` : 'bundle'}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-[var(--error-ink)]">{error}</p>}
    </form>
  )
}

export function OrphanSurplusControls({
  surplus,
  itemLabel = 'supplies',
  fullCancellation = false,
  canRouteToBuffer,
  blocked,
  onRouteToBuffer,
}: {
  surplus: number
  itemLabel?: string
  fullCancellation?: boolean
  canRouteToBuffer: boolean
  blocked: boolean
  onRouteToBuffer?: () => void
}) {
  return (
    <div className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] p-3.5">
      <p className="text-sm font-medium text-[var(--ink-primary)]">
        {fullCancellation
          ? `Order cancelled: no compatible shelter can take all ${surplus} ${itemLabel}.`
          : `Unmatched surplus: no other shelter needs all ${surplus} ${itemLabel} right now.`}
      </p>
      {canRouteToBuffer && onRouteToBuffer ? (
        <>
          <p className="text-[12.5px] text-[var(--ink-secondary)]">
            Supervised return keeps custody with the driver as <span className="font-mono font-semibold">return-pending</span> and blocks new claims until yard count is verified.
          </p>
          <MagneticButton disabled={blocked} onClick={onRouteToBuffer} variant="primary" className="!min-h-[44px]">
            Assign {surplus} as return-pending to yard
          </MagneticButton>
        </>
      ) : (
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Use <strong>Report failed handoff</strong> below to record a supervised return, or ask the coordinator to assign return-pending to yard. Stock stays in your custody until counted.
        </p>
      )}
    </div>
  )
}

export function ReconciliationPanel({
  summary,
  damagedTotal,
  missingTotal = 0,
  disputedTotal = 0,
  cloudMode,
}: {
  summary: ReconciliationSummary
  damagedTotal: number
  missingTotal?: number
  disputedTotal?: number
  cloudMode: boolean
}) {
  const { groups, shelterNeeds } = summary
  const totalsByBucket = groups.reduce(
    (acc, g) => ({
      available: acc.available + g.states.available,
      reserved: acc.reserved + g.states.reserved,
      inTransit: acc.inTransit + g.states.inTransit,
      returnPending: acc.returnPending + g.states.returnPending,
      delivered: acc.delivered + g.states.delivered,
    }),
    { available: 0, reserved: 0, inTransit: 0, returnPending: 0, delivered: 0 },
  )
  const grandTotal =
    totalsByBucket.available +
    totalsByBucket.reserved +
    totalsByBucket.inTransit +
    totalsByBucket.returnPending +
    totalsByBucket.delivered +
    damagedTotal +
    missingTotal +
    disputedTotal
  const primaryNextOwner = groups.find(g => g.nextAction !== 'All units reconciled')?.nextAction ?? 'All units reconciled'

  return (
    <section
      aria-label="Live unit reconciliation"
      className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-[14px] font-bold text-[var(--ink-primary)]">Live unit reconciliation</h3>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            Every unit accounted at a glance · Pending returns stay excluded from incoming and available stock
          </p>
        </div>
        <span className={`rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
          cloudMode
            ? 'bg-[var(--tint-mint)] text-[var(--accent-mint)]'
            : 'bg-[var(--tint-peach)] text-[var(--accent-coral)]'
        }`}>
          {cloudMode ? 'AWS live ledger' : 'Local simulation (browser only)'}
        </span>
      </div>

      {groups.length > 0 && (
        <div className="grid gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] p-3 text-[12px] sm:grid-cols-3">
          <div>
            <p className="type-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-tertiary)]">
              Where are all {grandTotal} units?
            </p>
            <p className="mt-1 font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
              {totalsByBucket.delivered} received · {totalsByBucket.inTransit + totalsByBucket.returnPending} with driver ·{' '}
              {totalsByBucket.available + totalsByBucket.reserved} yard · {damagedTotal} damaged
              {missingTotal + disputedTotal > 0 ? ` · ${missingTotal + disputedTotal} unresolved` : ''}
            </p>
          </div>
          <div>
            <p className="type-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-tertiary)]">
              Remaining shelter need
            </p>
            <p className="mt-1 font-semibold text-[var(--ink-primary)] tabular-nums">
              {shelterNeeds.some(s => s.needed > 0)
                ? shelterNeeds.filter(s => s.needed > 0).map(s => `${s.shelterId} still needs ${s.needed}`).join(' · ')
                : 'All open needs met'}
            </p>
          </div>
          <div>
            <p className="type-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-tertiary)]">
              Who acts next?
            </p>
            <p className="mt-1 font-semibold text-[var(--primary)]">{primaryNextOwner}</p>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        <p className="text-[13px] text-[var(--ink-secondary)]">
          Register checked yard stock to see leaf-level bundle custody, latest committed event, and unit totals here.
        </p>
      ) : (
        <div className="space-y-3">
          {groups.map(group => {
            const label = itemShortLabel(group.item)
            return (
              <div
                key={group.rootId}
                className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    <span className="font-mono text-[var(--primary)]">{group.rootId}</span> · {group.pointName} · {label}
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[11px] font-semibold tabular-nums">
                    <span className="rounded-[5px] bg-[var(--tint-sky)] px-2 py-0.5 text-[var(--primary)]">Avail {group.states.available}</span>
                    <span className="rounded-[5px] bg-[var(--tint-amber)] px-2 py-0.5 text-[var(--tertiary)]">Res {group.states.reserved}</span>
                    <span className="rounded-[5px] bg-[var(--tint-lavender)] px-2 py-0.5 text-[var(--accent-violet)]">Transit {group.states.inTransit}</span>
                    {group.states.returnPending > 0 && (
                      <span className="rounded-[5px] bg-[var(--tint-amber)] px-2 py-0.5 text-[var(--accent-coral)]">Return {group.states.returnPending}</span>
                    )}
                    <span className="rounded-[5px] bg-[var(--tint-mint)] px-2 py-0.5 text-[var(--accent-mint)]">Recv {group.states.delivered}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  {group.leaves.map(leaf => (
                    <div
                      key={leaf.bundleId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2.5 py-1.5 text-[12px]"
                    >
                      <span className="font-mono font-semibold text-[var(--ink-primary)] tabular-nums">
                        {leaf.bundleId} · {leaf.quantity} {label} · <span className="text-[var(--primary)]">{leaf.status}</span>
                      </span>
                      <span className="text-[var(--ink-secondary)]">
                        Holder: <strong className="text-[var(--ink-primary)]">{leaf.holder}</strong> · {leaf.location}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[12px]">
                  <span className="text-[var(--ink-secondary)]">
                    Last confirmed: <strong className="text-[var(--ink-primary)]">{group.lastEvent?.label ?? 'Registered'}</strong>
                  </span>
                  <span className="rounded-full bg-[var(--tint-sky)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--primary)]">
                    Next: {group.nextAction}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {shelterNeeds.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[12px] font-semibold text-[var(--ink-secondary)]">
            Shelter remaining need (distances are manual estimates)
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {shelterNeeds.map(s => (
              <div
                key={s.shelterId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-2 text-[12.5px]"
              >
                <div>
                  <div className="font-semibold text-[var(--ink-primary)]">
                    {s.shelterName}{' '}
                    <span className="font-mono text-[11px] font-normal text-[var(--ink-tertiary)]">
                      (~{s.distanceKm} km est.)
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-secondary)] tabular-nums">
                    {itemShortLabel(s.item)} · Req {s.requested} · In {s.incoming} · Recv {s.received}
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  s.temporarilyClosed
                    ? 'bg-[var(--error-bg)] text-[var(--error-ink)]'
                    : s.needed > 0
                      ? 'bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                      : 'bg-[var(--tint-mint)] text-[var(--accent-mint)]'
                }`}>
                  {s.temporarilyClosed
                    ? (s.needed > 0 ? `Closed · still needs ${s.needed}` : 'Closed tonight')
                    : s.needed > 0
                      ? `Still needs ${s.needed}`
                      : 'Met'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(damagedTotal > 0 || missingTotal > 0 || disputedTotal > 0) && (
        <div className="flex flex-wrap gap-3 font-mono text-[11.5px] font-semibold tabular-nums">
          {damagedTotal > 0 && <span className="text-[var(--error-ink)]">Damaged: {damagedTotal}</span>}
          {missingTotal > 0 && <span className="text-[var(--accent-coral)]">Missing / unaccounted: {missingTotal}</span>}
          {disputedTotal > 0 && <span className="text-[var(--tertiary)]">Disputed in review: {disputedTotal}</span>}
        </div>
      )}
    </section>
  )
}

export function ShelterOpsForm({
  temporarilyClosed,
  closureReason,
  blocked,
  onSave,
}: {
  temporarilyClosed: boolean
  closureReason?: string | null
  blocked: boolean
  onSave: (payload: { temporarilyClosed: boolean; reason?: string | null }) => void
}) {
  const [reason, setReason] = useState(closureReason ?? '')
  return (
    <div className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
          Night shift shelter status: {temporarilyClosed ? 'Temporarily closed' : 'Open for deliveries'}
        </span>
        <button
          type="button"
          disabled={blocked}
          onClick={() => onSave({ temporarilyClosed: !temporarilyClosed, reason })}
          className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 font-mono text-[11.5px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)] disabled:opacity-50"
        >
          {temporarilyClosed ? 'Reopen shelter' : 'Mark temporarily closed'}
        </button>
      </div>
      {!temporarilyClosed && (
        <input
          type="text"
          maxLength={80}
          value={reason}
          onChange={e => setReason(e.target.value)}
          placeholder="Optional note before closing (e.g. Gate locked)"
          className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm text-[var(--ink-primary)]"
        />
      )}
    </div>
  )
}

export function PartialReceiptForm({
  total,
  itemLabel,
  blocked,
  onPartialReceive,
}: {
  total: number
  itemLabel: string
  blocked: boolean
  onPartialReceive: (acceptedQuantity: number, reason?: string) => void
}) {
  const [qtyDraft, setQtyDraft] = useState(String(Math.max(1, total - 1)))
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const id = useId()
  if (total < 2) return null
  const qty = Number(qtyDraft)
  const valid = qtyDraft.trim() !== '' && Number.isSafeInteger(qty) && qty >= 1 && qty < total

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (blocked) return
    if (!valid) {
      setErr(`Enter accepted quantity between 1 and ${total - 1}.`)
      return
    }
    setErr('')
    onPartialReceive(qty, note)
  }

  return (
    <form noValidate onSubmit={submit} className="w-full space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <label htmlFor={id} className="block text-[13px] font-semibold text-[var(--ink-primary)]">
        Can shelter accept only part of {total} {itemLabel}?
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          name="acceptedQuantity"
          type="number"
          min={1}
          max={total - 1}
          value={qtyDraft}
          onChange={e => { setQtyDraft(e.target.value); setErr('') }}
          className="w-24 min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 tabular-nums text-sm"
        />
        <input
          type="text"
          maxLength={90}
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Optional note (remaining stays with driver)"
          className="min-h-[44px] flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm"
        />
        <button type="submit" disabled={blocked} className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)] disabled:opacity-50">
          Record partial ({valid ? `${qty}/${total}` : '—'})
        </button>
      </div>
      {err && <p role="alert" className="text-sm text-[var(--error-ink)]">{err}</p>}
    </form>
  )
}

export function DiscrepancyResolutionPanel({
  bundleId,
  itemLabel,
  discrepancy,
  isDriver,
  blocked,
  onAcknowledgeRemaining,
  onResolveDiscrepancy,
}: {
  bundleId: string
  itemLabel: string
  discrepancy: BundleDiscrepancy
  isDriver: boolean
  blocked: boolean
  onAcknowledgeRemaining?: (status: 'in-hand' | 'disputed', reason?: string) => void
  onResolveDiscrepancy?: (status: 'available' | 'damaged' | 'missing', reason: string) => void
}) {
  const [evidence, setEvidence] = useState('')
  const [err, setErr] = useState('')
  const resolveWith = (status: 'available' | 'damaged' | 'missing') => {
    if (!isDriver && evidence.trim().length < 5) {
      setErr('A second account must enter physical evidence (at least 5 characters) to close unresolved units.')
      return
    }
    setErr('')
    onResolveDiscrepancy?.(status, evidence.trim())
  }
  return (
    <div className="space-y-2.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--tint-amber)] p-3.5 text-[13.5px] text-[var(--ink-primary)]">
      <div className="font-semibold">
        Unresolved remainder ({bundleId}): {discrepancy.unresolvedQuantity} {itemLabel} · {discrepancy.kind}
      </div>
      <div className="text-[12.5px] text-[var(--ink-secondary)]">
        Shelter accepted {discrepancy.acceptedQuantity} units; {discrepancy.unresolvedQuantity} remain unaccounted/in driver custody.
      </div>
      {isDriver && !discrepancy.driverAcknowledged && onAcknowledgeRemaining && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={blocked}
            onClick={() => onAcknowledgeRemaining('in-hand', evidence)}
            className="min-h-[44px] rounded-[8px] bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--on-primary)] cursor-pointer disabled:opacity-50"
          >
            Acknowledge {discrepancy.unresolvedQuantity} still in hand
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={() => onAcknowledgeRemaining('disputed', evidence || 'Count mismatch reported by volunteer')}
            className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-xs font-semibold text-[var(--error-ink)] cursor-pointer disabled:opacity-50"
          >
            Flag count disagreement
          </button>
        </div>
      )}
      {onResolveDiscrepancy && (
        <div className="space-y-2 pt-1">
          <input
            type="text"
            maxLength={100}
            value={evidence}
            onChange={e => { setEvidence(e.target.value); setErr('') }}
            placeholder="Physical evidence or slip reference (required for 2nd account)"
            className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            {discrepancy.kind !== 'missing' && (
              <button type="button" disabled={blocked} onClick={() => resolveWith('available')} className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50">
                Close as returned available
              </button>
            )}
            <button type="button" disabled={blocked} onClick={() => resolveWith('damaged')} className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50">
              Record damaged
            </button>
            <button type="button" disabled={blocked} onClick={() => resolveWith('missing')} className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-xs font-semibold text-[var(--error-ink)] cursor-pointer disabled:opacity-50">
              Record missing
            </button>
          </div>
          {err && <p role="alert" className="text-xs font-semibold text-[var(--error-ink)]">{err}</p>}
        </div>
      )}
    </div>
  )
}

export function ExceptionQueuePanel({
  exceptions,
  handoffSummary,
  blocked,
  onActException,
}: {
  exceptions: ExceptionItem[]
  handoffSummary?: string
  blocked: boolean
  onActException?: (mode: 'acknowledgeException' | 'declineException' | 'escalateException', key: string, reason?: string) => void
}) {
  const [copied, setCopied] = useState(false)
  const copySummary = async () => {
    if (!handoffSummary) return
    try {
      await navigator.clipboard.writeText(handoffSummary)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section
      aria-label="Night-shift exception queue"
      className="space-y-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-[14px] font-bold text-[var(--ink-primary)]">
            Night-shift exception queue ({exceptions.length})
          </h3>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            Acknowledge, decline, or escalate once per revision · Shift summary stays privacy-safe
          </p>
        </div>
        {handoffSummary && (
          <button
            type="button"
            onClick={() => void copySummary()}
            className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 font-mono text-[11.5px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
          >
            {copied ? 'Copied handoff summary' : 'Copy handoff summary'}
          </button>
        )}
      </div>
      {exceptions.length === 0 ? (
        <p className="text-[13px] text-[var(--ink-secondary)]">No open night-shift exceptions right now.</p>
      ) : (
        <div className="space-y-2">
          {exceptions.map(ex => (
            <div
              key={ex.key}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3 text-[12.5px]"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--ink-primary)]">
                  <span>{ex.whatChanged}</span>
                  <span className="rounded-full bg-[var(--tint-amber)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--tertiary)]">
                    {ex.status} · rev {ex.revision} · {ex.ageMinutes}m
                  </span>
                </div>
                <div className="text-[11.5px] text-[var(--ink-secondary)]">
                  Holder: <strong>{ex.holder}</strong> · Owner: <strong>{ex.responsibleRole}</strong> · Next: {ex.nextAction}
                </div>
                {ex.cutoff && (
                  <div className="rounded-[6px] border border-[var(--border)] bg-[var(--surface-soft)] px-2.5 py-1.5 text-[11px] text-[var(--ink-secondary)]">
                    <span className={`font-semibold ${ex.cutoff.feasible ? 'text-[var(--status-mint-ink)]' : 'text-[var(--danger-ink)]'}`}>
                      {ex.cutoff.feasible && ex.cutoff.leaveByIso
                        ? `Leave by ${ex.cutoff.leaveByIso.slice(11, 16)} UTC`
                        : 'Cutoff missed / needs review'}
                    </span>
                    {' · '}
                    <span>{ex.cutoff.confirmedBy}</span>
                    {ex.cutoff.confirmedAt ? ` (${ex.cutoff.confirmedAt.slice(11, 16)} UTC)` : ''}
                    {' · '}
                    <span>{ex.cutoff.estimateSource}</span>
                  </div>
                )}
              </div>
              {onActException && (
                <div className="flex flex-wrap gap-1.5">
                  {ex.status === 'open' && (
                    <>
                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => onActException('acknowledgeException', ex.key)}
                        className="min-h-[44px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--primary)] cursor-pointer disabled:opacity-50"
                      >
                        Acknowledge
                      </button>
                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => onActException('declineException', ex.key, 'Declined by responder')}
                        className="min-h-[44px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-coral)] cursor-pointer disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {!ex.escalatedAt && (
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => onActException('escalateException', ex.key)}
                      className="min-h-[44px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-low)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                    >
                      Escalate once
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

interface RegisterAdditionalLotFormProps {
  blocked: boolean
  onRegisterLot: (locationId: string, item: Item, quantity: number, lotId?: string) => void
}

export function RegisterAdditionalLotForm({ blocked, onRegisterLot }: RegisterAdditionalLotFormProps) {
  const [locationId, setLocationId] = useState('BR-001')
  const [item, setItem] = useState<Item>('JACKET:CHILD:S')
  const [quantity, setQuantity] = useState('10')
  const [lotId, setLotId] = useState('')
  const locSelectId = useId()
  const itemSelectId = useId()
  const qtyInputId = useId()
  const lotInputId = useId()

  function submitLot(e: FormEvent) {
    e.preventDefault()
    if (blocked) return
    const qty = Math.max(1, Math.min(200, Math.round(Number(quantity) || 0)))
    if (!qty) return
    onRegisterLot(locationId, item, qty, lotId.trim() || undefined)
    setLotId('')
  }

  return (
    <form
      onSubmit={submitLot}
      className="mt-4 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3"
    >
      <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-secondary)]">
        M10A · Register additional lot at hub
      </p>
      <p className="type-small mt-1 text-[var(--ink-secondary)]">
        Keep distinct lots separated without overwriting active yard batches.
      </p>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-4">
        <div>
          <label htmlFor={locSelectId} className="type-small block text-[11px] text-[var(--ink-secondary)]">
            Yard
          </label>
          <select
            id={locSelectId}
            value={locationId}
            onChange={e => setLocationId(e.target.value)}
            disabled={blocked}
            className="mt-1 w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[12px] text-[var(--ink-primary)]"
          >
            <option value="BR-001">BR-001 · Gate 3 yard</option>
            <option value="BR-002">BR-002 · North relief depot</option>
          </select>
        </div>
        <div>
          <label htmlFor={itemSelectId} className="type-small block text-[11px] text-[var(--ink-secondary)]">
            Item
          </label>
          <select
            id={itemSelectId}
            value={item}
            onChange={e => setItem(e.target.value as Item)}
            disabled={blocked}
            className="mt-1 w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[12px] text-[var(--ink-primary)]"
          >
            {ITEM_CATALOG.map(entry => (
              <option key={entry.value} value={entry.value}>
                {entry.shortLabel}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={qtyInputId} className="type-small block text-[11px] text-[var(--ink-secondary)]">
            Units
          </label>
          <input
            id={qtyInputId}
            type="number"
            min={1}
            max={200}
            value={quantity}
            onChange={e => setQuantity(e.target.value)}
            disabled={blocked}
            className="tabular-nums mt-1 w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[12px] text-[var(--ink-primary)]"
          />
        </div>
        <div>
          <label htmlFor={lotInputId} className="type-small block text-[11px] text-[var(--ink-secondary)]">
            Lot ID (optional)
          </label>
          <input
            id={lotInputId}
            type="text"
            placeholder="LOT-S2-A"
            value={lotId}
            onChange={e => setLotId(e.target.value)}
            disabled={blocked}
            className="type-mono mt-1 w-full rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[12px] text-[var(--ink-primary)]"
          />
        </div>
      </div>
      <div className="mt-2.5 flex justify-end">
        <MagneticButton
          type="submit"
          variant="primary"
          disabled={blocked}
          className="!px-3.5 !py-1.5 !text-[12px]"
        >
          Add lot
        </MagneticButton>
      </div>
    </form>
  )
}

interface ShiftOperationsPanelProps {
  snapshot: Snapshot
  blocked: boolean
  onSwitchShift?: (shiftId: string) => void
  onPageEvents?: (nextOffset: number) => void
  onCloseShift?: (physicalCount: number, reason?: string) => void
  onOpenNextShift?: (nextShiftId?: string, shiftLabel?: string) => void
  onExportShift?: () => Promise<ShiftExportResult | null>
  onSetPilotMode?: (pilotMode: 'all' | 'blanket-only') => void
  onInviteMember?: (payload: {
    memberId: string
    displayName: string
    memberRole: 'Coordinator' | 'Volunteer' | 'ShelterManager'
    assignedShelterIds: string[]
  }) => void
  onRevokeMember?: (memberId: string) => void
  onAcceptShiftHandover?: () => void
  onEscalateShiftHandover?: (reason?: string) => void
  onRecordPhoneReport?: (bundleId: string, summary: string) => void
}

export function ShiftOperationsPanel({
  snapshot,
  blocked,
  onSwitchShift,
  onPageEvents,
  onCloseShift,
  onOpenNextShift,
  onExportShift,
  onSetPilotMode,
  onInviteMember,
  onRevokeMember,
  onAcceptShiftHandover,
  onEscalateShiftHandover,
  onRecordPhoneReport,
}: ShiftOperationsPanelProps) {
  const shiftId = snapshot.shiftId ?? 'SHIFT#1'
  const shiftStatus = snapshot.shiftStatus ?? 'open'
  const pilotMode = snapshot.pilotMode ?? 'all'
  const isClosed = shiftStatus === 'closed'
  const itemTotalsEntries = Object.entries(snapshot.itemTotals ?? {})
  const expectedYard = itemTotalsEntries.reduce((sum, [, row]) => sum + (row?.available ?? 0), 0)
  const [physicalCount, setPhysicalCount] = useState(String(expectedYard))
  const [closeReason, setCloseReason] = useState('')
  const [nextShiftInput, setNextShiftInput] = useState('SHIFT#2')
  const [nextShiftLabel, setNextShiftLabel] = useState('Shift 2 · Evening')
  const [memberId, setMemberId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [memberRole, setMemberRole] = useState<'Coordinator' | 'Volunteer' | 'ShelterManager'>('Volunteer')
  const [shelterScope, setShelterScope] = useState('A,B')
  const [exportStatus, setExportStatus] = useState<string | null>(null)
  const [copiedJson, setCopiedJson] = useState(false)
  const [phoneSummary, setPhoneSummary] = useState('')
  const [rehearsalRows, setRehearsalRows] = useState(() => [
    { scenario: 'Normal delivery', order: 'Baseline -> Raahat', baselineSec: '', raahatSec: '', baselineMsgs: '', raahatMsgs: '', failedNote: '' },
    { scenario: 'Changed demand (20 -> 5)', order: 'Raahat -> Baseline', baselineSec: '', raahatSec: '', baselineMsgs: '', raahatMsgs: '', failedNote: '' },
    { scenario: 'Closed gate detour/relay', order: 'Baseline -> Raahat', baselineSec: '', raahatSec: '', baselineMsgs: '', raahatMsgs: '', failedNote: '' },
    { scenario: 'Lost connection recovery', order: 'Raahat -> Baseline', baselineSec: '', raahatSec: '', baselineMsgs: '', raahatMsgs: '', failedNote: '' },
  ])
  const [doublePickups, setDoublePickups] = useState(0)
  const [unexplainedUnits, setUnexplainedUnits] = useState(0)
  const [unauthorizedViews, setUnauthorizedViews] = useState(0)
  const [openUnownedIssues, setOpenUnownedIssues] = useState(0)
  const [unassistedFinished, setUnassistedFinished] = useState(false)
  const [showRehearsal, setShowRehearsal] = useState(false)
  const physicalInputId = useId()
  const memberInputId = useId()

  useEffect(() => {
    setPhysicalCount(String(expectedYard))
  }, [expectedYard, shiftId])

  const members: OrgMemberSummary[] = snapshot.members ?? []
  const pagination = snapshot.eventPagination
  const pageEvents = snapshot.paginatedEvents ?? []
  const monitoring = snapshot.monitoring
  const knownShifts = Array.from(
    new Set(['SHIFT#1', snapshot.carryForwardFromShiftId, shiftId].filter((v): v is string => Boolean(v))),
  )

  function handleCloseShift(e: FormEvent) {
    e.preventDefault()
    if (!onCloseShift || blocked || isClosed) return
    const parsed = Math.max(0, Math.round(Number(physicalCount) || 0))
    onCloseShift(parsed, closeReason.trim() || undefined)
  }

  function handleInvite(e: FormEvent) {
    e.preventDefault()
    if (!onInviteMember || blocked) return
    const cleanId = memberId.trim()
    const cleanName = displayName.trim()
    if (!cleanId || !cleanName) return
    const assignedShelterIds = shelterScope
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    onInviteMember({ memberId: cleanId, displayName: cleanName, memberRole, assignedShelterIds })
    setMemberId('')
    setDisplayName('')
  }

  async function handleExportCsv() {
    if (!onExportShift) return
    const res = await onExportShift()
    if (!res?.ok) {
      setExportStatus(res?.message || 'Export blocked')
      return
    }
    const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `raahat-${shiftId.replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    setExportStatus('CSV downloaded')
  }

  async function handleCopyJson() {
    if (!onExportShift) return
    const res = await onExportShift()
    if (!res?.ok) {
      setExportStatus(res?.message || 'Export blocked')
      return
    }
    await navigator.clipboard?.writeText(res.json)
    setCopiedJson(true)
    setExportStatus('Shift JSON copied')
    setTimeout(() => setCopiedJson(false), 1800)
  }

  const expandGateFailed =
    doublePickups > 0 || unexplainedUnits > 0 || unauthorizedViews > 0 || openUnownedIssues > 0
  const expandGatePassed = !expandGateFailed && unassistedFinished

  async function handleDownloadRedactedReport() {
    if (!onExportShift) return
    const res = await onExportShift()
    if (!res?.ok) {
      setExportStatus(res?.message || 'Export blocked')
      return
    }
    const tableLines = rehearsalRows.map(
      row =>
        `| ${row.scenario} | ${row.order} | ${row.baselineSec || '—'} | ${row.raahatSec || '—'} | ${row.baselineMsgs || '—'} | ${row.raahatMsgs || '—'} | ${row.failedNote || '—'} |`,
    )
    const fullMarkdown = [
      res.redactedReport ?? res.summary,
      '',
      '## M10B Paired Rehearsal Comparison (Observed Raw Counts)',
      '| Scenario | Order | Baseline Ack (s) | Raahat Ack (s) | Baseline Calls/Msgs | Raahat Calls/Msgs | Failure / Observation |',
      '| --- | --- | ---: | ---: | ---: | ---: | --- |',
      ...tableLines,
      '',
      '## Expand Decision Gate',
      `- Double pickups: \`${doublePickups}\` (target \`0\`)`,
      `- Unexplained units: \`${unexplainedUnits}\` (target \`0\`)`,
      `- Unauthorized views / privacy failure: \`${unauthorizedViews}\` (target \`0\`)`,
      `- Open issues without named owner: \`${openUnownedIssues}\` (target \`0\`)`,
      `- Group completed without developer coaching: \`${unassistedFinished ? 'YES' : 'NO'}\``,
      `- Decision: **${expandGateFailed ? 'STOP TRIAL & RECONCILE MANUALLY' : expandGatePassed ? 'ELIGIBLE FOR EXPAND REVIEW' : 'PENDING FULL SHADOW RUN'}**`,
    ].join('\n')
    const blob = new Blob([fullMarkdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `raahat-m10b-redacted-report-${shiftId.replace(/[^a-zA-Z0-9_-]+/g, '_')}.md`
    a.click()
    URL.revokeObjectURL(url)
    setExportStatus('Redacted M10B report downloaded')
  }

  return (
    <section
      aria-label="Shift operations and multi-lot ledger"
      className="card-tactile rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-tertiary)]">
            {snapshot.orgId ?? 'ORG#DEFAULT'} · {shiftId}
            {snapshot.carryForwardFromShiftId ? ` · From ${snapshot.carryForwardFromShiftId}` : ''}
          </p>
          <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
            {snapshot.shiftLabel ?? 'Shift Operations & Closeout'}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {knownShifts.map(id => (
            <button
              key={id}
              type="button"
              onClick={() => onSwitchShift?.(id)}
              className={`type-mono rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                id === shiftId
                  ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                  : 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {id}
            </button>
          ))}
          <span
            className={`type-mono rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
              isClosed
                ? 'bg-[var(--tint-amber)] text-[var(--status-amber-ink)]'
                : 'bg-[var(--tint-mint)] text-[var(--status-mint-ink)]'
            }`}
          >
            {shiftStatus}
          </span>
        </div>
      </div>

      {itemTotalsEntries.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border)]">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[var(--surface-soft)] text-[11px] text-[var(--ink-tertiary)]">
              <tr>
                <th className="px-2.5 py-1.5 font-semibold">Item (never mixed)</th>
                <th className="tabular-nums px-2 py-1.5 font-semibold">Yard</th>
                <th className="tabular-nums px-2 py-1.5 font-semibold">Held/Transit</th>
                <th className="tabular-nums px-2 py-1.5 font-semibold">Delivered</th>
                <th className="tabular-nums px-2 py-1.5 font-semibold">Damaged/Missing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {itemTotalsEntries.map(([itemKey, row]) => {
                if (!row) return null
                return (
                  <tr key={itemKey} className="text-[var(--ink-primary)]">
                    <td className="px-2.5 py-1.5 font-medium">{itemShortLabel(itemKey as Item)}</td>
                    <td className="tabular-nums px-2 py-1.5">{row.available}</td>
                    <td className="tabular-nums px-2 py-1.5">
                      {row.reserved + row.inTransit + row.returnPending}
                    </td>
                    <td className="tabular-nums px-2 py-1.5">{row.delivered}</td>
                    <td className="tabular-nums px-2 py-1.5">
                      {row.damaged + row.missing + row.disputed}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {monitoring && (
        <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-[var(--ink-secondary)]">
          <span className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-1">
            Stuck returns: <strong className="tabular-nums">{monitoring.stuckReturnsCount}</strong>
          </span>
          <span className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-1">
            Open exceptions: <strong className="tabular-nums">{monitoring.openExceptionsCount}</strong>
          </span>
          <span className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-1">
            Overdue unack: <strong className="tabular-nums">{monitoring.unacknowledgedOverdueCount}</strong>
          </span>
          {monitoring.compactReceiptsEnabled && (
            <span className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--tint-mint)] px-2 py-1 text-[var(--status-mint-ink)]">
              Compact receipts ON
            </span>
          )}
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
              Event history
              {pagination ? ` (${pagination.totalEvents} total)` : ''}
            </p>
            {pagination && onPageEvents && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={pagination.offset <= 0}
                  onClick={() => onPageEvents(Math.max(0, pagination.offset - pagination.pageSize))}
                  className="type-mono rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!pagination.hasMore || pagination.nextOffset === null}
                  onClick={() => pagination.nextOffset !== null && onPageEvents(pagination.nextOffset)}
                  className="type-mono rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <ul className="mt-2 space-y-1 text-[12px] text-[var(--ink-secondary)]">
            {pageEvents.slice(-5).map((ev, idx) => (
              <li key={`${ev.at}-${idx}`} className="flex items-center justify-between gap-2">
                <span className="truncate text-[var(--ink-primary)]">{ev.label}</span>
                <span className="type-mono shrink-0 text-[10px] text-[var(--ink-tertiary)]">{ev.actor}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
            Physical closeout & export
          </p>
          {snapshot.physicalAudit && (
            <p className="mt-1 text-[12px] text-[var(--ink-secondary)]">
              Closed audit: expected <strong className="tabular-nums">{snapshot.physicalAudit.expectedYardUnits}</strong> ·
              counted <strong className="tabular-nums">{snapshot.physicalAudit.observedPhysicalUnits}</strong> ·
              variance <strong className="tabular-nums">{snapshot.physicalAudit.variance}</strong>
            </p>
          )}
          <form onSubmit={handleCloseShift} className="mt-2 flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor={physicalInputId} className="block text-[11px] text-[var(--ink-secondary)]">
                Physical yard units
              </label>
              <input
                id={physicalInputId}
                type="number"
                min={0}
                value={physicalCount}
                onChange={e => setPhysicalCount(e.target.value)}
                disabled={blocked || isClosed}
                className="tabular-nums mt-0.5 w-24 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
              />
            </div>
            <input
              type="text"
              placeholder="Closeout note (optional)"
              value={closeReason}
              onChange={e => setCloseReason(e.target.value)}
              disabled={blocked || isClosed}
              className="min-w-[140px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
            />
            <MagneticButton
              type="submit"
              variant="secondary"
              disabled={blocked || isClosed || !onCloseShift}
              className="!px-3 !py-1 !text-[12px]"
            >
              {isClosed ? 'Shift closed' : 'Close shift'}
            </MagneticButton>
          </form>

          {isClosed && onOpenNextShift && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2.5">
              <input
                type="text"
                value={nextShiftInput}
                onChange={e => setNextShiftInput(e.target.value)}
                aria-label="Next shift ID"
                className="type-mono w-24 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
              />
              <input
                type="text"
                value={nextShiftLabel}
                onChange={e => setNextShiftLabel(e.target.value)}
                aria-label="Next shift label"
                className="min-w-[130px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
              />
              <MagneticButton
                type="button"
                variant="primary"
                disabled={blocked}
                onClick={() => onOpenNextShift(nextShiftInput.trim() || undefined, nextShiftLabel.trim() || undefined)}
                className="!px-3 !py-1 !text-[11px]"
              >
                Open next shift
              </MagneticButton>
            </div>
          )}

          {onExportShift && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--primary)]"
              >
                Export shift CSV
              </button>
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--primary)]"
              >
                {copiedJson ? 'Copied JSON' : 'Copy backup JSON'}
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadRedactedReport()}
                className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--primary)]"
              >
                Redacted M10B report (.md)
              </button>
              {exportStatus && <span className="text-[11px] text-[var(--ink-secondary)]">{exportStatus}</span>}
            </div>
          )}
        </div>
      </div>

      {onInviteMember && (
        <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
            Scoped members ({members.length} active/invited) · Name + ID only (no personal phone/email)
          </p>
          <form onSubmit={handleInvite} className="mt-2 grid gap-2 sm:grid-cols-5">
            <input
              id={memberInputId}
              type="text"
              placeholder="Member ID (e.g. meera)"
              value={memberId}
              onChange={e => setMemberId(e.target.value)}
              disabled={blocked}
              className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
            />
            <input
              type="text"
              placeholder="Display name"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              disabled={blocked}
              className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
            />
            <select
              value={memberRole}
              onChange={e => setMemberRole(e.target.value as 'Coordinator' | 'Volunteer' | 'ShelterManager')}
              disabled={blocked}
              className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
            >
              <option value="Volunteer">Volunteer</option>
              <option value="ShelterManager">ShelterManager</option>
              <option value="Coordinator">Coordinator</option>
            </select>
            <input
              type="text"
              placeholder="Shelters: A,B"
              value={shelterScope}
              onChange={e => setShelterScope(e.target.value)}
              disabled={blocked}
              className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
            />
            <MagneticButton type="submit" variant="secondary" disabled={blocked} className="!px-3 !py-1 !text-[12px]">
              Invite
            </MagneticButton>
          </form>
          {members.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {members.map(m => (
                <div
                  key={m.memberId}
                  className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px]"
                >
                  <span className="font-medium text-[var(--ink-primary)]">{m.displayName}</span>
                  <span className="type-mono text-[10px] text-[var(--ink-tertiary)]">
                    {m.role} · {m.status}
                  </span>
                  {onRevokeMember && m.status !== 'revoked' && (
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => onRevokeMember(m.memberId)}
                      className="text-[10px] font-semibold text-[var(--danger-ink)] hover:underline disabled:opacity-40"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
              M10B · Shadow rehearsal & pilot boundary
            </p>
            <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
              Blanket-only guard blocks food & medical lots during the volunteer shadow shift.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onSetPilotMode && snapshot.canRegister && (
              <>
                <button
                  type="button"
                  disabled={blocked || isClosed || pilotMode === 'blanket-only'}
                  onClick={() => onSetPilotMode('blanket-only')}
                  className={`type-mono rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    pilotMode === 'blanket-only'
                      ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                  }`}
                >
                  Blanket-only pilot
                </button>
                <button
                  type="button"
                  disabled={blocked || isClosed || pilotMode === 'all'}
                  onClick={() => onSetPilotMode('all')}
                  className={`type-mono rounded-[6px] border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    pilotMode === 'all'
                      ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                  }`}
                >
                  All supplies
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowRehearsal(v => !v)}
              className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--primary)]"
            >
              {showRehearsal ? 'Hide rehearsal scorecard' : 'Open rehearsal scorecard'}
            </button>
          </div>
        </div>

        {showRehearsal && (
          <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="text-[var(--ink-tertiary)]">
                  <tr>
                    <th className="py-1 pr-2">Task (alternating order)</th>
                    <th className="py-1 pr-2">Order</th>
                    <th className="py-1 pr-2">Base ack (s)</th>
                    <th className="py-1 pr-2">Raahat ack (s)</th>
                    <th className="py-1 pr-2">Base msgs</th>
                    <th className="py-1 pr-2">Raahat msgs</th>
                    <th className="py-1">Failure / note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {rehearsalRows.map((row, idx) => (
                    <tr key={row.scenario}>
                      <td className="py-1.5 pr-2 font-medium text-[var(--ink-primary)]">{row.scenario}</td>
                      <td className="type-mono py-1.5 pr-2 text-[var(--ink-secondary)]">{row.order}</td>
                      <td className="py-1 pr-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="—"
                          value={row.baselineSec}
                          onChange={e =>
                            setRehearsalRows(prev => prev.map((r, i) => (i === idx ? { ...r, baselineSec: e.target.value } : r)))
                          }
                          className="tabular-nums w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="—"
                          value={row.raahatSec}
                          onChange={e =>
                            setRehearsalRows(prev => prev.map((r, i) => (i === idx ? { ...r, raahatSec: e.target.value } : r)))
                          }
                          className="tabular-nums w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="—"
                          value={row.baselineMsgs}
                          onChange={e =>
                            setRehearsalRows(prev => prev.map((r, i) => (i === idx ? { ...r, baselineMsgs: e.target.value } : r)))
                          }
                          className="tabular-nums w-12 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="—"
                          value={row.raahatMsgs}
                          onChange={e =>
                            setRehearsalRows(prev => prev.map((r, i) => (i === idx ? { ...r, raahatMsgs: e.target.value } : r)))
                          }
                          className="tabular-nums w-12 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                        />
                      </td>
                      <td className="py-1">
                        <input
                          type="text"
                          placeholder="Observed note"
                          value={row.failedNote}
                          onChange={e =>
                            setRehearsalRows(prev => prev.map((r, i) => (i === idx ? { ...r, failedNote: e.target.value } : r)))
                          }
                          className="w-36 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
              <label className="flex items-center gap-1">
                Double pickups
                <input
                  type="number"
                  min={0}
                  value={doublePickups}
                  onChange={e => setDoublePickups(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums w-12 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                />
              </label>
              <label className="flex items-center gap-1">
                Unexplained units
                <input
                  type="number"
                  min={0}
                  value={unexplainedUnits}
                  onChange={e => setUnexplainedUnits(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums w-12 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                />
              </label>
              <label className="flex items-center gap-1">
                Privacy/auth failures
                <input
                  type="number"
                  min={0}
                  value={unauthorizedViews}
                  onChange={e => setUnauthorizedViews(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums w-12 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                />
              </label>
              <label className="flex items-center gap-1">
                Unowned issues
                <input
                  type="number"
                  min={0}
                  value={openUnownedIssues}
                  onChange={e => setOpenUnownedIssues(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums w-12 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5"
                />
              </label>
              <label className="flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                <input
                  type="checkbox"
                  checked={unassistedFinished}
                  onChange={e => setUnassistedFinished(e.target.checked)}
                />
                Finished without developer coaching
              </label>
              <span
                className={`type-mono rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                  expandGateFailed
                    ? 'bg-[var(--error-bg)] text-[var(--error-ink)]'
                    : expandGatePassed
                      ? 'bg-[var(--tint-mint)] text-[var(--status-mint-ink)]'
                      : 'bg-[var(--tint-amber)] text-[var(--status-amber-ink)]'
                }`}
              >
                {expandGateFailed
                  ? 'Stop trial · reconcile manually'
                  : expandGatePassed
                    ? 'Expand criteria met'
                    : 'Awaiting field shadow run'}
              </span>
            </div>
          </div>
        )}
      </div>

      {snapshot.handover && (
        <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--tint-amber)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-primary)]">
                M16 · Carry-forward shift handover ({snapshot.handover.fromShiftId} → {shiftId})
              </p>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                Status: <strong>{snapshot.handover.status}</strong> · Owner: <strong>{snapshot.handover.responsibleOwner}</strong> ·
                Holder: <strong>{snapshot.handover.lastVerifiedHolder}</strong> · Unresolved: <strong className="tabular-nums">{snapshot.handover.unresolvedCount}</strong>
              </p>
              {snapshot.handover.resolutionSummary && (
                <p className="mt-1 text-[11.5px] font-semibold text-[var(--status-mint-ink)]">
                  Linked resolution: {snapshot.handover.resolutionSummary}
                </p>
              )}
            </div>
            {snapshot.canRegister && snapshot.handover.status === 'pending-acceptance' && (
              <div className="flex flex-wrap gap-1.5">
                {onAcceptShiftHandover && (
                  <MagneticButton type="button" variant="primary" disabled={blocked} onClick={onAcceptShiftHandover} className="!px-3 !py-1 !text-[11px]">
                    Accept handover
                  </MagneticButton>
                )}
                {onEscalateShiftHandover && !snapshot.handover.escalatedAt && (
                  <MagneticButton
                    type="button"
                    variant="secondary"
                    disabled={blocked}
                    onClick={() => onEscalateShiftHandover('No incoming response by check window')}
                    className="!px-3 !py-1 !text-[11px]"
                  >
                    Escalate once
                  </MagneticButton>
                )}
              </div>
            )}
          </div>
          {snapshot.canRegister && onRecordPhoneReport && (
            <form
              onSubmit={e => {
                e.preventDefault()
                if (phoneSummary.trim().length >= 4) {
                  onRecordPhoneReport('BR-001', phoneSummary.trim())
                  setPhoneSummary('')
                }
              }}
              className="mt-2 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2"
            >
              <input
                type="text"
                placeholder="Log unverified phone report (no inventory moved)"
                value={phoneSummary}
                onChange={e => setPhoneSummary(e.target.value)}
                disabled={blocked}
                className="min-w-[210px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11.5px]"
              />
              <button
                type="submit"
                disabled={blocked || phoneSummary.trim().length < 4}
                className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium disabled:opacity-40"
              >
                Save unverified call note
              </button>
            </form>
          )}
          {snapshot.handover.unverifiedReports.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
              {snapshot.handover.unverifiedReports.map((rep, i) => (
                <li key={`${rep.reportedAt}-${i}`}>
                  [{rep.status}] {rep.summary} ({rep.recordedBy})
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

interface FieldToolsPanelProps {
  snapshot: Snapshot
  route?: DispatchRoute
  blocked: boolean
  onPreviewCombinedPlan?: (bundleId: string, shelterId: string, destinationShelterId: string) => Promise<CombinedPreviewResult>
  onAcceptCombinedPlan?: (bundleId: string, shelterId: string, destinationShelterId: string) => void
  onInspectHandoffCode?: (code: string, shelterId?: string) => Promise<HandoffInspection | null>
  onReceiveWithCode?: (handoffCode: string, bundleId: string, shelterId: string) => void
  onDockLease?: (mode: 'acquireDockLease' | 'renewDockLease' | 'releaseDockLease', dockSlotId: string) => void
  onPledgeDonation?: (pointId: string, shelterId: string, item: Item, quantity: number) => void
  onAcceptPledgeIntake?: (pledgeId: string, acceptedQuantity: number, reason?: string) => void
  onExpirePledge?: (pledgeId: string) => void
  onGetPledgeStatus?: (pledgeId: string) => Promise<DonorPledgeStatusResult | null>
}

export function FieldToolsPanel({
  snapshot,
  route,
  blocked,
  onPreviewCombinedPlan,
  onAcceptCombinedPlan,
  onInspectHandoffCode,
  onReceiveWithCode,
  onDockLease,
  onPledgeDonation,
  onAcceptPledgeIntake,
  onExpirePledge,
  onGetPledgeStatus,
}: FieldToolsPanelProps) {
  const [locale, setLocale] = useState<DispatchLocale>('en')
  const copy = fieldText(locale)
  const [scanInput, setScanInput] = useState('')
  const [inspection, setInspection] = useState<HandoffInspection | null>(null)
  const [voiceDraft, setVoiceDraft] = useState('')
  const [listening, setListening] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null)
  const [stop1, setStop1] = useState(snapshot.shelters[0]?.id ?? 'A')
  const [stop2, setStop2] = useState(snapshot.shelters[1]?.id ?? 'B')
  const [combinedPreview, setCombinedPreview] = useState<CombinedPreviewResult | null>(null)
  const [dockSlotId, setDockSlotId] = useState(`DOCK#${route?.bundleId ?? 'BR-001'}`)
  const [pledgeShelterId, setPledgeShelterId] = useState(snapshot.shelters[1]?.id ?? snapshot.shelters[0]?.id ?? 'B')
  const [pledgeQty, setPledgeQty] = useState('12')
  const [pledgeLookupId, setPledgeLookupId] = useState('')
  const [pledgeStatusView, setPledgeStatusView] = useState<DonorPledgeStatusResult | null>(null)
  const [intakeQuantities, setIntakeQuantities] = useState<Record<string, string>>({})
  const [intakeReasons, setIntakeReasons] = useState<Record<string, string>>({})
  const scanInputId = useId()
  const voiceInputId = useId()

  useEffect(() => {
    if (route?.handoffCode) setScanInput(route.handoffCode)
  }, [route?.handoffCode])

  function startVoiceDraft() {
    type SpeechWindow = Window & {
      SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; start: () => void }
      webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; start: () => void }
    }
    const win = window as SpeechWindow
    const Recognition = win.SpeechRecognition ?? win.webkitSpeechRecognition
    if (!Recognition) {
      setVoiceNotice(copy.voiceUnsupported)
      setVoiceDraft(prev => prev || (locale === 'hi' ? 'शेल्टर पर सप्लाई पहुंच गई — समीक्षा के बाद पक्का करें' : 'Arrived at gate — review before confirming receipt'))
      return
    }
    const rec = new Recognition()
    rec.lang = locale === 'hi' ? 'hi-IN' : 'en-IN'
    setListening(true)
    setVoiceNotice(copy.voiceListening)
    rec.onresult = event => {
      const spoken = event.results[0]?.[0]?.transcript ?? ''
      setVoiceDraft(spoken)
      setListening(false)
      setVoiceNotice('Draft ready — review before submitting')
    }
    rec.onerror = () => {
      setListening(false)
      setVoiceNotice(copy.voiceUnsupported)
    }
    rec.start()
  }

  async function handleInspectCode(e: FormEvent) {
    e.preventDefault()
    if (!onInspectHandoffCode || !scanInput.trim()) return
    const result = await onInspectHandoffCode(scanInput.trim(), route?.shelterId)
    setInspection(result)
  }

  async function handlePreviewCombined() {
    if (!onPreviewCombinedPlan || !route) return
    const res = await onPreviewCombinedPlan(route.bundleId, stop1, stop2)
    setCombinedPreview(res)
  }

  const activeLeases = snapshot.dockLeases ?? []
  const currentStatus = route?.state.bundle?.status ?? 'available'
  const activeBundleId = route?.deliveryBundleId ?? route?.bundleId ?? 'BR-001'
  const pin = route?.pickupInstructions?.entrancePin ?? route?.shelterInstructions?.entrancePin ?? null

  return (
    <section
      aria-label="M11 field verification and dispatch tools"
      className="card-tactile rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-tertiary)]">
            M11 · FIELD TOOLS & HANDOFF SAFETY
          </p>
          <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">{copy.title}</h3>
        </div>
        <button
          type="button"
          onClick={() => setLocale(prev => (prev === 'en' ? 'hi' : 'en'))}
          className="type-mono rounded-[6px] border border-[var(--primary)] bg-[var(--tint-sky)] px-3 py-1 text-[11px] font-semibold text-[var(--primary)]"
        >
          {copy.langToggle}
        </button>
      </div>

      <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
        <p className="text-[12px] font-semibold text-[var(--ink-primary)]">
          {locale === 'hi' ? 'वर्तमान स्थिति (हिंदी / EN):' : 'Current bundle meaning:'}{' '}
          <span className="font-normal text-[var(--ink-secondary)]">
            {translateCustodyStatus(currentStatus, locale)}
          </span>
        </p>
        {pin && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--ink-secondary)]">
            <span className="type-mono rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5">
              {copy.entrancePinLabel}: <strong>{pin}</strong>
            </span>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin)}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[var(--primary)] underline-offset-4 hover:underline"
            >
              {copy.gateDirections} →
            </a>
          </div>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startVoiceDraft}
            className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--primary)]"
          >
            {listening ? copy.voiceListening : copy.voiceDraftBtn}
          </button>
          <input
            id={voiceInputId}
            type="text"
            value={voiceDraft}
            onChange={e => setVoiceDraft(e.target.value)}
            placeholder={voiceNotice ?? 'Draft field note — never auto-submitted'}
            aria-label="Field voice draft note"
            className="min-w-[200px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
          />
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
            {copy.handoffCodeLabel}
          </p>
          {route?.handoffCode && (
            <p className="mt-1 text-[12px] text-[var(--ink-secondary)]">
              Active delivery code ({activeBundleId}):{' '}
              <strong className="type-mono rounded bg-[var(--surface)] px-1.5 py-0.5 text-[var(--ink-primary)]">
                {route.handoffCode}
              </strong>
            </p>
          )}
          <form onSubmit={e => void handleInspectCode(e)} className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor={scanInputId} className="sr-only">Handoff verification code</label>
            <input
              id={scanInputId}
              type="text"
              value={scanInput}
              onChange={e => setScanInput(e.target.value)}
              placeholder={copy.scanPlaceholder}
              className="type-mono min-w-[160px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
            />
            <MagneticButton type="submit" variant="secondary" disabled={!onInspectHandoffCode} className="!px-2.5 !py-1 !text-[11px]">
              {copy.verifyCodeBtn}
            </MagneticButton>
          </form>
          {inspection && (
            <div className={`mt-2 rounded border px-2.5 py-2 text-[11.5px] ${
              inspection.ok
                ? 'border-[var(--status-mint-ink)] bg-[var(--tint-mint)] text-[var(--ink-primary)]'
                : 'border-[var(--danger-ink)] bg-[var(--error-bg)] text-[var(--error-ink)]'
            }`}>
              <p className="font-semibold">
                [{inspection.code}] {inspection.message}
              </p>
              {inspection.ok && inspection.bundleId && inspection.shelterId && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Destination: <strong>{inspection.shelterName}</strong> · Count: <strong>{inspection.quantity}</strong>{' '}
                    ({inspection.status})
                  </span>
                  {inspection.status === 'in transit' && onReceiveWithCode && (
                    <MagneticButton
                      type="button"
                      variant="primary"
                      disabled={blocked}
                      onClick={() => onReceiveWithCode(inspection.handoffCode ?? scanInput, inspection.bundleId!, inspection.shelterId!)}
                      className="!px-2.5 !py-1 !text-[11px]"
                    >
                      {copy.confirmWithCodeBtn}
                    </MagneticButton>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
            {copy.combinedTitle}
          </p>
          {snapshot.shelters.length >= 2 && route && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                value={stop1}
                onChange={e => setStop1(e.target.value)}
                aria-label="Stop 1 shelter"
                className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
              >
                {snapshot.shelters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <span className="text-[11px] text-[var(--ink-tertiary)]">+</span>
              <select
                value={stop2}
                onChange={e => setStop2(e.target.value)}
                aria-label="Stop 2 shelter"
                className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
              >
                {snapshot.shelters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {onPreviewCombinedPlan && (
                <MagneticButton
                  type="button"
                  variant="secondary"
                  disabled={blocked || !snapshot.canVolunteer}
                  onClick={() => void handlePreviewCombined()}
                  className="!px-2.5 !py-1 !text-[11px]"
                >
                  {copy.previewCombinedBtn}
                </MagneticButton>
              )}
            </div>
          )}
          {combinedPreview && (
            <div className="mt-2 rounded border border-[var(--border)] bg-[var(--surface)] p-2 text-[11.5px]">
              {combinedPreview.ok && combinedPreview.combinedPlan ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {combinedPreview.combinedPlan.stops.map(s => `${s.shelterName}: ${s.quantity}`).join(' + ')} (
                    {combinedPreview.combinedPlan.totalDistanceKm} km)
                  </span>
                  {onAcceptCombinedPlan && (
                    <MagneticButton
                      type="button"
                      variant="primary"
                      disabled={blocked}
                      onClick={() =>
                        onAcceptCombinedPlan(
                          combinedPreview.combinedPlan!.bundleId,
                          combinedPreview.combinedPlan!.stops[0].shelterId,
                          combinedPreview.combinedPlan!.stops[1].shelterId,
                        )
                      }
                      className="!px-2.5 !py-1 !text-[11px]"
                    >
                      {copy.acceptCombinedBtn}
                    </MagneticButton>
                  )}
                </div>
              ) : (
                <span className="text-[var(--danger-ink)]">{combinedPreview.message}</span>
              )}
            </div>
          )}

          {onDockLease && (
            <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
              <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
                {copy.dockTitle}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={dockSlotId}
                  onChange={e => setDockSlotId(e.target.value)}
                  aria-label="Dock slot ID"
                  className="type-mono w-32 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
                />
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => onDockLease('acquireDockLease', dockSlotId)}
                  className="type-mono rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  {copy.acquireDockBtn}
                </button>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => onDockLease('renewDockLease', dockSlotId)}
                  className="type-mono rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  {copy.renewDockBtn}
                </button>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => onDockLease('releaseDockLease', dockSlotId)}
                  className="type-mono rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] hover:border-[var(--primary)] disabled:opacity-40"
                >
                  {copy.releaseDockBtn}
                </button>
              </div>
              {activeLeases.length > 0 && (
                <p className="type-mono mt-1.5 text-[10.5px] text-[var(--ink-tertiary)]">
                  Active slot lease: {activeLeases.map(l => `${l.slotId} (until ${l.expiresAt.slice(11, 16)} UTC)`).join(', ')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {(onPledgeDonation || onGetPledgeStatus) && (
        <div className="mt-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
              M15 · Server-linked donor promise → physical yard intake
            </p>
            {snapshot.openAllocationByShelter && (
              <span className="type-mono text-[10.5px] text-[var(--ink-tertiary)]">
                Open for new allocation: {Object.entries(snapshot.openAllocationByShelter).map(([k, v]) => `${k}=${v}`).join(' · ') || 'none'}
              </span>
            )}
          </div>
          {onPledgeDonation && (
            <form
              onSubmit={e => {
                e.preventDefault()
                const q = Math.max(1, Math.round(Number(pledgeQty) || 0))
                if (q > 0) onPledgeDonation(route?.bundleId ?? 'BR-001', pledgeShelterId, 'BLANKET', q)
              }}
              className="mt-2 flex flex-wrap items-center gap-2"
            >
              <select
                value={pledgeShelterId}
                onChange={e => setPledgeShelterId(e.target.value)}
                aria-label="Pledge destination shelter"
                className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
              >
                {snapshot.shelters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input
                type="number"
                min={1}
                value={pledgeQty}
                onChange={e => setPledgeQty(e.target.value)}
                aria-label="Blankets pledged"
                className="tabular-nums w-20 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[12px]"
              />
              <MagneticButton type="submit" variant="secondary" disabled={blocked} className="!px-2.5 !py-1 !text-[11px]">
                Record promise
              </MagneticButton>
            </form>
          )}
          {(snapshot.pledges ?? []).length > 0 && (
            <div className="mt-2 space-y-1.5">
              {(snapshot.pledges ?? []).map(p => (
                <div key={p.pledgeId} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[11.5px]">
                  <span>
                    <strong className="type-mono">{p.pledgeId}</strong> · Promised {p.promisedQuantity} for {p.shelterId} ·
                    Checked in {p.acceptedQuantity} · Unused {p.unusedClosedQuantity} · <strong>{p.status}</strong>
                    {p.lotId ? ` -> Lot ${p.lotId}` : ''}
                  </span>
                  {p.status === 'promised' && snapshot.canRegister && onAcceptPledgeIntake && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={p.promisedQuantity}
                        placeholder={String(p.promisedQuantity)}
                        value={intakeQuantities[p.pledgeId] ?? String(p.promisedQuantity)}
                        onChange={e => setIntakeQuantities(prev => ({ ...prev, [p.pledgeId]: e.target.value }))}
                        aria-label={`Accepted units for ${p.pledgeId}`}
                        className="tabular-nums w-16 rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px]"
                      />
                      <input
                        type="text"
                        placeholder="Close reason if partial"
                        value={intakeReasons[p.pledgeId] ?? ''}
                        onChange={e => setIntakeReasons(prev => ({ ...prev, [p.pledgeId]: e.target.value }))}
                        className="w-36 rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() =>
                          onAcceptPledgeIntake(
                            p.pledgeId,
                            Math.max(0, Math.round(Number(intakeQuantities[p.pledgeId] ?? p.promisedQuantity) || 0)),
                            intakeReasons[p.pledgeId],
                          )
                        }
                        className="type-mono rounded border border-[var(--primary)] bg-[var(--tint-sky)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--primary)]"
                      >
                        Check in
                      </button>
                      {onExpirePledge && (
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => onExpirePledge(p.pledgeId)}
                          className="type-mono rounded border border-[var(--border)] px-2 py-0.5 text-[10.5px]"
                        >
                          Expire no-show
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {onGetPledgeStatus && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-2">
              <input
                type="text"
                placeholder="Check counts-only pledge status (e.g. PLG-2-1)"
                value={pledgeLookupId}
                onChange={e => setPledgeLookupId(e.target.value)}
                className="type-mono min-w-[210px] flex-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
              />
              <button
                type="button"
                onClick={() => void onGetPledgeStatus(pledgeLookupId).then(setPledgeStatusView)}
                className="type-mono rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium hover:border-[var(--primary)]"
              >
                Inspect donor counts
              </button>
              {pledgeStatusView && (
                <span className="text-[11px] text-[var(--ink-secondary)]">
                  {pledgeStatusView.ok
                    ? `${pledgeStatusView.pledgeId}: promised ${pledgeStatusView.promisedQuantity}, yard ${pledgeStatusView.acceptedQuantity}, delivered ${pledgeStatusView.deliveredQuantity ?? 0}, closed unused ${pledgeStatusView.unusedClosedQuantity}`
                    : `${pledgeStatusView.code}: ${pledgeStatusView.message}`}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
