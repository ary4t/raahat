import { useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, Flame, Sparkles, Truck, Users } from 'lucide-react'
import { GENTLE_REVEAL, MICRO_SPRING, SNAP_SPRING, VIEWPORT_ONCE } from '../../lib/motion.ts'
import { MaskedWord } from '../ui/KineticText.tsx'
import { MagneticButton } from '../ui/MagneticButton.tsx'
import { MicroBurst } from '../ui/MicroBurst.tsx'

const SUPPLY_CATEGORIES = [
  { id: 'warmth', label: 'Warmth · Blankets', unitLabel: 'blanket' },
  { id: 'food', label: 'Food · Hot meals', unitLabel: 'meal' },
  { id: 'apparel', label: 'Apparel · Jackets', unitLabel: 'jacket' },
  { id: 'medical', label: 'Medical · First-aid', unitLabel: 'medical' },
] as const

export function InteractiveSandbox() {
  const [categoryIdx, setCategoryIdx] = useState(0)
  const [supplyNeeded, setSupplyNeeded] = useState(60)
  const [volunteers, setVolunteers] = useState(3)
  const [bundleUnit, setBundleUnit] = useState<20 | 10>(20)
  const [committed, setCommitted] = useState(false)
  const [burstKey, setBurstKey] = useState(0)
  const reduced = useReducedMotion()

  const activeCategory = SUPPLY_CATEGORIES[categoryIdx]
  const bundles = Math.ceil(supplyNeeded / bundleUnit)
  const tripsPerVolunteer = Math.ceil(bundles / volunteers)
  const estimatedMinutes = tripsPerVolunteer * 14

  const triggerCommit = () => {
    setCommitted(true)
    setBurstKey(k => k + 1)
  }

  return (
    <section id="sandbox" className="border-b border-[var(--border-subtle)] bg-dot-grid py-20 lg:py-24">
      <div className="container-grid">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <span className="type-eyebrow inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--tint-amber)] px-2.5 py-1 text-[var(--tertiary)]">
              <Flame className="h-3.5 w-3.5" strokeWidth={1.75} />
              04 · Trip estimator
            </span>
            <h2 className="type-h2 mt-5 mb-4 text-[var(--ink-primary)]">
              <MaskedWord>Plan tonight’s</MaskedWord>{' '}
              <MaskedWord delay={0.08} className="font-serif-italic font-normal text-[var(--tertiary)]">
                bundle split
              </MaskedWord>{' '}
              <MaskedWord delay={0.14}>live.</MaskedWord>
            </h2>
            <p className="type-body max-w-[54ch] text-[var(--ink-secondary)]">
              Adjust shelter demand, volunteer riders, and bundle size to preview how many trips a run requires before locking stock.
            </p>
          </div>

          <motion.div
            initial={reduced ? false : { opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={GENTLE_REVEAL}
            className="relative lg:col-span-7 rounded-[20px] bg-[var(--surface-container-lowest)] p-6 sm:p-8 shadow-[var(--shadow-stage)]"
          >
            <div className="space-y-5">
              <div>
                <div className="mb-2 text-[14px] font-semibold text-[var(--ink-primary)]">Supply category</div>
                <div className="flex flex-wrap gap-2">
                  {SUPPLY_CATEGORIES.map((cat, idx) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategoryIdx(idx)
                        setCommitted(false)
                      }}
                      className={`min-h-[38px] rounded-[8px] border px-3 py-1.5 text-[13px] font-medium cursor-pointer transition-colors ${
                        categoryIdx === idx
                          ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[14px] font-semibold">
                  <span className="text-[var(--ink-primary)]">Night shelter demand</span>
                  <span className="font-mono tabular-nums text-[var(--primary)]">{supplyNeeded} units</span>
                </div>
                <input
                  id="sandbox-supply-units"
                  name="supplyUnits"
                  type="range"
                  min={20}
                  max={140}
                  step={10}
                  value={supplyNeeded}
                  onChange={e => {
                    setSupplyNeeded(Number(e.target.value))
                    setCommitted(false)
                  }}
                  aria-label="Night shelter demand in units"
                  className="mt-2.5 w-full accent-[var(--primary)] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[14px] font-semibold">
                  <span className="text-[var(--ink-primary)]">Available volunteer riders</span>
                  <span className="font-mono tabular-nums text-[var(--tertiary)]">{volunteers} riders</span>
                </div>
                <input
                  id="sandbox-volunteers-available"
                  name="volunteersAvailable"
                  type="range"
                  min={1}
                  max={8}
                  step={1}
                  value={volunteers}
                  onChange={e => {
                    setVolunteers(Number(e.target.value))
                    setCommitted(false)
                  }}
                  aria-label="Available volunteer riders"
                  className="mt-2.5 w-full accent-[var(--tertiary)] cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-[var(--ink-primary)]">Bundle pack size</span>
                <div className="flex gap-2">
                  {([20, 10] as const).map(size => (
                    <motion.button
                      key={size}
                      type="button"
                      whileTap={reduced ? undefined : { scale: 0.97 }}
                      transition={MICRO_SPRING}
                      onClick={() => {
                        setBundleUnit(size)
                        setCommitted(false)
                      }}
                      className={`min-h-[40px] rounded-[8px] border px-3.5 py-1.5 font-mono text-[13px] font-semibold tabular-nums cursor-pointer ${
                        bundleUnit === size
                          ? 'border-[var(--primary)] bg-[var(--tint-sky)] text-[var(--primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {size} / bundle
                    </motion.button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
                <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--tint-sky)] p-4">
                  <Truck className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} />
                  <div className="mt-2 font-display text-[28px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {bundles}
                  </div>
                  <div className="font-mono text-[12px] text-[var(--ink-secondary)]">Bundles needed</div>
                </div>
                <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--tint-peach)] p-4">
                  <Users className="h-4 w-4 text-[var(--accent-coral)]" strokeWidth={1.75} />
                  <div className="mt-2 font-display text-[28px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {tripsPerVolunteer}
                  </div>
                  <div className="font-mono text-[12px] text-[var(--ink-secondary)]">Max trips / rider</div>
                </div>
                <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--tint-mint)] p-4">
                  <Sparkles className="h-4 w-4 text-[var(--accent-mint)]" strokeWidth={1.75} />
                  <div className="mt-2 font-display text-[28px] font-bold tabular-nums text-[var(--ink-primary)]">
                    ~{estimatedMinutes}m
                  </div>
                  <div className="font-mono text-[12px] text-[var(--ink-secondary)]">Est. clear time</div>
                </div>
              </div>

              <div className="relative flex flex-wrap items-center justify-between gap-3 pt-2">
                <MicroBurst triggerKey={burstKey} />
                <MagneticButton onClick={triggerCommit} variant="primary" className="!min-h-[44px]">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  <span>{committed ? 'Plan staged!' : 'Preview split plan'}</span>
                </MagneticButton>
                {committed && (
                  <motion.span
                    initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={SNAP_SPRING}
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--tint-mint)] px-3.5 py-1.5 font-mono text-[12px] font-semibold tabular-nums text-[var(--accent-mint)]"
                  >
                    ✓ {bundles} {activeCategory.unitLabel} bundles · {tripsPerVolunteer} trip(s) per rider
                  </motion.span>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
