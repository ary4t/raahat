import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, Info, X } from 'lucide-react'
import { SNAP_SPRING } from '../../lib/motion.ts'

export interface ToastMessage {
  id: number
  text: string
  tone?: 'success' | 'info'
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null
  onDismiss: () => void
}) {
  const reduced = useReducedMotion()

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4 sm:bottom-8">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={SNAP_SPRING}
            className="glass-surface pointer-events-auto flex max-w-[460px] items-center gap-2.5 rounded-full border border-[var(--border-strong)] bg-[color-mix(in_srgb,var(--surface-container-lowest)_94%,transparent)] py-2 pr-2 pl-3.5 text-[13.5px] font-medium text-[var(--ink-primary)] shadow-[var(--shadow-overlay)]"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-mint)]" strokeWidth={2} />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--primary)]" strokeWidth={2} />
            )}
            <span className="leading-5">{toast.text}</span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--ink-tertiary)] transition-colors hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
