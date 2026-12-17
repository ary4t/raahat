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

export function SplitControls({ version, blocked, itemLabel = 'supplies', shelterName, onPreview, onAccept }: {
  version: number
  blocked: boolean
  itemLabel?: string
  shelterName: (id: string) => string
  onPreview: () => Promise<SplitPreviewResult>
  onAccept: (plan: SplitPlan) => void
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
      {plan && !stale ? (
        <MagneticButton disabled={blocked} onClick={() => onAccept(plan)} variant="primary" className="!min-h-[44px]">
          Accept split
        </MagneticButton>
      ) : (
        <MagneticButton disabled={blocked || loading} onClick={() => void preview()} variant="primary" className="!min-h-[44px]">
          {loading ? 'Loading split…' : stale || message ? 'Refresh split plan' : 'Preview split'}
        </MagneticButton>
      )}
    </div>
  )
}
