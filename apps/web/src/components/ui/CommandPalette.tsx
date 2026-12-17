import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ArrowRight,
  Compass,
  Copy,
  Layers,
  Moon,
  PackageCheck,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Terminal,
} from 'lucide-react'
import { SMOOTH_MORPH } from '../../lib/motion.ts'
import type { Theme } from '../sections/StickyHeader.tsx'

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  theme: Theme
  onToggleTheme: () => void
  canReset: boolean
  onReset: () => void
}

export function CommandPalette({
  open,
  onClose,
  theme,
  onToggleTheme,
  canReset,
  onReset,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [copiedBundle, setCopiedBundle] = useState(false)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!open) {
      setQuery('')
      setCopiedBundle(false)
    }
  }, [open])

  const jumpTo = (href: string) => {
    onClose()
    document.querySelector(href)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
  }

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText('BR-001')
    } catch {
      // Ignore clipboard restrictions.
    }
    setCopiedBundle(true)
    window.setTimeout(() => {
      setCopiedBundle(false)
      onClose()
    }, 600)
  }

  const commands = [
    { id: 'dispatch', label: 'Jump to Live Dispatch', hint: '01', icon: PackageCheck, run: () => jumpTo('#dispatch') },
    { id: 'views', label: 'Open Relief Views Switcher', hint: '02', icon: Layers, run: () => jumpTo('#views') },
    { id: 'architecture', label: 'Inspect Workflow & AWS Stack', hint: '03', icon: Sparkles, run: () => jumpTo('#architecture') },
    { id: 'custody', label: 'Read Custody Flow', hint: '04', icon: Compass, run: () => jumpTo('#custody') },
    { id: 'sandbox', label: 'Launch Trip Estimator', hint: '05', icon: Terminal, run: () => jumpTo('#sandbox') },
    { id: 'copy-id', label: copiedBundle ? 'Copied BR-001' : 'Copy Bundle ID (BR-001)', hint: '⌘C', icon: Copy, run: copyId },
    {
      id: 'theme',
      label: `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`,
      hint: 'Theme',
      icon: theme === 'light' ? Moon : Sun,
      run: () => {
        onToggleTheme()
        onClose()
      },
    },
    ...(canReset
      ? [
          {
            id: 'reset',
            label: 'Reset Local Demo Run',
            hint: 'Reset',
            icon: RotateCcw,
            run: () => {
              onReset()
              onClose()
            },
          },
        ]
      : []),
  ]

  const filtered = commands.filter(c => c.label.toLowerCase().includes(query.toLowerCase().trim()))

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Quick command menu"
        >
          <motion.div
            initial={reduced ? false : { opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, scale: 0.97, y: -6 }}
            transition={SMOOTH_MORPH}
            onClick={e => e.stopPropagation()}
            className="glass-surface w-full max-w-[540px] overflow-hidden rounded-[16px] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-overlay)]"
          >
            <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--ink-tertiary)]" strokeWidth={1.75} />
              <input
                id="command-palette-search"
                name="commandQuery"
                aria-label="Search commands"
                type="text"
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Jump to section, copy BR-001, or toggle theme..."
                className="w-full border-0 bg-transparent text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none"
              />
              <kbd className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2 py-0.5 font-mono text-[12px] font-semibold text-[var(--ink-tertiary)]">
                ESC
              </kbd>
            </div>

            <div className="max-h-[340px] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-[14px] text-[var(--ink-tertiary)]">
                  No matching commands for “{query}”.
                </div>
              ) : (
                filtered.map(item => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.run}
                      className="group flex min-h-[44px] w-full items-center justify-between rounded-[10px] px-3 py-2 text-left transition-colors duration-100 hover:bg-[var(--surface-container-low)] cursor-pointer"
                    >
                      <span className="flex items-center gap-3">
                        <span className="grid h-7 w-7 place-items-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] text-[var(--ink-secondary)] group-hover:border-[var(--primary)]/30 group-hover:text-[var(--primary)]">
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>
                        <span className="text-[14px] font-medium text-[var(--ink-primary)]">{item.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[var(--ink-tertiary)]">
                        <span>{item.hint}</span>
                        <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" strokeWidth={1.75} />
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
