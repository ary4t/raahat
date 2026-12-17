import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, ClipboardCheck, Lock, Package, Truck } from 'lucide-react'
import { GENTLE_REVEAL, SMOOTH_MORPH } from '../../lib/motion.ts'
import { MaskedWord } from '../ui/KineticText.tsx'

const CHAPTERS = [
  {
    num: '01',
    title: 'Register checked winter stock',
    copy: 'Verify bundles at the collection yard and register BR-001. Available inventory updates immediately without spreadsheets.',
    pill: 'Coordinator · Available',
    tint: 'var(--tint-sky)',
    accent: 'var(--primary)',
    icon: Package,
    visualTitle: 'Collection Yard Ledger',
    visualMeta: 'Status: AVAILABLE · Checked stock',
  },
  {
    num: '02',
    title: 'Match real shelter demand',
    copy: 'Night shelters open a verified request. Claims stay blocked unless the bundle item matches and fits remaining need.',
    pill: 'Shelter · Still needed',
    tint: 'var(--tint-peach)',
    accent: 'var(--accent-coral)',
    icon: ClipboardCheck,
    visualTitle: 'Night Shelter Demand Card',
    visualMeta: 'Matching item & quantity check',
  },
  {
    num: '03',
    title: 'Claim with version locks',
    copy: 'Two volunteers tapping Claim never double-book a run. DynamoDB checks the version and writes one idempotent receipt.',
    pill: 'Volunteer · Reserved → Transit',
    tint: 'var(--tint-lavender)',
    accent: 'var(--accent-violet)',
    icon: Lock,
    visualTitle: 'Atomic Pickup Reservation',
    visualMeta: 'Version-locked claim & pickup scan',
  },
  {
    num: '04',
    title: 'Confirm custody at the gate',
    copy: 'Shelter managers sign off receipt on arrival. Incoming drops to 0, Received updates, and unit conservation holds.',
    pill: 'Verified · Delivered',
    tint: 'var(--tint-mint)',
    accent: 'var(--accent-mint)',
    icon: CheckCircle2,
    visualTitle: 'Signed Shelter Receipt',
    visualMeta: 'Conserved 100% · Audit entry logged',
  },
]

export function ScrollStory() {
  const [activeIdx, setActiveIdx] = useState(0)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const reduced = useReducedMotion()

  useEffect(() => {
    let rafId = 0

    const updateClosestChapter = () => {
      rafId = 0
      const targetY = window.innerHeight * 0.44
      let bestIdx = 0
      let bestDist = Infinity

      itemRefs.current.forEach((el, idx) => {
        if (!el) return
        const rect = el.getBoundingClientRect()
        const center = rect.top + rect.height / 2
        const dist = Math.abs(center - targetY)
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = idx
        }
      })

      setActiveIdx(prev => (prev === bestIdx ? prev : bestIdx))
    }

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateClosestChapter)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [])

  const current = CHAPTERS[activeIdx]
  const Icon = current.icon

  return (
    <section id="custody" className="border-b border-[var(--border-subtle)] py-20 lg:py-24">
      <div className="container-grid">
        <div className="max-w-[660px]">
          <span className="type-eyebrow inline-block rounded-[5px] border border-[var(--border-subtle)] bg-[var(--tint-lavender)] px-2.5 py-1 text-[var(--accent-violet)]">
            03 · End-to-end custody
          </span>
          <h2 className="type-h2 mt-5 mb-4 text-[var(--ink-primary)]">
            <MaskedWord>How every run</MaskedWord>{' '}
            <MaskedWord delay={0.08} className="font-serif-italic font-normal text-[var(--primary)]">
              stays honest.
            </MaskedWord>
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[44%_54%] lg:items-start">
          <div className="space-y-4">
            {CHAPTERS.map((chapter, idx) => {
              const active = activeIdx === idx
              return (
                <button
                  key={chapter.num}
                  ref={el => {
                    itemRefs.current[idx] = el
                  }}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`w-full rounded-[16px] border p-6 text-left transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'border-[var(--primary)]/45 bg-[var(--surface-container-lowest)] shadow-[var(--shadow-card)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-container-low)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-container)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-bold tabular-nums" style={{ color: chapter.accent }}>
                      {chapter.num}
                    </span>
                    <span
                      className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[12px] font-semibold"
                      style={{ backgroundColor: chapter.tint, color: chapter.accent }}
                    >
                      {chapter.pill}
                    </span>
                  </div>
                  <h3 className={`type-h3 mt-3 ${active ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'}`}>
                    {chapter.title}
                  </h3>
                  <p className={`type-body mt-2 max-w-[44ch] ${active ? 'text-[var(--ink-secondary)]' : 'text-[var(--ink-tertiary)]'}`}>
                    {chapter.copy}
                  </p>
                </button>
              )
            })}
          </div>

          <div className="lg:sticky lg:top-24">
            <motion.div
              animate={{ backgroundColor: current.tint }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden rounded-[24px] p-3 sm:p-4 shadow-[var(--shadow-stage)]"
            >
              <motion.div
                key={current.num}
                initial={reduced ? false : { opacity: 0.65, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={GENTLE_REVEAL}
                className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-6 sm:p-8"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="grid h-11 w-11 place-items-center rounded-[10px] border border-black/10 text-white shadow-[var(--rim-accent)]"
                    style={{ backgroundColor: current.accent }}
                  >
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                  </span>
                  <span className="type-eyebrow tabular-nums text-[var(--ink-tertiary)]">
                    Chapter {current.num}
                  </span>
                </div>

                <h3 className="type-h3 mt-5 text-[var(--ink-primary)]">{current.visualTitle}</h3>
                <p className="mt-1.5 font-mono text-[13px] font-semibold" style={{ color: current.accent }}>
                  {current.visualMeta}
                </p>

                <div className="mt-6 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] p-4">
                  <div className="flex items-center justify-between text-[13px] font-medium text-[var(--ink-secondary)]">
                    <span>Collection Point</span>
                    <Truck className="h-4 w-4" strokeWidth={1.75} style={{ color: current.accent }} />
                    <span>Night Shelter</span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-container-highest)]">
                    <motion.div
                      initial={false}
                      animate={{ width: `${((activeIdx + 1) / CHAPTERS.length) * 100}%` }}
                      transition={SMOOTH_MORPH}
                      className="h-full rounded-full"
                      style={{ backgroundColor: current.accent }}
                    />
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  )
}
