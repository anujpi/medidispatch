import { useEffect, useRef, useState } from 'react'
import type { BinduPose } from './Bindu'
import { idleDelay, pickTrick, type Place } from './tricks'

const HOLD_MS = 500

export interface Act { pose: BinduPose; fx?: 'hearts' | 'stars'; say?: string; cls?: string }

/** In the control room she keeps her headset on. */
const HEADSET: Act[] = [{ pose: 'headsetCheer' }, { pose: 'headsetSleep' }, { pose: 'headset' }]
const ASLEEP: BinduPose[] = ['night', 'sleep']

/** Reduced motion: poses still change when asked, nothing moves and nothing starts by itself. */
export const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * How Bindu answers a touch, wherever she is: a tap for a trick (four quick ones make her dizzy), a hold to pet her.
 * `rest` is how she sits in between. `act` is what she is doing now, or null when she is just sitting.
 * `place` picks jokes that suit the screen; `calm` (an urgent screen) turns every joke, tap and idle trick off;
 * `idle` lets her do something by herself every 20 to 40 seconds.
 */
export function useTricks(rest: BinduPose, opts: { place?: Place; calm?: boolean; idle?: boolean } = {}) {
  const { place, calm = false, idle = false } = opts
  const [act, setAct] = useState<Act | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const holding = useRef<number | undefined>(undefined)
  const used = useRef(false)          // the press became a pet (or a drag), so its click is not a tap
  const taps = useRef<number[]>([])
  const turn = useRef(0)
  const last = useRef<string | undefined>(undefined)
  const joke = useRef<() => void>(() => {})

  /** Shows `next` for `ms` (0: until something else), then `then`, or back to rest. */
  const play = (next: Act, ms: number, then?: () => void) => {
    window.clearTimeout(timer.current)
    setAct(next)
    if (ms) timer.current = window.setTimeout(then ?? (() => setAct(null)), ms)
  }

  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(holding.current) }, [])

  /** One trick. The very first is a hello (wave); after that a random one that suits the place. Calm: nothing. */
  const trick = () => {
    if (calm) return
    if (rest.startsWith('headset')) { play(HEADSET[turn.current++ % HEADSET.length], 1500); return }
    const t = pickTrick(place, false, last.current, turn.current++ === 0 ? () => 0 : Math.random)
    if (!t) return
    last.current = t.id
    play({ pose: t.pose, fx: t.fx, say: t.say, cls: t.cls }, t.ms)
  }
  useEffect(() => { joke.current = trick })

  // now and then she does something by herself: never when calm, asleep, on the headset, on reduced motion or hidden
  useEffect(() => {
    if (!idle || calm || ASLEEP.includes(rest) || rest.startsWith('headset')) return
    let t: number
    const arm = () => {
      t = window.setTimeout(() => {
        if (!still() && !document.hidden && holding.current === undefined) joke.current()
        arm()
      }, idleDelay())
    }
    arm()
    return () => window.clearTimeout(t)
  }, [idle, calm, rest])

  const tap = () => {
    if (used.current) { used.current = false; return }
    if (calm) return
    if (ASLEEP.includes(rest)) { play({ pose: 'yawn' }, 2200); return }
    const now = Date.now()
    taps.current = [...taps.current.filter((t) => now - t < 1600), now]
    if (taps.current.length >= 4) {
      taps.current = []
      play({ pose: rest.startsWith('headset') ? 'headset' : 'dizzy', fx: 'stars', say: 'Whoa' }, 2600)
      return
    }
    trick()
  }
  const press = () => {
    if (calm) return
    used.current = false
    holding.current = window.setTimeout(() => {
      used.current = true
      play({ pose: rest.startsWith('headset') ? 'headsetCheer' : 'love', fx: 'hearts', say: 'Mmm' }, 1800)
    }, HOLD_MS)
  }
  const letGo = () => { window.clearTimeout(holding.current); holding.current = undefined }
  const dragged = () => { used.current = true; letGo() }
  const next = () => turn.current++

  return { act, play, trick, tap, press, letGo, dragged, next }
}
