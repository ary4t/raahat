import { QrCode } from 'lucide-react'
import { StatusBadge } from './StatusBadge.tsx'

export function HandoffQrBadge({
  reference,
  otp,
  consumed,
}: {
  reference: string
  otp: string
  consumed: boolean
}) {
  // Deterministic 7x7 visual matrix derived from reference + otp
  const seed = `${reference}:${otp}`
  const cells: boolean[] = []
  for (let i = 0; i < 49; i++) {
    const code = seed.charCodeAt(i % seed.length)
    const row = Math.floor(i / 7)
    const col = i % 7
    const isCorner = (row < 2 && col < 2) || (row < 2 && col > 4) || (row > 4 && col < 2)
    cells.push(isCorner || ((code + i * 7) % 3 !== 0))
  }

  return (
    <div className="inline-flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3.5 py-2.5">
      <div
        aria-label={`QR verification code for ${reference}`}
        className="grid h-12 w-12 shrink-0 grid-cols-7 gap-[1.5px] rounded-[6px] bg-white p-1.5 border border-[var(--border-subtle)]"
      >
        {cells.map((on, idx) => (
          <span key={idx} className={on ? 'bg-[#1C1B19]' : 'bg-transparent'} />
        ))}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-tertiary)]">
            <QrCode className="h-3 w-3" />
            Single-use handoff OTP
          </span>
          <StatusBadge tone={consumed ? 'neutral' : 'active'}>
            {consumed ? 'Used' : 'Active'}
          </StatusBadge>
        </div>
        <p className="mt-0.5 font-mono text-[17px] font-bold tracking-[0.16em] text-[var(--ink-primary)]">
          {otp}
        </p>
      </div>
    </div>
  )
}
