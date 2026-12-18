import { useEffect, useRef, useState } from 'react'
import { Phone } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { getJson, postJson, problemText, putJson } from '../api/client'
import type { FacilityInfo, InboundPatient, UnitInfo, UnitStatus } from '../api/types'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { Bindu } from '../components/bindu/Bindu'
import { ConnectionBadge } from '../components/ConnectionBadge'
import { Plate } from '../components/Plate'
import { ErrorPanel } from '../components/ErrorPanel'
import { HandoverView } from '../components/Handover'
import { PatientRecord } from '../components/PatientRecord'
import { TriageTag } from '../components/TriageTag'
import { VitalsGrid } from '../components/VitalsGrid'
import { News2Chip } from '../control/News2Chip'
import { NEED, NEWS2_BANDS, UNIT_TYPE, ageSex, naturalCompare, plate, clockSeconds, clockTime, telLink } from '../labels'
import css from './hospital.module.css'

/** How often the pre-alert is asked for again. */
const HOSPITAL_POLL_MS = 5_000

/** The board is "Not live" when its newest answer is older than this. */
export const STALE_MS = 20_000

/** A hospital's own units change less often than its arrivals. */
const UNITS_POLL_MS = 15_000

const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`

/** Bindu's one-liners at the hospital: a tap on her gives the next one. */
const JOKES = [
  'She checks the chart. Twice.',
  'Her stethoscope is one pixel. It still works.',
  'Prescribes one hop and a glass of water.',
  'Not that kind of doctor. Very good at waving, though.',
]

const UNIT_STATE: Record<UnitStatus, string> = { AVAILABLE: 'Free', ASSIGNED: 'On a trip', OFFLINE: 'Offline' }

/**
 * A hospital's arrivals board: who it is, a switch for diversion, every patient on the way in (soonest first) on the
 * left with the hospital's own units under them, and the picked one large on the right (the soonest until one is
 * picked). Asked for every 5 seconds, not from the whole-city live feed: a hospital may only see its own patients.
 */
export function HospitalPage() {
  const { facilityId = '' } = useParams()
  const id = encodeURIComponent(facilityId)
  // "Try again" asks for another key, which starts the polling over
  const [attempt, setAttempt] = useState(0)
  const { data, error, loading } = usePolling(
    `${facilityId}|${attempt}`,
    () => Promise.all([
      getJson<FacilityInfo>(`/api/facilities/${id}`),
      getJson<InboundPatient[]>(`/api/facilities/${id}/inbound`),
    ]).then(([facility, arrivals]) => ({ facility, arrivals, fetchedAt: Date.now() })),
    HOSPITAL_POLL_MS,
  )
  // on its own: if this fails, the arrivals still show
  const units = usePolling(`units|${facilityId}`, () => getJson<UnitInfo[]>(`/api/facilities/${id}/units`), UNITS_POLL_MS)
  const [picked, setPicked] = useState<string | null>(null)
  const detail = useRef<HTMLDivElement>(null)
  const hospital = data?.facility ?? null
  const inbound = data?.arrivals ?? []
  // a picked patient who has been handed over drops off the list: back to the soonest
  const shown = inbound.find((p) => p.tripId === picked) ?? inbound[0]
  const fetchedAt = data?.fetchedAt ?? 0
  // the board says "Live" only while its data is fresh: a frozen one must not look current
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [])
  const stale = !!data && now - fetchedAt > STALE_MS

  // screen readers: the list in one polite sentence; a patient who turns Critical is said at once (assertive).
  // The first picture only sets the baseline: what is already there is in the polite sentence.
  const [seen, setSeen] = useState<string[] | null>(null)
  const [alertText, setAlertText] = useState('')
  if (data) {
    const criticals = inbound.filter((p) => p.band === 'CRITICAL')
    if (seen === null) {
      setSeen(criticals.map((p) => p.tripId))
    } else {
      const fresh = criticals.filter((p) => !seen.includes(p.tripId))
      if (fresh.length > 0) {
        setSeen([...seen, ...fresh.map((p) => p.tripId)])
        setAlertText(`New critical patient: ${fresh[0].patientName ?? fresh[0].patientId}, arriving in ${minutes(fresh[0].etaMinutes)}`)
      }
    }
  }
  const first = inbound[0]
  const summary = !data ? '' : !first ? 'Nobody is on the way'
    : `${inbound.length} inbound, ${inbound.length > 1 ? 'soonest ' : ''}${first.patientName ?? first.patientId}${first.band === 'CRITICAL' ? ', critical,' : ''} in ${minutes(first.etaMinutes)}`

  const pick = (tripId: string) => {
    setPicked(tripId)
    detail.current?.scrollIntoView?.({ block: 'nearest' })   // on a phone the large view is below the list
  }

  return (
    // "Live" while the last ask answered; the time says how old the board is
    <AppShell app="Hospital" wide headerEnd={<ConnectionBadge connected={!!data && !error && !stale} />}>
      {error && <ErrorPanel error={error} notFound={`No hospital with the id "${facilityId}"`} onRetry={() => setAttempt((n) => n + 1)} />}
      {loading && !data && !error && <p className={css.muted}>Loading</p>}
      {hospital && (
        <>
          <div className={css.top}>
            <div>
              <h1>{hospital.name}</h1>
              <div className={css.sub}>
                {hospital.capabilities.length > 0 && (
                  <span className={css.tags} aria-label="Specialties">
                    {hospital.capabilities.map((c) => <span key={c} className={css.tag}>{NEED[c]}</span>)}
                  </span>
                )}
                {hospital.phone && (
                  <a className={css.phone} href={telLink(hospital.phone)}>
                    <Phone size={14} aria-hidden="true" />
                    {hospital.phone}
                  </a>
                )}
                {data && <span>Updated {clockSeconds(new Date(fetchedAt))}</span>}
              </div>
            </div>
            <DiversionSwitch hospital={hospital} fetched={data} />
          </div>
          {!hospital.accepting && (
            <p className={css.banner}>
              <b>On diversion.</b> New ambulances go elsewhere. The patients already on the way still come.
            </p>
          )}

          <div className={css.srOnly} aria-live="polite">{summary}</div>
          <div className={css.srOnly} aria-live="assertive">{alertText}</div>

          <div className={`${css.board} ${inbound.length < 2 ? (shown ? css.solo : css.none) : ''}`}>
            {inbound.length > 1 && <section className={css.list} aria-labelledby="arrivals-title">
              <div className={css.head}>
                <h2 id="arrivals-title">On the way to you</h2>
                <span>{inbound.length} {inbound.length === 1 ? 'patient' : 'patients'}, soonest first</span>
              </div>
              {inbound.map((p) => (
                <button key={p.tripId} type="button" className={css.row} aria-current={p === shown}
                        onClick={() => pick(p.tripId)}>
                  <Eta patient={p} fetchedAt={fetchedAt} />
                  <span className={css.who}>
                    <span className={css.name}>
                      <b>{p.patientName ?? p.patientId}</b>
                      {p.age !== null && <span>{ageSex(p.age, p.sex)}</span>}
                    </span>
                    <span className={css.tags}><TriageTag band={p.band} /><News2Chip patientId={p.patientId} /></span>
                    <Needs patient={p} />
                  </span>
                </button>
              ))}
            </section>}

            <div className={css.detail} ref={detail}>
              {shown ? (
                <Arrival key={shown.tripId} patient={shown} fetchedAt={fetchedAt} onAsk={() => setPicked(shown.tripId)} />
              ) : (
                <div className={css.empty}>
                  <Friend pose="doctor" size={96} />
                  <h2>No patients on the way</h2>
                  <p>When an ambulance sets off towards you, the patient appears here with an arrival time.</p>
                </div>
              )}
            </div>

            {units.data && units.data.length > 0 && <Units units={units.data} />}
          </div>
          <footer className={css.friend}>{hospital.accepting
            ? <Friend pose="nurse" size={48} caption />
            : <Friend pose="night" size={48} caption hint="Tap Bindu: she yawns. Switching back on asks nothing." />}</footer>
        </>
      )}
    </AppShell>
  )
}

// the countdown; the clock time counts from the fetch. "hero" is the big one: Arrives in 3 min (13:22)
function Eta({ patient: p, fetchedAt, hero }: { patient: InboundPatient; fetchedAt: number; hero?: boolean }) {
  const at = clockTime(new Date(fetchedAt + p.etaMinutes * 60_000))
  if (hero) {
    return (
      <div className={css.heroEta}>
        <span className={css.arrives}>Arrives in</span>
        <span className={css.min}>{p.etaMinutes}<span className={css.minUnit}> min</span> <span className={css.at}>({at})</span></span>
      </div>
    )
  }
  return (
    <span className={css.when}>
      <span className={css.min}>{p.etaMinutes}</span>
      <small>min, at {at}</small>
    </span>
  )
}

function Needs({ patient: p }: { patient: InboundPatient }) {
  return p.needs.length > 0
    ? <span className={css.needs}>Needs {p.needs.map((n) => NEED[n].toLowerCase()).join(' and ')} care</span>
    : <span className={css.muted}>No special care asked for</span>
}

// Bindu in her scrubs: a tap gives the next joke. Pointer only, like all of her; she never sits beside an action.
function Friend({ pose, size, caption, hint = 'Tap Bindu: she checks the chart.' }: {
  pose: 'nurse' | 'doctor' | 'night'; size: 48 | 96; caption?: boolean; hint?: string
}) {
  const [turn, setTurn] = useState(-1)
  return (
    <span className={css.friendBox}>
      <span className={css.friendTap} onClick={() => setTurn((t) => (t + 1) % JOKES.length)}>
        <Bindu pose={pose} size={size} />
      </span>
      {caption && (
        <span className={css.joke} aria-hidden="true">{turn < 0 ? hint : JOKES[turn]}</span>
      )}
      {!caption && turn >= 0 && <span className={css.joke} aria-hidden="true">{JOKES[turn]}</span>}
    </span>
  )
}

// the picked patient: who and when, the record and vitals on the left, the crew's handover and the one action on the right
function Arrival({ patient: p, fetchedAt, onAsk }: { patient: InboundPatient; fetchedAt: number; onAsk: () => void }) {
  const name = p.patientName ?? p.patientId
  const readAt = p.latestVitals ? new Date(p.latestVitals.timeStamp) : null
  const ago = readAt ? Math.max(0, Math.round((fetchedAt - readAt.getTime()) / 60_000)) : 0
  return (
    <article className={css.arrival} aria-label={`${name}, arriving in ${p.etaMinutes} minutes`}>
      <div className={css.colL}>
        <div className={`${css.hero} ${p.band === 'CRITICAL' ? css.critical : ''}`}>
          <Eta patient={p} fetchedAt={fetchedAt} hero />
          <h2>{name}{p.age !== null && <span>{ageSex(p.age, p.sex)}</span>}</h2>
          <div className={css.tags}>
            <TriageTag band={p.band} />
            <News2Chip patientId={p.patientId} />
            <Plate id={p.unitId} size="md" label={`Unit ${plate(p.unitId)}`} />
            <span className={css.facts}>{UNIT_TYPE[p.unitType]}, {p.distanceKm.toFixed(1)} km away</span>
          </div>
          <Needs patient={p} />
        </div>
        <div className={css.record}><PatientRecord patientId={p.patientId} /></div>
        <div className={css.vitals}>
          <div className={css.vitalsHead}>
            <h3>Latest vitals</h3>
            {readAt && <span>{clockTime(readAt)}, {ago} min ago</span>}
          </div>
          {p.latestVitals && <p className={css.meta}>{NEWS2_BANDS}</p>}
          <VitalsGrid latest={p.latestVitals} size="small" flags patientId={p.patientId} />
        </div>
      </div>
      <div className={css.colR}>
        <div className={css.handover}><HandoverView tripId={p.tripId} /></div>
        <Received tripId={p.tripId} patientId={p.patientId} name={name} onAsk={onAsk} />
      </div>
    </article>
  )
}

function Units({ units }: { units: UnitInfo[] }) {
  const free = units.filter((u) => u.status === 'AVAILABLE').length
  return (
    <section className={css.units} aria-labelledby="units-title">
      <div className={css.head}>
        <h2 id="units-title">Your units</h2>
        <span>{free} of {units.length} free</span>
      </div>
      <ul>
        {[...units].sort((a, b) => naturalCompare(a.id, b.id)).map((u) => (
          <li key={u.id}>
            <Plate id={u.id} size="sm" label={`Unit ${plate(u.id)}`} />
            <span className={u.status === 'AVAILABLE' ? css.free : ''}>{UNIT_STATE[u.status]}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// the hospital has the patient: the trip ends, the case closes and the crew is free. It cannot be taken back, so it
// asks first; the patient leaves the board on the next refresh
function Received({ tripId, patientId, name, onAsk }: {
  tripId: string; patientId: string; name: string; onAsk: () => void
}) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const receive = () => {
    setBusy(true)
    setProblem(null)
    postJson(`/api/trips/${encodeURIComponent(tripId)}/received`).then(
      () => { setBusy(false); setDone(true); setAsking(false) },
      (e: unknown) => { setBusy(false); setProblem(problemText(e)) },
    )
  }
  if (done) {
    return <p className={css.done} role="status">Received. The crew is free for the next call.</p>
  }
  if (!asking) {
    return (
      <div className={css.foot}>
        <Link className="btn-secondary" to={`patients/${encodeURIComponent(patientId)}`}>Open patient file</Link>
        {/* asking pins this patient, so a new soonest arrival cannot swap the question away */}
        <button type="button" className={`btn-primary ${css.receive}`} onClick={() => { onAsk(); setAsking(true) }}>
          Confirm patient received
        </button>
      </div>
    )
  }
  return (
    <div className={css.confirm} role="alertdialog" aria-label={`Received ${name}?`}>
      <div>
        <strong>Received {name}?</strong>
        <p>This ends the ambulance's trip, closes the case and frees the crew.</p>
        {problem && <p role="alert" className={css.problem}>{problem}</p>}
      </div>
      <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>Cancel</button>
      <button type="button" className="btn-primary" disabled={busy} onClick={receive} autoFocus>
        {busy ? 'Saving…' : 'Yes, received'}
      </button>
    </div>
  )
}

// accepting or on diversion; the switch shows the new value at once, then the service's own answer takes over.
// Going on diversion turns ambulances away, so it asks first; coming back off it does not.
function DiversionSwitch({ hospital, fetched }: { hospital: FacilityInfo; fetched: unknown }) {
  const [changed, setChanged] = useState<{ value: boolean; whileShowing: unknown } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const accepting = changed && changed.whileShowing === fetched ? changed.value : hospital.accepting

  const flip = () => {
    const next = !accepting
    setAsking(false)
    setBusy(true)
    setProblem(null)
    putJson(`/api/facilities/${encodeURIComponent(hospital.id)}/accepting`, { accepting: next }).then(
      () => {
        setChanged({ value: next, whileShowing: fetched })
        setBusy(false)
      },
      (e: unknown) => {
        setProblem(problemText(e))
        setBusy(false)
      },
    )
  }

  return (
    <div className={`${css.switchBox} ${accepting ? '' : css.off}`}>
      <span className={css.switchText}>
        <strong>{accepting ? 'Accepting patients' : 'On diversion'}</strong>
        <span>{accepting ? 'Ambulances are sent here as usual' : 'New ambulances go elsewhere; those already on the way still come'}</span>
        {problem && <span role="alert" className={css.problem}>{problem}</span>}
      </span>
      <button type="button" role="switch" aria-checked={accepting} aria-label="Accepting new patients"
              className={css.switch} disabled={busy || asking} onClick={accepting ? () => setAsking(true) : flip}>
        <span className={css.knob} />
      </button>
      {asking && (
        <div className={css.ask} role="alertdialog" aria-label="Go on diversion?">
          <strong>Go on diversion?</strong>
          <span>New ambulances will go to other hospitals until you switch back.</span>
          <div className={css.confirmButtons}>
            <button type="button" className="btn-primary" onClick={flip} autoFocus>Yes, go on diversion</button>
            <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
