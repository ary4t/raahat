import type { ReactNode } from 'react'
import { ArrowLeft, type LucideIcon } from 'lucide-react'
import { Link, ROUTES } from '../../lib/router.tsx'
import { StatusBadge } from '../ui/StatusBadge.tsx'

export interface DashboardNavItem<T extends string = string> {
  id: T
  label: string
  icon: LucideIcon
  badge?: string | number
}

interface DashboardShellProps<T extends string = string> {
  workspaceLabel: string
  organisationName: string
  navItems: ReadonlyArray<DashboardNavItem<T>>
  activeTab: T
  onSelectTab: (tab: T) => void
  headerActions?: ReactNode
  greetingTitle: string
  greetingSubtitle: string
  children: ReactNode
}

export function DashboardShell<T extends string = string>({
  workspaceLabel,
  organisationName,
  navItems,
  activeTab,
  onSelectTab,
  headerActions,
  greetingTitle,
  greetingSubtitle,
  children,
}: DashboardShellProps<T>) {
  return (
    <div className="container-stage py-6 sm:py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <Link
          to={ROUTES.dashboard}
          className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All workspaces
        </Link>
        <StatusBadge tone="active">{workspaceLabel}</StatusBadge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[248px_1fr] lg:items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-24 lg:block">
          <div className="border-b border-[var(--border-subtle)] pb-3">
            <p className="type-eyebrow text-[var(--ink-tertiary)]">{workspaceLabel}</p>
            <p className="mt-1 text-[15px] font-semibold text-[var(--ink-primary)]">{organisationName}</p>
          </div>

          <nav aria-label={`${workspaceLabel} sections`} className="mt-3 space-y-1">
            {navItems.map(item => {
              const Icon = item.icon
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-left text-[14px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && Number(item.badge) > 0 && (
                    <span className="rounded-full bg-[var(--surface-container)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-primary)]">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </aside>

        {/* Main Workspace Area */}
        <div className="min-w-0">
          {/* Compact Mobile Tab Bar */}
          <nav
            aria-label={`${workspaceLabel} mobile navigation`}
            className="mask-fade-x mb-5 flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden"
          >
            {navItems.map(item => {
              const Icon = item.icon
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3.5 text-[13px] font-medium cursor-pointer ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] text-[var(--ink-secondary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && Number(item.badge) > 0 && (
                    <span className="rounded-full bg-black/15 px-1.5 text-[11px] font-mono">{item.badge}</span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Top Greeting & Primary CTA */}
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] p-5 shadow-[var(--shadow-card)] sm:p-6">
            <div>
              <h1 className="type-h2 text-[var(--ink-primary)]">{greetingTitle}</h1>
              <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">{greetingSubtitle}</p>
            </div>
            {headerActions && <div className="flex flex-wrap items-center gap-2.5">{headerActions}</div>}
          </div>

          {children}
        </div>
      </div>
    </div>
  )
}
