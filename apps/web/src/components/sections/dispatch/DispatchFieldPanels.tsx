import { useEffect, useId, useState, type FormEvent } from 'react'
import { ITEM_CATALOG, itemShortLabel, type Item } from '@raahat/workflow'
import type {
  CombinedPreviewResult,
  DispatchRoute,
  DonorPledgeStatusResult,
  HandoffInspection,
  OrgMemberSummary,
  ShiftExportResult,
  Snapshot,
} from '../../../cloud.ts'
import { fieldText, translateCustodyStatus, type DispatchLocale } from '../../../lib/i18n.ts'
import { MagneticButton } from '../../ui/MagneticButton.tsx'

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
  const [nextShiftLabel, setNextShiftLabel] = useState('Shift 2 Â· Evening')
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
        `| ${row.scenario} | ${row.order} | ${row.baselineSec || 'â€”'} | ${row.raahatSec || 'â€”'} | ${row.baselineMsgs || 'â€”'} | ${row.raahatMsgs || 'â€”'} | ${row.failedNote || 'â€”'} |`,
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
            {snapshot.orgId ?? 'ORG#DEFAULT'} Â· {shiftId}
            {snapshot.carryForwardFromShiftId ? ` Â· From ${snapshot.carryForwardFromShiftId}` : ''}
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
              Closed audit: expected <strong className="tabular-nums">{snapshot.physicalAudit.expectedYardUnits}</strong> Â·
              counted <strong className="tabular-nums">{snapshot.physicalAudit.observedPhysicalUnits}</strong> Â·
              variance <strong className="tabular-nums">{snapshot.physicalAudit.variance}</strong>
            </p>
          )}
          <form onSubmit={handleCloseShift} className="mt-2 flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor={physicalInputId} className="block text-[11px] text-[var(--ink-secondary)]">
                Actual counted units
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
            Scoped members ({members.length} active/invited) Â· Name + ID only (no personal phone/email)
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
                    {m.role} Â· {m.status}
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
              M10B Â· Shadow rehearsal & pilot boundary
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
                          placeholder="â€”"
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
                          placeholder="â€”"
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
                          placeholder="â€”"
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
                          placeholder="â€”"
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
                  ? 'Stop trial Â· reconcile manually'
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
                Take over unfinished deliveries ({snapshot.handover.fromShiftId} â†’ {shiftId})
              </p>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                Status: <strong>{snapshot.handover.status}</strong> Â· Owner: <strong>{snapshot.handover.responsibleOwner}</strong> Â·
                Holder: <strong>{snapshot.handover.lastVerifiedHolder}</strong> Â· Unresolved: <strong className="tabular-nums">{snapshot.handover.unresolvedCount}</strong>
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
      setVoiceDraft(prev => prev || (locale === 'hi' ? 'à¤¶à¥‡à¤²à¥à¤Ÿà¤° à¤ªà¤° à¤¸à¤ªà¥à¤²à¤¾à¤ˆ à¤ªà¤¹à¥à¤‚à¤š à¤—à¤ˆ â€” à¤¸à¤®à¥€à¤•à¥à¤·à¤¾ à¤•à¥‡ à¤¬à¤¾à¤¦ à¤ªà¤•à¥à¤•à¤¾ à¤•à¤°à¥‡à¤‚' : 'Arrived at gate â€” review before confirming receipt'))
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
      setVoiceNotice('Draft ready â€” review before submitting')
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
      aria-label="Field verification and handoff tools"
      className="card-tactile rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <p className="type-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-tertiary)]">
            FIELD VERIFICATION & HANDOFF SAFETY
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
          {locale === 'hi' ? 'à¤µà¤°à¥à¤¤à¤®à¤¾à¤¨ à¤¸à¥à¤¥à¤¿à¤¤à¤¿ (à¤¹à¤¿à¤‚à¤¦à¥€ / EN):' : 'Current bundle meaning:'}{' '}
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
              {copy.gateDirections} â†’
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
            placeholder={voiceNotice ?? 'Draft field note â€” never auto-submitted'}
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
                    Destination: <strong>{inspection.shelterName}</strong> Â· Count: <strong>{inspection.quantity}</strong>{' '}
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
              Donor pledge â†’ Receive donations
            </p>
            {snapshot.openAllocationByShelter && (
              <span className="type-mono text-[10.5px] text-[var(--ink-tertiary)]">
                Open for new allocation: {Object.entries(snapshot.openAllocationByShelter).map(([k, v]) => `${k}=${v}`).join(' Â· ') || 'none'}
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
                    <strong className="type-mono">{p.pledgeId}</strong> Â· Promised {p.promisedQuantity} for {p.shelterId} Â·
                    Checked in {p.acceptedQuantity} Â· Unused {p.unusedClosedQuantity} Â· <strong>{p.status}</strong>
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
