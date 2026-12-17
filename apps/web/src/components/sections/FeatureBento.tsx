import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  CheckCircle2,
  Cpu,
  Database,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  Zap,
} from 'lucide-react'
import { BOUNCY_POP, MICRO_SPRING, SMOOTH_MORPH, SNAP_SPRING } from '../../lib/motion.ts'
import { BentoSpotCard } from '../ui/BentoSpotCard.tsx'
import { MaskedWord } from '../ui/KineticText.tsx'
import { SvgUnderline } from '../ui/SvgUnderline.tsx'

const SLASH_COMMANDS = [
  { cmd: 'register', label: 'Register checked stock', tag: 'Coordinator', color: 'var(--primary)' },
  { cmd: 'request', label: 'Open shelter demand', tag: 'ShelterManager', color: 'var(--tertiary)' },
  { cmd: 'claim', label: 'Reserve bundle pickup', tag: 'Volunteer', color: 'var(--accent-mint)' },
]

const SPARK_BARS = [20, 20, 20, 20, 20, 20, 20]

const COGNITO_ROLES = [
  { group: 'Coordinator', perms: 'Register checked bundles at collection points.' },
  { group: 'ShelterManager', perms: 'Open nightly requests & confirm shelter receipt.' },
  { group: 'Volunteer', perms: 'Claim available bundles, release, or confirm pickup.' },
]

const ROADMAP_NODES = [
  { step: '01', title: 'Stock Check', actor: 'Coordinator', detail: 'Bundle inspected and registered into available stock.' },
  { step: '02', title: 'Shelter Match', actor: 'Shelter manager', detail: 'Request opened; bundle item and quantity fit remaining need.' },
  { step: '03', title: 'Transit Scan', actor: 'Volunteer', detail: 'Version-locked claim confirmed; pickup moved to in transit.' },
  { step: '04', title: 'Confirmed Receipt', actor: 'Shelter manager', detail: 'Receipt recorded; incoming drops to 0 and received updates.' },
]

