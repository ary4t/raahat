import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowUpDown, Check, FileText, Kanban, Table2 } from 'lucide-react'
import { GENTLE_REVEAL, MICRO_SPRING, SMOOTH_MORPH, SNAP_SPRING, VIEWPORT_ONCE } from '../../lib/motion.ts'
import { MaskedWord } from '../ui/KineticText.tsx'
import { MicroBurst } from '../ui/MicroBurst.tsx'
import { SvgMarkerCircle } from '../ui/SvgUnderline.tsx'

type SwitcherTab = 'Kanban' | 'Stock Table' | 'Shift Checklist'
type ColumnId = 'available' | 'reserved' | 'transit' | 'delivered'

interface BundleCard {
  id: string
  category: string
  item: string
  units: number
  shelter: string
  col: ColumnId
}

const INITIAL_CARDS: BundleCard[] = [
  { id: 'BR-001', category: 'Warmth', item: 'Woolen Blankets', units: 20, shelter: 'Community night shelter (A)', col: 'available' },
  { id: 'FD-008', category: 'Food', item: 'Hot Meal Packs', units: 30, shelter: 'Neighbourhood shelter (B)', col: 'reserved' },
  { id: 'JK-012', category: 'Apparel', item: 'Adult Jackets (M)', units: 20, shelter: 'Community night shelter (A)', col: 'transit' },
  { id: 'MD-004', category: 'Medical', item: 'First-Aid Kits', units: 15, shelter: 'East relief post (C)', col: 'delivered' },
]

const COLUMNS: Array<{ id: ColumnId; label: string; tint: string }> = [
  { id: 'available', label: 'Available', tint: 'var(--tint-sky)' },
  { id: 'reserved', label: 'Reserved', tint: 'var(--tint-amber)' },
  { id: 'transit', label: 'In transit', tint: 'var(--tint-lavender)' },
  { id: 'delivered', label: 'Delivered', tint: 'var(--tint-mint)' },
]

const NEXT_COL: Record<ColumnId, ColumnId> = {
  available: 'reserved',
  reserved: 'transit',
  transit: 'delivered',
  delivered: 'available',
}

const INITIAL_NOTES = [
  { id: 'n1', text: 'Register checked bundle at Community collection point (BR-001)', done: true },
  { id: 'n2', text: 'Open matching shelter request at Community night shelter', done: false },
  { id: 'n3', text: 'Claim pickup, confirm collection, and record shelter receipt', done: false },
]

