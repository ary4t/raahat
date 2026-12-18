export interface FilterOption<T extends string = string> {
  id: T
  label: string
  count?: number
}

interface FilterChipsProps<T extends string = string> {
  options: ReadonlyArray<FilterOption<T>>
  selected: T
  onSelect: (id: T) => void
  ariaLabel?: string
  className?: string
}

export function FilterChips<T extends string = string>({
  options,
  selected,
  onSelect,
  ariaLabel = 'Filter options',
  className = '',
}: FilterChipsProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`mask-fade-x flex items-center gap-2 overflow-x-auto py-1 ${className}`}
    >
      {options.map(option => {
        const active = option.id === selected
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option.id)}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3.5 py-1.5 text-[13.5px] font-medium transition-colors duration-150 cursor-pointer ${
              active
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <span>{option.label}</span>
            {typeof option.count === 'number' && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--surface-container-low)] text-[var(--ink-tertiary)]'
                }`}
              >
                {option.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
