import { useId, useRef, useState, type FormEvent } from 'react'
import type { SplitPlan, SplitPreviewResult } from '../../cloud.ts'
import { MagneticButton } from '../ui/MagneticButton.tsx'

export function ReviseRequestForm({ current, received, blocked, itemLabel = 'supplies', onRevise }: {
  current: number
  received: number
  blocked: boolean
  itemLabel?: string
  onRevise: (total: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const value = draft ?? String(current)
  const validate = () => {
    const quantity = Number(value)
    if (value.trim() === '' || !Number.isSafeInteger(quantity) || quantity < received || quantity > 2_147_483_647) {
      return `Enter a whole number from ${received} to 2,147,483,647.`
    }
    return quantity === current ? 'Enter a different requested total.' : ''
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
    onRevise(Number(value))
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      <label htmlFor={id} className="block text-[14px] font-semibold">Requested total</label>
      <div className="flex flex-wrap items-start gap-2">
        <input
          ref={input}
          id={id}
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
          onBlur={() => setError(draft === null || value === String(current) ? '' : validate())}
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
      else setMessage(result.message || 'Could not prepare a split plan.')
    } catch {
      setMessage('Could not preview the split. Check the connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-3.5">
      {plan && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([
            [plan.sourceShelterId, plan.sourceQuantity],
            [plan.destinationShelterId, plan.destinationQuantity],
          ] as const).map(([shelterId, quantity]) => (
            <div key={shelterId} className="rounded-[8px] bg-[var(--surface-container-lowest)] p-3">
              <dt className="text-sm text-[var(--ink-secondary)]">{shelterName(shelterId)}</dt>
              <dd className="font-semibold tabular-nums">{quantity} {itemLabel}</dd>
            </div>
          ))}
        </dl>
      )}
      {stale && <p role="status" className="text-sm">The ledger changed. Refresh the split plan before accepting.</p>}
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
            Accept split
          </MagneticButton>
        ) : (
          <MagneticButton disabled={blocked || loading} onClick={() => void preview()} variant="primary" className="!min-h-[44px]">
            {loading ? 'Loading split…' : stale || message ? 'Refresh split plan' : 'Preview split'}
          </MagneticButton>
        )}
        {onRequestRelay && surplus > 0 && relayStatus !== 'requested' && (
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
          className="min-h-[42px] min-w-[200px] flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-sm text-[var(--ink-primary)]"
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
  blocked,
  onVerify,
}: {
  total: number
  itemLabel?: string
  returnReason?: string | null
  blocked: boolean
  onVerify: (usableQuantity: number) => void
}) {
  const [draft, setDraft] = useState(String(total))
  const [error, setError] = useState('')
  const id = useId()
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
