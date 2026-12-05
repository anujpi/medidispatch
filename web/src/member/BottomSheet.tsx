import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import css from './help.module.css'

/** a press that moves this far up or down becomes a drag of the sheet */
const DRAG_PX = 6
/** a flick faster than this (pixels per millisecond) moves one height in its direction */
const FLICK = 0.3

/** the three heights the sheet rests at */
const LOW = 0
const MIDDLE = 1
const HIGH = 2

/**
 * A ride-app bottom sheet over the map that rests at three heights: all the way down it shows only {@code top}
 * (the status), in the middle also {@code middle} (who is coming, to call), all the way up also {@code children}
 * (the details). Drag it anywhere and let go (it settles at the nearest height), flick it (one height in that
 * direction), or tap the handle (one height up; from the top, back to the middle). Past either end it gives a
 * little, like rubber. Focusing something hidden raises it, so the keyboard never lands off screen.
 * {@code over} floats just above the sheet and moves with it. It starts in the middle.
 */
export function BottomSheet({ label, over, top, middle, children }:
                              { label: string; over?: ReactNode; top: ReactNode; middle: ReactNode; children: ReactNode }) {
  const sheet = useRef<HTMLElement>(null)
  const mid = useRef<HTMLDivElement>(null)
  const more = useRef<HTMLDivElement>(null)
  const press = useRef<{ y: number; from: number; at: number; moved: boolean } | null>(null)
  const [height, setHeight] = useState(MIDDLE)
  // how far down the sheet sits at each height (0 = all of it shows), measured as its content changes
  const [stops, setStops] = useState([0, 0, 0])
  const [dragY, setDragY] = useState<number | null>(null)

  useLayoutEffect(() => {
    const s = sheet.current
    const a = mid.current
    const b = more.current
    if (!s || !a || !b || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => {
      const whole = s.offsetHeight
      setStops([Math.max(0, whole - a.offsetTop), Math.max(0, whole - b.offsetTop), 0])
    })
    watch.observe(s)
    return () => watch.disconnect()
  }, [])

  const rest = stops[height]
  const lowest = stops[LOW]
  // past either end the sheet moves a third as far as the finger
  const give = (y: number) => (y < 0 ? y / 3 : y > lowest ? lowest + (y - lowest) / 3 : y)

  const onDown = (e: PointerEvent<HTMLElement>) => {
    press.current = { y: e.clientY, from: rest, at: e.timeStamp, moved: false }
  }
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const p = press.current
    if (!p) return
    const dy = e.clientY - p.y
    if (!p.moved && Math.abs(dy) < DRAG_PX) return
    if (!p.moved) {
      p.moved = true
      sheet.current?.setPointerCapture?.(e.pointerId)
    }
    setDragY(give(p.from + dy))
  }
  const onUp = (e: PointerEvent<HTMLElement>) => {
    const p = press.current
    press.current = null
    if (!p?.moved) return
    const dy = e.clientY - p.y
    const speed = dy / Math.max(1, e.timeStamp - p.at)
    if (speed < -FLICK) setHeight(Math.min(HIGH, height + 1))
    else if (speed > FLICK) setHeight(Math.max(LOW, height - 1))
    else {
      const y = p.from + dy
      let nearest = LOW
      for (let h = LOW; h <= HIGH; h++) {
        if (Math.abs(stops[h] - y) < Math.abs(stops[nearest] - y)) nearest = h
      }
      setHeight(nearest)
    }
    setDragY(null)
  }
  const onCancel = () => {
    press.current = null
    setDragY(null)
  }

  return (
    <section ref={sheet} aria-label={label} className={dragY == null ? css.sheet : `${css.sheet} ${css.sheetDragging}`}
             style={{ transform: `translateY(${dragY ?? rest}px)` }}
             onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
      {over}
      <button type="button" className={css.handle} aria-expanded={height === HIGH}
              aria-label={height === HIGH ? 'Show less' : 'Show more'}
              onClick={() => setHeight(height === HIGH ? MIDDLE : height + 1)}><span /></button>
      {top}
      <div ref={mid} className={css.more} onFocus={() => setHeight(Math.max(MIDDLE, height))}>{middle}</div>
      <div ref={more} className={css.more} onFocus={() => setHeight(HIGH)}>{children}</div>
    </section>
  )
}
