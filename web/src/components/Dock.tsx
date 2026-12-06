import { useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import css from './dock.module.css'

/** One icon in the dock: a link ({@code to}) or a button ({@code onClick}). */
export interface DockItem {
  label: string
  icon: ReactNode
  to?: string
  onClick?: () => void
  /** the page or section you are on: a dot under it */
  on?: boolean
  /** a red count in the corner, e.g. new alerts */
  badge?: number
  /** red, for getting help */
  sos?: boolean
  /** a thin line before this item, to split navigation from actions */
  gap?: boolean
  /** the tile's colour, a CSS colour such as 'var(--v-heart)'; the theme's accent when left out */
  tone?: string
}

/** How much the icon under the mouse grows, and how far (px from its centre) its pull reaches. */
const MAX = 1.7
const REACH = 150

/**
 * A macOS-style dock for laptops and desktops (design boards D1 and D2; after 21st.dev "macOS Dock" by dhmnpunit,
 * rebuilt without GSAP). Colourful tiles with white icons on frosted glass. As the mouse moves along it, each tile
 * grows by a cosine of its distance from the pointer, so the one underneath is biggest and its neighbours make room;
 * a click gives a little bounce. Keyboard focus grows the tile and shows its name. Only on screens 900 px and wider;
 * phones keep their own navigation. With reduced motion nothing grows or bounces.
 */
export function Dock({ label, items }: { label: string; items: DockItem[] }) {
  const nav = useRef<HTMLElement>(null)
  // the tiles' centres at rest, measured when the mouse comes in, so growing tiles don't move the targets
  const rest = useRef<number[]>([])

  function tiles(): HTMLElement[] {
    return nav.current ? Array.from(nav.current.querySelectorAll<HTMLElement>(`.${css.item}`)) : []
  }

  function still(): boolean {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true
  }

  function onEnter() {
    rest.current = tiles().map((t) => {
      const r = t.getBoundingClientRect()
      return r.left + r.width / 2
    })
  }

  function onMove(e: MouseEvent) {
    if (still()) return
    const all = tiles()
    for (let i = 0; i < all.length; i++) {
      const d = Math.abs(e.clientX - (rest.current[i] ?? 0))
      const pull = d >= REACH ? 0 : (1 + Math.cos((Math.PI * d) / REACH)) / 2
      all[i].style.setProperty('--s', String(1 + (MAX - 1) * pull))
    }
  }

  function onLeave() {
    for (const t of tiles()) t.style.removeProperty('--s')
  }

  function bounce(e: MouseEvent<HTMLElement>) {
    if (still()) return
    e.currentTarget.animate?.(
      [{ translate: '0 0' }, { translate: '0 -14px' }, { translate: '0 0' }],
      { duration: 420, easing: 'cubic-bezier(.3, .7, .4, 1)' },
    )
  }

  return (
    <nav aria-label={label} ref={nav} className={css.dock} onMouseEnter={onEnter} onMouseMove={onMove} onMouseLeave={onLeave}>
      {items.map((item) => {
        const className = [css.item, item.on ? css.on : '', item.sos ? css.sos : ''].join(' ')
        const style = item.tone ? ({ '--tone': item.tone } as CSSProperties) : undefined
        const inside = (
          <>
            {item.icon}
            {item.badge ? <span className={css.badge} aria-hidden="true">{item.badge}</span> : null}
            <span className={css.tip} aria-hidden="true">{item.label}</span>
          </>
        )
        const name = item.badge ? `${item.label}, ${item.badge} new` : item.label
        const click = (e: MouseEvent<HTMLElement>) => {
          bounce(e)
          if (item.onClick) item.onClick()
        }
        return [
          item.gap && <span key={`${item.label}-gap`} className={css.gap} aria-hidden="true" />,
          item.to
            ? <Link key={item.label} viewTransition to={item.to} className={className} style={style} aria-label={name}
                    aria-current={item.on ? 'page' : undefined} onClick={click}>{inside}</Link>
            : <button key={item.label} type="button" className={className} style={style} aria-label={name}
                      aria-pressed={item.on || undefined} onClick={click}>{inside}</button>,
        ]
      })}
    </nav>
  )
}
