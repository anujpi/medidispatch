import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

/** How long a help button must be held, so a pocket or a stray tap cannot start the countdown. */
export const HOLD_MS = 1500

/**
 * Press-and-hold for {@link HOLD_MS}: letting go early does nothing. Works with a finger, a mouse, and Enter or Space
 * held down on a keyboard. Every button that starts the help countdown uses this, so none of them fires on a tap.
 *
 * @returns whether it is being held now, and the handlers to spread on the button
 */
export function useHold(onHeld: () => void) {
  const [holding, setHolding] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const held = useRef(onHeld)

  useEffect(() => {
    held.current = onHeld
  })
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const start = () => {
    if (timer.current !== undefined) return
    setHolding(true)
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      setHolding(false)
      held.current()
    }, HOLD_MS)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setHolding(false)
  }

  return {
    holding,
    handlers: {
      onPointerDown: start, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
      onKeyDown: (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start() } },
      onKeyUp: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') stop() },
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
  }
}
