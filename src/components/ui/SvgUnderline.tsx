import { motion, useReducedMotion } from 'motion/react'
import { VIEWPORT_ONCE } from '../../lib/motion.ts'

export function SvgUnderline({
  color = 'var(--accent-coral)',
  delay = 0.35,
  className = '',
}: {
  color?: string
  delay?: number
  className?: string
}) {
  const reduced = useReducedMotion()

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 260 18"
      fill="none"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute -bottom-1.5 left-0 h-3 w-full ${className}`}
    >
      <motion.path
        d="M3 13.5C58 4.2 142 3.1 257 11.4"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        initial={reduced ? false : { pathLength: 0, opacity: 0.3 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={VIEWPORT_ONCE}
        transition={{ duration: reduced ? 0 : 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d="M18 16C96 10.5 178 10.5 236 14.5"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeOpacity="0.55"
        initial={reduced ? false : { pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={VIEWPORT_ONCE}
        transition={{ duration: reduced ? 0 : 0.45, delay: delay + 0.18, ease: 'easeOut' }}
      />
    </svg>
  )
}

export function SvgMarkerCircle({
  color = 'var(--accent-yellow)',
  delay = 0.3,
  className = '',
}: {
  color?: string
  delay?: number
  className?: string
}) {
  const reduced = useReducedMotion()

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 68"
      fill="none"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute -inset-x-3 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+24px)] ${className}`}
    >
      <motion.path
        d="M18 39C11 16 62 6 112 8C165 10 192 24 188 43C184 59 132 64 81 60C30 56 7 42 15 24"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        initial={reduced ? false : { pathLength: 0, opacity: 0.4 }}
        whileInView={{ pathLength: 1, opacity: 0.95 }}
        viewport={VIEWPORT_ONCE}
        transition={{ duration: reduced ? 0 : 0.75, delay, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  )
}
