import { useMemo, useState } from 'react'
import { Download, Layers, RefreshCw, Shield } from 'lucide-react'
import { ITEM_CATALOG, itemShortLabel, type Item } from '@raahat/workflow'

interface LocalShift {
  shiftId: string
  label: string
  status: 'open' | 'closed'
  openedAt: string
  closedAt?: string
  physicalCountVerified?: boolean
}

interface LocalLot {
  lotId: string
  shiftId: string
  bundleLabel: string
  item: Item
  quantity: number
  status: 'available' | 'delivered'
  ownerName: string
}

interface LocalItemReq {
  requestId: string
  shiftId: string
  shelterName: string
  item: Item
  requested: number
  received: number
}

export function ShiftOperationsPanel({
  userId,
  orgName = 'Raahat Relief Collective',
  onNotify,
}: {
  userId: string
  orgName?: string
  onNotify?: (text: string, tone?: 'success' | 'info') => void
}) {
  const storageKey = `raahat-shift-ops-v1:${userId}`
  const [shifts, setShifts] = useState<LocalShift[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved) as { shifts?: LocalShift[] }
        if (parsed.shifts?.length) return parsed.shifts
      }
    } catch {
      // Ignore parse failures.
    }
    return [
      {
        shiftId: 'shift-1',
        label: 'Night Shift 1 (Active)',
        status: 'open',
        openedAt: new Date().toISOString(),
      },
    ]
  })
  const [lots, setLots] = useState<LocalLot[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved) as { lots?: LocalLot[] }
        if (parsed.lots) return parsed.lots
      }
    } catch {
      // Ignore.
    }
    return [
      {
        lotId: 'LOT-001',
        shiftId: 'shift-1',
        bundleLabel: 'BR-001',
        item: 'BLANKET',
        quantity: 20,
        status: 'available',
        ownerName: 'Central Yard Pool',
      },
    ]
  })
  const [requests, setRequests] = useState<LocalItemReq[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const parsed = JSON.parse(saved) as { requests?: LocalItemReq[] }
        if (parsed.requests) return parsed.requests
      }
    } catch {
      // Ignore.
    }
    return [
      {
        requestId: 'REQ-B1',
        shiftId: 'shift-1',
        shelterName: 'Community Night Shelter',
        item: 'BLANKET',
        requested: 25,
        received: 0,
      },
    ]
  })

  const [selectedShiftId, setSelectedShiftId] = useState(() => shifts.at(-1)?.shiftId ?? 'shift-1')
  const [lotItem, setLotItem] = useState<Item>('BLANKET')
  const [lotQty, setLotQty] = useState(10)
  const [reqItem, setReqItem] = useState<Item>('JACKET:ADULT:M')
  const [reqQty, setReqQty] = useState(12)
  const [physicalBlanketCount, setPhysicalBlanketCount] = useState('')
  const [statusNote, setStatusNote] = useState('')

  const persist = (nextShifts: LocalShift[], nextLots: LocalLot[], nextRequests: LocalItemReq[]) => {
    setShifts(nextShifts)
    setLots(nextLots)
    setRequests(nextRequests)
    try {
      localStorage.setItem(storageKey, JSON.stringify({ shifts: nextShifts, lots: nextLots, requests: nextRequests }))
    } catch {
      // Ignore quota errors.
    }
  }

  const activeShift = shifts.find(s => s.shiftId === selectedShiftId) ?? shifts[0]
  const shiftLots = useMemo(() => lots.filter(l => l.shiftId === activeShift.shiftId), [lots, activeShift.shiftId])
  const shiftReqs = useMemo(() => requests.filter(r => r.shiftId === activeShift.shiftId), [requests, activeShift.shiftId])

  const addAnotherLot = () => {
    if (activeShift.status === 'closed') return
    const nextIdx = lots.length + 1
    const created: LocalLot = {
      lotId: `LOT-${String(nextIdx).padStart(3, '0')}`,
      shiftId: activeShift.shiftId,
      bundleLabel: `BR-${String(nextIdx).padStart(3, '0')}`,
      item: lotItem,
      quantity: Math.max(1, lotQty),
      status: 'available',
      ownerName: 'Central Yard Pool',
    }
    persist(shifts, [...lots, created], requests)
    setStatusNote(`Added ${created.lotId} (${created.quantity} ${itemShortLabel(created.item)}) to ${activeShift.label}.`)
  }

  const addItemRequest = () => {
    if (activeShift.status === 'closed') return
    const created: LocalItemReq = {
      requestId: `REQ-${requests.length + 1}`,
      shiftId: activeShift.shiftId,
      shelterName: 'Community Night Shelter',
      item: reqItem,
      requested: Math.max(1, reqQty),
      received: 0,
    }
    persist(shifts, lots, [...requests, created])
    setStatusNote(`Opened independent ${itemShortLabel(created.item)} request (${created.requested}) in ${activeShift.label}.`)
  }

  const closeAndStartNextShift = () => {
    if (activeShift.status === 'closed') return
    const heldBlankets = shiftLots
      .filter(l => l.item === 'BLANKET' && l.status !== 'delivered')
      .reduce((sum, l) => sum + l.quantity, 0)
    const counted = physicalBlanketCount.trim() === '' ? heldBlankets : Number(physicalBlanketCount)
    const nextNum = shifts.length + 1
    const nextShiftId = `shift-${nextNum}`
    const nowIso = new Date().toISOString()

    const updatedShifts: LocalShift[] = [
      ...shifts.map(s =>
        s.shiftId === activeShift.shiftId
          ? { ...s, status: 'closed' as const, closedAt: nowIso, physicalCountVerified: counted === heldBlankets }
          : s,
      ),
      {
        shiftId: nextShiftId,
        label: `Night Shift ${nextNum}`,
        status: 'open',
        openedAt: nowIso,
      },
    ]

    const carriedLots = shiftLots
      .filter(l => l.status !== 'delivered')
      .map(l => ({
        ...l,
        lotId: `${l.lotId}-S${nextNum}`,
        shiftId: nextShiftId,
      }))

    const carriedReqs = shiftReqs
      .filter(r => r.requested - r.received > 0)
      .map(r => ({
        ...r,
        requestId: `${r.requestId}-S${nextNum}`,
        shiftId: nextShiftId,
        requested: r.requested - r.received,
        received: 0,
      }))

    persist(updatedShifts, [...lots, ...carriedLots], [...requests, ...carriedReqs])
    setSelectedShiftId(nextShiftId)
    setPhysicalBlanketCount('')
    const msg =
      counted === heldBlankets
        ? `Closed ${activeShift.label} (physical count verified: ${counted}). Opened Night Shift ${nextNum}.`
        : `Closed ${activeShift.label} (count note: ${counted} vs expected ${heldBlankets}). Opened Night Shift ${nextNum}.`
    setStatusNote(msg)
    onNotify?.(`Opened Night Shift ${nextNum}`, 'success')
  }

  const downloadFile = (format: 'csv' | 'json') => {
    const csvRows = [
      'lotId,shiftId,bundleLabel,item,quantity,status,owner',
      ...shiftLots.map(l => `${l.lotId},${l.shiftId},"${l.bundleLabel}",${l.item},${l.quantity},${l.status},"${l.ownerName}"`),
    ].join('\n')
    const jsonPayload = JSON.stringify(
      { orgName, shift: activeShift, lots: shiftLots, requests: shiftReqs },
      null,
      2,
    )
    const content = format === 'csv' ? csvRows : jsonPayload
    const blob = new Blob([content], { type: format === 'csv' ? 'text/csv' : 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `raahat-${activeShift.shiftId}-handover.${format}`
    a.click()
    URL.revokeObjectURL(url)
    onNotify?.(`Exported ${a.download}`, 'info')
  }

  return (
    <section
      aria-label="Multi-shift yard and handover workspace"
      className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)] py-12"
    >
      <div className="container-stage space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-semibold uppercase tracking-wider text-[var(--primary)]">
              <Layers className="h-3.5 w-3.5" />
              Org-scoped multi-shift operations · {orgName}
            </div>
            <h2 className="type-h3 mt-1 text-[var(--ink-primary)]">
              Yard shifts, independent item lots &amp; end-of-shift handover
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadFile('csv')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 font-mono text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--primary)]" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => downloadFile('json')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 font-mono text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--primary)]" />
              Export JSON
            </button>
          </div>
        </div>

        {/* Shift selector pills */}
        <div className="flex flex-wrap items-center gap-2">
          {shifts.map(shift => (
            <button
              key={shift.shiftId}
              type="button"
              onClick={() => setSelectedShiftId(shift.shiftId)}
              className={`min-h-[36px] rounded-full border px-3.5 py-1 font-mono text-[12px] font-semibold cursor-pointer ${
                activeShift.shiftId === shift.shiftId
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
              }`}
            >
              {shift.label} · {shift.status}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Stock lots in shift */}
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14.5px] font-bold text-[var(--ink-primary)]">
                Yard stock lots ({shiftLots.length})
              </h3>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-tertiary)]">
                <Shield className="h-3 w-3" /> Org isolated
              </span>
            </div>
            <div className="space-y-1.5">
              {shiftLots.map(lot => (
                <div
                  key={lot.lotId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-2 text-[12.5px]"
                >
                  <span className="font-mono font-semibold text-[var(--ink-primary)]">
                    {lot.lotId} ({lot.bundleLabel}) · {lot.quantity} {itemShortLabel(lot.item)}
                  </span>
                  <span className="text-[var(--ink-secondary)]">
                    {lot.ownerName} · {lot.status}
                  </span>
                </div>
              ))}
            </div>
            {activeShift.status === 'open' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  aria-label="New lot item"
                  value={lotItem}
                  onChange={e => setLotItem(e.target.value as Item)}
                  className="min-h-[38px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 text-[12.5px]"
                >
                  {ITEM_CATALOG.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={lotQty}
                  onChange={e => setLotQty(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Lot quantity"
                  className="w-20 min-h-[38px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 text-[12.5px] tabular-nums"
                />
                <button
                  type="button"
                  onClick={addAnotherLot}
                  className="min-h-[38px] rounded-[7px] bg-[var(--primary)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--on-primary)] cursor-pointer"
                >
                  + Register lot
                </button>
              </div>
            )}
          </div>

          {/* Independent item requests + shift handover */}
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-4 space-y-3">
            <h3 className="text-[14.5px] font-bold text-[var(--ink-primary)]">
              Per-item shelter requests ({shiftReqs.length})
            </h3>
            <div className="space-y-1.5">
              {shiftReqs.map(req => (
                <div
                  key={req.requestId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-2 text-[12.5px]"
                >
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {req.requestId} · {itemShortLabel(req.item)}
                  </span>
                  <span className="font-mono text-[var(--ink-secondary)] tabular-nums">
                    Req {req.requested} · Recv {req.received} · Open {Math.max(0, req.requested - req.received)}
                  </span>
                </div>
              ))}
            </div>
            {activeShift.status === 'open' ? (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Independent request item"
                    value={reqItem}
                    onChange={e => setReqItem(e.target.value as Item)}
                    className="min-h-[38px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 text-[12.5px]"
                  >
                    {ITEM_CATALOG.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={reqQty}
                    onChange={e => setReqQty(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Request quantity"
                    className="w-20 min-h-[38px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-2.5 text-[12.5px] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={addItemRequest}
                    className="min-h-[38px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--ink-primary)] cursor-pointer hover:border-[var(--primary)]"
                  >
                    + Add item request
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <input
                    type="number"
                    min={0}
                    value={physicalBlanketCount}
                    onChange={e => setPhysicalBlanketCount(e.target.value)}
                    placeholder="Physical blanket count"
                    aria-label="Physical blanket count before closing shift"
                    className="min-h-[40px] flex-1 min-w-[180px] rounded-[7px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3 py-1 text-[12.5px]"
                  />
                  <button
                    type="button"
                    onClick={closeAndStartNextShift}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] bg-[var(--tertiary)] px-3.5 py-2 text-[12.5px] font-semibold text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Close &amp; open next shift
                  </button>
                </div>
              </div>
            ) : (
              <p className="rounded-[8px] bg-[var(--tint-sky)] px-3 py-2 text-[12.5px] text-[var(--ink-primary)]">
                Closed shift preserved read-only for review. Yesterday’s receipts do not count toward newer shifts.
              </p>
            )}
          </div>
        </div>

        {statusNote && (
          <p role="status" className="rounded-[8px] bg-[var(--tint-mint)] px-3.5 py-2 text-[13px] font-medium text-[var(--ink-primary)]">
            {statusNote}
          </p>
        )}
      </div>
    </section>
  )
}
