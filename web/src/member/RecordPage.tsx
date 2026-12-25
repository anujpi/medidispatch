import { ChevronLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { getJson } from '../api/client'
import type { PersonRecord } from '../api/people'
import type { PatientInfo } from '../api/types'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { MemberShell } from './MemberShell'
import { Bindu } from '../components/bindu/Bindu'
import member from './member.module.css'
import css from './settings.module.css'

/**
 * What the crew sees: the member's own health record, read only (the app cannot change it yet). Opened from Settings.
 */
export function RecordPage() {
  const { patientId = '' } = useParams()
  const id = encodeURIComponent(patientId)
  const { data, error } = usePolling(patientId, () => Promise.all([
    getJson<PatientInfo>(`/api/patients/${id}`),
    getJson<PersonRecord>(`/api/patients/${id}/record`),
  ]), 60_000)
  const [me, record] = data ?? [null, null]
  const list = (items: string[]) => items.join(', ') || 'None recorded'
  const rows: [string, string][] = me && record ? [
    ['Name', me.name ?? 'Not recorded'],
    ['Age', me.age != null ? String(me.age) : 'Not recorded'],
    ['Blood group', record.bloodGroup ?? 'Not recorded'],
    ['Allergies', list(record.allergies.map((a) => a.substance))],
    ['Conditions', list(record.conditions.map((c) => c.name))],
    ['Medicines', record.medicines.map((m) => [m.name, m.dose, m.howOften].filter((x) => x).join(', ')).join('\n') || 'None recorded'],
  ] : []

  return (
    <MemberShell patientId={patientId}>
      <div className={member.top}>
        <Link viewTransition to={`/patient/${id}/settings`} aria-label="Back to Settings"><ChevronLeft size={22} aria-hidden="true" /></Link>
        <h1 className={member.title}>What the crew sees</h1>
        <Bindu pose="glasses" size={48} place="settings" />
      </div>
      {error && <ErrorPanel error={error} home={`/patient/${id}`} />}
      {!data && !error && <p>Loading</p>}
      {rows.length > 0 && (
        <dl className={css.record}>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      <p>These can't be changed in the app yet. If something is wrong, tell the crew when they arrive.</p>
    </MemberShell>
  )
}
