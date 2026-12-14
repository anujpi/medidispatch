import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, HTMLAttributes, PointerEvent, ReactNode } from 'react'
import { Droplet, Footprints, MapPin, Plane, Sunset } from 'lucide-react'
import { clamp, lerp, useReducedMotion, useSmooth } from './motion'
import './glow.css'

/*
 * Glow Widgets from 21st.dev (#47634, by emiralbayrak038): four glowing iOS-style widgets with pointer tilt, a moving
 * sheen and staggered entrances. Ported from Tailwind + Phosphor to plain CSS (glow.css) + lucide. The demo content
 * (golden hour, steps, humidity, a flight) is still the original; the patient-app makeover gives each widget a health
 * job (for example the flight becomes the ambulance on its way).
 */

interface WidgetState {
  /** the board has been on screen at least once */
  seen: boolean
  /** the board is on screen now (animations run only then) */
  active: boolean
}

interface ShellProps extends HTMLAttributes<HTMLDivElement> {
  index: number
  seen: boolean
  wide?: boolean
}

/** Rounded widget surface: staggered entrance, pointer tilt and a soft moving sheen. */
function Shell({ index, seen, wide, className, style, children, onPointerMove, onPointerLeave, ...props }: ShellProps) {
  const ref = useRef<HTMLDivElement>(null)
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e)
    const el = ref.current
    if (!el || e.pointerType === 'touch') return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.style.setProperty('--gw-rx', `${(0.5 - y) * (wide ? 4 : 6)}deg`)
    el.style.setProperty('--gw-ry', `${(x - 0.5) * (wide ? 4 : 6)}deg`)
    el.style.setProperty('--gw-mx', `${x * 100}%`)
    el.style.setProperty('--gw-my', `${y * 100}%`)
    el.style.setProperty('--gw-hl', '1')
  }
  const onLeave = (e: PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e)
    const el = ref.current
    if (!el) return
    el.style.setProperty('--gw-rx', '0deg')
    el.style.setProperty('--gw-ry', '0deg')
    el.style.setProperty('--gw-hl', '0')
  }
  return (
    <div
      data-gw-enter
      className={wide ? 'gw-wide' : 'gw-square'}
      style={{
        opacity: seen ? 1 : 0,
        transform: seen ? 'none' : 'translateY(5cqw) scale(.94)',
        filter: seen ? 'none' : 'blur(8px)',
        transition: `opacity .7s ease ${index * 0.09}s, transform .9s cubic-bezier(.2,.9,.25,1) ${index * 0.09}s, filter .7s ease ${index * 0.09}s`,
      }}
    >
      <div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        className={className ? `gw-shell ${className}` : 'gw-shell'}
        style={{ borderRadius: '10.5cqw', ...style }}
        {...props}
      >
        {children}
        <span aria-hidden className="gw-sheen" />
        <span aria-hidden className="gw-edge" />
      </div>
    </div>
  )
}

const LABEL: CSSProperties = { fontSize: '3.25cqw', fontWeight: 600, letterSpacing: '0.02em', textTransform: 'uppercase' }

/* ------------------------------ 1 · golden hour ------------------------------ */

export interface GoldenHourProps {
  /** "HH:MM" */
  start?: string
  /** "HH:MM" */
  end?: string
  /** How much of the window has passed, 0 to 1 */
  progress?: number
  title?: string
}

function toMinutes(t: string) {
  const [h, m] = t.split(':').map((part) => Number(part))
  return (h || 0) * 60 + (m || 0)
}

const ARC = { p0: [18, 66], p1: [200, -4], p2: [382, 70] } as const

function arcPoint(t: number) {
  const a = [lerp(ARC.p0[0], ARC.p1[0], t), lerp(ARC.p0[1], ARC.p1[1], t)]
  const b = [lerp(ARC.p1[0], ARC.p2[0], t), lerp(ARC.p1[1], ARC.p2[1], t)]
  return { x: lerp(a[0], b[0], t), y: lerp(a[1], b[1], t), cx: b[0], cy: b[1] }
}

