import { useRef } from 'react'
import { motion, useAnimationFrame, useMotionValue, useReducedMotion, useScroll, useTransform, useVelocity } from 'motion/react'
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react'

const STACK_ROW_A = [
  { name: 'AWS Amplify Gen 2', tag: 'Sandbox', color: '#FF9900' },
  { name: 'Amazon DynamoDB', tag: 'Transactions', color: '#005DA9' },
  { name: 'AWS AppSync', tag: 'GraphQL', color: '#D94826' },
  { name: 'Amazon Cognito', tag: 'Role groups', color: '#6544E8' },
  { name: 'AWS Lambda', tag: 'State guard', color: '#0E8048' },
]

const STACK_ROW_B = [
  { name: 'Unit Conservation', tag: 'workflow.ts', color: '#005DA9' },
  { name: 'Versioned Claims', tag: 'Optimistic lock', color: '#D94826' },
  { name: 'Operation Receipts', tag: 'Idempotent', color: '#904900' },
  { name: 'React 19 + TS', tag: 'Frontend', color: '#0E8048' },
  { name: 'Framer Motion', tag: 'Spring UI', color: '#6544E8' },
]

function MarqueeTrack({
  items,
  direction = 1,
}: {
  items: typeof STACK_ROW_A
  direction?: 1 | -1
}) {
  const x = useMotionValue(0)
  const paused = useRef(false)
  const reduced = useReducedMotion()
  const { scrollY } = useScroll()
  const scrollVelocity = useVelocity(scrollY)
  const velocityBoost = useTransform(scrollVelocity, [-1400, 0, 1400], [1.4, 1, 1.4])
  const xPercent = useTransform(x, v => `${v}%`)

  useAnimationFrame((_, delta) => {
    if (reduced || paused.current) return
    const clampedDelta = Math.min(delta, 50)
    const speed = 0.0011 * velocityBoost.get() * direction
    let next = x.get() - speed * clampedDelta
    if (next <= -50) next += 50
    if (next > 0) next -= 50
    x.set(next)
  })

  const doubled = [...items, ...items, ...items, ...items]

  return (
    <div
      className="relative overflow-hidden py-1.5"
      onMouseEnter={() => {
        paused.current = true
      }}
      onMouseLeave={() => {
        paused.current = false
      }}
    >
      <motion.div
        className="flex w-max items-center gap-3 will-change-transform"
        style={reduced ? undefined : { x: xPercent }}
      >
        {doubled.map((item, idx) => (
          <div
            key={`${item.name}-${idx}`}
            className="group flex items-center gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-4 py-2 shadow-[var(--rim-light)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
          >
            <span
              className="h-2 w-2 rounded-full opacity-65 transition-all duration-150 group-hover:scale-125 group-hover:opacity-100"
              style={{ backgroundColor: item.color }}
            />
            <span className="font-display text-[14px] font-bold tracking-[-0.015em] text-[var(--ink-secondary)] transition-colors group-hover:text-[var(--ink-primary)]">
              {item.name}
            </span>
            <span className="rounded-[4px] bg-[var(--surface-container)] px-2 py-0.5 font-mono text-[12px] font-medium text-[var(--ink-tertiary)]">
              {item.tag}
            </span>
          </div>
        ))}
      </motion.div>
    </div>
  )
}

export function StackTicker() {
  return (
    <section className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)] py-12">
      <div className="container-grid">
        <div className="flex flex-col items-center justify-between gap-4 pb-6 md:flex-row">
          <p className="type-eyebrow m-0 text-[var(--ink-tertiary)]">
            Real Raahat architecture · Zero simulated metrics
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { icon: CheckCircle2, label: 'Unit conservation', tint: 'var(--tint-mint)', color: 'var(--accent-mint)' },
              { icon: Lock, label: 'Versioned claims', tint: 'var(--tint-sky)', color: 'var(--primary)' },
              { icon: ShieldCheck, label: '8/8 workflow tests', tint: 'var(--tint-amber)', color: 'var(--tertiary)' },
            ].map(badge => {
              const Icon = badge.icon
              return (
                <span
                  key={badge.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[13px] font-medium text-[var(--ink-primary)]"
                  style={{ backgroundColor: badge.tint }}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: badge.color }} />
                  {badge.label}
                </span>
              )
            })}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <MarqueeTrack items={STACK_ROW_A} direction={1} />
        <MarqueeTrack items={STACK_ROW_B} direction={-1} />
      </div>
    </section>
  )
}
