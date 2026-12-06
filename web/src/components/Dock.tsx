import type { ReactNode } from 'react'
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
}

/**
 * A macOS-style dock for laptops and desktops (design boards D1 and D2; idea from 21st.dev "macOS Dock", rebuilt in
 * CSS: no GSAP). It floats at the bottom in frosted glass; the icon under the mouse grows and its neighbours a
 * little, with the name above it, and keyboard focus shows the name too. Only on screens 900 px and wider; phones
 * keep their own navigation. With reduced motion the icons don't grow.
 */
export function Dock({ label, items }: { label: string; items: DockItem[] }) {
  return (
    <nav aria-label={label} className={css.dock}>
      {items.map((item) => {
        const className = [css.item, item.on ? css.on : '', item.sos ? css.sos : ''].join(' ')
        const inside = (
          <>
            {item.icon}
            {item.badge ? <span className={css.badge} aria-hidden="true">{item.badge}</span> : null}
            <span className={css.tip} aria-hidden="true">{item.label}</span>
          </>
        )
        const name = item.badge ? `${item.label}, ${item.badge} new` : item.label
        return [
          item.gap && <span key={`${item.label}-gap`} className={css.gap} aria-hidden="true" />,
          item.to
            ? <Link key={item.label} viewTransition to={item.to} className={className} aria-label={name}
                    aria-current={item.on ? 'page' : undefined}>{inside}</Link>
            : <button key={item.label} type="button" className={className} aria-label={name}
                      aria-pressed={item.on || undefined} onClick={item.onClick}>{inside}</button>,
        ]
      })}
    </nav>
  )
}
