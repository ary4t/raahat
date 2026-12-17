import { motion, useReducedMotion } from 'motion/react'

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300]

export function MicroBurst({
  triggerKey,
  color = 'var(--accent-mint)',
}: {
  triggerKey: number
  color?: string
}) {
  const reduced = useReducedMotion()
  if (reduced || triggerKey === 0) return null

  return (
    <span
      key={triggerKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      {SPARK_ANGLES.map(angle => {
        const rad = (angle * Math.PI) / 180
        const tx = Math.cos(rad) * 20
        const ty = Math.sin(rad) * 20
        return (
          <motion.span
            key={angle}
            className="absolute h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: color }}
            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: tx, y: ty, scale: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          />
        )
      })}
    </span>
  )
}
