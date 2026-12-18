import type { InputHTMLAttributes, ReactNode } from 'react'
import { Search, X } from 'lucide-react'

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string
  onChange: (value: string) => void
  onClear?: () => void
  actionSlot?: ReactNode
  containerClassName?: string
}

export function SearchInput({
  value,
  onChange,
  onClear,
  actionSlot,
  placeholder = 'Search by location, item, or organisation…',
  'aria-label': ariaLabel = 'Search',
  containerClassName = '',
  className = '',
  ...rest
}: SearchInputProps) {
  const handleClear = () => {
    onChange('')
    onClear?.()
  }

  return (
    <div
      className={`flex min-h-[48px] w-full items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-3.5 shadow-[var(--shadow-card)] focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/20 ${containerClassName}`}
    >
      <Search className="h-4.5 w-4.5 shrink-0 text-[var(--ink-tertiary)]" strokeWidth={1.85} aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`w-full min-w-0 bg-transparent py-2.5 text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none ${className}`}
        {...rest}
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear search"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-xs)] text-[var(--ink-tertiary)] transition-colors hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.85} />
        </button>
      )}
      {actionSlot && <div className="flex shrink-0 items-center pl-1">{actionSlot}</div>}
    </div>
  )
}