export function FeatureBento() {
  const [typedIndex, setTypedIndex] = useState(0)
  const [selectedCmd, setSelectedCmd] = useState(0)
  const [matchItem, setMatchItem] = useState(true)
  const [fitNeed, setFitNeed] = useState(true)
  const [idempotentTx, setIdempotentTx] = useState(true)
  const [activeRoleIdx, setActiveRoleIdx] = useState(0)
  const [roadmapIdx, setRoadmapIdx] = useState(2)
  const reduced = useReducedMotion()

  const phrase = 'runCommand --action register --bundle BR-001'

  useEffect(() => {
    if (reduced) {
      setTypedIndex(phrase.length)
      return
    }
    const id = window.setInterval(() => {
      setTypedIndex(prev => (prev >= phrase.length ? 0 : prev + 1))
    }, 95)
    return () => window.clearInterval(id)
  }, [reduced])

  return (
    <section id="architecture" className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)] py-20 lg:py-24">
      <div className="container-grid">
        <div className="max-w-[680px]">
          <span className="type-eyebrow inline-block rounded-[5px] border border-[var(--border-subtle)] bg-[var(--tint-peach)] px-2.5 py-1 text-[var(--tertiary)]">
            02 · System architecture
          </span>
          <h2 className="type-h2 mt-5 mb-4 text-[var(--ink-primary)]">
            <MaskedWord>Built for</MaskedWord>{' '}
            <span className="relative inline-block">
              <MaskedWord delay={0.08} className="font-serif-italic font-normal text-[var(--primary)]">
                volunteers,
              </MaskedWord>
              <SvgUnderline color="var(--primary)" delay={0.3} />
            </span>{' '}
            <MaskedWord delay={0.14}>verified like a ledger.</MaskedWord>
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Card 1: 7-Col Command Preview */}
          <BentoSpotCard className="lg:col-span-7 !p-6 sm:!p-8" bgVar="var(--tint-sky)" delay={0.04}>
            <div className="flex items-center justify-between gap-2">
              <span className="type-eyebrow rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-2.5 py-1 text-[var(--primary)]">
                Workflow commands
              </span>
              <span className="font-mono text-[12px] text-[var(--ink-tertiary)]">workflow.ts</span>
            </div>
            <h3 className="type-h3 mt-4 text-[var(--ink-primary)]">
              Role-checked transitions on every action
            </h3>
            <p className="type-body mt-2 max-w-[44ch] text-[var(--ink-secondary)]">
              Every button dispatches an explicit typed command validated by the shared reducer and Lambda guard.
            </p>

            <div className="mt-5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5 shadow-[var(--rim-light)]">
              <div className="flex items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-2 font-mono text-[13px] text-[var(--ink-primary)]">
                <span className="text-[var(--primary)]">$</span>
                <span className="truncate">{phrase.slice(0, typedIndex)}</span>
                <span className="inline-block h-4 w-0.5 shrink-0 bg-[var(--primary)] animate-pulse" />
              </div>

              <div className="mt-2.5 space-y-1.5">
                {SLASH_COMMANDS.map((item, idx) => (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => setSelectedCmd(idx)}
                    className={`flex min-h-[42px] w-full items-center justify-between rounded-[8px] px-3 py-2 text-left transition-colors duration-150 cursor-pointer ${
                      selectedCmd === idx
                        ? 'bg-[var(--tint-sky)] ring-1 ring-[var(--primary)]/30'
                        : 'hover:bg-[var(--surface-container-low)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[13px] font-bold" style={{ color: item.color }}>
                        {item.cmd}
                      </span>
                      <span className="text-[14px] font-medium text-[var(--ink-primary)]">{item.label}</span>
                    </div>
                    <span className="rounded-[4px] bg-[var(--surface-container)] px-2 py-0.5 font-mono text-[12px] font-medium text-[var(--ink-secondary)]">
                      {item.tag}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </BentoSpotCard>

          {/* Card 2: 5-Col Conservation Invariant */}
          <BentoSpotCard className="lg:col-span-5 !p-6 sm:!p-8" bgVar="var(--inverse-surface)" delay={0.08}>
            <div className="flex items-center justify-between">
              <span className="type-eyebrow rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[#F5CA47]">
                Invariant checked
              </span>
              <ShieldCheck className="h-5 w-5 text-[#A4C9FF]" strokeWidth={1.5} />
            </div>
            <div className="mt-5 font-display text-[clamp(3rem,4.5vw,4rem)] font-extrabold leading-none tracking-[-0.035em] tabular-nums text-[var(--inverse-on-surface)]">
              100%
            </div>
            <p className="type-body mt-3 max-w-[36ch] text-[color-mix(in_srgb,var(--inverse-on-surface)_84%,transparent)]">
              Unit conservation enforced: Available + Reserved + In transit + Received always equals registered stock.
            </p>

            <div className="mt-auto pt-6">
              <div className="flex h-20 items-end gap-2">
                {SPARK_BARS.map((val, i) => (
                  <motion.div
                    key={i}
                    initial={reduced ? false : { scaleY: 0.25 }}
                    whileInView={{ scaleY: 1 }}
                    viewport={{ once: true }}
                    transition={{ ...BOUNCY_POP, delay: i * 0.04 }}
                    className="flex-1 origin-bottom rounded-t-[6px] bg-gradient-to-t from-[#005DA9] to-[#A4C9FF]"
                    style={{ height: `${60 + (i % 3) * 15 + (val ? 5 : 0)}%` }}
                  />
                ))}
              </div>
              <div className="mt-2 flex justify-between font-mono text-[12px] tabular-nums text-[color-mix(in_srgb,var(--inverse-on-surface)_72%,transparent)]">
                <span>8/8 tests passing</span>
                <span>0 dropped units</span>
              </div>
            </div>
          </BentoSpotCard>

          {/* Card 3: 4-Col Real Guardrail Toggles */}
          <BentoSpotCard className="lg:col-span-4 !p-6 sm:!p-7" bgVar="var(--tint-amber)" delay={0.1}>
            <div className="type-eyebrow flex items-center gap-2 text-[var(--tertiary)]">
              <Zap className="h-4 w-4" strokeWidth={1.75} />
              <span>State guardrails</span>
            </div>
            <h3 className="type-h3 mt-2.5 text-[var(--ink-primary)]">Ledger invariants</h3>

            <div className="mt-4 space-y-2.5">
              {[
                { label: 'Strict item matching', val: matchItem, set: setMatchItem },
                { label: 'Fit remaining need', val: fitNeed, set: setFitNeed },
                { label: 'Idempotent receipts', val: idempotentTx, set: setIdempotentTx },
              ].map(item => (
                <button
                  key={item.label}
                  type="button"
                  role="switch"
                  aria-checked={item.val}
                  onClick={() => item.set(v => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <span className="text-[14px] font-medium text-[var(--ink-primary)]">{item.label}</span>
                  <span
                    className={`relative inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors duration-150 ${
                      item.val ? 'bg-[var(--primary)]' : 'bg-[var(--surface-container-highest)]'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={MICRO_SPRING}
                      className={`h-4 w-4 rounded-full bg-white shadow-xs ${item.val ? 'ml-auto' : ''}`}
                    />
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-auto pt-4">
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-2 font-mono text-[12px] text-[var(--ink-secondary)]">
                {matchItem ? 'MATCH_ITEM' : 'ANY'} · {fitNeed ? 'CAP_CHECK' : 'OPEN'} · {idempotentTx ? 'TX_LOCK' : 'RAW'}
              </div>
            </div>
          </BentoSpotCard>

          {/* Card 4: 4-Col Real Cognito Role Groups */}
          <BentoSpotCard className="lg:col-span-4 !p-6 sm:!p-7" bgVar="var(--tint-peach)" delay={0.14}>
            <div className="type-eyebrow flex items-center gap-2 text-[var(--accent-coral)]">
              <Users className="h-4 w-4" strokeWidth={1.75} />
              <span>Cognito role groups</span>
            </div>
            <h3 className="type-h3 mt-2.5 text-[var(--ink-primary)]">Scoped permissions</h3>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {COGNITO_ROLES.map((r, i) => (
                <button
                  key={r.group}
                  type="button"
                  onClick={() => setActiveRoleIdx(i)}
                  className={`min-h-[36px] rounded-full border px-3 py-1 font-mono text-[12px] font-semibold cursor-pointer transition-colors ${
                    activeRoleIdx === i
                      ? 'border-[var(--accent-coral)] bg-[var(--surface-container-lowest)] text-[var(--accent-coral)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)]/70 text-[var(--ink-secondary)]'
                  }`}
                >
                  {r.group}
                </button>
              ))}
            </div>

            <div className="mt-auto pt-4">
              <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3.5 text-[14px] leading-[1.5] text-[var(--ink-primary)]">
                {COGNITO_ROLES[activeRoleIdx].perms}
              </div>
            </div>
          </BentoSpotCard>

          {/* Card 5: 4-Col Real AWS Stack */}
          <BentoSpotCard className="lg:col-span-4 !p-6 sm:!p-7" bgVar="var(--tint-lavender)" delay={0.18}>
            <div className="type-eyebrow flex items-center gap-2 text-[var(--accent-violet)]">
              <Cpu className="h-4 w-4" strokeWidth={1.75} />
              <span>AWS sandbox stack</span>
            </div>
            <h3 className="type-h3 mt-2.5 text-[var(--ink-primary)]">Zero race conditions</h3>

            <div className="relative mt-4 grid grid-cols-2 gap-3 pt-1">
              {[
                { name: 'Cognito', role: 'Group auth', icon: Lock },
                { name: 'AppSync', role: 'GraphQL API', icon: Sparkles },
                { name: 'Lambda', role: 'State guard', icon: Zap },
                { name: 'DynamoDB', role: 'Atomic tx', icon: Database },
              ].map((node, i) => {
                const Icon = node.icon
                return (
                  <motion.div
                    key={node.name}
                    animate={reduced ? undefined : { y: [0, i % 2 === 0 ? -2.5 : 2.5, 0] }}
                    transition={{ duration: 15, delay: i * 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-3 shadow-[var(--rim-light)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--accent-violet)]" strokeWidth={1.75} />
                    <div className="mt-1.5 font-display text-[14px] font-bold text-[var(--ink-primary)]">
                      {node.name}
                    </div>
                    <div className="font-mono text-[12px] text-[var(--ink-secondary)]">{node.role}</div>
                  </motion.div>
                )
              })}
            </div>
          </BentoSpotCard>

          {/* Card 6: 12-Col Interactive Run Milestones */}
          <BentoSpotCard className="lg:col-span-12 !p-6 sm:!p-8" bgVar="var(--tint-mint)" delay={0.22}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="type-eyebrow flex items-center gap-2 text-[var(--accent-mint)]">
                  <Truck className="h-4 w-4" strokeWidth={1.75} />
                  <span>Interactive run milestones</span>
                </div>
                <h3 className="type-h3 mt-1.5 text-[var(--ink-primary)]">Inspect each custody handoff</h3>
              </div>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-3 py-1 font-mono text-[12px] font-semibold tabular-nums text-[var(--ink-primary)]">
                Stage {ROADMAP_NODES[roadmapIdx].step} / 04
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-4">
              {ROADMAP_NODES.map((node, i) => {
                const active = roadmapIdx === i
                const reached = i <= roadmapIdx
                return (
                  <button
                    key={node.step}
                    type="button"
                    onClick={() => setRoadmapIdx(i)}
                    className={`relative min-h-[44px] rounded-[12px] border p-4 text-left transition-all duration-150 cursor-pointer ${
                      active
                        ? 'border-[var(--accent-mint)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-card)]'
                        : 'border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--surface-container-lowest)_74%,transparent)] hover:bg-[var(--surface-container-lowest)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[12px] font-bold tabular-nums text-[var(--accent-mint)]">
                        {node.step}
                      </span>
                      {reached ? (
                        <CheckCircle2 className="h-4 w-4 text-[var(--accent-mint)]" strokeWidth={1.75} />
                      ) : (
                        <Package className="h-4 w-4 text-[var(--ink-tertiary)]" strokeWidth={1.75} />
                      )}
                    </div>
                    <div className="mt-2 font-display text-[16px] font-bold text-[var(--ink-primary)]">
                      {node.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[12px] text-[var(--ink-secondary)]">{node.actor}</div>
                    {active && (
                      <motion.div
                        layoutId="roadmap-bar"
                        transition={SMOOTH_MORPH}
                        className="mt-3 h-1 w-full rounded-full bg-[var(--accent-mint)]"
                      />
                    )}
                  </button>
                )
              })}
            </div>

            <motion.div
              key={roadmapIdx}
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SNAP_SPRING}
              className="mt-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-4 py-3 text-[16px] leading-[1.6] text-[var(--ink-primary)]"
            >
              <strong className="font-mono text-[var(--accent-mint)]">{ROADMAP_NODES[roadmapIdx].title}:</strong>{' '}
              {ROADMAP_NODES[roadmapIdx].detail}
            </motion.div>
          </BentoSpotCard>
        </div>
      </div>
    </section>
  )
}
