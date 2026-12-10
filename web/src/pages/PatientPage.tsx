import { Ambulance, ChevronRight, HeartPulse, Moon, Plus, ShieldAlert, Stethoscope } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { getJson } from '../api/client'
import { helpOrNone } from '../api/me'
import { people, type Person, type PersonRecord } from '../api/people'
import type { ReadingInfo, SleepInfo } from '../api/readings'
import { attention } from '../member/attention'
import type { HelpInfo, PatientInfo, VitalsReading } from '../api/types'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { helperWords } from '../member/helperWords'
import { HoldButton } from '../member/HoldButton'
import { ContactCard, CrewCard, TodayFeed } from '../member/HomeDesk'
import { PeopleMap } from '../member/PeopleMap'
import { initials } from '../member/initials'
import { MemberShell } from '../member/MemberShell'
import member from '../member/member.module.css'
import { outOfRange, signPoints, trendPoints, VITAL_SIGNS, type VitalSign } from '../vitals'
import styles from './pages.module.css'
import css from './screens.module.css'
import { clockTime } from '../labels'

/**
 * The member's Home (design screen 6): the date and a greeting, how they are (or, with an open case, what help is
 * doing), their latest readings as tiles, and the help button. With no band reading in the last hour, a sleep
 * check-in and "add a reading" take the band's place. Everything comes from the patient's own calls (SEC2b), never
 * the whole city's live feed.
 */
