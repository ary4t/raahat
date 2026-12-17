import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { BOUNCY_POP, SNAP_SPRING } from '../../lib/motion.ts'

export function MaskedWord({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode
  delay?: number
  className?: string
}) {
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const inView = useInView(wrapperRef, { once: true, amount: 0 })
  const reduced = useReducedMotion()

  if (reduced) {
    return <span className={`inline-block ${className}`}>{children}</span>
  }

  return (
    <span ref={wrapperRef} className="inline-block overflow-hidden align-bottom pb-[0.06em] -mb-[0.06em]">
      <motion.span
        className={`inline-block ${className}`}
        initial={{ y: '100%', opacity: 0 }}
        animate={inView ? { y: '0%', opacity: 1 } : { y: '100%', opacity: 0 }}
        transition={{ ...SNAP_SPRING, delay }}
      >
        {children}
      </motion.span>
    </span>
  )
}

export function RotatingPowerWord({
  words,
  intervalMs = 2600,
  className = '',
}: {
  words: string[]
  intervalMs?: number
  className?: string
}) {
  const [index, setIndex] = useState(0)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (reduced) return
    const id = window.setInterval(() => {
      setIndex(prev => (prev + 1) % words.length)
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [words.length, intervalMs, reduced])

  const current = words[index]

  if (reduced) {
    return <span className={`inline-block ${className}`}>{words[0]}</span>
  }

  return (
    <span className="relative inline-flex min-w-[7.2ch] justify-start overflow-hidden align-bottom">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={current}
          className={`inline-block whitespace-nowrap ${className}`}
          initial={{ y: '68%', opacity: 0, rotateX: -30 }}
          animate={{ y: '0%', opacity: 1, rotateX: 0 }}
          exit={{ y: '-68%', opacity: 0, rotateX: 30 }}
          transition={BOUNCY_POP}
        >
          {current}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

export function InlineStickerBadge({
  children,
  bg,
  color,
  rotate = -6,
  delay = 0.25,
}: {
  children: React.ReactNode
  bg: string
  color: string
  rotate?: number
  delay?: number
}) {
  const reduced = useReducedMotion()

  return (
    <motion.span
      className="mx-1.5 inline-flex h-[0.76em] w-[0.76em] items-center justify-center rounded-[10px] border border-[var(--border-subtle)] align-middle shadow-[var(--rim-light),0_2px_6px_rgba(28,25,23,0.08)]"
      style={{ backgroundColor: bg, color }}
      initial={reduced ? false : { scale: 0, rotate: rotate - 16 }}
      animate={{ scale: 1, rotate }}
      whileHover={reduced ? undefined : { scale: 1.14, rotate: rotate + 10 }}
      transition={{ ...BOUNCY_POP, delay }}
    >
      {children}
    </motion.span>
  )
}
