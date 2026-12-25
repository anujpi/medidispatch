import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { Bindu, type BinduPose, type BinduSize, type Place } from '../components/bindu/Bindu'
import css from './binduSpot.module.css'

const TRIP_MS = 1400

// Every page mounts its own shell, so where Bindu last was is remembered here, outside React.
let lastTab: number | null = null
let tripEndsAt = 0

/** Seconds a spot on `tab` waits before she drops into it: she is still on her way along the bar. */
function waitFor(tab: number): number {
  if (lastTab !== null && lastTab !== tab) return TRIP_MS / 1000 - 0.1
  return Math.max(0, tripEndsAt - Date.now()) / 1000
}

/**
 * Bindu hopping along the bottom bar from the tab you left to the one you opened. `state` 'go' plays the trip, 'wait'
 * holds it until the page knows nothing is wrong, 'off' (the default for a page) only notes where you are.
 * Decoration: it never takes a press. A phone only, since a laptop has the dock instead of the bar.
 */
export function BinduTraveller({ tab, state, bar }: {
  tab: number; state: 'go' | 'wait' | 'off'; bar: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (state === 'wait') return
    const from = lastTab
    lastTab = tab
    const links = bar.current?.querySelectorAll('a')
    const el = ref.current
    if (state !== 'go' || from === null || from === tab || !links || !el) return
    const centre = (i: number) => `${bar.current!.offsetLeft + links[i].offsetLeft + links[i].offsetWidth / 2}px`
    el.style.setProperty('--from', centre(from))
    el.style.setProperty('--to', centre(tab))
    el.classList.add(css.go)
    links[tab].classList.add(css.squish)
    tripEndsAt = Date.now() + TRIP_MS
  }, [tab, state, bar])

  if (state === 'off') return null
  return <span ref={ref} className={css.traveller} aria-hidden="true" data-testid="bindu-trip"><Bindu size={48} passive /></span>
}

/**
 * Where she lives on a page. With `onTap` she is a button (named by `label`); without it, decoration. Put it in the
 * layout beside things, never over a control. `children` take the drawing's place (the livelier Bindu).
 */
export function BinduSpot({ tab, pose = 'idle', size = 56, label, onTap, className = '', art = '', place, children }: {
  tab: number; pose?: BinduPose; size?: BinduSize; label?: string; onTap?: () => void
  className?: string; art?: string; place?: Place; children?: ReactNode
}) {
  const [delay] = useState(() => waitFor(tab))
  const style = { '--delay': `${delay}s` } as CSSProperties
  const drop = <Bindu pose={pose} size={size} className={art} place={place} passive={!!onTap} />
  return (
    <span className={`${css.spot} ${className}`} style={style}>
      {children ?? (onTap
        ? <button type="button" className={css.tap} aria-label={label} onClick={onTap}>{drop}</button> : drop)}
    </span>
  )
}
