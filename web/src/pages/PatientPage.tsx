import { Ambulance, ChevronRight, Droplet, Gauge, Heart, Phone, Plus, Thermometer, TriangleAlert, Users, Watch } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { getJson } from '../api/client'
import { helpOrNone } from '../api/me'
import { invites, people, type Invite, type Person, type PersonRecord } from '../api/people'
import { InviteCard } from '../member/InviteCard'
import type { ReadingInfo, SleepInfo } from '../api/readings'
import { alarmTitle, attention } from '../member/attention'
import type { HelpInfo, PatientInfo, VitalsReading } from '../api/types'
import { usePolling } from '../api/usePolling'
import { Bindu } from '../components/bindu/Bindu'
import { ErrorPanel } from '../components/ErrorPanel'
import { EMERGENCY_NUMBER, FROM_HOLD } from '../member/emergency'
import { verdict, type Level } from '../member/readingVerdict'
import { SleepWeek } from '../member/VitalsPage'
import { helperWords } from '../member/helperWords'
import { HoldButton } from '../member/HoldButton'
import { ContactCard, CrewCard, TodayFeed } from '../member/HomeDesk'
import { PeopleMap } from '../member/PeopleMap'
import { initials } from '../member/initials'
import { ProfileMenu } from '../member/ProfileMenu'
import { MemberShell } from '../member/MemberShell'
import { AliveBindu } from '../member/AliveBindu'
import { BinduSpot } from '../member/BinduSpot'
import member from '../member/member.module.css'
import { outOfRange, signPoints, VITAL_SIGNS, type VitalSign } from '../vitals'
import styles from './pages.module.css'
import css from '../member/home.module.css'
import { changedWords, ownWords, unitWord, whoIsComing } from '../member/coming'
import { clockTime, plate } from '../labels'
import { Plate } from '../components/Plate'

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
  // just signed up: she has her party hat on
  const welcomed = useLocation().state?.welcome === true
  const id = encodeURIComponent(patientId)
  // three separate calls, so a slow or failing one never hides the help button (or the others)
  const { data: patient, error, loading } = usePolling(patientId, () => getJson<PatientInfo>(`/api/patients/${id}`), 5_000)
  const { data: help } = usePolling(`${patientId}:help`, () => helpOrNone(patientId), 5_000)
  const { data: hour } = usePolling(`${patientId}:hour`, () => getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=1`), 5_000)
  const vitals = hour ?? []
  // six hours of the band, once a minute, only to name a rough patch that is over (Home's tiles use the last hour)
  const { data: six } = usePolling(`${patientId}:six`, () => getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=6`), 60_000)
  // answering an invite changes the key, so the list is read again at once
  const [answered, setAnswered] = useState(0)
  const { data: circle } = usePolling(`${patientId}:circle:${answered}`, people, 10_000)
  const { data: waiting } = usePolling(`${patientId}:invites:${answered}`, invites, 10_000)
  // the laptop's extra cards (board D1); a failure here only leaves them empty
  const { data: week } = usePolling(`${patientId}:week`, () => Promise.all([
    getJson<ReadingInfo[]>(`/api/patients/${id}/readings?days=7`),
    getJson<SleepInfo[]>(`/api/patients/${id}/sleep?days=7`),
    getJson<PersonRecord>(`/api/patients/${id}/record`),
  ]), 60_000)
  const [readings, sleep, record] = week ?? [[], [], null]
  const newest = vitals.length > 0 ? vitals[vitals.length - 1] : null
  // a reading older than ten minutes is not "how you are": the band has gone quiet (shown grey, with its time)
  const now = useNow()
  const latest = newest && now - Date.parse(newest.timeStamp) <= STALE_MS ? newest : null
  const quiet = latest ? null : newest

  const typed = readings.filter((r) => new Date(r.takenAt).toDateString() === new Date().toDateString())
  const last = quiet ?? six?.at(-1) ?? null
  const calm = !help && latest !== null
  // Bindu keeps away from anything urgent: help, someone's call for help, a reading off or dangerous, a silent band
  const alarm = help !== null || (circle?.some((p) => p.alarm) ?? false)
    || (latest ? VITAL_SIGNS.some((s) => outOfRange(s, latest)) : last !== null)
    || typed.some((r) => verdict(r.kind, r.value, r.second ?? undefined, r.timing ?? undefined).level === 'danger')
  const bindu = !patient || !circle ? 'wait' : alarm ? 'off' : 'go'

  return (
    <MemberShell patientId={patientId} bindu={bindu}>
      {error && <ErrorPanel error={error} home="/" />}
      {loading && !patient && !error && <p className={styles.muted}>Loading</p>}
      {/* the way to get help never waits for the rest of the page to load */}
      {!patient && (
        <div className={css.holdSlot}>
          <HoldButton onHeld={() => navigate(`/patient/${id}/sos`, { viewTransition: true, state: FROM_HOLD })} />
          <Call108 />
        </div>
      )}
      {patient && (
        <>
          <div className={member.top}>
            <div>
              <span className={member.date}>{today()}</span>
              <h1 className={member.title}>{greeting()}, {(patient.name ?? patient.id).split(' ')[0]}</h1>
            </div>
            {bindu === 'go' && (latest || typed.length > 0) && <Greeter welcomed={welcomed} />}
            <ProfileMenu patientId={patientId} name={patient.name} />
          </div>
          <CircleAlerts patientId={patientId} circle={circle ?? []} />
          {help === null && <HomeInvites invites={waiting?.received ?? []} onDone={() => setAnswered(answered + 1)} />}
          <div className={css.home}>
            <div className={css.main}>
              {help ? <HelpStatus help={help} latest={latest} patientId={patientId} />
                : latest ? <HowYouAre latest={latest} earlier={six ?? []} patientId={patientId} />
                : last ? <Silent last={last} patientId={patientId} />
                : <GetSetUp patientId={patientId} typed={readings.length > 0} invited={(circle?.length ?? 0) + (waiting?.sent.length ?? 0) > 0}
                            party={welcomed && !alarm} />}
              {calm && <Link viewTransition className={css.what} to={`/patient/${id}/vitals`}>What do these mean?</Link>}
              {(latest || last || typed.length > 0) && <Tiles patientId={patientId} latest={latest ?? last} typed={typed} stale={!latest} />}
              {/* while a case is only watched, no unit coming, the member can still ask for one */}
              {(!help || help.unitId === null) && (
                <div className={css.holdSlot}>
                  <HoldButton onHeld={() => navigate(`/patient/${id}/sos`, { viewTransition: true, state: FROM_HOLD })} />
                  {/* Hold for help and Call 108 are always on Home (the help card has its own 108 link while someone is coming) */}
                  {(!help || quietCase(help)) && <Call108 />}
                </div>
              )}
            </div>
            {/* on a laptop, a second column: sleep and today, then who we call, the crew's view and your people */}
            <div className={css.side}>
              <SleepWeek sleep={sleep} />
              <TodayFeed readings={readings} sleep={sleep} circle={circle ?? []} latest={latest} help={help} />
              <ContactCard contact={patient.emergencyContact} />
              <CrewCard record={record} />
              <CirclePeek patientId={patientId} circle={circle ?? []} />
            </div>
          </div>
        </>
      )}
    </MemberShell>
  )
}

