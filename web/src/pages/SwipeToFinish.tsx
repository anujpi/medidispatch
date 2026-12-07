import { useId, useRef, useState, type PointerEvent } from 'react'
import { ChevronsRight } from 'lucide-react'
import css from './screens.module.css'

/** How far along the track (0 to 1) the handle must be let go for the step to count. */
const ENOUGH = 0.85

/**
 * A step that cannot be taken back (finishing a call), as a ride app does it: slide the handle to the end. A bump or
 * a gloved tap does nothing; letting go short springs it back. From a keyboard, Enter or Space takes the step, since
 * a keyboard press is never an accident.
 *
 * @param label  what the step is ("Handed over at the hospital"), also the handle's name
 * @param busy   the step is being sent: the handle stays at the end and the track says so
 * @param onDone called once the slide reaches the end
 */
export function SwipeToFinish({ label, busy, onDone }: { label: string; busy: boolean; onDone: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const grab = useRef<number | null>(null)
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const hint = useId()

  const room = (handle: HTMLElement) => (track.current?.clientWidth ?? 0) - handle.offsetWidth - 8
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (busy) return
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = e.clientX - x
    setDragging(true)
  }
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (grab.current === null) return
    setX(Math.min(Math.max(0, e.clientX - grab.current), room(e.currentTarget)))
  }
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    if (grab.current === null) return
    grab.current = null
    setDragging(false)
    const end = room(e.currentTarget)
    if (end > 0 && x >= end * ENOUGH) {
      setX(end)
      onDone()
    } else {
      setX(0)
    }
  }

  return (
    <div ref={track} className={`${css.swipe} ${dragging ? css.swiping : ''}`}>
      <span className={css.swipeText} aria-hidden="true">{busy ? 'Sending…' : label}</span>
      <button type="button" className={css.swipeHandle} style={{ transform: `translateX(${x}px)` }}
              aria-label={label} aria-describedby={hint} disabled={busy}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setDragging(false); setX(0) }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDone() } }}>
        <ChevronsRight size={24} aria-hidden="true" />
      </button>
      <span id={hint} className={css.hidden}>Slide to the end to confirm. It cannot be undone.</span>
    </div>
  )
}