/** A wide widget with a sun riding an arc through a time window; the arc can be scrubbed with the pointer. */
export function GoldenHourWidget({
  start = '19:42',
  end = '20:27',
  progress = 0.56,
  title = 'Golden hour',
  seen,
  index = 0,
}: GoldenHourProps & Partial<WidgetState> & { index?: number }) {
  const id = useId()
  const [scrub, setScrub] = useState<number | null>(null)
  const p = useSmooth(scrub ?? (seen ? clamp(progress, 0, 1) : 0), scrub === null ? 3.2 : 16)
  const total = Math.max(toMinutes(end) - toMinutes(start), 1)
  const left = Math.round((1 - p) * total)
  const dot = arcPoint(p)
  const words = title.split(' ')
  const half = Math.ceil(words.length / 2)

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 400
    setScrub(clamp((x - ARC.p0[0]) / (ARC.p2[0] - ARC.p0[0]), 0, 1))
  }

  return (
    <Shell
      index={index}
      seen={!!seen}
      wide
      style={{
        background: `radial-gradient(70% 115% at ${(dot.x / 400) * 100}% 58%, rgba(196,160,0,.62), rgba(96,82,0,.72) 42%, rgba(52,45,2,.96) 78%), #2b2603`,
      }}
    >
      <div className="gw-fill gw-col" style={{ padding: '7.2cqw 7.6cqw 6.6cqw' }}>
        <div className="gw-row-top">
          <div className="gw-num" style={{ fontSize: '6.7cqw', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1 }}>
            {start}–{end}
          </div>
          <div style={{ ...LABEL, textAlign: 'right', fontSize: '5.6cqw', fontWeight: 700, lineHeight: 1.08, letterSpacing: 0, color: '#9a8312' }}>
            {words.slice(0, half).join(' ')}
            <br />
            {words.slice(half).join(' ')}
          </div>
        </div>
        <div className="gw-row-end">
          <div className="gw-num" style={{ ...LABEL, fontSize: '4.5cqw', fontWeight: 700, color: '#ffd60a' }}>
            {p >= 0.995 ? 'Ended' : `Ends in ${left} min${left === 1 ? '' : 's'}`}
          </div>
          <Sunset aria-hidden style={{ width: '7.6cqw', height: '7.6cqw', color: '#9a8312' }} />
        </div>
      </div>

      <div
        style={{ position: 'absolute', left: 0, right: 0, top: '13.4cqw', height: '23cqw', touchAction: 'pan-y', cursor: 'ew-resize' }}
        onPointerMove={onMove}
        onPointerLeave={() => setScrub(null)}
        onPointerUp={(e) => { if (e.pointerType === 'touch') setScrub(null) }}
        onPointerCancel={() => setScrub(null)}
        role="img"
        aria-label={`${title}: ${start} to ${end}, ${left} minutes left`}
      >
        <svg viewBox="0 0 400 92" className="gw-svg">
          <defs>
            <radialGradient id={`${id}-glow`}>
              <stop offset="0" stopColor="#ffe600" stopOpacity=".7" />
              <stop offset=".45" stopColor="#ffd000" stopOpacity=".22" />
              <stop offset="1" stopColor="#ffd000" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${id}-sun`} gradientUnits="userSpaceOnUse" x1={dot.x} y1="0" x2={ARC.p2[0]} y2="0">
              <stop offset="0" stopColor="#fff27a" />
              <stop offset=".35" stopColor="#ffe100" />
              <stop offset="1" stopColor="#ffb400" />
            </linearGradient>
          </defs>
          <circle data-gw-anim cx={dot.x} cy={dot.y} r="120" fill={`url(#${id}-glow)`} style={{ animation: 'gw-breathe 3.6s ease-in-out infinite' }} />
          <path
            d={`M${ARC.p0[0]} ${ARC.p0[1]} Q${ARC.p1[0]} ${ARC.p1[1]} ${ARC.p2[0]} ${ARC.p2[1]}`}
            fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="12" strokeLinecap="round"
          />
          {p < 0.995 && (
            <path
              d={`M${dot.x} ${dot.y} Q${dot.cx} ${dot.cy} ${ARC.p2[0]} ${ARC.p2[1]}`}
              fill="none" stroke={`url(#${id}-sun)`} strokeWidth="12" strokeLinecap="round"
              style={{ filter: 'drop-shadow(0 0 10px rgba(255,214,10,.55))' }}
            />
          )}
          <circle cx={dot.x} cy={dot.y} r="8.5" fill="#fff" style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,.35))' }} />
        </svg>
      </div>
    </Shell>
  )
}

/* ---------------------------------- 2 · steps ---------------------------------- */

export interface StepsProps {
  /** Steps per hour; the total is their sum unless `total` is given */
  data?: number[]
  total?: number
  /** Hour of the first data point (0 to 23) */
  startHour?: number
  label?: string
}

