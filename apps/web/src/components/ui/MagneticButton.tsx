import { useRef, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { MICRO_SPRING } from '../../lib/motion.ts'

interface MagneticButtonProps {
  children: ReactNode
  onClick?: () => void
  href?: string
  variant?: 'primary' | 'secondary' | 'ghost'
  className?: string
  disabled?: boolean
  type?: 'button' | 'submit'
  ariaLabel?: string
}

export function MagneticButton({
  children,
  onClick,
  href,
  variant = 'primary',
  className = '',
  disabled = false,
  type = 'button',
  ariaLabel,
}: MagneticButtonProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const reduced = useReducedMotion()

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (reduced || disabled) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    const dx = event.clientX - (rect.left + rect.width / 2)
    const dy = event.clientY - (rect.top + rect.height / 2)
    setOffset({ x: dx * 0.14, y: dy * 0.18 })
  }

  const resetOffset = () => setOffset({ x: 0, y: 0 })

  const variantClasses =
    variant === 'primary'
      ? 'btn-sheen bg-[var(--primary)] text-[var(--on-primary)] border border-[var(--primary)] hover:bg-[var(--primary-container)] hover:border-[var(--primary-container)]'
      : variant === 'secondary'
        ? 'bg-[var(--surface-container-lowest)] text-[var(--ink-primary)] border border-[var(--border-subtle)] shadow-[var(--rim-light),0_1px_2px_rgba(28,25,23,0.05)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-container-low)]'
        : 'bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)]'

  const baseClasses = `inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[8px] px-4 py-2 text-[14px] font-medium leading-5 cursor-pointer select-none transition-colors duration-150 disabled:text-[var(--ink-disabled)] disabled:opacity-60 disabled:cursor-not-allowed ${variantClasses} ${className}`

  return (
    <motion.div
      ref={ref}
      className="inline-block"
      onMouseMove={handleMouseMove}
      onMouseLeave={resetOffset}
      animate={reduced ? undefined : { x: offset.x, y: offset.y }}
      whileTap={reduced || disabled ? undefined : { scale: 0.97 }}
      transition={MICRO_SPRING}
    >
      {href ? (
        <a href={href} className={`${baseClasses} no-underline`} aria-label={ariaLabel} onClick={onClick}>
          {children}
        </a>
      ) : (
        <button type={type} onClick={onClick} disabled={disabled} className={baseClasses} aria-label={ariaLabel}>
          {children}
        </button>
      )}
    </motion.div>
  )
}
