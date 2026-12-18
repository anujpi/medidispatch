import { getJson } from '../api/client'
import { NO_ALLERGIES } from '../labels'
import type { MedicalRecordInfo } from '../api/types'
import { usePolling } from '../api/usePolling'
import css from './record.module.css'

/** The record changes rarely; asked again once a minute, not with every vitals poll. */
const RECORD_POLL_MS = 60_000

/**
 * What the crew and the hospital must know before they treat someone, in the order it matters: allergies first (the
 * only red here, and always a row, so "none recorded" is never mistaken for "not known"), a lowered oxygen target,
 * conditions, medicines, then the blood group. With {@code reports}, the patient's reports follow (the patient file).
 * Loading, nothing recorded and not reachable each read differently; the last two say to ask about allergies.
 */
export function PatientRecord({ patientId, reports, noAllergies }: {
  patientId: string
  reports?: boolean
  /** where the allergies already stand on their own above */
  noAllergies?: boolean
}) {
  const record = usePolling(`record|${patientId}`,
    () => getJson<MedicalRecordInfo>(`/api/patients/${encodeURIComponent(patientId)}/record`), RECORD_POLL_MS)

  if (!record.data) {
    return record.error
      ? <p className={css.note}>Record not available. Ask about allergies.</p>
      : <span className={css.skeleton} aria-busy="true" aria-label="Loading the medical record" />
  }
  const r = record.data
  const shownReports = reports ? r.reports : []
  if (r.allergies.length === 0 && r.conditions.length === 0 && r.medicines.length === 0 && !r.bloodGroup
      && !r.spo2TargetLowered && shownReports.length === 0) {
    return <p className={css.note}>Nothing on record. Ask about allergies.</p>
  }

  return (
    <dl className={css.record} aria-label="Medical record">
      {!noAllergies && <>
      <dt>Allergies</dt>
      <dd>
        {r.allergies.length === 0 && <span className={css.none}>{NO_ALLERGIES}</span>}
        {r.allergies.length > 0 && (
          <ul className={css.allergies}>
            {r.allergies.map((a) => (
              <li key={a.substance}><b>{a.substance}</b>{a.reaction && <span>, {a.reaction}</span>}</li>
            ))}
          </ul>
        )}
      </dd>
      </>}
      {r.spo2TargetLowered && (
        <>
          <dt>Oxygen</dt>
          <dd className={css.strong}>Keep SpO2 at 88 to 92%</dd>
        </>
      )}
      {r.conditions.length > 0 && (
        <>
          <dt>Conditions</dt>
          <dd><ul>{r.conditions.map((c) => <li key={c.name}>{c.name}{c.sinceYear && `, since ${c.sinceYear}`}</li>)}</ul></dd>
        </>
      )}
      {r.medicines.length > 0 && (
        <>
          <dt>Medicines</dt>
          <dd><ul>{r.medicines.map((m) => <li key={m.name}>{[m.name, m.dose, m.howOften].filter((x) => x).join(', ')}</li>)}</ul></dd>
        </>
      )}
      {r.bloodGroup && (
        <>
          <dt>Blood group</dt>
          <dd>{r.bloodGroup}</dd>
        </>
      )}
      {shownReports.length > 0 && (
        <>
          <dt>Reports</dt>
          <dd>
            <ul>
              {shownReports.map((p) => (
                <li key={p.title + p.date}>{p.title}{p.date && <span className={css.none}>, {day(p.date)}</span>}{p.finding && `: ${p.finding}`}</li>
              ))}
            </ul>
          </dd>
        </>
      )}
    </dl>
  )
}

// "2025-03-02" as "2 Mar 2025"
function day(isoDate: string): string {
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
