import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, HTMLAttributes, PointerEvent, ReactNode } from 'react'
import { ArrowDown, ArrowUp, Heart, Moon } from 'lucide-react'
import { useSmooth } from './motion'
import './glow.css'

/*
 * Vitals Widget from 21st.dev (#47640, by emiralbayrak038): an Apple-style health card with two stats and three
 * animated rings around a white score hub; pointing at a ring shows it in the hub. Ported from Tailwind + Phosphor to
 * plain CSS (glow.css) + lucide; the demo numbers are still the original's.
 */

export interface VitalsStat {
  /** e.g. "7h 24m" */
  value: string
  label: string
  /** Change against the previous period, e.g. "8%" */
  delta?: string
  /** Direction of the change (colours the delta) */
  trend?: 'up' | 'down'
  /** Any icon node; it takes `color` */
  icon?: ReactNode
  color?: string
}

export interface VitalsRing {
  label: string
  /** 0 to 100 */
  value: number
  color: string
}

export interface VitalsWidgetProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: string
  /** Text after the dot in the heading; defaults to today's date ("12 Dec") */
  date?: string
  stats?: VitalsStat[]
  /** Up to three rings, inner to outer */
  rings?: VitalsRing[]
  /** Number in the white centre circle */
  score?: number
  scoreLabel?: string
}

// the drawing lives in an 830 x 360 box that matches the card's shape
const VIEW = { w: 830, h: 360 }
const CENTER = { x: 748, y: 276 }
const HUB = 92
const RING = { first: 130, step: 56, width: 46 }
const START = 90 // every ring starts straight down, below the card's edge
const MAX_END = 288

function polar(r: number, deg: number) {
  const a = (deg * Math.PI) / 180
  return [CENTER.x + r * Math.cos(a), CENTER.y + r * Math.sin(a)] as const
}

function arcPath(r: number, from: number, to: number) {
  const [x0, y0] = polar(r, from)
  const [x1, y1] = polar(r, to)
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

function Ring({ ring, index, seen, dimmed, active, onEnter, onLeave, onToggle }: {
  ring: VitalsRing
  index: number
  seen: boolean
  dimmed: boolean
  active: boolean
  onEnter: () => void
  onLeave: () => void
  onToggle: () => void
}) {
  const r = RING.first + index * RING.step
  const [go, setGo] = useState(false)
  useEffect(() => {
    if (!seen) return
    const id = window.setTimeout(() => setGo(true), 250 + index * 140)
    return () => window.clearTimeout(id)
  }, [seen, index])
  const value = useSmooth(go ? Math.min(Math.max(ring.value, 0), 100) : 0, 3)

  // where this ring crosses the card's bottom edge: the sweep starts just above it
  const visibleFrom = 180 - (Math.asin(Math.min((VIEW.h - CENTER.y) / r, 1)) * 180) / Math.PI
  const end = visibleFrom + 4 + ((MAX_END - visibleFrom - 4) * value) / 100
  const [bx, by] = polar(r, end)

  return (
    <g
      style={{ opacity: dimmed ? 0.38 : 1, transition: 'opacity .35s ease', cursor: 'pointer' }}
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') onEnter() }}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch') onLeave() }}
      onClick={onToggle}
    >
      <path
        d={arcPath(r, START, end)}
        fill="none"
        stroke={ring.color}
        strokeWidth={active ? RING.width + 5 : RING.width}
        strokeLinecap="round"
        pointerEvents="stroke"
        style={{ transition: 'stroke-width .35s cubic-bezier(.2,.8,.2,1)' }}
      />
      <g style={{ opacity: go ? 1 : 0, transition: 'opacity .4s ease .15s' }} pointerEvents="none">
        <circle cx={bx} cy={by} r="17.5" fill={`color-mix(in srgb, ${ring.color} 62%, #fff)`} />
        <text
          x={bx} y={by + 0.5} textAnchor="middle" dominantBaseline="central" fontSize="15.5" fontWeight="700"
          fill={`color-mix(in srgb, ${ring.color} 30%, #000)`} style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {Math.round(value)}
        </text>
      </g>
    </g>
  )
}

