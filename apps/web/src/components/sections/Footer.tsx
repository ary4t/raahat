import { Command, Moon, RotateCcw, Sun } from 'lucide-react'
import { BrandMark } from '../ui/BrandMark.tsx'
import type { Theme } from './StickyHeader.tsx'

interface FooterProps {
  theme: Theme
  onToggleTheme: () => void
  onOpenCommand: () => void
  cloudMode: boolean
  canReset: boolean
  onReset: () => void
}

export function Footer({ theme, onToggleTheme, onOpenCommand, cloudMode, canReset, onReset }: FooterProps) {
  return (
    <footer className="bg-[var(--surface-container-lowest)] pt-12 pb-32 text-[14px] sm:pb-28">
      <div className="container-grid flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <a href="#top" className="no-underline">
            <BrandMark />
          </a>
          <span className="text-[13px] text-[var(--ink-tertiary)]">
            {cloudMode ? 'Shared AWS Amplify sandbox' : 'Local workflow simulation'}
          </span>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap items-center gap-4 text-[14px]">
          <a href="#dispatch" className="editorial-link">Dispatch</a>
          <a href="#views" className="editorial-link">Views</a>
          <a href="#architecture" className="editorial-link">Architecture</a>
          <a href="#custody" className="editorial-link">Custody</a>
          <a href="#sandbox" className="editorial-link">Estimator</a>

          <button
            type="button"
            onClick={onOpenCommand}
            aria-label="Open command menu"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2.5 py-1.5 font-mono text-[12px] font-medium text-[var(--ink-secondary)] cursor-pointer hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <Command className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>K</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--ink-primary)] cursor-pointer hover:border-[var(--border-strong)]"
          >
            {theme === 'light' ? (
              <Moon className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
            ) : (
              <Sun className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
            )}
            <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>

          {canReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-3 py-1.5 text-[13px] font-medium text-[var(--ink-primary)] cursor-pointer hover:border-[var(--border-strong)]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.75} />
              <span>Reset demo</span>
            </button>
          )}
        </nav>
      </div>
    </footer>
  )
}
