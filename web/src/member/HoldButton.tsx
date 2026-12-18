import { useId, type CSSProperties } from 'react'
import css from './help.module.css'
import { HOLD_MS, useHold } from './useHold'

/**
 * The way in for a screen reader, which cannot hold: its "activate" opens this in the page (no window.confirm), and
 * Yes starts the same 10-second countdown a hold does.
 */
export function HoldConfirm({ confirm, dismiss }: { confirm: () => void; dismiss: () => void }) {
  return (
    <div className={css.holdConfirm} role="alertdialog" aria-label="Ask for help">
      <b>Ask for help now?</b>
      <span>You will have 10 seconds to cancel.</span>
      <div>
        <button type="button" className={css.redBtn} onClick={confirm} autoFocus>Yes, start the countdown</button>
        <button type="button" className={css.quiet} onClick={dismiss}>No, go back</button>
      </div>
    </div>
  )
}

/**
 * "Hold for help" (design screen 6): press and keep holding while the button fills; letting go early does nothing.
 * Works with a finger, a mouse, and Enter or Space held down on a keyboard ({@link useHold}).
 */
export function HoldButton({ onHeld }: { onHeld: () => void }) {
  const { holding, confirming, confirm, dismiss, handlers } = useHold(onHeld)
  const hint = useId()
  return (
    <div className={css.holdWrap}>
      {holding && (
        <div className={css.holdCard} style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties} aria-hidden="true">
          <b>Keep holding</b>
          <span><span /></span>
        </div>
      )}
      <button type="button" className={`${css.hold} ${holding ? css.holding : ''}`}
              style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties} aria-describedby={hint} {...handlers}>
        <span className={css.holdFill} aria-hidden="true" />
        <span>Hold for help</span>
      </button>
      <span id={hint} className={css.hidden}>Hold for one and a half seconds. A 10-second countdown lets you cancel.</span>
      {confirming && <HoldConfirm confirm={confirm} dismiss={dismiss} />}
    </div>
  )
}