/** A reading older than this means the band has gone quiet. */
const STALE_MS = 10 * 60_000

/** The time now, refreshed every 30 s, so "checked in" can turn into "hasn't checked in" while the page is open. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Call 108, in the same place and words on every state of Home. */
function Call108() {
  return <a className={css.call108} href={`tel:${EMERGENCY_NUMBER}`}><Phone size={18} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
}

/** The cases Home answers in words with no 108 link of their own: seen already, or only being watched. */
function quietCase(help: HelpInfo): boolean {
  const trip = help.tripStatus
  return (!trip && (help.status === 'MONITORING' || help.band === 'LOW')) || (!trip && help.status === 'STABILISED')
}

/** Bindu by the greeting, alive: asleep late at night, in her party hat just after sign-up. */
function Greeter({ welcomed }: { welcomed: boolean }) {
  const hour = new Date().getHours()
  return (
    <BinduSpot tab={0} className={member.greeter}>
      <AliveBindu rest={welcomed ? 'party' : hour >= 22 || hour < 6 ? 'night' : 'idle'} label="Play with Bindu" place="home" />
    </BinduSpot>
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

const RADIUS = 62
const RING = 2 * Math.PI * RADIUS

/** How Home names a sign in a sentence ("Your oxygen is outside normal"). */
const SIGN_WORD: Record<string, string> = { hr: 'heart rate', rr: 'breathing', spo2: 'oxygen', bp: 'blood pressure', temp: 'temperature' }

/** "oxygen", "oxygen and breathing", "heart rate, oxygen and breathing" */
function listWords(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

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

const measuredIn = (r: VitalsReading) => VITAL_SIGNS.filter((s) => s.number(r) != null)
/** The signs Home shows as tiles; the ring and its sentence count only these, so "All 4" matches the four tiles. */
const TILE_KEYS: string[] = ['hr', 'spo2', 'bp', 'temp']
const shownIn = (r: VitalsReading) => measuredIn(r).filter((s) => TILE_KEYS.includes(s.key))

/** A ring filled by the share of readings in their normal range; `children` sits in the middle. */
function Ring({ reading, ok, children }: { reading: VitalsReading; ok: boolean; children: ReactNode }) {
  const measured = shownIn(reading)
  const normal = measured.filter((s) => !outOfRange(s, reading)).length
  const share = measured.length > 0 ? normal / measured.length : 0
  return (
    <div className={css.ring} role="img" aria-label={`${normal} of ${measured.length} readings normal`}>
      <svg viewBox="0 0 140 140" aria-hidden="true">
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={RADIUS} className={css.ringBack} />
          <circle cx="70" cy="70" r={RADIUS} className={ok ? css.ringOk : css.ringOff}
                  strokeDasharray={`${share * RING} ${RING}`} />
        </g>
      </svg>
      <span className={css.ringMiddle}>{children}</span>
    </div>
  )
}

/** How many of the tiles' signs are normal. */
const normalCount = (r: VitalsReading) => shownIn(r).filter((s) => !outOfRange(s, r)).length

/** How they are, from the band's newest reading: the calm card when all is well, amber when something is or was off. */
function HowYouAre({ latest, earlier, patientId }: {
  latest: VitalsReading; earlier: VitalsReading[]; patientId: string
}) {
  const measured = shownIn(latest)
  // breathing has no tile but is still named when it is off
  const off = measuredIn(latest).filter((s) => outOfRange(s, latest)).map((s) => SIGN_WORD[s.key] ?? s.label.toLowerCase())
  const allWell = off.length === 0
  // fine now, but not all afternoon: say so, rather than "all normal" after an oxygen of 84
  const past = allWell ? roughest(earlier) : null
  const well = allWell && !past
  const note = !allWell
    ? `Your ${listWords(off)} ${off.length === 1 ? 'is' : 'are'} outside normal. We are watching; help is sent automatically if needed.`
    : past
      ? `Earlier, at ${clockTime(past.reading.timeStamp)}, your ${SIGN_WORD[past.sign.key] ?? past.sign.label.toLowerCase()} was ${past.sign.text(past.reading)} ${past.sign.unit}. It's back to normal now.`
      : `All ${measured.length} readings are normal.`
  return (
    <section className={css.how} data-state={well ? 'well' : 'off'} aria-labelledby="how-title">
      <div className={css.howText}>
        <h2 id="how-title">{allWell ? "You're doing well" : 'Some readings are off'}</h2>
        <p>{note}</p>
        {!past && <p className={css.checked}>Checked in at {clockTime(latest.timeStamp)}</p>}
        {past && <Link viewTransition className={css.what} to={`/patient/${encodeURIComponent(patientId)}/vitals`}>See your readings</Link>}
      </div>
      <Ring reading={latest} ok={well}>
        <b className="display">{normalCount(latest)}/{measured.length}</b>
        <span>readings normal</span>
      </Ring>
    </section>
  )
}

/** The band has gone quiet: say since when, and that nothing is sent by itself meanwhile. */
function Silent({ last, patientId }: { last: VitalsReading; patientId: string }) {
  const known = shownIn(last).map((s) => `${SIGN_WORD[s.key]} ${s.text(last)}`).join(', ')
  return (
    <section className={css.stale} aria-labelledby="silent-title">
      <div className={css.staleTop}>
        <div className={css.staleDisc} aria-hidden="true"><b className="display">{clockTime(last.timeStamp)}</b><span>last seen</span></div>
        <h2 id="silent-title">Your band hasn't checked in since {clockTime(last.timeStamp)}</h2>
      </div>
      <p>The numbers below are from then, so they may be out of date. While your band is silent we can't send help by ourselves; Hold for help still works.</p>
      {known && <p className={css.lastKnown}>Last known: {known}</p>}
      <h3>What to try</h3>
      <p>Check the band is on your wrist and charged. Open the band's app so it can send your readings.</p>
      <Link viewTransition className="btn-secondary" to={`/patient/${encodeURIComponent(patientId)}/vitals/add`}><Plus size={18} aria-hidden="true" />Type a reading yourself</Link>
      <Link viewTransition className={css.what} to="/welcome/band">Check my band</Link>
    </section>
  )
}

/** Before the band has ever sent anything: the next things to do, the ones already done left out. */
function GetSetUp({ patientId, typed, invited, party }: {
  patientId: string; typed: boolean; invited: boolean; party: boolean
}) {
  const base = `/patient/${encodeURIComponent(patientId)}`
  const steps = [
    !typed && { to: `${base}/vitals/add`, icon: Plus, title: 'Type your first reading', sub: 'From your own meter' },
    { to: '/welcome/band', icon: Watch, title: 'Pair a band', sub: 'So it can watch for you' },
    !invited && { to: `${base}/people/add`, icon: Users, title: 'Invite your family', sub: 'They see when you ask for help' },
  ].filter((x) => !!x)
  return (
    <section className={css.empty} aria-labelledby="setup-title">
      <Bindu pose={party ? 'party' : 'idle'} size={144} place="home" />
      <h2 id="setup-title">Get set up</h2>
      <ul className={css.setup}>
        {steps.map((step) => (
          <li key={step.title}>
            <Link viewTransition to={step.to} state={{ back: base }}>
              <step.icon size={22} aria-hidden="true" />
              <span><b>{step.title}</b><small>{step.sub}</small></span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <Link viewTransition className={css.what} to={`${base}/vitals/add?k=sleep`}>How did you sleep?</Link>
    </section>
  )
}

/** Invites to you, answered right on Home (the same card as My people, so what you share is the same choice). */
function HomeInvites({ invites, onDone }: { invites: Invite[]; onDone: () => void }) {
  return invites.map((i) => <InviteCard key={i.id} invite={i} onDone={onDone} />)
}

const TILES = [
  { key: 'hr', label: 'Heart', icon: Heart, kind: 'PULSE' },
  { key: 'spo2', label: 'Oxygen', icon: Droplet, kind: 'OXYGEN' },
  { key: 'bp', label: 'Pressure', icon: Gauge, kind: 'BLOOD_PRESSURE' },
  { key: 'temp', label: 'Temperature', icon: Thermometer, kind: 'TEMPERATURE' },
] as const

const TYPED_WORD: Record<Level, string> = { normal: 'Normal', watch: 'Watch', high: 'High', low: 'Low', danger: 'Check now' }

/**
 * The four tiles: the band's value, or where the band has none, the newest one typed today. `stale` readings (the band
 * is silent) show their time and no verdict. Also at the top of Vitals.
 */
export function Tiles({ patientId, latest, typed = [], stale = false }: {
  patientId: string; latest: VitalsReading | null; typed?: ReadingInfo[]; stale?: boolean
}) {
  return (
    <dl className={css.tiles}>
      {TILES.map((t) => {
        const sign = VITAL_SIGNS.find((s) => s.key === t.key)!
        const Icon = t.icon
        let value = '–'
        let word: string | null = null
        let from = 'No reading'
        const own = typed.filter((r) => r.kind === t.kind).sort((a, b) => b.takenAt.localeCompare(a.takenAt))[0]
        if (latest && sign.number(latest) != null) {
          value = sign.text(latest)
          if (!stale) word = !outOfRange(sign, latest) ? 'Normal' : sign.number(latest)! < sign.low ? 'Low' : 'High'
          from = stale ? `At ${clockTime(latest.timeStamp)}` : 'From your band'
        } else if (own) {
          value = own.second != null ? `${own.value}/${own.second}` : String(own.value)
          word = TYPED_WORD[verdict(own.kind, own.value, own.second ?? undefined, own.timing ?? undefined).level]
          from = `Typed ${clockTime(own.takenAt)}`
        }
        const off = word !== null && word !== 'Normal'
        return (
          <div key={t.key} data-vital={t.key} className={`${css.tile} ${off ? css.tileOff : ''}`}>
            <dt><Icon size={18} aria-hidden="true" />
              {/* the link's ::after covers the tile, so the whole card opens the history */}
              <Link viewTransition className={css.tileLink} to={`/patient/${encodeURIComponent(patientId)}/vitals?k=${t.kind}`}>{t.label}</Link>
            </dt>
            <dd className={css.tileValue}><b className="display">{value}</b>{t.key !== 'bp' && value !== '–' && <span>{sign.unit === '%' ? '' : ' '}{sign.unit}</span>}</dd>
            {word && <dd className={css.tileWord}>{off && <TriangleAlert size={14} aria-hidden="true" />}{word}</dd>}
            <dd className={css.tileFrom}>{from}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/** Someone in your circle needs help (they asked, or their band did): a red line on Home that opens them. */
function CircleAlerts({ patientId, circle }: { patientId: string; circle: Person[] }) {
  const base = `/patient/${encodeURIComponent(patientId)}/people`
  return circle.filter((p) => p.alarm).map((p) => (
    <Link key={p.patientId} viewTransition role="alert" className={css.circleAlert}
          to={`${base}/${encodeURIComponent(p.patientId)}`}>
      <span className={css.avatar} aria-hidden="true">{initials(p.name)}</span>
      <span className={css.grow}><b>{alarmTitle(p)}</b>
        {awayPart(p.help)}
        {!p.help?.askedForHelp && '. Their band raised it'}</span>
      <span className={css.pill}>See {p.name.split(' ')[0]}</span>
    </Link>
  ))
}

/** The end of a circle alert: how far away help is, or what changed about it. */
function awayPart(help: HelpInfo | null): string {
  const changed = help && changedWords(help)
  if (changed) return `, ${changed[0].toLowerCase()}${changed.slice(1)}`
  return help?.etaMinutes != null ? `, ${help.etaMinutes} min away` : ', help is being sent'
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
          <span className={member.peekWord} data-level={a.level}>{a.words}</span>
        </Link>
      ))}
    </section>
  )
}

/** The open case: red while an ambulance is coming or nobody is found yet, calm amber for a visit or a watch. */
function HelpStatus({ help, latest, patientId }: { help: HelpInfo; latest: VitalsReading | null; patientId: string }) {
  const trip = help.tripStatus
  const toHospital = trip === 'TRANSPORTING'
  // a LOW case, or one still only watched, gets no unit at all: never promise one
  const nobodyNeeded = !trip && (help.status === 'MONITORING' || help.band === 'LOW')
  // the crew has finished on scene; the case closes a moment later
  const seen = !trip && help.status === 'STABILISED'
  const helpPage = `/patient/${encodeURIComponent(patientId)}/help`

  if (seen || nobodyNeeded) {
    return (
      <section className={seen ? css.how : css.watch} data-state={seen ? 'well' : 'off'} aria-labelledby="help-title">
        <h2 id="help-title">{seen ? 'You have been seen' : 'We are keeping a close eye on you'}</h2>
        <p>{seen ? 'The crew has finished. Your sensor keeps watching you.'
          : 'Some readings are a little off. Nobody needs to come yet; if things get worse, help is sent automatically.'}</p>
        <Link viewTransition className={css.what} to={helpPage}>See who is coming</Link>
      </section>
    )
  }

  const next = whoIsComing(help)
  const changed = ownWords(help)
  const visit = next.unitType === 'NURSE' || next.unitType === 'DOCTOR'
  const who = unitWord(next.unitType).toLowerCase()
  const minutes = next.etaMinutes
  let title = 'We are finding help for you'
  if (toHospital) {
    title = minutes != null ? `${minutes} min to hospital` : 'On the way to hospital'
  } else if (trip === 'ARRIVED') {
    title = visit ? `Your ${who} is here` : helperWords(help.unitType ?? undefined).here
  } else if (changed) {
    title = changed
  } else if (trip) {
    title = minutes != null ? `${who[0].toUpperCase()}${who.slice(1)} in ${minutes} min` : helperWords(help.unitType ?? undefined).coming
  }
  const unit = next.unitId ? <Plate id={next.unitId} size="sm" label={`Unit ${plate(next.unitId)}`} /> : null
  const detail = toHospital ? <>{help.hospitalName}{help.hospitalName && unit && ', with '}{unit}</>
    : next.driverName ? <>{next.driverName} is driving, {unit}</> : unit
  const open = toHospital ? 'See the ride' : trip === 'ARRIVED' ? (visit ? `See your ${who}` : 'Open') : 'See who is coming'
  const call = <Call108 />

  if (visit) {
    const off = latest ? measuredIn(latest).filter((s) => outOfRange(s, latest)) : []
    const one = off.length === 1 ? off[0] : null
    const sign = one ? `${SIGN_WORD[one.key][0].toUpperCase()}${SIGN_WORD[one.key].slice(1)} is ${one.number(latest!)! < one.low ? 'low' : 'high'}. ` : ''
    const coming = trip === 'ARRIVED' ? `Your ${who} is here` : toHospital ? title
      : changed ?? `A ${who} is on the way${minutes != null ? `, ${minutes} min` : ''}`
    return (
      <section className={css.watch} aria-labelledby="help-title">
        <div className={css.watchTop}>
          <h2 id="help-title"><TriangleAlert size={22} aria-hidden="true" />{sign}{coming}</h2>
          {latest && (
            <Ring reading={latest} ok={off.length === 0}>
              {one ? <><b className="display">{one.text(latest)}{one.key === 'spo2' ? '%' : ''}</b><span>{SIGN_WORD[one.key]}</span></>
                : <><b className="display">{normalCount(latest)}/{shownIn(latest).length}</b><span>readings normal</span></>}
            </Ring>
          )}
        </div>
        <Link viewTransition className={css.primary} to={helpPage}>{open}</Link>
        {call}
      </section>
    )
  }

  return (
    <>
      <section className={css.red} aria-labelledby="help-title">
        <h2 id="help-title"><Ambulance size={28} aria-hidden="true" />{title}</h2>
        {detail && <p>{detail}</p>}
        <Link viewTransition className={css.white} to={helpPage}>{open}</Link>
      </section>
      {call}
    </>
  )
}
