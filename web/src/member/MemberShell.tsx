import { useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Activity, Ambulance, CircleAlert, House, Plus, Settings, Users } from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { helpOrNone } from '../api/me'
import { usePolling } from '../api/usePolling'
import { Dock } from '../components/Dock'
import { BinduTraveller } from './BinduSpot'
import css from './member.module.css'
import { FROM_HOLD } from './emergency'
import { HoldConfirm } from './HoldButton'
import { HOLD_MS, useHold } from './useHold'
import { ownWords, unitWord, whoIsComing } from './coming'

/** a press that moves this far sideways becomes a drag across the bar */
const DRAG_PX = 6

/**
 * The member app's frame (design screens 6 to 10): a phone-width page and the bottom bar Home, Vitals, My people,
 * Settings, as a floating pill where the open tab shows its name. Like the iOS 26 tab bar, you can put a finger on
 * the bar and slide it: a glass bubble follows the finger, the tab under it opens up (the bar grows and shrinks with
 * it), and letting go opens that tab. Moving between tabs cross-fades the page while the bar stays put and resizes.
 * A plain tap, a mouse click and the keyboard work as normal links. Beside the bar, on every tab, a red Get help
 * button opens the countdown (so help is one press away wherever you are). On a laptop (900 px and wider, design board D1)
 * the page widens and a dock replaces the bar, with Add a reading and Get help beside the tabs.
 * Used for /patient/{id} and the pages under it. A calm page passes `bindu` 'go' (or 'wait' until it knows it is calm)
 * and Bindu hops along the bar to the tab you opened.
 */
export function MemberShell({ patientId, bindu = 'off', children }: {
  patientId: string; bindu?: 'go' | 'wait' | 'off'; children: ReactNode
}) {
  const base = `/patient/${encodeURIComponent(patientId)}`
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const bar = useRef<HTMLElement>(null)
  const at = ['/vitals', '/people', '/settings'].findIndex((p) => pathname.startsWith(base + p)) + 1
  const press = useRef<{ x: number; dragging: boolean } | null>(null)
  const [drag, setDrag] = useState<{ x: number; over: number } | null>(null)

  // while dragging, the tab under the finger is the open one: it widens and shows its name, so the bar grows and
  // shrinks smoothly as the finger slides
  const tab = (i: number) => ({ isActive }: { isActive: boolean }) =>
    ((drag ? drag.over === i : isActive) ? `${css.tab} ${css.tabOn}` : css.tab)

  const links = () => Array.from(bar.current?.querySelectorAll('a') ?? [])
  // the tab under the finger, or the nearest one when the finger is past either end
  const under = (clientX: number) => {
    let best = 0
    let bestDistance = Infinity
    links().forEach((a, i) => {
      const r = a.getBoundingClientRect()
      const d = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0
      if (d < bestDistance) {
        best = i
        bestDistance = d
      }
    })
    return best
  }

  const onDown = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') return
    press.current = { x: e.clientX, dragging: false }
  }
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const p = press.current
    if (!p || !bar.current) return
    if (!p.dragging && Math.abs(e.clientX - p.x) < DRAG_PX) return
    if (!p.dragging) {
      p.dragging = true
      bar.current.setPointerCapture(e.pointerId)
    }
    const r = bar.current.getBoundingClientRect()
    const over = under(e.clientX)
    if (over !== drag?.over) navigator.vibrate?.(8)
    setDrag({ x: Math.min(Math.max(e.clientX - r.left, 30), r.width - 30), over })
  }
  const onUp = (e: PointerEvent<HTMLElement>) => {
    const p = press.current
    press.current = null
    if (!p?.dragging) return
    e.preventDefault()
    const to = links()[under(e.clientX)]?.getAttribute('href')
    setDrag(null)
    if (to) navigate(to, { viewTransition: true })
  }
  const onCancel = () => {
    press.current = null
    setDrag(null)
  }

  return (
    <div className={css.shell}>
      <main className={css.main}>{children}</main>
      {pathname !== base && <LiveBar patientId={patientId} />}
      <div className={css.barRow}>
      <nav aria-label="Main" ref={bar} className={drag ? `${css.bar} ${css.barDragging}` : css.bar}
           onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
        {drag && <span className={css.bubble} style={{ left: drag.x }} aria-hidden="true" />}
        <NavLink viewTransition to={base} end className={tab(0)}><House size={22} aria-hidden="true" /><span>Home</span></NavLink>
        <NavLink viewTransition to={`${base}/vitals`} className={tab(1)}><Activity size={22} aria-hidden="true" /><span>Vitals</span></NavLink>
        <NavLink viewTransition to={`${base}/people`} className={tab(2)}><Users size={22} aria-hidden="true" /><span>My people</span></NavLink>
        <NavLink viewTransition to={`${base}/settings`} className={tab(3)}><Settings size={22} aria-hidden="true" /><span>Settings</span></NavLink>
      </nav>
      <BinduTraveller tab={at} state={bindu} bar={bar} />
      {pathname !== base && <SosHold onHeld={() => navigate(`${base}/sos`, { viewTransition: true, state: FROM_HOLD })} />}
      </div>
      <Dock label="Dock" items={[
        { label: 'Home', icon: <House size={24} aria-hidden="true" />, to: base, on: pathname === base, tone: 'var(--accent)' },
        { label: 'Vitals', icon: <Activity size={24} aria-hidden="true" />, to: `${base}/vitals`, on: pathname.startsWith(`${base}/vitals`), tone: 'var(--v-oxy)' },
        { label: 'My people', icon: <Users size={24} aria-hidden="true" />, to: `${base}/people`, on: pathname.startsWith(`${base}/people`), tone: 'var(--v-sugar)' },
        { label: 'Settings', icon: <Settings size={24} aria-hidden="true" />, to: `${base}/settings`, on: pathname.startsWith(`${base}/settings`), tone: 'var(--muted)' },
        { label: 'Add a reading', icon: <Plus size={24} aria-hidden="true" />, to: `${base}/vitals/add`, gap: true, tone: 'var(--v-oxygen)' },
        { label: 'Hold for help', icon: <CircleAlert size={24} aria-hidden="true" />, sos: true,
          onHeld: () => navigate(`${base}/sos`, { viewTransition: true, state: FROM_HOLD }) },
      ]} />
    </div>
  )
}