const DEFAULT_STATS: VitalsStat[] = [
  { value: '7h 24m', label: 'Sleep time', delta: '8%', trend: 'up', color: '#7388ff', icon: <Moon /> },
  { value: '58 bpm', label: 'Avg. heart rate', color: '#ff453a', icon: <Heart /> },
]

const DEFAULT_RINGS: VitalsRing[] = [
  { label: 'Focus', value: 53, color: '#f0577a' },
  { label: 'Move', value: 84, color: '#5fe24f' },
  { label: 'Rest', value: 31, color: '#4aa9ea' },
]

/** The dark health card: heading, stats on the left, rings and a score hub in the bottom-right corner. */
export function VitalsWidget({
  title = 'Today',
  date,
  stats = DEFAULT_STATS,
  rings = DEFAULT_RINGS,
  score = 72,
  scoreLabel = 'Score',
  className,
  ...props
}: VitalsWidgetProps) {
  const hubId = useId()
  const ref = useRef<HTMLElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const [today] = useState(() => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))
  const [active, setActive] = useState<number | null>(null)
  const shown = rings.slice(0, 3)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setSeen(true) }, { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const focus = active !== null ? shown[active] : null
  const hubNumber = useSmooth(seen ? (focus ? focus.value : score) : 0, focus || active === null ? 9 : 4)

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = card.current
    if (!el || e.pointerType === 'touch') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.style.setProperty('--vw-rx', `${(0.5 - y) * 3.5}deg`)
    el.style.setProperty('--vw-ry', `${(x - 0.5) * 3}deg`)
    el.style.setProperty('--vw-mx', `${x * 100}%`)
    el.style.setProperty('--vw-my', `${y * 100}%`)
    el.style.setProperty('--vw-hl', '1')
  }
  const onLeave = () => {
    const el = card.current
    if (!el) return
    el.style.setProperty('--vw-rx', '0deg')
    el.style.setProperty('--vw-ry', '0deg')
    el.style.setProperty('--vw-hl', '0')
  }

  const enter = (i: number): CSSProperties => ({
    opacity: seen ? 1 : 0,
    transform: seen ? 'none' : 'translateY(2cqw)',
    transition: `opacity .6s ease ${0.1 + i * 0.09}s, transform .8s cubic-bezier(.2,.9,.25,1) ${0.1 + i * 0.09}s`,
  })

  const ordered: Array<{ ring: VitalsRing; i: number }> = []
  for (let i = shown.length - 1; i >= 0; i--) ordered.push({ ring: shown[i], i })

  return (
    <section ref={ref} className={className ? `vw-root ${className}` : 'vw-root'} {...props}>
      <div style={{ margin: '0 auto', width: '100%', maxWidth: 620, containerType: 'inline-size' }}>
        <div
          data-vw-enter
          style={{
            opacity: seen ? 1 : 0,
            transform: seen ? 'none' : 'translateY(3cqw) scale(.96)',
            filter: seen ? 'none' : 'blur(8px)',
            transition: 'opacity .7s ease, transform .9s cubic-bezier(.2,.9,.25,1), filter .7s ease',
          }}
        >
          <div
            ref={card}
            onPointerMove={onMove}
            onPointerLeave={onLeave}
            className="vw-card"
            style={{
              aspectRatio: `${VIEW.w} / ${VIEW.h}`,
              borderRadius: '7.6cqw',
              background: 'radial-gradient(90% 120% at 0% 0%, #1d1d1f 0%, rgba(29,29,31,0) 60%), linear-gradient(180deg, #171718 0%, #0c0c0d 100%)',
            }}
          >
            <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} className="gw-svg gw-fill" aria-hidden>
              <defs>
                <radialGradient id={hubId} cx="42%" cy="36%" r="75%">
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="1" stopColor="#e9e9ee" />
                </radialGradient>
              </defs>
              {[0, 1, 2, 3].map((i) => (
                <circle
                  key={i} cx={CENTER.x} cy={CENTER.y} r={RING.first + i * RING.step} fill="none" stroke="#fff"
                  strokeOpacity={i < shown.length ? 0.032 : 0.016} strokeWidth={RING.width}
                />
              ))}
              {ordered.map(({ ring, i }) => (
                <Ring
                  key={i}
                  ring={ring}
                  index={i}
                  seen={seen}
                  active={active === i}
                  dimmed={active !== null && active !== i}
                  onEnter={() => setActive(i)}
                  onLeave={() => setActive(null)}
                  onToggle={() => setActive((a) => (a === i ? null : i))}
                />
              ))}
              <g
                className="vw-pop"
                style={{
                  transform: seen ? 'scale(1)' : 'scale(.6)',
                  opacity: seen ? 1 : 0,
                  transition: 'transform .9s cubic-bezier(.3,1.4,.5,1) .15s, opacity .5s ease .15s',
                }}
              >
                <circle cx={CENTER.x} cy={CENTER.y} r={HUB} fill={`url(#${hubId})`} style={{ filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.45))' }} />
                <text
                  x={CENTER.x} y={CENTER.y - 16} textAnchor="middle" dominantBaseline="central" fontSize="58" fontWeight="700"
                  fill="#0b0b0c" style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}
                >
                  {Math.round(hubNumber)}
                </text>
                <text
                  x={CENTER.x} y={CENTER.y + 33} textAnchor="middle" dominantBaseline="central" fontSize="27" fontWeight="700"
                  fill={focus ? `color-mix(in srgb, ${focus.color} 55%, #000)` : '#0b0b0c'} style={{ transition: 'fill .3s ease' }}
                >
                  {(focus ? focus.label : scoreLabel).toUpperCase()}
                </text>
              </g>
            </svg>

            <div className="vw-text" style={{ padding: '6.2cqw 0 5.6cqw 5.6cqw', width: '58%' }}>
              <h3 data-vw-enter className="vw-nowrap" style={{ ...enter(0), margin: 0, color: '#fff', fontSize: '5cqw', fontWeight: 700, letterSpacing: '-0.012em', lineHeight: 1.1 }}>
                {title}
                {(date ?? today) && <span> · {date ?? today}</span>}
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3.1cqw' }}>
                {stats.map((stat, i) => (
                  <div key={i} data-vw-enter className="vw-stat" style={{ ...enter(i + 1), gap: '3cqw' }}>
                    <span
                      className="vw-icon"
                      style={{
                        width: '6cqw', height: '6cqw', color: stat.color ?? '#fff',
                        filter: `drop-shadow(0 0 1.6cqw color-mix(in srgb, ${stat.color ?? '#fff'} 55%, transparent))`,
                      }}
                    >
                      {stat.icon}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="vw-nowrap" style={{ display: 'flex', alignItems: 'flex-start', gap: '1.2cqw' }}>
                        <span style={{ fontSize: '4.35cqw', fontWeight: 500, letterSpacing: '-0.005em', lineHeight: 1.1 }}>{stat.value}</span>
                        {stat.delta && (
                          <span
                            style={{
                              display: 'inline-flex', alignItems: 'center', fontSize: '2.85cqw', fontWeight: 500, lineHeight: 1.2,
                              color: stat.trend === 'down' ? '#ff6961' : '#4cd964',
                            }}
                          >
                            {stat.delta}
                            {stat.trend === 'down'
                              ? <ArrowDown aria-hidden style={{ width: '1em', height: '1em' }} />
                              : <ArrowUp aria-hidden style={{ width: '1em', height: '1em' }} />}
                          </span>
                        )}
                      </span>
                      <span className="vw-nowrap" style={{ display: 'block', marginTop: '0.5cqw', fontSize: '3.1cqw', fontWeight: 500, color: 'rgba(235,235,245,.42)' }}>
                        {stat.label}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <span aria-hidden className="vw-sheen" />
            <span aria-hidden className="vw-edge" />
          </div>
        </div>
      </div>
      <p className="vw-sr">
        {title} {date ?? today}. {stats.map((s) => `${s.label}: ${s.value}`).join('. ')}.{' '}
        {shown.map((r) => `${r.label}: ${r.value}`).join('. ')}. {scoreLabel}: {score}.
      </p>
    </section>
  )
}

export default VitalsWidget
