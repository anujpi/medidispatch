import { useId, type CSSProperties } from 'react'
import css from './help.module.css'
import { HOLD_MS, useHold } from './useHold'

/**
 * "Hold for help" (design screen 6): press and keep holding while the button fills; letting go early does nothing.
 * Works with a finger, a mouse, and Enter or Space held down on a keyboard ({@link useHold}).
 */
export function HoldButton({ onHeld }: { onHeld: () => void }) {
  const { holding, handlers } = useHold(onHeld)
  const hint = useId()
  return (
    <div className={css.holdWrap}>
      {holding && (
        <div className={css.holdCard} style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties} aria-hidden="true">
          <b>Keep holding, 1 more second</b>
          <span><span /></span>
        </div>
      )}
      <button type="button" className={`${css.hold} ${holding ? css.holding : ''}`}
              style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties} aria-describedby={hint} {...handlers}>
        <span className={css.holdFill} aria-hidden="true" />
        <span>Hold for help</span>
      </button>
      <span id={hint} className={css.hidden}>Hold for one and a half seconds. A 10-second countdown lets you cancel.</span>
    </div>
  )
}
