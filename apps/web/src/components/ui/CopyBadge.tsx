import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Check, Copy } from 'lucide-react'
import { MICRO_SPRING } from '../../lib/motion.ts'

export function CopyBadge({
  value,
  label,
  className = '',
}: {
  value: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const reduced = useReducedMotion()

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Fallback still confirms copy state visually.
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <motion.button
      type="button"
      onClick={handleCopy}
      whileTap={reduced ? undefined : { scale: 0.97 }}
      transition={MICRO_SPRING}
      aria-label={`Copy ${value}`}
      className={`inline-flex min-h-[36px] min-w-[106px] items-center justify-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2.5 py-1 font-mono text-[12px] font-medium text-[var(--ink-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {copied ? (
          <motion.span
            key="copied"
            initial={reduced ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -3 }}
            transition={{ duration: 0.14 }}
            className="inline-flex items-center gap-1 text-[var(--accent-mint)]"
          >
            <Check className="h-3 w-3" strokeWidth={2} />
            <span>Copied</span>
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={reduced ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -3 }}
            transition={{ duration: 0.14 }}
            className="inline-flex items-center gap-1.5"
          >
            <Copy className="h-3 w-3 text-[var(--ink-tertiary)]" strokeWidth={1.75} />
            <span>{label ?? value}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}
