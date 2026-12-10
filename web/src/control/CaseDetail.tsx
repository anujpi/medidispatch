import { X } from 'lucide-react'
import { Link } from 'react-router'
import { getJson } from '../api/client'
import type { CaseInfo, LiveSnapshot, RiskBand, TripInfo, VitalsReading } from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { usePolling } from '../api/usePolling'
import { TriageTag } from '../components/TriageTag'
import { VitalsGrid } from '../components/VitalsGrid'
import { NEED, caseStatus, TRIP_STATUS, UNIT_TYPE, clockTime, minutesBetween, plate, years } from '../labels'
import type { LatLon } from '../map/routes'
import styles from '../pages/pages.module.css'
import css from './control.module.css'
import { ChatPanel } from '../components/ChatPanel'
import chat from '../components/chat.module.css'
import { CaseActions, OutOfService } from './CaseActions'
import { News2Chip } from './News2Chip'

// what the service sends first for each urgency (LadderResponseDecider)
const SENT_FOR: Record<RiskBand, string> = { CRITICAL: 'ALS ambulance', HIGH: 'ambulance', MEDIUM: 'nurse', LOW: 'unit' }

/**
 * The picked case, as a drawer over the map (Esc or the cross closes it), its chat always at the bottom: who the patient is, how long they have waited, and every unit on the
 * case with where it is heading, when it should get there, and how to call its driver. The dispatcher's overrides
 * (send a unit or a different one, cancel, take a unit out of service) are here too.
 */
export function CaseDetail({ snapshot, openCase, onClose }: {
  snapshot: LiveSnapshot
  openCase: CaseInfo
  onClose: () => void
}) {
  const c = openCase
  // the case's own unit first, then the ones supporting it
  const trips = snapshot.activeTrips.filter((t) => t.caseId === c.id)
    .sort((a, b) => (a.role === 'PRIMARY' ? 0 : 1) - (b.role === 'PRIMARY' ? 0 : 1))
  const waited = minutesBetween(c.openedAt, snapshot.at)
  return (
    <aside className={css.detail} aria-labelledby="detail-title">
      <div className={css.detailHead}>
        <h2 id="detail-title">{c.patientName ?? c.patientId}</h2>
        <TriageTag band={c.band} waiting={c.status === 'ALERTED'} />
        <News2Chip patientId={c.patientId} />
        <button type="button" className={`${css.iconButton} ${css.close}`} aria-label="Close" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className={css.detailBody}>
      <dl className={`${styles.details} ${css.detailFacts}`}>
        <dt>Patient</dt>
        <dd>{c.age !== null ? `${years(c.age)}${c.sex ? ', ' + c.sex.toLowerCase() : ''}` : 'Unknown'}</dd>
        <dt>Status</dt>
        <dd>{caseStatus(c, trips)}</dd>
        <dt>Opened</dt>
        <dd>{clockTime(c.openedAt)} <span className={styles.muted}>({waited} min ago)</span></dd>
      </dl>
      <h3 className={css.detailSub}>Vitals now</h3>
      <LatestVitals patientId={c.patientId} />
      <p className={css.fileLink}><Link to={`/control/patients/${encodeURIComponent(c.patientId)}`}>Open patient file</Link></p>
      <h3 className={css.detailSub}>Units</h3>
      {trips.length === 0 && (
        <p className={css.detailNote}>No unit yet. The nearest free {SENT_FOR[c.band]} is sent as soon as one is available.</p>
      )}
      <ul className={css.units}>
        {trips.map((t) => <UnitOnCase key={t.id} trip={t} snapshot={snapshot} openCase={c} />)}
      </ul>
      <CaseActions key={c.id} snapshot={snapshot} openCase={c} />
      </div>
      <div className={css.detailChat}>
        <h3 className={css.detailSub}>Chat</h3>
        <div className={chat.box}>
          <ChatPanel key={c.id} caseId={c.id} as="CONTROL" />
        </div>
      </div>
    </aside>
  )
}

function UnitOnCase({ trip, snapshot, openCase }: { trip: TripInfo; snapshot: LiveSnapshot; openCase: CaseInfo }) {
  const unit = snapshot.units.find((u) => u.id === trip.unitId)
  const toHospital = trip.status === 'TRANSPORTING'
  const hospital = snapshot.facilities.find((f) => f.id === trip.hospitalId)
  const target = toHospital ? hospital : openCase
  return (
    <li className={css.unitRow}>
      <div className={css.unitLine}>
        <span className={styles.strong}>{plate(trip.unitId)}</span>
        {unit && <span className={styles.muted}>{UNIT_TYPE[unit.type]}</span>}
        {trip.role === 'SUPPORT' && <span className={styles.chip}>Support</span>}
        {unit && target && (
          <Eta tripKey={trip.id + '|' + trip.status} from={[unit.latitude, unit.longitude]}
               to={[target.latitude, target.longitude]} />
        )}
      </div>
      <div className={css.unitMeta}>
        {toHospital && hospital ? `To ${hospital.name}` : TRIP_STATUS[trip.status]}
        {toHospital && trip.needs.length > 0 && <>, needs {trip.needs.map((n) => NEED[n]).join(', ')}</>}
      </div>
      {unit?.driverName && (
        // the name only: personal phones no longer leave the service; the unit's connecting line comes with the
        // hover card (GET /api/units/{id}/card)
        <span className={css.driver}>{unit.driverName}</span>
      )}
      {!toHospital && <OutOfService unitId={trip.unitId} />}
    </li>
  )
}

// the newest reading of the last hour, asked every 15 s
function LatestVitals({ patientId }: { patientId: string }) {
  const vitals = usePolling(`latest|${patientId}`,
    () => getJson<VitalsReading[]>(`/api/patients/${encodeURIComponent(patientId)}/vitals?hours=1`), 15_000)
  const readings = vitals.data ?? []
  return <VitalsGrid latest={readings.length > 0 ? readings[readings.length - 1] : null} size="small" patientId={patientId} />
}

// the drive time to where the unit is going
function Eta({ tripKey, from, to }: { tripKey: string; from: LatLon; to: LatLon }) {
  const minutes = useDriveMinutes(tripKey, from, to)
  return (
    <span className={css.eta} title="Estimated drive time">
      {minutes === null ? '…' : <><span className={styles.time}>{minutes}</span><span className={styles.timeUnit}>min</span></>}
    </span>
  )
}
