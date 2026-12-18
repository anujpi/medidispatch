import { Copy, MapPin, Phone } from 'lucide-react'
import { getJson } from '../api/client'
import type { CaseInfo, MedicalRecordInfo, PatientInfo, UnitCard } from '../api/types'
import { usePolling } from '../api/usePolling'
import { NO_ALLERGIES, plate, telLink } from '../labels'
import css from './control.module.css'

/** The address as written, or else the coordinates: either can be copied to a crew. */
export function Address({ openCase: c }: { openCase: CaseInfo }) {
  const where = c.address ?? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}`
  return (
    <div className={`${css.address} ${c.address ? '' : css.dashed}`}>
      <MapPin size={18} aria-hidden="true" />
      <span>{where}
        {!c.address && <small>Address not on record. These are the coordinates.</small>}</span>
      <button type="button" className={`${css.btn} ${css.sm}`} aria-label={c.address ? 'Copy address' : 'Copy coordinates'}
              onClick={() => void navigator.clipboard?.writeText(where)}>
        <Copy size={14} aria-hidden="true" />Copy
      </button>
    </div>
  )
}

/** The patient's own number and their emergency contact. */
export function Calls({ openCase: c }: { openCase: CaseInfo }) {
  const patient = usePolling(`patient|${c.patientId}`,
    () => getJson<PatientInfo>(`/api/patients/${encodeURIComponent(c.patientId)}`), 60_000)
  const contact = patient.data?.emergencyContact
  return (
    <div className={css.calls}>
      {c.phone
        ? <a className={css.btn} href={telLink(c.phone)} title={c.phone}>
            <Phone size={16} aria-hidden="true" />Call {c.patientName?.split(' ')[0] ?? 'patient'}
          </a>
        : <span className={`${css.btn} ${css.off}`}>Phone not on record</span>}
      {contact && (
        <a className={css.btn} href={telLink(contact.phone)} title={contact.phone}>
          <Phone size={16} aria-hidden="true" />Call {contact.name.split(' ')[0]}
        </a>
      )}
    </div>
  )
}

/** A unit's connecting line; nothing until it has one. */
export function CallUnit({ unitId, small }: { unitId: string; small?: boolean }) {
  const card = usePolling(`card|${unitId}`, () => getJson<UnitCard>(`/api/units/${encodeURIComponent(unitId)}/card`), 60_000)
  const line = card.data?.connectLine
  if (!line) return null
  return (
    <a className={`${css.btn} ${small ? css.sm : ''}`} href={telLink(line)} title={line}>
      <Phone size={14} aria-hidden="true" />Call {plate(unitId)}
    </a>
  )
}

export function Allergy({ patientId }: { patientId: string }) {
  const record = usePolling(`record|${patientId}`,
    () => getJson<MedicalRecordInfo>(`/api/patients/${encodeURIComponent(patientId)}/record`), 60_000)
  const list = record.data?.allergies
  if (list?.length === 0) return <p className={css.dim}>{NO_ALLERGIES}</p>
  return (
    <p className={css.allergy}>
      {list
        ? `Allergic to ${list.map((a) => a.substance).join(', ')}`
        : record.error ? 'Allergies not available. Ask.' : 'Loading allergies'}
    </p>
  )
}
