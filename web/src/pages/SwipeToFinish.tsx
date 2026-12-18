import { useRef, useState, type PointerEvent } from 'react'
import { ChevronsRight } from 'lucide-react'
import css from './crew.module.css'

/** How far along the track (0 to 1) the handle must be let go for the step to count. */
const ENOUGH = 0.85

/**
 * A step that cannot be taken back (arriving, handing over), as a ride app does it: slide the handle to the end. A
 * bump or a gloved tap does nothing; letting go short springs it back. The slide is for fingers only (hidden from
 * screen readers); a plain button with the same name sits beside it for keyboards, screen readers and switch access
 * (it shows itself when focused). Its click counts only without a pointer (detail 0): that is never an accident.
 *
 * @param label  what the step is on the track ("Patient handed over")
 * @param name   the plain button's name when it should be longer than the label ("Arrived at the patient")
 * @param busy   the step is being sent: the handle stays at the end and the track says so
 * @param onDone called once the slide reaches the end, or the plain button is pressed
 */
export function SwipeToFinish({ label, name, busy, onDone }: { label: string; name?: string; busy: boolean; onDone: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const grab = useRef<number | null>(null)
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)

  const room = (handle: HTMLElement) => (track.current?.clientWidth ?? 0) - handle.offsetWidth - 12
  const down = (e: PointerEvent<HTMLSpanElement>) => {
    if (busy) return
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = e.clientX - x
    setDragging(true)
  }
  const move = (e: PointerEvent<HTMLSpanElement>) => {
    if (grab.current === null) return
    setX(Math.min(Math.max(0, e.clientX - grab.current), room(e.currentTarget)))
  }
  const up = (e: PointerEvent<HTMLSpanElement>) => {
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
      <span className={css.swipeHandle} style={{ transform: `translateX(${x}px)` }} aria-hidden="true"
            onPointerDown={down} onPointerMove={move} onPointerUp={up}
            onPointerCancel={() => { grab.current = null; setDragging(false); setX(0) }}>
        <ChevronsRight size={24} aria-hidden="true" />
      </span>
      <button type="button" className={css.swipePlain} disabled={busy}
              onClick={(e) => { if (e.detail === 0) onDone() }}>
        {name ?? label}
      </button>
    </div>
  )
}
