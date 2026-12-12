import { useState } from 'react'
import { CircleCheck, Phone } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { getJson, postJson, problemText, putJson } from '../api/client'
import { HandoverView } from '../components/Handover'
import type { FacilityInfo, InboundPatient } from '../api/types'
import { usePolling } from '../api/usePolling'
import { ConnectionBadge } from '../components/ConnectionBadge'
import { AppShell } from '../components/AppShell'
import { ErrorPanel } from '../components/ErrorPanel'
import { PatientRecord } from '../components/PatientRecord'
import { TriageTag } from '../components/TriageTag'
import { VitalsGrid } from '../components/VitalsGrid'
import { NEED, NEWS2_BANDS, UNIT_TYPE, ageSex, plate, clockTime } from '../labels'
import { News2Chip } from '../control/News2Chip'
import styles from './pages.module.css'
import css from './screens.module.css'

/** How often the pre-alert is asked for again. */
const HOSPITAL_POLL_MS = 5_000

/**
 * A hospital's arrivals board: who it is, a switch for diversion, and every patient on the way in, soonest first,
 * each with a large countdown, what they need, the unit bringing them and their latest vitals. Asked for every
 * 5 seconds, not from the whole-city live feed: after the login a hospital may only see its own patients.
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
  const hospital = data?.facility ?? null
  const inbound = data?.arrivals ?? []

  return (
    // "Live" while the last ask answered; the time says how old the board is
    <AppShell app="Hospital" wide headerEnd={<ConnectionBadge connected={!!data && !error} />}>
      {error && <ErrorPanel error={error} notFound={`No hospital with the id "${facilityId}"`} />}
      {loading && !data && !error && <p className={styles.muted}>Loading</p>}
      {hospital && (
        <>
          <div className={css.titleRow}>
            <div className={styles.pageHeader}>
              <h1>{hospital.name}</h1>
              <div className={styles.facts}>
                {hospital.phone && (
                  <a className={styles.fact} href={`tel:${hospital.phone.replace(/\s/g, '')}`}>
                    <Phone size={14} className={styles.factIcon} aria-hidden="true" />
                    {hospital.phone}
                  </a>
                )}
                {hospital.capabilities.length > 0 && (
                  <span className={styles.chips} aria-label="Specialties">
                    {hospital.capabilities.map((c) => <span key={c} className={styles.chip}>{NEED[c]}</span>)}
                  </span>
                )}
              </div>
            </div>
            <DiversionSwitch hospital={hospital} fetched={data} />
          </div>

          <section aria-labelledby="arrivals-title" className={css.arrivals}>
            <div className={css.sectionHead}>
              <h2 id="arrivals-title">On the way to you</h2>
              <span className={styles.count}>{inbound.length}</span>
              <span className={styles.panelMeta}>Soonest first. Vitals as last sent by the patient's sensor. {NEWS2_BANDS}{data && ` Updated ${clockTime(new Date(data.fetchedAt))}.`}</span>
            </div>
            {inbound.length === 0 && (
              <div className={`${styles.panel} ${styles.empty}`}>
                <CircleCheck size={22} className={styles.emptyIcon} aria-hidden="true" />
                <strong>No patients on the way</strong>
                <span>When an ambulance sets off towards you, the patient appears here with an arrival time.</span>
              </div>
            )}
            {inbound.map((p) => <Arrival key={p.tripId} patient={p} fetchedAt={data?.fetchedAt ?? 0} />)}
          </section>
        </>
      )}
    </AppShell>
  )
}

// one patient on the way: a large countdown, then who, why, and their vitals; the clock time counts from the fetch
function Arrival({ patient: p, fetchedAt }: { patient: InboundPatient; fetchedAt: number }) {
  const arrivesAt = new Date(fetchedAt + p.etaMinutes * 60_000)
  return (
    <article className={`${css.arrival} ${p.band === 'CRITICAL' ? css.arrivalCritical : ''}`}
             aria-label={`${p.patientName ?? p.patientId}, arriving in ${p.etaMinutes} minutes`}>
      <div className={css.eta}>
        <span className={css.etaLabel}>Arrives in</span>
        <span className={css.etaValue}>{p.etaMinutes}<small>min</small></span>
        <span className={css.etaLabel}>at {clockTime(arrivesAt)}</span>
      </div>
      <div className={css.arrivalBody}>
        <div className={css.arrivalWho}>
          <TriageTag band={p.band} />
          <News2Chip patientId={p.patientId} />
          <h3><Link to={`patients/${encodeURIComponent(p.patientId)}`}>{p.patientName ?? p.patientId}</Link></h3>
          {p.age !== null && <span className={styles.muted}>{ageSex(p.age, p.sex)}</span>}
          <span className={css.arrivalUnit}>{plate(p.unitId)}, {UNIT_TYPE[p.unitType]}, {p.distanceKm.toFixed(1)} km away</span>
        </div>
        {p.needs.length > 0
          ? <p className={css.arrivalNeeds}>Needs {p.needs.map((n) => NEED[n].toLowerCase()).join(' and ')} care</p>
          : <p className={css.arrivalNoNeeds}>No special care asked for</p>}
        <div className={css.arrivalRecord}><PatientRecord patientId={p.patientId} /></div>
        <VitalsGrid latest={p.latestVitals} size="small" patientId={p.patientId} />
        <HandoverView tripId={p.tripId} />
        <Received tripId={p.tripId} name={p.patientName ?? p.patientId} />
      </div>
    </article>
  )
}

// the hospital has the patient: the trip ends, the case closes and the crew is free. It cannot be taken back, so it
// asks first; the card leaves the board on the next refresh
function Received({ tripId, name }: { tripId: string; name: string }) {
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
    return <p className={css.receivedDone} role="status">Received. The crew is free for the next call.</p>
  }
  return (
    <div className={css.receivedRow}>
      {!asking && (
        <button type="button" className={css.confirmYes} onClick={() => setAsking(true)}>Patient received</button>
      )}
      {asking && (
        <div className={css.confirm} role="alertdialog" aria-label={`Received ${name}?`}>
          <strong>Received {name}?</strong>
          <span>This ends the ambulance's trip, closes the case and frees the crew.</span>
          <div className={css.confirmButtons}>
            <button type="button" className={css.confirmYes} disabled={busy} onClick={receive} autoFocus>
              {busy ? 'Saving…' : 'Yes, received'}
            </button>
            <button type="button" className={css.confirmNo} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
      {problem && <p role="alert" className={css.switchProblem}>{problem}</p>}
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
    <div className={`${css.switchBox} ${accepting ? '' : css.switchBoxOff}`}>
      <span className={css.switchText}>
        <strong>{accepting ? 'Accepting patients' : 'On diversion'}</strong>
        <span>{accepting ? 'Ambulances are sent here as usual' : 'New ambulances go elsewhere; those already on the way still come'}</span>
        {problem && <span role="alert" className={css.switchProblem}>{problem}</span>}
      </span>
      <button type="button" role="switch" aria-checked={accepting} aria-label="Accepting new patients"
              className={css.switch} disabled={busy || asking} onClick={accepting ? () => setAsking(true) : flip}>
        <span className={css.knob} />
      </button>
      {asking && (
        <div className={css.confirm} role="alertdialog" aria-label="Go on diversion?">
          <strong>Go on diversion?</strong>
          <span>New ambulances will go to other hospitals until you switch back.</span>
          <div className={css.confirmButtons}>
            <button type="button" className={css.confirmYes} onClick={flip} autoFocus>Yes, go on diversion</button>
            <button type="button" className={css.confirmNo} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
