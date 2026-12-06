import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Activity, CircleAlert, House, Plus, Settings, Users } from 'lucide-react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import { Dock } from '../components/Dock'
import css from './member.module.css'

/** a press that moves this far sideways becomes a drag across the bar */
const DRAG_PX = 6

/**
 * The member app's frame (design screens 6 to 10): a phone-width page and the bottom bar Home, Vitals, My people,
 * Settings, as a floating pill where the open tab shows its name. Like the iOS 26 tab bar, you can put a finger on
 * the bar and slide it: a glass bubble follows the finger, the tab under it opens up (the bar grows and shrinks with
 * it), and letting go opens that tab. Moving between tabs cross-fades the page while the bar stays put and resizes.
 * A plain tap, a mouse click and the keyboard work as normal links. On a laptop (900 px and wider, design board D1)
 * the page widens and a dock replaces the bar, with Add a reading and Get help beside the tabs.
 * Used for /patient/{id} and the pages under it.
 */
export function MemberShell({ patientId, children }: { patientId: string; children: ReactNode }) {
  const base = `/patient/${encodeURIComponent(patientId)}`
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const bar = useRef<HTMLElement>(null)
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
      <nav aria-label="Main" ref={bar} className={drag ? `${css.bar} ${css.barDragging}` : css.bar}
           onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}>
        {drag && <span className={css.bubble} style={{ left: drag.x }} aria-hidden="true" />}
        <NavLink viewTransition to={base} end className={tab(0)}><House size={22} aria-hidden="true" /><span>Home</span></NavLink>
        <NavLink viewTransition to={`${base}/vitals`} className={tab(1)}><Activity size={22} aria-hidden="true" /><span>Vitals</span></NavLink>
        <NavLink viewTransition to={`${base}/people`} className={tab(2)}><Users size={22} aria-hidden="true" /><span>My people</span></NavLink>
        <NavLink viewTransition to={`${base}/settings`} className={tab(3)}><Settings size={22} aria-hidden="true" /><span>Settings</span></NavLink>
      </nav>
      <Dock label="Dock" items={[
        { label: 'Home', icon: <House size={24} aria-hidden="true" />, to: base, on: pathname === base, tone: 'var(--accent)' },
        { label: 'Vitals', icon: <Activity size={24} aria-hidden="true" />, to: `${base}/vitals`, on: pathname.startsWith(`${base}/vitals`), tone: 'var(--v-heart)' },
        { label: 'My people', icon: <Users size={24} aria-hidden="true" />, to: `${base}/people`, on: pathname.startsWith(`${base}/people`), tone: 'var(--v-sugar)' },
        { label: 'Settings', icon: <Settings size={24} aria-hidden="true" />, to: `${base}/settings`, on: pathname.startsWith(`${base}/settings`), tone: '#8e8e93' },
        { label: 'Add a reading', icon: <Plus size={24} aria-hidden="true" />, to: `${base}/vitals/add`, gap: true, tone: 'var(--v-oxygen)' },
        { label: 'Get help', icon: <CircleAlert size={24} aria-hidden="true" />, to: `${base}/sos`, sos: true },
      ]} />
    </div>
  )
}
