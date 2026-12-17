import { motion, useReducedMotion } from 'motion/react'
import { UI_TRANSITION } from '../../lib/motion.ts'

export function BrandMark() {
  const reduced = useReducedMotion()

  return (
    <span className="group inline-flex items-center gap-2.5 select-none">
      <motion.span
        whileHover={reduced ? undefined : { scale: 1.04 }}
        transition={UI_TRANSITION}
        className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-[9px] border border-[var(--border-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_6px_-1px_rgba(0,93,169,0.26)]"
        style={{ background: 'linear-gradient(145deg, #0A6EC2 0%, #004785 100%)' }}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M6.5 17.5V7.5C6.5 6.39543 7.39543 5.5 8.5 5.5H13.5C15.9853 5.5 18 7.51472 18 10C18 12.4853 15.9853 14.5 13.5 14.5H10.5L16.5 18.5"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="17.5" cy="6.5" r="2.1" fill="#FFD447" />
        </svg>
      </motion.span>
      <span className="font-display text-[18px] font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
        Raahat
      </span>
    </span>
  )
}