function smoothPath(points: Array<[number, number]>) {
  let d = `M${points[0][0]} ${points[0][1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(2)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(2)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(2)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`
  }
  return d
}

const DEFAULT_STEPS = [300, 520, 900, 1010, 820, 480, 420, 980, 1720, 1900, 1760, 1254]

/** A square widget: a counted-up total over a glowing line that draws itself; the pointer reads any hour. */
export function StepsWidget({
  data = DEFAULT_STEPS,
  total,
  startHour = 8,
  label = 'Steps',
  seen,
  index = 1,
}: StepsProps & Partial<WidgetState> & { index?: number }) {
  const id = useId()
  let sum = 0
  for (const v of data) sum += v
  const counted = useSmooth(seen ? (total ?? sum) : 0, 2.6)
  const lineRef = useRef<SVGPathElement>(null)
  const samples = useRef<Array<[number, number]>>([])
  const [track, setTrack] = useState<{ x: number; y: number; i: number } | null>(null)

  const d = useMemo(() => {
    const max = Math.max(...data, 1)
    const points: Array<[number, number]> = []
    for (let i = 0; i < data.length; i++) points.push([(i / (data.length - 1)) * 200, 90 - (data[i] / max) * 60])
    return smoothPath(points)
  }, [data])

  useEffect(() => {
    const path = lineRef.current
    if (!path || typeof path.getTotalLength !== 'function') return
    const len = path.getTotalLength()
    const list: Array<[number, number]> = []
    for (let i = 0; i <= 160; i++) {
      const pt = path.getPointAtLength((i / 160) * len)
      list.push([pt.x, pt.y])
    }
    samples.current = list
  }, [d])

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = clamp(((e.clientX - r.left) / r.width) * 200, 0, 200)
    let best = samples.current[0]
    if (!best) return
    for (const s of samples.current) if (Math.abs(s[0] - x) < Math.abs(best[0] - x)) best = s
    setTrack({ x: best[0], y: best[1], i: Math.round((x / 200) * (data.length - 1)) })
  }

  return (
    <Shell index={index} seen={!!seen} style={{ background: 'linear-gradient(180deg, #1f2a0a 0%, #151c07 46%, #0b0c09 100%)' }}>
      <div className="gw-row-top" style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '7cqw 7.4cqw 0' }}>
        <div>
          <div className="gw-num" style={{ fontSize: '6.5cqw', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1 }}>
            {Math.round(counted).toLocaleString('en-IN')}
          </div>
          <div style={{ ...LABEL, marginTop: '2cqw', color: 'rgba(255,255,255,.5)' }}>{label}</div>
        </div>
        <Footprints aria-hidden style={{ width: '7.4cqw', height: '7.4cqw', color: '#b9f53b' }} />
      </div>

      <div
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '62%', touchAction: 'pan-y', cursor: 'crosshair' }}
        onPointerMove={onMove}
        onPointerLeave={() => setTrack(null)}
        onPointerUp={(e) => { if (e.pointerType === 'touch') setTrack(null) }}
        onPointerCancel={() => setTrack(null)}
      >
        <svg viewBox="0 0 200 124" className="gw-svg" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={`${id}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#b9f53b" stopOpacity=".34" />
              <stop offset=".75" stopColor="#b9f53b" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
              <stop offset=".45" stopColor="#0b0c09" stopOpacity="0" />
              <stop offset="1" stopColor="#0b0c09" stopOpacity=".95" />
            </linearGradient>
          </defs>
          <path d="M0 62C22 38 44 34 66 52S108 78 132 50s52-14 68 6V124H0Z" fill="#000" fillOpacity=".34" />
          <path d={`${d} L200 124 L0 124 Z`} fill={`url(#${id}-area)`} style={{ opacity: seen ? 1 : 0, transition: 'opacity 1.2s ease .9s' }} />
          <rect x="0" y="0" width="200" height="124" fill={`url(#${id}-fade)`} />
          <path
            ref={lineRef}
            d={d}
            fill="none" stroke="#b9f53b" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            style={{
              strokeDashoffset: seen ? 0 : 1,
              transition: 'stroke-dashoffset 1.9s cubic-bezier(.3,.7,.2,1) .35s',
              filter: 'drop-shadow(0 0 7px rgba(185,245,59,.55))',
            }}
          />
          {track && <line x1={track.x} y1="0" x2={track.x} y2="124" stroke="#fff" strokeOpacity=".18" vectorEffect="non-scaling-stroke" />}
        </svg>
        {track && (
          <>
            <span
              style={{
                position: 'absolute', pointerEvents: 'none', borderRadius: '50%', background: '#fff',
                left: `${(track.x / 200) * 100}%`, top: `${(track.y / 124) * 100}%`, width: '3.4cqw', height: '3.4cqw',
                transform: 'translate(-50%, -50%)',
                boxShadow: '0 0 0 0.9cqw rgba(185,245,59,.35), 0 0 12px rgba(185,245,59,.7)',
              }}
            />
            <span
              className="gw-num"
              style={{
                position: 'absolute', pointerEvents: 'none', whiteSpace: 'nowrap', borderRadius: 999,
                left: `${clamp((track.x / 200) * 100, 24, 76)}%`, top: '-6%', transform: 'translateX(-50%)',
                padding: '1cqw 2.4cqw', fontSize: '2.9cqw', fontWeight: 600,
                background: 'rgba(255,255,255,.12)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              {data[track.i].toLocaleString('en-IN')} at {String((startHour + track.i) % 24).padStart(2, '0')}:00
            </span>
          </>
        )}
      </div>
    </Shell>
  )
}

/* -------------------------------- 3 · humidity -------------------------------- */

export interface HumidityProps {
  /** Readings across the day; the marker slides between them */
  values?: number[]
  /** Resting position of the marker, 0 to 1 */
  position?: number
  label?: string
}

function surface(x: number, t: number, layer: number) {
  return (layer === 0 ? 99 : 90)
    + (layer === 0 ? 8.5 : 10.5) * Math.sin(x * 0.021 + t * 0.85 + layer * 1.7)
    + 3.2 * Math.sin(x * 0.052 - t * 1.35 + layer)
}

function wavePath(t: number, layer: number) {
  let d = `M0 ${surface(0, t, layer).toFixed(2)}`
  for (let x = 4; x <= 200; x += 4) d += ` L${x} ${surface(x, t, layer).toFixed(2)}`
  return `${d} L200 200 L0 200 Z`
}

const DEFAULT_HUMIDITY = [58, 63, 69, 75, 80, 84, 79]

/** A square widget: a live water surface with a marker that slides along the day's readings under the pointer. */
export function HumidityWidget({
  values = DEFAULT_HUMIDITY,
  position = 0.66,
  label = 'Humidity',
  seen,
  active,
  index = 2,
}: HumidityProps & Partial<WidgetState> & { index?: number }) {
  const id = useId()
  const reduced = useReducedMotion()
  const front = useRef<SVGPathElement>(null)
  const back = useRef<SVGPathElement>(null)
  const line = useRef<SVGLineElement>(null)
  const knob = useRef<SVGGElement>(null)
  const target = useRef(position)
  const x = useRef(position)
  const valueAt = useCallback(
    (pos: number) => {
      const f = clamp(pos, 0, 1) * (values.length - 1)
      const i = Math.min(Math.floor(f), values.length - 2)
      return lerp(values[i], values[i + 1], f - i)
    },
    [values],
  )
  const [pct, setPct] = useState(() => Math.round(valueAt(position)))
  const shown = useRef(pct)

  useEffect(() => {
    target.current = position
  }, [position])

  useEffect(() => {
    if (!active) return
    let raf = 0
    const draw = (now: number) => {
      const t = reduced ? 0 : now / 1000
      x.current += (target.current - x.current) * 0.14
      const X = x.current * 200
      front.current?.setAttribute('d', wavePath(t, 0))
      back.current?.setAttribute('d', wavePath(t, 1))
      line.current?.setAttribute('x1', String(X))
      line.current?.setAttribute('x2', String(X))
      knob.current?.setAttribute('transform', `translate(${X} ${surface(X, t, 0)})`)
      const next = Math.round(valueAt(x.current))
      if (next !== shown.current) {
        shown.current = next
        setPct(next)
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [active, reduced, valueAt])

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    target.current = clamp((e.clientX - r.left) / r.width, 0.1, 0.9)
  }
  const rest = () => {
    target.current = position
  }

  const dew = Math.round(pct * 0.3 - 10)
  const feel = pct < 62 ? 'Comfortable' : pct < 76 ? 'A little humid' : 'Feels muggy'

  return (
    <Shell
      index={index}
      seen={!!seen}
      style={{ background: 'linear-gradient(180deg, #06204f 0%, #082f7c 42%, #0a4fc4 100%)', touchAction: 'pan-y', cursor: 'ew-resize' }}
      onPointerMove={onMove}
      onPointerLeave={rest}
      onPointerUp={(e) => { if (e.pointerType === 'touch') rest() }}
      onPointerCancel={rest}
    >
      <svg viewBox="0 0 200 200" className="gw-svg gw-fill" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id={`${id}-front`} x1="0" y1="0" x2="0" y2="1">
            <stop offset=".4" stopColor="#1d6fe6" />
            <stop offset="1" stopColor="#1787ff" />
          </linearGradient>
        </defs>
        <path ref={back} d={wavePath(0, 1)} fill="#2a7df0" fillOpacity=".42" />
        <path ref={front} d={wavePath(0, 0)} fill={`url(#${id}-front)`} />
        <line
          ref={line}
          x1={position * 200} x2={position * 200} y1="0" y2="200"
          stroke="#7cc4ff" strokeOpacity=".85" strokeWidth="1.5" vectorEffect="non-scaling-stroke"
        />
        <g ref={knob} transform={`translate(${position * 200} ${surface(position * 200, 0, 0)})`}>
          <circle r="9.5" fill="#2f8fff" style={{ filter: 'drop-shadow(0 2px 5px rgba(0,20,80,.45))' }} />
          <circle r="5.6" fill="#fff" />
        </g>
      </svg>

      <div className="gw-fill gw-col" style={{ pointerEvents: 'none', padding: '6.6cqw 7.4cqw 6.8cqw' }}>
        <div className="gw-row-top">
          <div>
            <div style={{ ...LABEL, color: 'rgba(190,220,255,.72)' }}>{label}</div>
            <div className="gw-num" style={{ marginTop: '1.4cqw', fontSize: '6.5cqw', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.05 }}>
              {pct}%
            </div>
          </div>
          <Droplet aria-hidden style={{ width: '7.4cqw', height: '7.4cqw', color: '#2f9bff', fill: '#2f9bff' }} />
        </div>
        <div style={{ fontSize: '3.55cqw', fontWeight: 500, lineHeight: 1.25 }}>
          Dew point {dew}°
          <br />
          <span style={{ color: 'rgba(255,255,255,.72)' }}>{feel}</span>
        </div>
      </div>
    </Shell>
  )
}

/* --------------------------------- 4 · flight --------------------------------- */

export interface FlightProps {
  from?: { code: string; city: string }
  to?: { code: string; city: string }
  departure?: string
  arrival?: string
  duration?: string
  day?: string
  gate?: string
}

function Dots({ color }: { color: string }) {
  return (
    <svg className="gw-fill" style={{ width: '100%', height: '100%' }} preserveAspectRatio="none" aria-hidden>
      <line x1="0" y1="50%" x2="100%" y2="50%" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 8" />
    </svg>
  )
}

/** A wide widget: a trip from one place to another with a plane gliding along a dotted line. */
export function FlightWidget({
  from = { code: 'IST', city: 'Istanbul' },
  to = { code: 'SFO', city: 'San Francisco' },
  departure = '7:25 AM',
  arrival = '10:05 AM',
  duration = '13H 40M',
  day = 'Tomorrow',
  gate = 'B12',
  seen,
  index = 3,
}: FlightProps & Partial<WidgetState> & { index?: number }) {
  const muted = 'rgba(232,222,248,.52)'
  const loop = '7.5s cubic-bezier(.5,0,.25,1) infinite'
  const [time, meridiem] = departure.split(' ')
  return (
    <Shell
      index={index}
      seen={!!seen}
      wide
      style={{ background: 'linear-gradient(180deg, #1c1a21 0%, #2c2636 38%, #4c3f61 78%, #5d4c76 100%)' }}
    >
      <div className="gw-fill gw-col" style={{ padding: '7cqw 7.4cqw 7cqw' }}>
        <div className="gw-row" style={{ ...LABEL, fontSize: '3.6cqw', color: muted }}>
          <span>Departure: {departure}</span>
          <span>Arrival: {arrival}</span>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '3.4cqw' }}>
            <div style={{ fontSize: '7.6cqw', fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1 }}>{from.code}</div>
            <div style={{ position: 'relative', flex: 1, height: '7cqw' }}>
              <Dots color="rgba(232,222,248,.3)" />
              <div data-gw-anim className="gw-fill" style={{ clipPath: 'inset(0 95% 0 0)', animation: `gw-trail ${loop}` }}>
                <Dots color="#e3d4ff" />
              </div>
              <span className="gw-dot" style={{ left: 0, transform: 'translate(-50%, -50%)', background: '#e3d4ff' }} />
              <span className="gw-dot" style={{ right: 0, transform: 'translate(50%, -50%)', background: 'rgba(232,222,248,.55)' }} />
              <div data-gw-anim style={{ position: 'absolute', top: '50%', left: '5%', animation: `gw-fly ${loop}`, marginTop: '-3.7cqw', marginLeft: '-3.7cqw' }}>
                <span data-gw-anim style={{ display: 'block', animation: 'gw-bob 2.4s ease-in-out infinite' }}>
                  <Plane
                    aria-hidden
                    style={{
                      display: 'block', width: '7.4cqw', height: '7.4cqw', color: '#e3d4ff', fill: '#e3d4ff',
                      transform: 'rotate(45deg)', filter: 'drop-shadow(0 0 8px rgba(227,212,255,.45))',
                    }}
                  />
                </span>
              </div>
            </div>
            <div style={{ fontSize: '7.6cqw', fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1 }}>{to.code}</div>
          </div>
          <div className="gw-row" style={{ ...LABEL, position: 'relative', fontSize: '3.6cqw', marginTop: '1.6cqw', color: muted }}>
            <span>{from.city}</span>
            <span style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>{duration}</span>
            <span>{to.city}</span>
          </div>
        </div>

        <div className="gw-row" style={{ ...LABEL, alignItems: 'baseline', fontSize: '3.6cqw' }}>
          <span style={{ color: muted }}>{day}</span>
          <span className="gw-num" style={{ display: 'flex', gap: '2.6cqw' }}>
            <span>{time} <span style={{ color: muted }}>{meridiem}</span></span>
            <span>{from.code}</span>
            <span>{gate}</span>
          </span>
        </div>
      </div>
    </Shell>
  )
}

/* ---------------------------------- board ---------------------------------- */

export interface GlowWidgetsProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  goldenHour?: GoldenHourProps
  steps?: StepsProps
  humidity?: HumidityProps
  flight?: FlightProps
  /** Wrap the widgets in a card with a small header */
  framed?: boolean
  title?: ReactNode
  /** Line under the heading; defaults to today's date */
  subtitle?: ReactNode
  /** Text of the pill on the right of the header (hidden when empty) */
  location?: string
}

/** The four widgets in a 2-column grid, optionally framed in a card with a heading and a place pill. */
export function GlowWidgets({
  goldenHour,
  steps,
  humidity,
  flight,
  framed = true,
  title = 'Today',
  subtitle,
  location = 'Bengaluru',
  className,
  ...props
}: GlowWidgetsProps) {
  const ref = useRef<HTMLElement>(null)
  const [state, setState] = useState<WidgetState>({ seen: false, active: false })
  const [today] = useState(() => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }))

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setState({ seen: true, active: true })
      return
    }
    const io = new IntersectionObserver(
      ([entry]) => setState((s) => ({ seen: s.seen || entry.isIntersecting, active: entry.isIntersecting })),
      { threshold: 0.1 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const grid = (
    <div style={{ width: '100%', containerType: 'inline-size' }}>
      <div className="gw-grid">
        <GoldenHourWidget {...goldenHour} {...state} index={0} />
        <StepsWidget {...steps} {...state} index={1} />
        <HumidityWidget {...humidity} {...state} index={2} />
        <FlightWidget {...flight} {...state} index={3} />
      </div>
    </div>
  )

  return (
    <section ref={ref} data-active={state.active} className={className ? `gw-root ${className}` : 'gw-root'} {...props}>
      {framed ? (
        <div
          data-gw-enter
          className="gw-card"
          style={{
            opacity: state.seen ? 1 : 0,
            transform: state.seen ? 'none' : 'translateY(14px)',
            transition: 'opacity .7s ease, transform .9s cubic-bezier(.2,.9,.25,1)',
          }}
        >
          <header className="gw-head">
            <div style={{ minWidth: 0 }}>
              <h3>{title}</h3>
              <p>{subtitle ?? today}</p>
            </div>
            {location && (
              <span className="gw-pill">
                <MapPin aria-hidden size={15} style={{ color: 'var(--muted)' }} />
                {location}
              </span>
            )}
          </header>
          {grid}
        </div>
      ) : (
        <div style={{ margin: '0 auto', width: '100%', maxWidth: 452 }}>{grid}</div>
      )}
    </section>
  )
}

export default GlowWidgets
