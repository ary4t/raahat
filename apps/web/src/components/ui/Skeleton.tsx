export function SkeletonLine({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[var(--radius-xs)] bg-[var(--surface-container-high)] ${className}`}
    />
  )
}

export function SkeletonCard() {
  return (
    <div
      aria-hidden="true"
      className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-5 shadow-[var(--shadow-card)]"
    >
      <SkeletonLine className="h-4 w-24" />
      <SkeletonLine className="mt-3 h-6 w-3/4" />
      <SkeletonLine className="mt-2 h-4 w-full" />
      <SkeletonLine className="mt-5 h-2.5 w-full rounded-full" />
    </div>
  )
}