export function WorkflowSwitcher() {
  const [tab, setTab] = useState<SwitcherTab>('Kanban')
  const [cards, setCards] = useState<BundleCard[]>(INITIAL_CARDS)
  const [sortAsc, setSortAsc] = useState(false)
  const [filterCol, setFilterCol] = useState<'all' | ColumnId>('all')
  const [notes, setNotes] = useState(INITIAL_NOTES)
  const [burstKey, setBurstKey] = useState(0)
  const reduced = useReducedMotion()

  const advanceCard = (id: string) => {
    setBurstKey(k => k + 1)
    setCards(prev => prev.map(c => (c.id === id ? { ...c, col: NEXT_COL[c.col] } : c)))
  }

  const toggleNote = (id: string) => {
    setBurstKey(k => k + 1)
    setNotes(prev => prev.map(n => (n.id === id ? { ...n, done: !n.done } : n)))
  }

  const visibleRows = cards
    .filter(c => filterCol === 'all' || c.col === filterCol)
    .sort((a, b) => (sortAsc ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id)))

  const tabs: Array<{ id: SwitcherTab; desc: string; icon: typeof Kanban }> = [
    { id: 'Kanban', desc: 'Click any bundle card to advance its custody stage.', icon: Kanban },
    { id: 'Stock Table', desc: 'Filter statuses and inspect collection-to-shelter routes.', icon: Table2 },
    { id: 'Shift Checklist', desc: 'Walk through the exact M1/M2 verification steps.', icon: FileText },
  ]

  return (
    <section id="views" className="border-b border-[var(--border-subtle)] py-20 lg:py-24">
      <div className="container-grid">
        <div className="max-w-[660px]">
          <span className="type-eyebrow inline-block rounded-[5px] border border-[var(--border-subtle)] bg-[var(--tint-sky)] px-2.5 py-1 text-[var(--primary)]">
            01 · Relief views
          </span>
          <h2 className="type-h2 mt-5 mb-4 text-[var(--ink-primary)]">
            <MaskedWord>One ledger.</MaskedWord>{' '}
            <span className="relative inline-block px-1">
              <MaskedWord delay={0.08} className="font-serif-italic font-normal text-[var(--primary)]">
                Three live
              </MaskedWord>
              <SvgMarkerCircle color="var(--accent-yellow)" delay={0.28} />
            </span>{' '}
            <MaskedWord delay={0.14}>views.</MaskedWord>
          </h2>
          <p className="type-lead max-w-[60ch] text-[var(--ink-secondary)]">
            Inspect the same collection-point bundles and shelter routes across Kanban, Stock Table, and Shift Checklist views.
          </p>
        </div>

        <motion.div
          initial={reduced ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={VIEWPORT_ONCE}
          transition={GENTLE_REVEAL}
          className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[310px_minmax(0,1fr)]"
        >
          <div className="flex flex-col gap-3" role="tablist" aria-label="Relief views">
            {tabs.map(t => {
              const Icon = t.icon
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`relative flex min-h-[56px] items-start gap-3.5 rounded-[14px] border p-4 text-left transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'border-[var(--primary)]/40 bg-[var(--surface-container-lowest)] shadow-[var(--shadow-card)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-container)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="switcher-active-tab"
                      transition={SMOOTH_MORPH}
                      className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-[var(--primary)]"
                    />
                  )}
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[var(--border-subtle)] ${
                      active
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-[var(--rim-accent)]'
                        : 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <div>
                    <div className="font-display text-[16px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
                      {t.id}
                    </div>
                    <div className="mt-0.5 text-[14px] leading-[1.45] text-[var(--ink-secondary)]">{t.desc}</div>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="relative min-h-[340px] overflow-hidden rounded-[20px] bg-[var(--surface-container-lowest)] p-6 sm:p-8 shadow-[var(--shadow-stage)]">
            <MicroBurst triggerKey={burstKey} />
            <AnimatePresence mode="wait">
              {tab === 'Kanban' && (
                <motion.div
                  key="kanban"
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -4 }}
                  transition={SNAP_SPRING}
                >
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <span className="type-eyebrow text-[var(--ink-tertiary)]">Click any card to advance stage →</span>
                    <span className="rounded-full bg-[var(--tint-sky)] px-3 py-1 font-mono text-[12px] font-semibold tabular-nums text-[var(--primary)]">
                      {cards.reduce((s, c) => s + c.units, 0)} total units
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {COLUMNS.map(col => (
                      <div
                        key={col.id}
                        className="rounded-[12px] border border-[var(--border-subtle)] p-3"
                        style={{ backgroundColor: col.tint }}
                      >
                        <div className="mb-2.5 flex items-center justify-between px-1">
                          <span className="type-eyebrow text-[var(--ink-primary)]">{col.label}</span>
                          <span className="font-mono text-[12px] tabular-nums text-[var(--ink-secondary)]">
                            {cards.filter(c => c.col === col.id).length}
                          </span>
                        </div>
                        <div className="space-y-2.5">
                          {cards
                            .filter(c => c.col === col.id)
                            .map(card => (
                              <motion.button
                                key={card.id}
                                layout
                                type="button"
                                onClick={() => advanceCard(card.id)}
                                whileHover={reduced ? undefined : { y: -2 }}
                                whileTap={reduced ? undefined : { scale: 0.97 }}
                                transition={SMOOTH_MORPH}
                                className="w-full min-h-[44px] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3 text-left shadow-[var(--rim-light),0_1px_2px_rgba(28,25,23,0.04)] cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-mono text-[12px] font-bold text-[var(--primary)]">{card.id}</span>
                                  <span className="rounded-full bg-[var(--surface-container-low)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--ink-secondary)]">
                                    {card.category}
                                  </span>
                                  <span className="font-mono text-[12px] tabular-nums text-[var(--ink-secondary)]">
                                    {card.units}u
                                  </span>
                                </div>
                                <div className="mt-1 text-[14px] font-semibold text-[var(--ink-primary)]">{card.item}</div>
                                <div className="mt-0.5 text-[12px] text-[var(--ink-tertiary)]">{card.shelter}</div>
                              </motion.button>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {tab === 'Stock Table' && (
                <motion.div
                  key="table"
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -4 }}
                  transition={SNAP_SPRING}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'available', 'reserved', 'transit', 'delivered'] as const).map(f => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFilterCol(f)}
                          className={`min-h-[38px] rounded-full border px-3.5 py-1 font-mono text-[12px] font-semibold capitalize transition-colors duration-150 cursor-pointer ${
                            filterCol === f
                              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <motion.button
                      type="button"
                      whileTap={reduced ? undefined : { scale: 0.97 }}
                      transition={MICRO_SPRING}
                      onClick={() => setSortAsc(s => !s)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-1 font-mono text-[12px] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Sort ID: {sortAsc ? 'A–Z' : 'Z–A'}
                    </motion.button>
                  </div>

                  <div className="overflow-x-auto rounded-[12px] border border-[var(--border-subtle)]">
                    <table className="w-full border-collapse text-left text-[14px]">
                      <thead className="bg-[var(--surface-container-low)] font-mono text-[12px] uppercase tracking-[0.06em] text-[var(--ink-tertiary)]">
                        <tr>
                          <th className="p-3.5">Bundle</th>
                          <th className="p-3.5">Category</th>
                          <th className="p-3.5">Supply item</th>
                          <th className="p-3.5">Units</th>
                          <th className="p-3.5">Shelter</th>
                          <th className="p-3.5">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map(row => (
                          <tr key={row.id} className="border-t border-[var(--border-subtle)] hover:bg-[var(--surface-container-low)]">
                            <td className="whitespace-nowrap p-3.5 font-mono font-semibold text-[var(--primary)]">{row.id}</td>
                            <td className="p-3.5 font-mono text-[12px] text-[var(--ink-secondary)]">{row.category}</td>
                            <td className="p-3.5 font-medium text-[var(--ink-primary)]">{row.item}</td>
                            <td className="p-3.5 font-mono tabular-nums text-[var(--ink-primary)]">{row.units}</td>
                            <td className="p-3.5 text-[var(--ink-secondary)]">{row.shelter}</td>
                            <td className="p-3.5">
                              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container)] px-2.5 py-0.5 font-mono text-[12px] capitalize text-[var(--ink-primary)]">
                                {row.col}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )}

              {tab === 'Shift Checklist' && (
                <motion.div
                  key="notes"
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -4 }}
                  transition={SNAP_SPRING}
                  className="space-y-3"
                >
                  <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-4 py-3 text-[15px] font-medium text-[var(--ink-primary)]">
                    Run Walkthrough · Toggle steps below to track shift verification.
                  </div>
                  {notes.map(note => (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => toggleNote(note.id)}
                      className="flex min-h-[52px] w-full items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-4 py-3 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--surface-container)] cursor-pointer"
                    >
                      <span
                        className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border ${
                          note.done
                            ? 'border-[var(--accent-mint)] bg-[var(--accent-mint)] text-white'
                            : 'border-[var(--border-strong)] bg-[var(--surface-container-lowest)]'
                        }`}
                      >
                        {note.done && <Check className="h-3.5 w-3.5" strokeWidth={2.25} />}
                      </span>
                      <span
                        className={`text-[16px] leading-[1.5] font-medium ${
                          note.done ? 'line-through text-[var(--ink-tertiary)]' : 'text-[var(--ink-primary)]'
                        }`}
                      >
                        {note.text}
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
