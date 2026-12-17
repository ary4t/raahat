import { useState } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react'
import { ArrowUp } from 'lucide-react'
import { UI_TRANSITION } from '../../lib/motion.ts'

export function BackToTop() {
  const [visible, setVisible] = useState(false)
  const { scrollY } = useScroll()
  const reduced = useReducedMotion()

  useMotionValueEvent(scrollY, 'change', latest => {
    setVisible(latest > 480)
  })

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          type="button"
          onClick={scrollToTop}
          aria-label="Back to top"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
          whileHover={reduced ? undefined : { y: -2 }}
          whileTap={reduced ? undefined : { scale: 0.97 }}
          transition={UI_TRANSITION}
          className="glass-surface fixed right-5 bottom-5 z-40 inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[color-mix(in_srgb,var(--surface-container-lowest)_88%,transparent)] px-3.5 text-[13px] font-medium text-[var(--ink-primary)] shadow-[var(--shadow-overlay)] cursor-pointer sm:right-8 sm:bottom-8"
        >
          <ArrowUp className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} />
          <span className="hidden sm:inline">Top</span>
        </motion.button>
      )}
    </AnimatePresence>
  )
}
