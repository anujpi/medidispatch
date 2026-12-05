import { Ambulance, HeartPulse, Stethoscope } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { ApiError, getJson } from '../api/client'
import type { HelpInfo, PatientInfo, ResourceType, VitalsReading } from '../api/types'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { ErrorPanel } from '../components/ErrorPanel'
import { VitalsGrid } from '../components/VitalsGrid'
import styles from './pages.module.css'
import css from './screens.module.css'

// GET /api/patients/{id}/help answers 404 when the patient has no open case: that is "all fine", not an error
async function helpOrNone(path: string): Promise<HelpInfo | null> {
  try {
    return await getJson<HelpInfo>(path)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

/**
 * The patient's own phone: whether help is needed, and when it is coming. With no open case, their latest vitals
 * and a reassuring line; with one, what is happening now (finding a unit, an ambulance coming in so many minutes,
 * the crew with them, on the way to hospital) and what to do while waiting. Everything comes from the patient's own
 * calls (SEC2b), never the whole city's live feed.
 */
export function PatientPage() {
  const { patientId = '' } = useParams()
  const id = encodeURIComponent(patientId)
  const { data, error, loading } = usePolling(
    patientId,
    () => Promise.all([
      getJson<PatientInfo>(`/api/patients/${id}`),
      helpOrNone(`/api/patients/${id}/help`),
      getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=1`),
    ]),
    5_000,
  )
  const [patient, help, vitals] = data ?? [null, null, []]

  return (
    <AppShell app="Patient" narrow>
      {error && <ErrorPanel error={error} notFound={`No patient with the id "${patientId}"`} />}
      {loading && !data && !error && <p className={styles.muted}>Loading</p>}
      {patient && (
        <div className={css.phone}>
          <p className={css.hello}>Hello, {(patient.name ?? patient.id).split(' ')[0]}</p>
          {!help && (
            <section className={`${styles.panel} ${css.allWell}`}>
              <HeartPulse size={24} className={styles.emptyIcon} aria-hidden="true" />
              <h1>Your readings look normal</h1>
              <p>Your sensor is watched around the clock. If something changes, help is sent to you automatically.</p>
            </section>
          )}
          {help && <HelpStatus help={help} />}
          <section className={styles.panel} aria-labelledby="my-vitals">
            <div className={styles.panelHead}><h2 id="my-vitals">Your vitals now</h2></div>
            <VitalsGrid latest={vitals.length > 0 ? vitals[vitals.length - 1] : null} size="small" />
          </section>
        </div>
      )}
    </AppShell>
  )
}

function HelpStatus({ help }: { help: HelpInfo }) {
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

/**
 * The patient's words for who is coming: "A nurse is coming to you", "The nurse is with you". An ambulance is "the
 * crew" once it is there. Before a unit is sent, just "help".
 */
function helperWords(type: ResourceType | undefined): { coming: string; here: string } {
  if (type === 'AMBULANCE_ALS' || type === 'AMBULANCE_BLS') {
    return { coming: 'An ambulance is coming to you', here: 'The crew is with you' }
  }
  if (type === 'NURSE') return { coming: 'A nurse is coming to you', here: 'The nurse is with you' }
  if (type === 'DOCTOR') return { coming: 'A doctor is coming to you', here: 'The doctor is with you' }
  return { coming: 'Help is coming to you', here: 'Help is with you' }
}
