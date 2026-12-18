import { useState } from 'react'
import { Phone } from 'lucide-react'
import { useParams } from 'react-router'
import { getJson } from '../api/client'
import type { PatientInfo, VitalsReading } from '../api/types'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { ErrorPanel } from '../components/ErrorPanel'
import { News2Chip } from '../control/News2Chip'
import { PatientRecord } from '../components/PatientRecord'
import { VitalsGrid } from '../components/VitalsGrid'
import { ageSex, clockTime, telLink } from '../labels'
import styles from './pages.module.css'
import css from './screens.module.css'

/** How far back the trend lines go. */
const TREND_HOURS = 6
/** How often the vitals are asked for again; a wearable sends a reading every 30 s or so. */
const VITALS_POLL_MS = 15_000

/**
 * A hospital's copy of the patient file: who the patient is and how to reach their family, the vital signs with their
 * trend, and the medical record. The control room has its own ({@code control/CaseFile}), with the live case.
 */
export function PatientFilePage() {
  const { patientId = '', facilityId = '' } = useParams()
  const up = { to: `/hospital/${encodeURIComponent(facilityId)}`, label: 'Hospital' }
  const id = encodeURIComponent(patientId)
  const record = usePolling(`patient|${patientId}`, () => getJson<PatientInfo>(`/api/patients/${id}`), 60_000)
  const vitals = usePolling(`vitals|${patientId}`,
    () => getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=${TREND_HOURS}`), VITALS_POLL_MS)

  const patient = record.data
  const history = vitals.data ?? []
  const latest = history.length > 0 ? history[history.length - 1] : null
  // the age of the reading counts from the answer, not from a clock read while drawing
  const [now] = useState(() => Date.now())
  const ago = latest ? Math.max(0, Math.round((now - new Date(latest.timeStamp).getTime()) / 60_000)) : 0

  return (
    <AppShell app={record.data?.name ?? 'Patient file'} up={up} wide>
      {record.error && <ErrorPanel error={record.error} notFound={`No patient with the id "${patientId}"`} />}
      {record.loading && !patient && !record.error && <p className={styles.muted}>Loading</p>}
      {patient && (
        <>
          <section className={css.banner} aria-label="Patient">
            <h1>{patient.name ?? patient.id}</h1>
            <span className={css.facts}>
              {patient.age !== null ? `${ageSex(patient.age, patient.sex)}` : ''}
              <span className={css.pid}>Patient id {patient.id}</span>
            </span>
            <News2Chip patientId={patient.id} />
          </section>

          <div className={css.columns}>
            <div className={css.mainColumn}>
              <section className={styles.panel} aria-labelledby="vitals-title">
                <div className={styles.panelHead}>
                  <h2 id="vitals-title">Vitals now</h2>
                  <span className={styles.panelMeta}>
                    {latest ? `${clockTime(latest.timeStamp)}, ${ago} min ago. Lines show the last ${TREND_HOURS} hours.`
                      : `No readings in the last ${TREND_HOURS} hours`}
                  </span>
                </div>
                {vitals.error && <div className={styles.panelBody}><ErrorPanel error={vitals.error} /></div>}
                <VitalsGrid latest={latest} history={history} patientId={patient.id} />
              </section>
              {patient.emergencyContact && (
                <section className={css.contactCard} aria-label="Emergency contact">
                  <div>
                    <span>Emergency contact</span>
                    <strong>{patient.emergencyContact.name}</strong>
                  </div>
                  <a className="btn-secondary" href={telLink(patient.emergencyContact.phone)}>
                    <Phone size={16} aria-hidden="true" /> {patient.emergencyContact.phone}
                  </a>
                </section>
              )}
            </div>

            <aside className={css.sideColumn}>
              <section className={styles.panel} aria-labelledby="record-title">
                <div className={styles.panelHead}>
                  <h2 id="record-title">Medical record</h2>
                </div>
                <div className={styles.panelBody}>
                  <PatientRecord patientId={patient.id} reports />
                </div>
              </section>
              <p className={css.careNote}>
                You can read this file for 30 days after an ambulance brought a patient to you. Every look is logged.
              </p>
            </aside>
          </div>
        </>
      )}
    </AppShell>
  )
}