/**
 * While someone is coming, every tab but Home (which says it itself) keeps one line above the bar that opens the map.
 * Red for an ambulance only; a nurse's visit is calm. Nothing for a case that is only watched.
 */
function LiveBar({ patientId }: { patientId: string }) {
  const { data: help } = usePolling(`${patientId}:livebar`, () => helpOrNone(patientId), 5_000)
  const trip = help?.tripStatus
  if (!help || (!trip && !help.askedForHelp)) return null
  const coming = whoIsComing(help)
  const visit = coming.unitType === 'NURSE' || coming.unitType === 'DOCTOR'
  const who = unitWord(coming.unitType)
  const eta = coming.etaMinutes
  const words = ownWords(help) ?? (!trip ? 'Help is being arranged' : trip === 'TRANSPORTING' ? (eta != null ? `${eta} min to hospital` : 'On the way to hospital')
    : trip === 'ARRIVED' ? `Your ${who.toLowerCase()} is here` : eta != null ? `${who} in ${eta} min` : `${who} on the way`)
  return (
    <Link viewTransition className={visit ? `${css.liveBar} ${css.liveCalm}` : css.liveBar} to={`/patient/${encodeURIComponent(patientId)}/help`}>
      <Ambulance size={22} aria-hidden="true" /><span>{words}</span><b>Open map</b>
    </Link>
  )
}

/**
 * The red help circle beside the tab bar, on every tab but Home (Home has the big Hold for help button). It needs the
 * same hold as that button, never a tap, since it sits where a thumb rests: it fills from the bottom while held.
 */
function SosHold({ onHeld }: { onHeld: () => void }) {
  const { holding, confirming, confirm, dismiss, handlers } = useHold(onHeld)
  const hint = useId()
  return (
    <>
      <button type="button" className={`${css.sosTab} ${holding ? css.sosHolding : ''}`} aria-label="Hold for help"
              aria-describedby={hint} style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties} {...handlers}>
        <span className={css.sosFill} aria-hidden="true" />
        <CircleAlert size={22} aria-hidden="true" />
        <b aria-hidden="true">Help</b>
      </button>
      <span id={hint} className={css.hidden}>Hold for one and a half seconds. A 10-second countdown lets you cancel.</span>
      {confirming && <HoldConfirm confirm={confirm} dismiss={dismiss} />}
    </>
  )
}
