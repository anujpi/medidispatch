import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CircleAlert } from 'lucide-react'
import css from './help.module.css'

/** How long the button must be held, so a pocket or a stray tap cannot start the countdown. */
export const HOLD_MS = 1500

/**
 * "Hold for help" (design screen 6): press and keep holding while a ring fills; letting go early does nothing.
 * Works with a finger, a mouse, and Enter or Space held down on a keyboard.
 */
export function HoldButton({ onHeld }: { onHeld: () => void }) {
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

  return (
    <>
    <button
      type="button"
      className={`${css.hold} ${holding ? css.holding : ''}`}
      style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties}
      aria-describedby="hold-hint"
      onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start() } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop() }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className={css.holdFill} aria-hidden="true" />
      <CircleAlert size={22} aria-hidden="true" />
      <span>{holding ? 'Keep holding' : 'Hold for help'}</span>
    </button>
    <span id="hold-hint" className={css.hidden}>Hold for one and a half seconds. A 10-second countdown lets you cancel.</span>
    </>
  )
}
