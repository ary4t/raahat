import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from '../../lib/router.tsx'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  to?: string
  href?: string
  leftIcon?: ReactNode
  rightIcon?: ReactNode
  loading?: boolean
  fullWidth?: boolean
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'btn-sheen bg-[var(--primary)] text-[var(--on-primary)] border border-[var(--primary)] hover:bg-[var(--primary-container)] hover:border-[var(--primary-container)]',
  secondary:
    'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] border border-[var(--border-subtle)] shadow-[var(--rim-light),0_1px_2px_rgba(28,25,23,0.05)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-container-low)]',
  outline:
    'bg-transparent text-[var(--primary)] border border-[var(--primary)]/40 hover:bg-[var(--primary-soft)] hover:border-[var(--primary)]',
  ghost:
    'bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)]',
  danger:
    'bg-[var(--error-bg)] text-[var(--error-ink)] border border-[var(--error-ink)]/20 hover:opacity-90',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[38px] px-3 py-1.5 text-[13.5px] rounded-[var(--radius-sm)] gap-1.5',
  md: 'min-h-[44px] px-4 py-2 text-[14px] rounded-[var(--radius-sm)] gap-2',
  lg: 'min-h-[48px] px-5 py-2.5 text-[15px] rounded-[var(--radius-md)] gap-2',
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  to,
  href,
  leftIcon,
  rightIcon,
  loading = false,
  fullWidth = false,
  disabled = false,
  type = 'button',
  className = '',
  ...rest
}: ButtonProps) {
  const classes = [
    'inline-flex items-center justify-center font-medium leading-5 select-none transition-colors duration-150 cursor-pointer no-underline',
    'disabled:opacity-55 disabled:cursor-not-allowed',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? 'w-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const content = (
    <>
      {leftIcon && <span className="inline-flex shrink-0 items-center">{leftIcon}</span>}
      <span>{children}</span>
      {rightIcon && <span className="inline-flex shrink-0 items-center">{rightIcon}</span>}
    </>
  )

  if (to) {
    return (
      <Link to={to} className={classes} aria-disabled={disabled || loading || undefined}>
        {content}
      </Link>
    )
  }

  if (href) {
    return (
      <a href={href} className={classes} aria-disabled={disabled || loading || undefined}>
        {content}
      </a>
    )
  }

  return (
    <button type={type} disabled={disabled || loading} className={classes} {...rest}>
      {content}
    </button>
  )
}
