import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Bindu, type BinduPose, type BinduSize } from '../components/bindu/Bindu'
import css from './alive.module.css'

/** Reduced motion: she sits still, and no timer of hers is ever started. */
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Where a drag may take her: left and up of her spot only, never onto the button beside or below her. */
const BOX = { left: -80, up: -40 }
const HOLD_MS = 500
const TRICKS: Act[] = [{ pose: 'wave' }, { pose: 'celebrate' }, { pose: 'giggle' }, { pose: 'love', fx: 'hearts' }]

interface Act { pose: BinduPose; fx?: 'hearts' | 'stars'; say?: string }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** The sitting body with eyes on top that can look around: `x` and `y` are whole pixels of her 16 by 16 grid. */
export function EyedBindu({ x = 0, y = 0, size }: { x?: number; y?: number; size: BinduSize }) {
  return (
    <span className={css.eyed} style={{ width: size, height: size }}>
      <Bindu pose="body" size={size} />
      <svg className={css.eyes} viewBox="0 -1 16 16" shapeRendering="crispEdges" aria-hidden="true">
        <g transform={`translate(${x} ${y})`}><path className={css.lid} d="M5 7h1v2h-1zM10 7h1v2h-1z" /></g>
      </svg>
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
export function AliveBindu({ rest = 'idle', size = 56, label }: { rest?: BinduPose; size?: BinduSize; label: string }) {
  const [act, setAct] = useState<Act | null>(null)
  const [look, setLook] = useState({ x: 0, y: 0 })
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const me = useRef<HTMLButtonElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const holding = useRef<number | undefined>(undefined)
  const press = useRef<{ x: number; y: number; dragging: boolean } | null>(null)
  const used = useRef(false)          // the press became a pet or a drag, so its click is not a tap
  const taps = useRef<number[]>([])
  const turn = useRef(0)

  const play = (next: Act, ms: number, then?: () => void) => {
    window.clearTimeout(timer.current)
    setAct(next)
    if (ms) timer.current = window.setTimeout(then ?? (() => setAct(null)), ms)
  }

  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(holding.current) }, [])

  const sitting = rest === 'idle' && !act
  // left alone, she scratches or yawns now and then
  useEffect(() => {
    if (!sitting || still()) return
    const every = window.setInterval(() => {
      if (press.current) return
      turn.current++
      play({ pose: turn.current % 2 ? 'scratch' : 'yawn' }, turn.current % 2 ? 1200 : 2200)
    }, 9000)
    return () => window.clearInterval(every)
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

  const tap = () => {
    if (used.current || still()) { used.current = false; return }
    if (rest === 'night') { play({ pose: 'yawn' }, 2200); return }
    const now = Date.now()
    taps.current = [...taps.current.filter((t) => now - t < 1600), now]
    if (taps.current.length >= 4) {
      taps.current = []
      play({ pose: 'dizzy', fx: 'stars', say: 'Whoa' }, 2600)
      return
    }
    play(TRICKS[turn.current++ % TRICKS.length], 1500)
  }
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    used.current = false
    if (still()) return
    press.current = { x: e.clientX, y: e.clientY, dragging: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    holding.current = window.setTimeout(() => {
      used.current = true
      play({ pose: 'love', fx: 'hearts', say: 'Mmm' }, 0)
    }, HOLD_MS)
  }
  const move = (e: PointerEvent) => {
    const p = press.current
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (!p.dragging) {
      if (Math.abs(dx) + Math.abs(dy) <= 10) return
      p.dragging = true
      used.current = true
      window.clearTimeout(holding.current)
      play({ pose: 'dangle' }, 0)
    }
    setDrag({ x: clamp(dx, BOX.left, 0), y: clamp(dy, BOX.up, 0) })
  }
  const up = () => {
    const p = press.current
    press.current = null
    window.clearTimeout(holding.current)
    if (!p) return
    if (p.dragging) {
      setDrag(null)
      play({ pose: 'grumble', say: 'Hm.' }, 1100, () => play({ pose: 'giggle', say: 'Again!' }, 1200))
    } else if (used.current) {
      play({ pose: 'love', fx: 'hearts' }, 900)
    }
  }

  const pose = act?.pose ?? rest
  return (
    <button ref={me} type="button" className={drag ? `${css.me} ${css.held}` : css.me} aria-label={label}
            style={drag ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : undefined}
            onClick={tap} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onContextMenu={(e) => e.preventDefault()}>
      {pose === 'idle' ? <EyedBindu size={size} x={look.x} y={look.y} /> : <Bindu key={pose} pose={pose} size={size} />}
      {pose === 'night' && <Zz />}
      {pose === 'party' && <Confetti />}
      {act?.fx === 'hearts' && <span className={css.hearts} aria-hidden="true"><i /><i /><i /></span>}
      {act?.fx === 'stars' && <span className={css.stars} aria-hidden="true"><i /><i /><i /></span>}
      {act?.say && <span className={css.say} role="status">{act.say}</span>}
    </button>
  )
}
