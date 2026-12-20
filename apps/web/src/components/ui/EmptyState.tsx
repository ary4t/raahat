import type { ReactNode } from 'react';
import { PackageSearch } from 'lucide-react';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Helpful fallback surface when search, filters, or activity lists have no items. */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center rounded-[20px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-container-lowest)] px-5 py-10 text-center sm:px-8',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
        {icon ?? <PackageSearch className="h-6 w-6" aria-hidden="true" />}
      </div>
      <h3 className="mt-4 font-[var(--font-display)] text-lg font-bold text-[var(--ink-primary)]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--ink-secondary)]">
        {description}
      </p>
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
