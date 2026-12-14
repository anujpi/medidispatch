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
import { clockTime, telLink, years } from '../labels'
import styles from './pages.module.css'
import css from './screens.module.css'

/** How far back the trend lines go. */
const TREND_HOURS = 6
/** How often the vitals are asked for again; a wearable sends a reading every 30 s or so. */
const VITALS_POLL_MS = 15_000

const SEX: Record<string, string> = { FEMALE: 'female', MALE: 'male', OTHER: 'other' }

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

  return (
    <AppShell app={record.data?.name ?? 'Patient file'} up={up} wide>
      {record.error && <ErrorPanel error={record.error} notFound={`No patient with the id "${patientId}"`} />}
      {record.loading && !patient && !record.error && <p className={styles.muted}>Loading</p>}
      {patient && (
        <>
          <section className={css.banner} aria-label="Patient">
            <span className={css.avatar} aria-hidden="true">{initials(patient.name ?? patient.id)}</span>
            <div className={css.who}>
              <h1>{patient.name ?? patient.id}</h1>
              <span>
                {patient.age !== null ? `${years(patient.age)}${patient.sex ? ', ' + SEX[patient.sex] : ''}. ` : ''}
                Patient id {patient.id}
              </span>
            </div>
            {patient.emergencyContact && (
              <div className={css.contact}>
                <span>Emergency contact</span>
                <a href={telLink(patient.emergencyContact.phone)}>
                  <Phone size={14} aria-hidden="true" /> {patient.emergencyContact.name}, {patient.emergencyContact.phone}
                </a>
              </div>
            )}
          </section>

          <div className={css.columns}>
            <div className={css.mainColumn}>
              <section className={styles.panel} aria-labelledby="vitals-title">
                <div className={styles.panelHead}>
                  <h2 id="vitals-title">Vitals now</h2>
                  <News2Chip patientId={patient.id} />
                  <span className={styles.panelMeta}>
                    {latest ? `Last reading ${clockTime(latest.timeStamp)}. Lines show the last ${TREND_HOURS} hours.`
                      : `No readings in the last ${TREND_HOURS} hours`}
                  </span>
                </div>
                {vitals.error && <div className={styles.panelBody}><ErrorPanel error={vitals.error} /></div>}
                <VitalsGrid latest={latest} history={history} patientId={patient.id} />
              </section>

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
            </aside>
          </div>
        </>
      )}
    </AppShell>
  )
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase()
}
