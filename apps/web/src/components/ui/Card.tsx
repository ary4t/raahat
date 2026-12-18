import type { HTMLAttributes, ReactNode } from 'react'

export type CardVariant = 'default' | 'elevated' | 'tinted' | 'outlined'
export type CardTint = 'sky' | 'peach' | 'lavender' | 'mint' | 'amber'
export type CardPadding = 'none' | 'sm' | 'md' | 'lg'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
  variant?: CardVariant
  tint?: CardTint
  padding?: CardPadding
  interactive?: boolean
}

const TINT_BG: Record<CardTint, string> = {
  sky: 'bg-[var(--tint-sky)]',
  peach: 'bg-[var(--tint-peach)]',
  lavender: 'bg-[var(--tint-lavender)]',
  mint: 'bg-[var(--tint-mint)]',
  amber: 'bg-[var(--tint-amber)]',
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
}

export function Card({
  children,
  variant = 'default',
  tint = 'sky',
  padding = 'md',
  interactive = false,
  className = '',
  ...rest
}: CardProps) {
  const surfaceClass =
    variant === 'elevated'
      ? 'bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-[var(--shadow-stage)]'
      : variant === 'tinted'
        ? `${TINT_BG[tint]} border border-[var(--border-subtle)] shadow-[var(--rim-light)]`
        : variant === 'outlined'
          ? 'bg-transparent border border-[var(--border-strong)]'
          : 'bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)]'

  const interactiveClass = interactive
    ? 'transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-stage)]'
    : ''

  return (
    <div
      className={`rounded-[var(--radius-lg)] ${surfaceClass} ${PADDING_CLASSES[padding]} ${interactiveClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}

export function CardHeader({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>{children}</div>
}

export function CardBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mt-3 ${className}`}>{children}</div>
}

export function CardFooter({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4 ${className}`}>
      {children}
    </div>
  )
}
