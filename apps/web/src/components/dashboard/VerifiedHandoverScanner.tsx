import { useState, type FormEvent } from 'react'
import { QrCode, ShieldCheck } from 'lucide-react'
import { usePlatform } from '../../lib/platform-store.tsx'
import type { HandoverInspectionDTO } from '../../services/aws-platform.ts'
import { Button } from '../ui/Button.tsx'
import { Card, CardBody, CardHeader } from '../ui/Card.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'

interface VerifiedHandoverScannerProps {
  destinationId: string
  destinationName: string
  onCommitted?: () => Promise<void> | void
}

export function VerifiedHandoverScanner({
  destinationId,
  destinationName,
  onCommitted,
}: VerifiedHandoverScannerProps) {
  const { inspectLiveHandoverCredential, commitLiveVerifiedHandover, listIncomingLiveContributions } = usePlatform()

  const [codeInput, setCodeInput] = useState('')
  const [inspection, setInspection] = useState<HandoverInspectionDTO | null>(null)
  const [targetVersion, setTargetVersion] = useState<number>(1)
  const [acceptedQty, setAcceptedQty] = useState(0)
  const [shortfallReason, setShortfallReason] = useState('')
  const [feedback, setFeedback] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const handleInspect = async (event: FormEvent) => {
    event.preventDefault()
    setErrorMsg('')
    setFeedback('')
    setInspection(null)
    setBusy(true)
    const res = await inspectLiveHandoverCredential(codeInput.trim(), destinationId)
    if (!res.ok) {
      setBusy(false)
      setErrorMsg(res.message)
      return
    }
    if (res.data.targetKind === 'contribution') {
      const incoming = await listIncomingLiveContributions(destinationId)
      if (incoming.ok) {
        const matched = incoming.data.find(c => c.id === res.data.targetId)
        if (matched) setTargetVersion(matched.version)
      }
    }
    setBusy(false)
    setInspection(res.data)
    setAcceptedQty(res.data.expectedQuantity)
    setShortfallReason('')
  }

  const handleCommit = async (event: FormEvent) => {
    event.preventDefault()
    if (!inspection) return
    setErrorMsg('')
    setFeedback('')
    setBusy(true)
    const res = await commitLiveVerifiedHandover({
      targetKind: inspection.targetKind,
      targetId: inspection.targetId,
      expectedVersion: targetVersion,
      verificationMode: 'credential',
      handoverCode: codeInput.trim(),
      expectedRecipientId: destinationId,
      acceptedQuantity: acceptedQty,
      ...(acceptedQty < inspection.expectedQuantity && shortfallReason.trim()
        ? { shortfallReason: shortfallReason.trim() }
        : {}),
    })
    setBusy(false)
    if (!res.ok) {
      setErrorMsg(res.message)
      return
    }
    setFeedback(res.message ?? 'Verified handover committed.')
    setInspection(null)
    setCodeInput('')
    await onCommitted?.()
  }

  return (
    <Card variant="tinted" tint="sky">
      <CardHeader>
        <div>
          <p className="type-eyebrow text-[var(--primary)]">Verified QR / Single-Use Handover</p>
          <h2 className="type-h3 text-[var(--ink-primary)]">Inspect &amp; verify handover code ({destinationName})</h2>
          <p className="text-[13px] text-[var(--ink-secondary)]">
            Scanning inspects item, sender, and count read-only without mutating inventory until physical counts are confirmed.
          </p>
        </div>
        <QrCode className="h-5 w-5 text-[var(--primary)] shrink-0" />
      </CardHeader>
      <CardBody className="space-y-3">
        <form onSubmit={e => void handleInspect(e)} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={codeInput}
            onChange={e => setCodeInput(e.target.value.toUpperCase())}
            placeholder="Enter code (e.g. HND-9A3F8C21)"
            className="flex-1 min-w-[200px] min-h-[40px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 font-mono text-[13.5px]"
          />
          <Button type="submit" variant="secondary" size="sm" disabled={busy || !codeInput.trim()}>
            Inspect code (read-only)
          </Button>
        </form>

        {errorMsg && (
          <p role="alert" className="rounded-[var(--radius-sm)] bg-[var(--error-bg)] px-3 py-2 text-[13px] font-medium text-[var(--error-ink)]">
            {errorMsg}
          </p>
        )}
        {feedback && (
          <p role="status" className="rounded-[var(--radius-sm)] bg-[var(--tint-mint)] px-3 py-2 text-[13px] font-medium text-[var(--ink-primary)]">
            {feedback}
          </p>
        )}

        {inspection && (
          <form onSubmit={e => void handleCommit(e)} className="space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--surface-container-lowest)] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="verified">Read-only preview ready</StatusBadge>
              <span className="font-mono text-[12px] text-[var(--primary)]">{inspection.referenceNumber}</span>
            </div>
            <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
              {inspection.expectedQuantity} × {inspection.expectedItem} · From {inspection.sendingParty} → {inspection.recipient}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[12.5px] font-medium">
                Actual accepted quantity (expected {inspection.expectedQuantity})
                <input
                  type="number"
                  min={0}
                  max={inspection.expectedQuantity}
                  value={acceptedQty}
                  onChange={e => setAcceptedQty(Math.max(0, Math.min(inspection.expectedQuantity, Number(e.target.value) || 0)))}
                  className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3"
                />
              </label>
              <label className="text-[12.5px] font-medium">
                Shortfall / damage reason {acceptedQty < inspection.expectedQuantity ? '*' : '(optional)'}
                <input
                  type="text"
                  required={acceptedQty < inspection.expectedQuantity}
                  value={shortfallReason}
                  onChange={e => setShortfallReason(e.target.value)}
                  placeholder="Required if fewer accepted"
                  className="mt-1 w-full min-h-[38px] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setInspection(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={busy} leftIcon={<ShieldCheck className="h-4 w-4" />}>
                Consume code &amp; confirm handover
              </Button>
            </div>
          </form>
        )}
      </CardBody>
    </Card>
  )
}
