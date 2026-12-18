import { useId, useRef, useState, type FormEvent } from 'react'
import { itemShortLabel, type Urgency } from '@raahat/workflow'
import type { DispatchException, MatchRanking, ReconciliationSummary, SplitPlan, SplitPreviewResult } from '../../cloud.ts'
import { MagneticButton } from '../ui/MagneticButton.tsx'

const URGENCY_OPTIONS: Array<{ value: Urgency; label: string }> = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
]

export function ReviseRequestForm({ current, currentUrgency = 'NORMAL', received, blocked, itemLabel = 'supplies', onRevise }: {
  current: number
  currentUrgency?: Urgency
  received: number
  blocked: boolean
  itemLabel?: string
  onRevise: (total: number, urgency?: Urgency) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [urgency, setUrgency] = useState<Urgency>(currentUrgency)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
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
        <button type="submit" aria-disabled={blocked} className="min-h-[44px] rounded-[8px] bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)]">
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
  shelterName,
  onPreview,
  onAccept,
  onRequestRelay,
}: {
  version: number
  blocked: boolean
  itemLabel?: string
  surplus?: number
  fullCancellation?: boolean
  shelterLabel?: string
  relayStatus?: 'requested' | 'refused' | 'stored' | null
  shelterName: (id: string) => string
  onPreview: () => Promise<SplitPreviewResult>
  onAccept: (plan: SplitPlan) => void
  onRequestRelay?: () => void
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
      <div className="flex flex-wrap gap-2">
        {plan && !stale ? (
          <MagneticButton disabled={blocked} onClick={() => onAccept(plan)} variant="primary" className="!min-h-[44px]">
            {plan.sourceQuantity === 0 ? `Accept full reroute to ${shelterName(plan.destinationShelterId)}` : 'Accept split'}
          </MagneticButton>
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
  onReport,
}: {
  blocked: boolean
  onReport: (reason: string) => void
}) {
  const [reason, setReason] = useState('Shelter closed')
  const [error, setError] = useState('')
  const id = useId()

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('Enter why the delivery could not be completed.')
      return
    }
    setError('')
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
          className="min-h-[42px] w-full min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm text-[var(--ink-primary)] sm:w-auto sm:min-w-[180px]"
        />
        <button
          type="submit"
          disabled={blocked}
          className="min-h-[42px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer transition-colors hover:border-[var(--accent-coral)] hover:text-[var(--accent-coral)] disabled:opacity-50"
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
  disputedStatus = null,
  blocked,
  onVerify,
}: {
  total: number
  itemLabel?: string
  returnReason?: string | null
  disputedStatus?: 'awaiting_driver_ack' | 'driver_confirmed' | 'disputed' | null
  blocked: boolean
  onVerify: (usableQuantity: number, evidenceNote?: string) => void
}) {
  const [draft, setDraft] = useState(String(total))
  const [evidenceNote, setEvidenceNote] = useState('')
  const [error, setError] = useState('')
  const id = useId()
  const usable = Number(draft)
  const valid = draft.trim() !== '' && Number.isSafeInteger(usable) && usable >= 0 && usable <= total

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    if (disputedStatus === 'awaiting_driver_ack') {
      setError('Assigned driver must acknowledge the remaining count before yard check-in.')
      return
    }
    if (disputedStatus === 'disputed' && !evidenceNote.trim()) {
      setError('Enter verification evidence note before closing disputed units.')
      return
    }
    if (!valid) {
      setError(`Enter usable returned units between 0 and ${total}.`)
      return
    }
    setError('')
    onVerify(usable, evidenceNote.trim() || undefined)
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] p-3.5">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-[var(--ink-primary)]">
          Return pending ({total} {itemLabel}) · {returnReason || 'Failed handoff'}
        </p>
        <p className="text-[13px] text-[var(--ink-secondary)]">
          {disputedStatus === 'awaiting_driver_ack'
            ? 'Blocked until assigned driver acknowledges units still in hand or flags a discrepancy.'
            : 'Inspect physical condition at the collection point before returning stock to available inventory.'}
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
        {disputedStatus && (
          <input
            type="text"
            value={evidenceNote}
            onChange={e => { setEvidenceNote(e.target.value); setError('') }}
            placeholder="Verification evidence note"
            aria-label="Verification evidence note"
            className="min-h-[44px] flex-1 min-w-[160px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm"
          />
        )}
        <MagneticButton type="submit" disabled={blocked || disputedStatus === 'awaiting_driver_ack'} variant="primary" className="!min-h-[44px]">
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
  onOverride?: (bundleId: string, shelterId: string, priorityReason?: string) => void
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
          Filtered by item, capacity &amp; open hours · Urgency → Distance
        </span>
      </div>
      {canOverride && onOverride && (
        <input
          type="text"
          value={overrideReason}
          onChange={e => setOverrideReason(e.target.value)}
          placeholder="Optional priority reason (recorded on ledger if pinning)"
          aria-label="Coordinator priority reason"
          className="min-h-[36px] w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1 text-[12px]"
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
                  ~{item.distanceKm} km est.
                </span>
              </div>
              <p className="text-[12px] text-[var(--ink-secondary)]">{item.reason}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {item.eligible && item.shelterId !== activeShelterId && (
                <button
                  type="button"
                  onClick={() => onSelectShelter(item.shelterId)}
                  className="min-h-[32px] rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--primary)] cursor-pointer hover:border-[var(--primary)]"
                >
                  Select →
                </button>
              )}
              {canOverride && onOverride && item.eligible && item.rank !== 1 && (
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => {
                    onOverride(bundleId, item.shelterId, overrideReason.trim() || undefined)
                    setOverrideReason('')
                  }}
                  className="min-h-[32px] rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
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
  onRepack,
}: {
  total: number
  itemLabel?: string
  blocked: boolean
  onRepack: (splitQuantity: number) => void
}) {
  const [draft, setDraft] = useState(String(Math.floor(total / 2)))
  const [error, setError] = useState('')
  const id = useId()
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
          className="w-24 min-h-[40px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 tabular-nums text-sm"
        />
        <button type="submit" disabled={blocked} className="min-h-[40px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]">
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
  cloudMode,
}: {
  summary: ReconciliationSummary
  damagedTotal: number
  cloudMode: boolean
}) {
  const { groups, shelterNeeds } = summary
  return (
    <section
      aria-label="Live unit reconciliation"
      className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-[14px] font-bold text-[var(--ink-primary)]">Live unit reconciliation</h3>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            Counts strictly leaf bundles · Pending returns stay excluded from incoming and available stock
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
                  s.needed > 0
                    ? 'bg-[var(--tint-peach)] text-[var(--accent-coral)]'
                    : 'bg-[var(--tint-mint)] text-[var(--accent-mint)]'
                }`}>
                  {s.needed > 0 ? `Needs ${s.needed}` : 'Met'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {damagedTotal > 0 && (
        <div className="font-mono text-[11.5px] font-semibold text-[var(--error-ink)] tabular-nums">
          Total damaged / written off across yard checks: {damagedTotal} units
        </div>
      )}
    </section>
  )
}

export function ShelterReadinessControls({
  temporarilyClosed,
  acceptingUntil,
  lastConfirmedAt,
  gateNotes,
  blocked,
  onUpdate,
}: {
  temporarilyClosed?: boolean
  acceptingUntil?: string | null
  lastConfirmedAt?: string | null
  gateNotes?: string | null
  blocked: boolean
  onUpdate: (patch: { temporarilyClosed?: boolean; acceptingUntil?: string | null; gateNotes?: string | null }) => void
}) {
  const [untilDraft, setUntilDraft] = useState(acceptingUntil ?? '06:00 IST')
  const [gateDraft, setGateDraft] = useState(gateNotes ?? '')
  return (
    <div className="space-y-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
          Night-shift readiness &amp; gate hours
        </span>
        <span className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
          temporarilyClosed
            ? 'bg-[var(--error-bg)] text-[var(--error-ink)]'
            : 'bg-[var(--tint-mint)] text-[var(--accent-mint)]'
        }`}>
          {temporarilyClosed ? 'Temporarily closed' : 'Open & accepting'}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          type="text"
          value={untilDraft}
          onChange={e => setUntilDraft(e.target.value)}
          placeholder="Accepting until (e.g. 06:00 IST)"
          aria-label="Accepting until time"
          className="min-h-[38px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1 text-[12.5px]"
        />
        <input
          type="text"
          value={gateDraft}
          onChange={e => setGateDraft(e.target.value)}
          placeholder="Gate landmark & night entry notes"
          aria-label="Gate notes for courier"
          className="min-h-[38px] rounded-[7px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1 text-[12.5px]"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
          {lastConfirmedAt ? `Confirmed at ${lastConfirmedAt.slice(11, 16)} UTC` : 'Not confirmed yet this shift'}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={blocked}
            onClick={() => onUpdate({ temporarilyClosed: false, acceptingUntil: untilDraft, gateNotes: gateDraft })}
            className="min-h-[36px] rounded-[7px] bg-[var(--primary)] px-3 py-1 text-[12px] font-semibold text-[var(--on-primary)] cursor-pointer disabled:opacity-60"
          >
            Confirm open &amp; ready
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={() => onUpdate({ temporarilyClosed: !temporarilyClosed, gateNotes: gateDraft })}
            className="min-h-[36px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer disabled:opacity-60"
          >
            {temporarilyClosed ? 'Reopen shelter' : 'Mark temporarily closed'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function PartialReceiptControls({
  maxQuantity,
  itemLabel,
  blocked,
  onPartialReceive,
}: {
  maxQuantity: number
  itemLabel: string
  blocked: boolean
  onPartialReceive: (acceptedQuantity: number) => void
}) {
  const [accepted, setAccepted] = useState(String(Math.max(1, maxQuantity - 1)))
  const [error, setError] = useState('')
  if (maxQuantity < 2) return null
  const num = Number(accepted)
  const valid = Number.isSafeInteger(num) && num >= 1 && num < maxQuantity

  return (
    <form
      noValidate
      onSubmit={e => {
        e.preventDefault()
        if (blocked) return
        if (!valid) {
          setError(`Enter partial accepted units between 1 and ${maxQuantity - 1}.`)
          return
        }
        setError('')
        onPartialReceive(num)
      }}
      className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5"
    >
      <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
        Can accept only part of {maxQuantity} {itemLabel}?
      </div>
      <p className="text-[12px] text-[var(--ink-secondary)]">
        Record what the shelter accepts now; the rest stays with the driver awaiting acknowledgement.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          min={1}
          max={maxQuantity - 1}
          value={accepted}
          onChange={e => { setAccepted(e.target.value); setError('') }}
          aria-label="Partial accepted quantity"
          className="w-24 min-h-[40px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 tabular-nums text-sm"
        />
        <button
          type="submit"
          disabled={blocked}
          className="min-h-[40px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
        >
          Accept {valid ? num : '—'} &amp; leave {valid ? maxQuantity - num : '—'} with driver
        </button>
      </div>
      {error && <p role="alert" className="text-[12.5px] text-[var(--error-ink)]">{error}</p>}
    </form>
  )
}

export function AckPartialCustodyControls({
  quantity,
  itemLabel,
  blocked,
  onAck,
}: {
  quantity: number
  itemLabel: string
  blocked: boolean
  onAck: (missingQuantity?: number, note?: string) => void
}) {
  const [missingDraft, setMissingDraft] = useState('0')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const missingNum = Number(missingDraft)
  const validMissing = Number.isSafeInteger(missingNum) && missingNum >= 0 && missingNum <= quantity

  return (
    <div className="space-y-2.5 rounded-[10px] border border-[var(--accent-coral)]/30 bg-[var(--tint-amber)] p-3.5">
      <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
        Driver acknowledgement required for remaining {quantity} {itemLabel}
      </div>
      <p className="text-[12.5px] text-[var(--ink-secondary)]">
        Confirm all {quantity} units are still in your custody, or record missing/disputed units with evidence (missing items are never marked available or damaged).
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[12px] font-medium text-[var(--ink-secondary)]">
          Missing
          <input
            type="number"
            min={0}
            max={quantity}
            value={missingDraft}
            onChange={e => { setMissingDraft(e.target.value); setError('') }}
            className="ml-1.5 w-20 min-h-[38px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1 tabular-nums text-sm"
          />
        </label>
        <input
          type="text"
          value={note}
          onChange={e => { setNote(e.target.value); setError('') }}
          placeholder="Evidence / discrepancy note"
          aria-label="Evidence note"
          className="min-h-[38px] flex-1 min-w-[160px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 text-sm"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <MagneticButton
          disabled={blocked || !validMissing}
          onClick={() => {
            if (!validMissing) {
              setError(`Enter missing units between 0 and ${quantity}.`)
              return
            }
            if (missingNum > 0 && !note.trim()) {
              setError('Enter an evidence note before reporting missing units.')
              return
            }
            setError('')
            onAck(missingNum, note.trim() || undefined)
          }}
          variant="primary"
          className="!min-h-[42px]"
        >
          {missingNum > 0 ? `Report ${missingNum} missing & keep ${quantity - missingNum}` : `Acknowledge ${quantity} in hand`}
        </MagneticButton>
      </div>
      {error && <p role="alert" className="text-[12.5px] text-[var(--error-ink)]">{error}</p>}
    </div>
  )
}

export function ExceptionQueuePanel({
  exceptions,
  blocked,
  onAckException,
  onNotify,
}: {
  exceptions: DispatchException[]
  blocked: boolean
  onAckException?: (id: string, decision: 'acknowledged' | 'declined', bundleId: string, shelterId: string | null) => void
  onNotify?: (text: string, tone?: 'success' | 'info') => void
}) {
  if (exceptions.length === 0) return null
  const summaryText = exceptions.map(ex => ex.privacySafeSummary).join('\n')
  const copySummary = () => {
    void navigator.clipboard?.writeText(summaryText)
    onNotify?.('Copied privacy-safe shift handoff summary', 'info')
  }
  return (
    <section
      aria-label="Night-shift exception queue"
      className="space-y-3 rounded-[12px] border border-[var(--accent-coral)]/25 bg-[var(--surface-container-low)] p-4 text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <h3 className="text-[14px] font-bold text-[var(--ink-primary)]">
            Night-shift exception queue ({exceptions.length})
          </h3>
          <p className="text-[12px] text-[var(--ink-secondary)]">
            Deduplicated by trip &amp; revision · Unacknowledged items escalate once to Coordinator
          </p>
        </div>
        <button
          type="button"
          onClick={copySummary}
          className="min-h-[34px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
        >
          Copy handoff summary
        </button>
      </div>
      <div className="space-y-2">
        {exceptions.map(ex => (
          <div
            key={ex.id}
            className="flex flex-wrap items-start justify-between gap-3 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3 text-[12.5px]"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] font-bold text-[var(--primary)]">{ex.bundleId}</span>
                <span className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                  ex.status === 'escalated'
                    ? 'bg-[var(--error-bg)] text-[var(--error-ink)]'
                    : ex.status === 'acknowledged'
                      ? 'bg-[var(--tint-mint)] text-[var(--accent-mint)]'
                      : ex.status === 'declined'
                        ? 'bg-[var(--surface-container-high)] text-[var(--ink-secondary)]'
                        : 'bg-[var(--tint-amber)] text-[var(--tertiary)]'
                }`}>
                  {ex.escalatedToCoordinator ? 'Escalated to coordinator' : ex.status}
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-tertiary)] tabular-nums">
                  {ex.ageMinutes}m · Owner: {ex.responsibleActor}
                </span>
              </div>
              <div className="font-semibold text-[var(--ink-primary)]">{ex.whatChanged}</div>
              <div className="text-[12px] text-[var(--ink-secondary)]">
                Holder: {ex.holder} · Next: {ex.nextAction}
              </div>
            </div>
            {onAckException && ex.status !== 'acknowledged' && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => onAckException(ex.id, 'acknowledged', ex.bundleId, ex.shelterId)}
                  className="min-h-[34px] rounded-[6px] bg-[var(--primary)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--on-primary)] cursor-pointer disabled:opacity-60"
                >
                  Acknowledge
                </button>
                {ex.status !== 'declined' && (
                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => onAckException(ex.id, 'declined', ex.bundleId, ex.shelterId)}
                    className="min-h-[34px] rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--ink-primary)] cursor-pointer disabled:opacity-60"
                  >
                    Decline
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
