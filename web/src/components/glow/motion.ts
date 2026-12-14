import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const REDUCED = '(prefers-reduced-motion: reduce)'

function subscribeReduced(onChange: () => void) {
  const mq = window.matchMedia(REDUCED)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** True while the person has asked their system for less motion. */
export function useReducedMotion() {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false)
}

/**
 * A number that eases towards `target` every frame and then stops (used for counting up and for rings that fill).
 * Under reduced motion it jumps straight to the target.
 */
export function useSmooth(target: number, speed = 8) {
  const reduced = useReducedMotion()
  const [value, setValue] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    if (reduced) {
      current.current = target
      return
    }
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const diff = target - current.current
      if (Math.abs(diff) < 0.0004) {
        current.current = target
        setValue(target)
        return
      }
      current.current += diff * (1 - Math.exp(-dt * speed))
      setValue(current.current)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, speed, reduced])
  return reduced ? target : value
}
