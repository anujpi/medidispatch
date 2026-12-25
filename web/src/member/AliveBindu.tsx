import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Bindu, type BinduPose, type BinduSize, type Place } from '../components/bindu/Bindu'
import { still, useTricks } from '../components/bindu/useTricks'
import css from './alive.module.css'

/** Where a drag may take her: left and up of her spot only, never onto the button beside or below her. */
const BOX = { left: -80, up: -40 }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** The sitting body with eyes on top that can look around. `passive` inside something that answers the touch itself. */
export function EyedBindu({ x = 0, y = 0, size, passive }: { x?: number; y?: number; size: BinduSize; passive?: boolean }) {
  return (
    <span className={css.eyed} style={{ width: size, height: size }}>
      <Bindu pose="body" size={size} eyes={{ x, y }} passive={passive} />
    </span>
  )
}

export function Confetti() {
  return (
    <span className={css.confetti} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}
    </span>
  )
}

export function Zz() {
  return <span className={css.zz} aria-hidden="true"><i>z</i><i>z</i><i>z</i></span>
}

/**
 * Bindu with a life of her own (design boards BinduAlive): left alone she blinks, glances, yawns or scratches, and her
 * eyes follow the pointer. Tap for a trick (four quick taps make her dizzy), hold to pet her, drag to pick her up.
 * `rest` is how she sits between reactions; asleep ('night'), a tap only wakes her for a yawn. Only for calm screens:
 * the page decides whether to draw her at all.
 */
export function AliveBindu({ rest = 'idle', size = 56, label, place, urgent = false }: {
  rest?: BinduPose; size?: BinduSize; label: string; place?: Place; urgent?: boolean
}) {
  const { act, play, tap: react, press: startHold, letGo, dragged, next } = useTricks(rest, { place, calm: urgent, idle: place !== undefined })
  const [look, setLook] = useState({ x: 0, y: 0 })
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const me = useRef<HTMLButtonElement>(null)
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null)

  const sitting = rest === 'idle' && !act && !urgent
  // left alone, she scratches or yawns now and then
  useEffect(() => {
    if (!sitting || still()) return
    const every = window.setInterval(() => {
      if (press.current) return
      const odd = next() % 2 === 0
      play({ pose: odd ? 'scratch' : 'yawn' }, odd ? 1200 : 2200)
    }, 9000)
    return () => window.clearInterval(every)
    // play and next change on every render; listing them would restart her wait each time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sitting])

  // her eyes follow the pointer, one pixel at a time
  useEffect(() => {
    if (!sitting || still()) return
    const follow = (e: globalThis.PointerEvent) => {
      const r = me.current?.getBoundingClientRect()
      if (!r) return
      const dx = e.clientX - r.left - r.width / 2
      const dy = e.clientY - r.top - r.height / 2
      const x = dx > 40 ? 1 : dx < -40 ? -1 : 0
      const y = dy > 60 ? 1 : dy < -60 ? -1 : 0
      setLook((old) => (old.x === x && old.y === y ? old : { x, y }))
    }
    window.addEventListener('pointermove', follow, { passive: true })
    return () => window.removeEventListener('pointermove', follow)
  }, [sitting])

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    press.current = { x: e.clientX, y: e.clientY, dragging: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    startHold()
  }
  const move = (e: PointerEvent) => {
    const p = press.current
    if (!p || still()) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.dragging) {
      if (Math.abs(dx) + Math.abs(dy) <= 10) return
      p.dragging = true
      dragged()
      play({ pose: 'dangle' }, 0)
    }
    setDrag({ x: clamp(dx, BOX.left, 0), y: clamp(dy, BOX.up, 0) })
  }
  const up = () => {
    const p = press.current
    press.current = null
    letGo()
    if (!p) return
    if (p.dragging) {
      setDrag(null)
      play({ pose: 'grumble', say: 'Hm.' }, 1100, () => play({ pose: 'giggle', say: 'Again!' }, 1200))
    }
  }

  const pose = act?.pose ?? rest
  return (
    <button ref={me} type="button" className={drag ? `${css.me} ${css.held}` : css.me} aria-label={label}
            style={drag ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : undefined}
            onClick={react} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onContextMenu={(e) => e.preventDefault()}>
      {pose === 'idle' ? <EyedBindu size={size} x={look.x} y={look.y} passive /> : <Bindu key={pose} pose={pose} size={size} passive />}
      {pose === 'night' && <Zz />}
      {pose === 'party' && <Confetti />}
      {act?.fx === 'hearts' && <span className={css.hearts} aria-hidden="true"><i /><i /><i /></span>}
      {act?.fx === 'stars' && <span className={css.stars} aria-hidden="true"><i /><i /><i /></span>}
      {act?.say && <span className={css.say} role="status">{act.say}</span>}
    </button>
  )
}