// ponytail: no goals card yet (the design's "Today"): goals need their own data; added with the readings step.
export function PatientPage() {
  const { patientId = '' } = useParams()
  const navigate = useNavigate()
  const id = encodeURIComponent(patientId)
  const { data, error, loading } = usePolling(
    patientId,
    () => Promise.all([
      getJson<PatientInfo>(`/api/patients/${id}`),
      helpOrNone(patientId),
      getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=1`),
    ]),
    5_000,
  )
  // six hours of the band, once a minute, only to name a rough patch that is over (Home's tiles use the last hour)
  const { data: six } = usePolling(`${patientId}:six`, () => getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=6`), 60_000)
  const { data: circle } = usePolling(`${patientId}:circle`, people, 10_000)
  // the laptop's extra cards (board D1); a failure here only leaves them empty
  const { data: week } = usePolling(`${patientId}:week`, () => Promise.all([
    getJson<ReadingInfo[]>(`/api/patients/${id}/readings?days=7`),
    getJson<SleepInfo[]>(`/api/patients/${id}/sleep?days=7`),
    getJson<PersonRecord>(`/api/patients/${id}/record`),
  ]), 60_000)
  const [readings, sleep, record] = week ?? [[], [], null]
  const [patient, help, vitals] = data ?? [null, null, []]
  const latest = vitals.length > 0 ? vitals[vitals.length - 1] : null

  return (
    <MemberShell patientId={patientId}>
      {error && <ErrorPanel error={error} home="/" />}
      {loading && !data && !error && <p className={styles.muted}>Loading</p>}
      {patient && (
        <>
          <div className={member.top}>
            <div>
              <span className={member.date}>{today()}</span>
              <h1 className={member.title}>{greeting()}, {(patient.name ?? patient.id).split(' ')[0]}</h1>
            </div>
            <span className={`${member.avatar} ${member.avatarMe}`} aria-hidden="true">{initials(patient.name)}</span>
          </div>
          <div className={member.home}>
            <div className={member.homeMain}>
              <CircleAlerts patientId={patientId} circle={circle ?? []} />
              {help ? <HelpStatus help={help} patientId={patientId} /> : <HowYouAre latest={latest} earlier={six ?? []} patientId={patientId} />}
              {/* while a case is only watched, no unit coming, the member can still ask for one */}
              {(!help || help.unitId === null) && (
                <div className={member.holdSlot}>
                  <HoldButton onHeld={() => navigate(`/patient/${id}/sos`, { viewTransition: true })} />
                </div>
              )}
              {latest ? <Tiles latest={latest} history={vitals} /> : <NoBand patientId={patientId} />}
            </div>
            {/* on a laptop, a second column: your people first, then who we call and what the crew sees, then today */}
            <div className={member.homeSide}>
              <CirclePeek patientId={patientId} circle={circle ?? []} />
              <div className={member.desk}>
                <ContactCard contact={patient.emergencyContact} />
                <CrewCard record={record} />
                <TodayFeed readings={readings} sleep={sleep} circle={circle ?? []} latest={latest} help={help} />
              </div>
            </div>
          </div>
        </>
      )}
    </MemberShell>
  )
}

/** "Friday, 5 December" */
function today(): string {
  return new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
}

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

const RING = 2 * Math.PI * 34

/** How Home names a sign in a sentence ("Your oxygen is outside normal"). */
const SIGN_WORD: Record<string, string> = { hr: 'heart rate', rr: 'breathing', spo2: 'oxygen', bp: 'blood pressure', temp: 'temperature' }

/** "oxygen", "oxygen and breathing", "heart rate, oxygen and breathing" */
function listWords(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** The dark card: a ring filled by the share of readings in their normal range, and what that means in words. */
/** The worst out-of-range moment in these readings (most NEWS2 points, the newest of equals), or null. */
function roughest(readings: VitalsReading[]): { reading: VitalsReading; sign: VitalSign } | null {
  let worst: { reading: VitalsReading; sign: VitalSign; points: number } | null = null
  for (const reading of readings) {
    for (const sign of VITAL_SIGNS) {
      if (sign.number(reading) == null || !outOfRange(sign, reading)) continue
      const points = signPoints(sign, reading)
      if (!worst || points >= worst.points) worst = { reading, sign, points }
    }
  }
  return worst
}

function HowYouAre({ latest, earlier, patientId }: { latest: VitalsReading | null; earlier: VitalsReading[]; patientId: string }) {
  const measured = latest ? VITAL_SIGNS.filter((s) => s.number(latest) != null) : []
  const normal = latest ? measured.filter((s) => !outOfRange(s, latest)).length : 0
  const share = measured.length > 0 ? normal / measured.length : 0
  const allWell = latest !== null && normal === measured.length
  const title = !latest ? 'Welcome to MediDispatch' : allWell ? "You're doing well" : 'Some readings are off'
  // the signs by name, not "1 of 5": Home shows four tiles, and breathing (not a tile) can be the one that is off
  const off = latest ? measured.filter((s) => outOfRange(s, latest)).map((s) => SIGN_WORD[s.key] ?? s.label.toLowerCase()) : []
  // fine now, but not all afternoon: say so, rather than "all normal" after an oxygen of 84
  const past = allWell ? roughest(earlier) : null
  const note = !latest
    ? 'No band readings yet. You can type readings in, and help is one press away.'
    : allWell
      ? past
        ? `Earlier, at ${clockTime(past.reading.timeStamp)}, your ${SIGN_WORD[past.sign.key] ?? past.sign.label.toLowerCase()} was ${past.sign.text(past.reading)} ${past.sign.unit}. It's back to normal now.`
        : `All your readings are normal. Your band last checked in at ${clockTime(latest.timeStamp)}.`
      : `Your ${listWords(off)} ${off.length === 1 ? 'is' : 'are'} outside normal. We are watching; help is sent automatically if needed.`
  return (
    <section className={member.how} data-state={!latest ? 'none' : allWell && !past ? 'well' : 'off'} aria-labelledby="how-title">
      <svg width="84" height="84" viewBox="0 0 84 84" role="img"
           aria-label={latest ? `${normal} of ${measured.length} readings normal` : 'No readings yet'}>
        <circle cx="42" cy="42" r="34" className={member.ringBack} />
        <circle cx="42" cy="42" r="34" className={allWell && !past ? member.ringOk : member.ringOff}
                strokeDasharray={`${share * RING} ${RING}`} transform="rotate(-90 42 42)" />
        <foreignObject x="22" y="22" width="40" height="40">
          <span className={member.ringIcon}><HeartPulse size={24} aria-hidden="true" /></span>
        </foreignObject>
      </svg>
      <div className={member.howText}>
        <h2 id="how-title">{title}</h2>
        <p>{note}</p>
        {past && <Link viewTransition className={member.howLink} to={`/patient/${encodeURIComponent(patientId)}/vitals`}>See your readings</Link>}
      </div>
    </section>
  )
}


/** The oxygen bar's empty end; full is 100%. */
const OXYGEN_FLOOR = 80

const TILE_LABEL: Record<string, string> = { hr: 'Heart', spo2: 'Oxygen', bp: 'Blood pressure', temp: 'Temperature' }

/** The four tiles, each with its trend over `history`; oxygen has a bar instead. Also at the top of Vitals. */
export function Tiles({ latest, history }: { latest: VitalsReading; history: VitalsReading[] }) {
  const signs = VITAL_SIGNS.filter((s) => TILE_LABEL[s.key] !== undefined)
  return (
    <dl className={member.tiles}>
      {signs.map((sign) => {
        const off = outOfRange(sign, latest)
        const value = sign.number(latest)
        return (
          <div key={sign.key} data-vital={sign.key} className={`${member.tile} ${off ? member.tileOff : ''}`}>
            <dt>{TILE_LABEL[sign.key]}</dt>
            <dd className={member.tileValue}>{sign.text(latest)} <span>{sign.unit}</span></dd>
            {sign.key !== 'spo2' && (
              <dd className={member.spark}>
                <svg viewBox="0 0 140 22" preserveAspectRatio="none" aria-hidden="true">
                  <polyline points={trendPoints(history.map((r) => sign.number(r)), 140, 22)} />
                </svg>
              </dd>
            )}
            {sign.key === 'spo2' && value != null && (
              // 80 to 100, not 0 to 100: 90 is low, and a nine-tenths-full bar would look fine
              <dd className={member.meter} aria-hidden="true">
                <span style={{ width: `${Math.max(0, Math.min(100, (value - OXYGEN_FLOOR) * 5))}%` }} />
                <i style={{ left: `${(sign.low - OXYGEN_FLOOR) * 5}%` }} />
              </dd>
            )}
            {off && <dd className={member.offWord}>Outside normal</dd>}
          </div>
        )
      })}
    </dl>
  )
}

/** Someone in your circle asked for help: a red line on Home that opens them. Checked every 10 seconds. */
function CircleAlerts({ patientId, circle }: { patientId: string; circle: Person[] }) {
  const base = `/patient/${encodeURIComponent(patientId)}/people`
  return circle.filter((p) => p.help?.askedForHelp).map((p) => (
    <Link key={p.patientId} viewTransition role="alert" className={member.circleAlert}
          to={`${base}/${encodeURIComponent(p.patientId)}`}>
      <ShieldAlert size={18} aria-hidden="true" />
      <span><b>{p.name.split(' ')[0]} asked for help</b>
        {p.help?.etaMinutes != null ? `, help ${p.help.etaMinutes} min away` : ', help is being sent'}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </Link>
  ))
}

/** On a laptop only: your first few people and how they are, beside the tiles (design board D1). */
function CirclePeek({ patientId, circle }: { patientId: string; circle: Person[] }) {
  if (circle.length === 0) return null
  const base = `/patient/${encodeURIComponent(patientId)}/people`
  const rows = circle.map((p) => ({ p, a: attention(p) })).sort((x, y) => x.a.rank - y.a.rank).slice(0, 4)
  return (
    <section className={member.peek} aria-labelledby="peek-title">
      <h2 id="peek-title">My people</h2>
      {circle.some((p) => p.place) && <PeopleMap people={circle} label="Map of your people" />}
      {rows.map(({ p, a }) => (
        <Link key={p.patientId} viewTransition to={`${base}/${encodeURIComponent(p.patientId)}`}>
          <span className={member.avatar} aria-hidden="true">{initials(p.name)}</span>
          <b>{p.name}</b>
          <span className={member.peekWord} data-level={a.level}>{a.level === 'danger' ? 'Asked for help' : a.words}</span>
        </Link>
      ))}
    </section>
  )
}

/** Without a band: how did you sleep, and type a reading in. */
function NoBand({ patientId }: { patientId: string }) {
  const add = `/patient/${encodeURIComponent(patientId)}/vitals/add`
  return (
    <div className={member.tiles}>
      <Link viewTransition to={`${add}?k=sleep`} className={member.tile}>
        <span className={member.tileLabel}><Moon size={14} aria-hidden="true" /> Sleep</span>
        <b className={member.tileAsk}>How did you sleep?</b>
        <span className={member.tileLink}>Tell us</span>
      </Link>
      <Link viewTransition to={add} className={`${member.tile} ${member.tileAdd}`}>
        <span className={member.tileLabel}>Blood sugar, BP</span>
        <b className={member.tileAsk}>Type a reading</b>
        <span className={member.tileLink}><Plus size={14} aria-hidden="true" /> Add today's</span>
      </Link>
    </div>
  )
}

function HelpStatus({ help, patientId }: { help: HelpInfo; patientId: string }) {
  const trip = help.tripStatus
  const toHospital = trip === 'TRANSPORTING'
  // a LOW case, or one still only watched, gets no unit at all: never promise one
  const nobodyNeeded = !trip && (help.status === 'MONITORING' || help.band === 'LOW')
  // the crew has finished on scene; the case closes a moment later
  const seen = !trip && help.status === 'STABILISED'
  const helper = helperWords(help.unitType ?? undefined)

  let title = 'We are finding help for you'
  let note: string | null = null
  if (seen) {
    title = 'You have been seen'
    note = 'The crew has finished. Your sensor keeps watching you.'
  } else if (nobodyNeeded) {
    title = 'We are keeping a close eye on you'
    note = 'Some readings are a little off. Nobody needs to come yet; if things get worse, help is sent automatically.'
  } else if (toHospital) {
    title = `On the way to ${help.hospitalName ?? 'hospital'}`
  } else if (trip === 'ARRIVED') {
    title = helper.here
  } else if (trip) {
    title = helper.coming
  }
  const waiting = !seen && !nobodyNeeded && (!trip || trip === 'ASSIGNED' || trip === 'EN_ROUTE')
  const moving = trip === 'ASSIGNED' || trip === 'EN_ROUTE' || toHospital
  const Icon = help.unitType === 'NURSE' || help.unitType === 'DOCTOR' ? Stethoscope : Ambulance

  return (
    <section className={`${styles.panel} ${css.help}`} aria-labelledby="help-title">
      {trip && (
        <span className={`${css.helpIcon} ${moving ? css.helpIconLive : ''}`} aria-hidden="true">
          <Icon size={22} />
        </span>
      )}
      <h1 id="help-title">{title}</h1>
      {note && <p>{note}</p>}
      {moving && help.etaMinutes != null && <Eta minutes={help.etaMinutes} />}
      <Link viewTransition className={member.seeHelp} to={`/patient/${encodeURIComponent(patientId)}/help`}>
        See who is coming <ChevronRight size={16} aria-hidden="true" />
      </Link>
      {waiting && (
        <div className={css.waitTips}>
          <h2>While you wait</h2>
          <ul>
            <li>Unlock the front door if you can.</li>
            <li>Sit or lie down somewhere comfortable.</li>
            <li>Keep your medicines and their list close.</li>
          </ul>
        </div>
      )}
    </section>
  )
}

/** The minutes left, counting up (or down) to the new value over a quarter second; standing still for less motion. */
function Eta({ minutes }: { minutes: number }) {
  const shown = useCountTo(minutes)
  return <p className={css.helpEta} aria-label={`${minutes} min`}><span>{shown}</span> min</p>
}

const COUNT_MS = 250

function useCountTo(target: number): number {
  const [shown, setShown] = useState(target)
  const from = useRef(0)
  useEffect(() => {
    const still = typeof window.matchMedia !== 'function'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = from.current
    from.current = target
    if (still || start === target) {
      setShown(target)
      return
    }
    const began = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / COUNT_MS)
      setShown(Math.round(start + (target - start) * t))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return shown
}
