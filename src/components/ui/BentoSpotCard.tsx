import { useRef, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { MICRO_SPRING, SNAP_SPRING, VIEWPORT_ONCE } from '../../lib/motion.ts'

export function BentoSpotCard({
  children,
  className = '',
  bgVar = 'var(--surface-container-lowest)',
  delay = 0,
}: {
  children: ReactNode
  className?: string
  bgVar?: string
  delay?: number
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false })
  const reduced = useReducedMotion()

  const handleMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const rect = cardRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = ((event.clientX - rect.left) / rect.width) * 100
    const y = ((event.clientY - rect.top) / rect.height) * 100
    setSpot({ x, y, active: true })
  }

  return (
    <motion.article
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={() => setSpot(prev => ({ ...prev, active: false }))}
      initial={reduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT_ONCE}
      whileHover={reduced ? undefined : { y: -4, transition: MICRO_SPRING }}
      transition={{ ...SNAP_SPRING, delay }}
      className={`group relative overflow-hidden rounded-[20px] p-6 sm:p-7 shadow-[var(--shadow-card)] transition-shadow duration-200 hover:shadow-[var(--shadow-stage)] ${className}`}
      style={{ backgroundColor: bgVar }}
    >
      {!reduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: spot.active ? 1 : 0,
            background: `radial-gradient(340px circle at ${spot.x}% ${spot.y}%, color-mix(in srgb, var(--primary) 9%, transparent), transparent 70%)`,
          }}
        />
      )}
      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </motion.article>
  )
}
