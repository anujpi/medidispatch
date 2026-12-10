import { useState } from 'react'
import { Loader, Plus } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { getJson } from '../api/client'
import type { ReadingInfo, ReadingKind, SleepInfo } from '../api/readings'
import type { VitalsReading } from '../api/types'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { Tiles } from '../pages/PatientPage'
import { MemberShell } from './MemberShell'
import member from './member.module.css'
import { KIND_NAMES, MOODS, TIMING_NAMES, UNITS, verdict, type Level } from './readingVerdict'
import css from './reading.module.css'
import { clockTime } from '../labels'

type Show = 'ALL' | ReadingKind | 'SLEEP'

const SHOWS: { id: Show; label: string }[] = [
  { id: 'ALL', label: 'All' },
  ...Object.entries(KIND_NAMES).map(([id, label]) => ({ id: id as ReadingKind, label })),
  { id: 'SLEEP', label: 'Sleep' },
]
const DAY_MS = 86_400_000
// ponytail: 6 hours of band readings (one every ~20 s, so a day would be ~4,000 per poll); a week
// needs a summary per hour from the service
const BAND_HOURS = 6

/** The chart for each kind: which readings, the normal band (green), and its title. Sugar charts fasting only. */
const CHARTS: Record<ReadingKind, { title: string; low: number; high: number; only?: (r: ReadingInfo) => boolean }> = {
  BLOOD_SUGAR: { title: 'Blood sugar, fasting', low: 70, high: 99,
    only: (r) => r.timing === 'FASTING' || r.timing === 'BEFORE_MEAL' },
  BLOOD_PRESSURE: { title: 'Blood pressure, upper number', low: 90, high: 129 },
  PULSE: { title: 'Pulse', low: 50, high: 100 },
  OXYGEN: { title: 'Oxygen', low: 96, high: 100 },
  TEMPERATURE: { title: 'Temperature', low: 35, high: 37.9 },
}

interface Row { key: string; at: number; day: string; value: string; unit: string; what: string; time: string;
  level: Level; photo: boolean | null }

const judge = (r: ReadingInfo) => verdict(r.kind, r.value, r.second ?? undefined, r.timing ?? undefined)
const dayKey = (d: Date) => d.toLocaleDateString('en-CA')

function dayName(key: string): string {
  const now = new Date()
  if (key === dayKey(now)) return 'Today'
  if (key === dayKey(new Date(now.getTime() - DAY_MS))) return 'Yesterday'
  return new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
}

/**
 * Vitals (design screen 7b): what the member typed in and how they slept, newest first and grouped by day. Chips
 * pick one kind; a chart shows that kind over the last 7 days (blood sugar when showing all) with the normal range
 * as a green band and each dot coloured by what it means. Each row says whether it was checked by a photo or typed.
 * The last 30 days of readings and 14 nights of sleep; refreshes every minute.
 */
