import { useRef, useState } from 'react'
import { Phone } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { getJson, postJson, problemText, putJson } from '../api/client'
import type { FacilityInfo, InboundPatient, UnitInfo, UnitStatus } from '../api/types'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { Bindu } from '../components/bindu/Bindu'
import { ConnectionBadge } from '../components/ConnectionBadge'
import { ErrorPanel } from '../components/ErrorPanel'
import { HandoverView } from '../components/Handover'
import { PatientRecord } from '../components/PatientRecord'
import { TriageTag } from '../components/TriageTag'
import { VitalsGrid } from '../components/VitalsGrid'
import { News2Chip } from '../control/News2Chip'
import { NEED, NEWS2_BANDS, UNIT_TYPE, ageSex, plate, clockSeconds, clockTime, telLink } from '../labels'
import css from './hospital.module.css'

/** How often the pre-alert is asked for again. */
const HOSPITAL_POLL_MS = 5_000

/** A hospital's own units change less often than its arrivals. */
const UNITS_POLL_MS = 15_000

const UNIT_STATE: Record<UnitStatus, string> = { AVAILABLE: 'Free', ASSIGNED: 'On a trip', OFFLINE: 'Offline' }

/**
 * A hospital's arrivals board: who it is, a switch for diversion, every patient on the way in (soonest first) on the
 * left with the hospital's own units under them, and the picked one large on the right (the soonest until one is
 * picked). Asked for every 5 seconds, not from the whole-city live feed: a hospital may only see its own patients.
 */
export function HospitalPage() {
  const { facilityId = '' } = useParams()
  const id = encodeURIComponent(facilityId)
  const { data, error, loading } = usePolling(
    facilityId,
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

  const pick = (tripId: string) => {
    setPicked(tripId)
    detail.current?.scrollIntoView?.({ block: 'nearest' })   // on a phone the large view is below the list
  }

  return (
    // "Live" while the last ask answered; the time says how old the board is
    <AppShell app="Hospital" wide headerEnd={<ConnectionBadge connected={!!data && !error} />}>
      {error && <ErrorPanel error={error} notFound={`No hospital with the id "${facilityId}"`} />}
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

          <div className={css.board}>
            <section className={css.list} aria-labelledby="arrivals-title">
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
            </section>

            <div className={css.detail} ref={detail}>
              {shown ? (
                <Arrival key={shown.tripId} patient={shown} fetchedAt={fetchedAt} onAsk={() => setPicked(shown.tripId)} />
              ) : (
                <div className={`${css.panel} ${css.empty}`}>
                  <Bindu pose="sleep" size={144} />
                  <h2>No patients on the way</h2>
                  <p>When an ambulance sets off towards you, the patient appears here with an arrival time.</p>
                </div>
              )}
            </div>

            {units.data && units.data.length > 0 && <Units units={units.data} />}
          </div>
        </>
      )}
    </AppShell>
  )
}

// the countdown; the clock time counts from the fetch
function Eta({ patient: p, fetchedAt }: { patient: InboundPatient; fetchedAt: number }) {
  return (
    <span className={css.when}>
      <span className={css.min}>{p.etaMinutes}</span>
      <small>min, at {clockTime(new Date(fetchedAt + p.etaMinutes * 60_000))}</small>
    </span>
  )
}

function Needs({ patient: p }: { patient: InboundPatient }) {
  return p.needs.length > 0
    ? <span className={css.needs}>Needs {p.needs.map((n) => NEED[n].toLowerCase()).join(' and ')} care</span>
    : <span className={css.muted}>No special care asked for</span>
}

// the picked patient, large: countdown, who and why, what to know before treating them, vitals, handover
function Arrival({ patient: p, fetchedAt, onAsk }: { patient: InboundPatient; fetchedAt: number; onAsk: () => void }) {
  const name = p.patientName ?? p.patientId
  return (
    <article className={css.arrival} aria-label={`${name}, arriving in ${p.etaMinutes} minutes`}>
      <div className={`${css.panel} ${css.hero} ${p.band === 'CRITICAL' ? css.critical : ''}`}>
        <Eta patient={p} fetchedAt={fetchedAt} />
        <div>
          <h2>{name}</h2>
          <div className={css.tags}>
            <TriageTag band={p.band} />
            <News2Chip patientId={p.patientId} />
            <Needs patient={p} />
          </div>
          <div className={css.facts}>
            {p.age !== null && <span>{ageSex(p.age, p.sex)}</span>}
            <span>{plate(p.unitId)}, {UNIT_TYPE[p.unitType]}, {p.distanceKm.toFixed(1)} km away</span>
          </div>
        </div>
      </div>
      <div className={`${css.panel} ${css.record}`}><PatientRecord patientId={p.patientId} /></div>
      <div className={css.vitals}>
        {p.latestVitals && <p className={css.meta}>Vitals read {clockTime(p.latestVitals.timeStamp)}. {NEWS2_BANDS}</p>}
        <VitalsGrid latest={p.latestVitals} size="small" flags patientId={p.patientId} />
      </div>
      <div className={`${css.panel} ${css.handover}`}><HandoverView tripId={p.tripId} /></div>
      <Received tripId={p.tripId} patientId={p.patientId} name={name} onAsk={onAsk} />
    </article>
  )
}

function Units({ units }: { units: UnitInfo[] }) {
  const free = units.filter((u) => u.status === 'AVAILABLE').length
  return (
    <section className={`${css.panel} ${css.units}`} aria-labelledby="units-title">
      <div className={css.head}>
        <h2 id="units-title">Your units</h2>
        <span>{free} of {units.length} free</span>
      </div>
      <ul>
        {units.map((u) => (
          <li key={u.id}>
            <b>{plate(u.id)}</b>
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
        <Link className={css.btn} to={`patients/${encodeURIComponent(patientId)}`}>Open patient file</Link>
        {/* asking pins this patient, so a new soonest arrival cannot swap the question away */}
        <button type="button" className={`${css.btn} ${css.primary}`} onClick={() => { onAsk(); setAsking(true) }}>
          Patient received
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
      <button type="button" className={css.btn} onClick={() => setAsking(false)}>Cancel</button>
      <button type="button" className={`${css.btn} ${css.primary}`} disabled={busy} onClick={receive} autoFocus>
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
            <button type="button" className={`${css.btn} ${css.primary}`} onClick={flip} autoFocus>Yes, go on diversion</button>
            <button type="button" className={css.btn} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
