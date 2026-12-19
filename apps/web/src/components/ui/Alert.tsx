import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertTone = 'info' | 'success' | 'warning' | 'critical';

const TONE_STYLES: Record<
  AlertTone,
  { container: string; label: string; Icon: typeof Info }
> = {
  info: {
    container:
      'border-[#B8D2C2] bg-[var(--primary-soft)] text-[var(--ink-primary)]',
    label: 'Notice',
    Icon: Info,
  },
  success: {
    container:
      'border-[#9BC4AE] bg-[var(--surface-supporting,var(--tint-mint))] text-[var(--ink-primary)]',
    label: 'Confirmed',
    Icon: CheckCircle2,
  },
  warning: {
    container:
      'border-[#E7BA84] bg-[var(--tint-amber)] text-[var(--ink-primary)]',
    label: 'Attention needed',
    Icon: AlertTriangle,
  },
  critical: {
    container:
      'border-[#F0B3AE] bg-[var(--error-bg)] text-[var(--error-ink)]',
    label: 'Action blocked',
    Icon: AlertCircle,
  },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Accessible inline status alert pairing colour with an icon and clear label. */
export function Alert({
  tone = 'info',
  title,
  children,
  action,
  className,
}: AlertProps) {
  const { container, label, Icon } = TONE_STYLES[tone];

  return (
    <div
      role={tone === 'critical' ? 'alert' : 'status'}
      className={[
        'flex flex-col gap-2 rounded-2xl border p-4 text-sm leading-relaxed sm:flex-row sm:items-start sm:justify-between',
        container,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex items-start gap-3 min-w-0">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <div className="font-semibold">
            <span className="sr-only">{label}: </span>
            {title || label}
          </div>
          <div className="mt-0.5 text-[0.92em] opacity-95">{children}</div>
        </div>
      </div>
      {action ? <div className="shrink-0 sm:ml-4">{action}</div> : null}
    </div>
  );
}
