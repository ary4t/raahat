import type { Transition } from 'motion/react'

export const EXPO_OUT = [0.22, 1, 0.36, 1] as const

export const GENTLE_REVEAL: Transition = {
  duration: 0.42,
  ease: EXPO_OUT,
}

export const SMOOTH_MORPH: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.9,
}

export const MICRO_SPRING: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 32,
  mass: 0.7,
}

export const SNAP_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 28,
  mass: 0.85,
}

export const BOUNCY_POP: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 20,
  mass: 0.85,
}

export const UI_TRANSITION: Transition = {
  duration: 0.2,
  ease: EXPO_OUT,
}

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.08,
} as const
