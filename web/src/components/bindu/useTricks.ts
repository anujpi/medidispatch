import { useEffect, useRef, useState } from 'react'
import type { BinduPose } from './Bindu'

const HOLD_MS = 500

export interface Act { pose: BinduPose; fx?: 'hearts' | 'stars'; say?: string }

const TRICKS: Act[] = [{ pose: 'wave' }, { pose: 'celebrate' }, { pose: 'giggle' }, { pose: 'love', fx: 'hearts' }]
/** In the control room she keeps her headset on. */
const HEADSET: Act[] = [{ pose: 'headsetCheer' }, { pose: 'headsetSleep' }, { pose: 'headset' }]
const ASLEEP: BinduPose[] = ['night', 'sleep']

/** Reduced motion: poses still change when asked, nothing moves and nothing starts by itself. */
export const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * How Bindu answers a touch, wherever she is: a tap for a trick (four quick ones make her dizzy), a hold to pet her.
 * `rest` is how she sits in between. `act` is what she is doing now, or null when she is just sitting.
 */
export function useTricks(rest: BinduPose) {
  const [act, setAct] = useState<Act | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const holding = useRef<number | undefined>(undefined)
  const used = useRef(false)          // the press became a pet (or a drag), so its click is not a tap
  const taps = useRef<number[]>([])
  const turn = useRef(0)

  /** Shows `next` for `ms` (0: until something else), then `then`, or back to rest. */
  const play = (next: Act, ms: number, then?: () => void) => {
    window.clearTimeout(timer.current)
    setAct(next)
    if (ms) timer.current = window.setTimeout(then ?? (() => setAct(null)), ms)
  }

  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(holding.current) }, [])

  const trick = () => {
    const list = rest.startsWith('headset') ? HEADSET : TRICKS
    play(list[turn.current++ % list.length], 1500)
  }
  const tap = () => {
    if (used.current) { used.current = false; return }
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
    used.current = false
    holding.current = window.setTimeout(() => {
      used.current = true
      play({ pose: rest.startsWith('headset') ? 'headsetCheer' : 'love', fx: 'hearts', say: 'Mmm' }, 1800)
    }, HOLD_MS)
  }
  const letGo = () => window.clearTimeout(holding.current)
  const dragged = () => { used.current = true; letGo() }
  const next = () => turn.current++

  return { act, play, trick, tap, press, letGo, dragged, next }
}