// ponytail: the "Photo" badge doesn't open the photo yet (it needs the token, so an <img src> can't fetch it).
export function VitalsPage() {
  const { patientId = '' } = useParams()
  const id = encodeURIComponent(patientId)
  const [show, setShow] = useState<Show>('ALL')
  const { data, error } = usePolling(patientId, () => Promise.all([
    getJson<ReadingInfo[]>(`/api/patients/${id}/readings?days=30`),
    getJson<SleepInfo[]>(`/api/patients/${id}/sleep?days=14`),
  ]), 60_000)
  // the band's own readings, apart: a band that sends nothing must not hide what the member typed
  const band = usePolling(`${patientId}/band`, () => getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=${BAND_HOURS}`), 60_000)
  const bandLatest = band.data?.at(-1)

  const [readings, sleep] = data ?? [[], []]
  const rows: Row[] = [
    ...readings.filter((r) => show === 'ALL' || show === r.kind).map((r) => {
      const at = new Date(r.takenAt)
      const said = judge(r)
      const timing = r.timing ? `, ${TIMING_NAMES[r.timing].toLowerCase()}` : ''
      return { key: r.id, at: at.getTime(), day: dayKey(at),
        value: r.second != null ? `${r.value}/${r.second}` : String(r.value), unit: UNITS[r.kind],
        what: `${KIND_NAMES[r.kind]}${timing}: ${said.words.split('.')[0]}`,
        time: clockTime(at), level: said.level, photo: r.hasPhoto }
    }),
    ...sleep.filter(() => show === 'ALL' || show === 'SLEEP').map((s): Row => ({
      key: `sleep-${s.day}`, at: new Date(`${s.day}T06:00:00`).getTime(), day: s.day,
      value: MOODS[s.quality - 1], unit: `${s.hours} h`, what: 'Sleep', time: '',
      level: s.quality <= 2 ? 'watch' : 'normal', photo: null })),
  ].sort((a, b) => b.at - a.at)
  const days = [...new Set(rows.map((r) => r.day))]
  const chartKind: ReadingKind | null = show === 'ALL' ? 'BLOOD_SUGAR' : show === 'SLEEP' ? null : show

  return (
    <MemberShell patientId={patientId}>
      <div className={css.listHead}>
        <h1 className={member.title}>Vitals</h1>
        <Link viewTransition to={`/patient/${id}/vitals/add${show === 'SLEEP' ? '?k=sleep' : ''}`} className={css.add}>
          <Plus size={16} aria-hidden="true" />Add
        </Link>
      </div>

      <div className={css.chips} role="group" aria-label="Show">
        {SHOWS.map((s) => (
          <button key={s.id} type="button" className={css.chip} data-kind={s.id} aria-pressed={s.id === show}
                  onClick={() => setShow(s.id)}>{s.label}</button>
        ))}
      </div>

      {error && <ErrorPanel error={error} home={`/patient/${encodeURIComponent(patientId)}`} />}
      {!data && !error && <p className={css.note}><Loader size={14} aria-hidden="true" /> Loading</p>}

      {show === 'ALL' && bandLatest && (
        <section className={css.band} aria-labelledby="band-title">
          <div className={css.proofHead}>
            <h2 id="band-title">From your band</h2>
            <span className={css.note}>{clockTime(bandLatest.timeStamp)}, lines show the last 6 hours</span>
          </div>
          <Tiles latest={bandLatest} history={band.data ?? []} />
        </section>
      )}

      {chartKind && <Chart kind={chartKind} readings={readings} />}
      {(show === 'ALL' || show === 'SLEEP') && <div className={member.desk}><SleepWeek sleep={sleep} /></div>}

      {data && rows.length === 0 && (
        <div className={css.card}>
          <b>Nothing you added yet</b>
          <span className={css.note}>Readings from your own meter, and how you slept, show here once you add them.</span>
        </div>
      )}

      {days.map((d) => (
        <section key={d} className={css.day} aria-label={dayName(d)}>
          <h2>{dayName(d)}</h2>
          <ul className={css.rows}>
            {rows.filter((r) => r.day === d).map((r) => (
              <li key={r.key} className={css.listRow}>
                <span className={css.dot} data-level={r.level} aria-hidden="true" />
                <span className={css.reading}>
                  <span><b>{r.value}</b> {r.unit}</span>
                  <span>{r.what}</span>
                </span>
                <span className={css.when}>
                  {r.time && <span>{r.time}</span>}
                  {r.photo != null && <span className={r.photo ? css.badgeOk : css.badge}>{r.photo ? 'Photo' : 'Typed'}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {rows.length > 0 && (
        <p className={css.note}>Your doctor and the crew see these if you ask for help. A general guide, not medical advice.</p>
      )}
    </MemberShell>
  )
}

const W = 320
const H = 70

/** One kind over the 7 days up to its newest reading, the normal range as a green band. Also on the laptop Home. */
export function Chart({ kind, readings }: { kind: ReadingKind; readings: ReadingInfo[] }) {
  const chart = CHARTS[kind]
  // the 7 days up to the newest reading
  const newest = Math.max(...readings.map((r) => new Date(r.takenAt).getTime()))
  const since = newest - 7 * DAY_MS
  const points = readings
    .filter((r) => r.kind === kind && (chart.only?.(r) ?? true) && new Date(r.takenAt).getTime() >= since)
    .sort((a, b) => a.takenAt.localeCompare(b.takenAt))
  if (points.length === 0) return null
  const latest = points[points.length - 1]
  const said = judge(latest)
  const values = points.map((p) => p.value)
  const lo = Math.min(chart.low, ...values)
  const hi = Math.max(chart.high, ...values)
  const pad = (hi - lo) * 0.15 || 1
  const y = (v: number) => H - 4 - ((v - lo + pad) / (hi - lo + 2 * pad)) * (H - 8)
  const x = (r: ReadingInfo) => 8 + ((new Date(r.takenAt).getTime() - since) / (7 * DAY_MS)) * (W - 16)

  return (
    <section className={css.card} data-kind={kind} aria-labelledby="trend">
      <div className={css.proofHead}>
        <h2 id="trend">{chart.title}</h2>
        <span className={css.note}>Last 7 days</span>
      </div>
      <div className={css.big}>
        <b>{latest.second != null ? `${latest.value}/${latest.second}` : latest.value}</b>
        <span>{UNITS[kind]}</span>
        <span className={css.word} data-level={said.level}>{said.words.split('.')[0]}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img"
           aria-label={`${chart.title} this week: ${values.join(', ')}`}>
        <rect className={css.band} x="0" y={y(chart.high)} width={W} height={y(chart.low) - y(chart.high)} rx="4" />
        <polyline className={css.line} points={points.map((p) => `${x(p)},${y(p.value)}`).join(' ')} />
        {points.map((p) => <circle key={p.id} className={css.point} data-level={judge(p).level} cx={x(p)} cy={y(p.value)} r="4.5" />)}
      </svg>
      <span className={css.note}>Green band: the normal range</span>
    </section>
  )
}

const MAX_HOURS = 10

/** One bar per night for the last 7, short nights (under 6 hours) in a warmer colour. */
export function SleepWeek({ sleep }: { sleep: SleepInfo[] }) {
  if (sleep.length === 0) return null
  const nights = [...sleep].sort((a, b) => a.day.localeCompare(b.day)).slice(-7)
  const last = nights[nights.length - 1]
  const average = nights.reduce((sum, n) => sum + n.hours, 0) / nights.length
  return (
    <section className={member.deskCard} aria-labelledby="sleep-title">
      <div className={member.deskHead}>
        <h2 id="sleep-title">Sleep</h2>
        <span className={member.deskNote}>last night {last.hours} h, felt {MOODS[last.quality - 1].toLowerCase()}</span>
      </div>
      <ol className={member.bars} aria-label={`Sleep, last ${nights.length} nights`}>
        {nights.map((n) => (
          <li key={n.day} title={`${n.day}: ${n.hours} h`}>
            <span className={n.hours < 6 ? member.nightShort : member.night}
                  style={{ height: `${Math.min(100, (n.hours / MAX_HOURS) * 100)}%` }} />
            <span className={member.deskLabel}>
              {new Date(`${n.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}
            </span>
          </li>
        ))}
      </ol>
      <span className={member.deskNote}>About {average.toFixed(1)} hours a night.</span>
    </section>
  )
}
