import { useEffect, useRef, useState } from 'react'
import { MessageSquare, MoreHorizontal, Phone, X } from 'lucide-react'
import { Link } from 'react-router'
import { thread } from '../api/chat'
import { getJson, postJson } from '../api/client'
import type { CaseInfo, LiveSnapshot, TripInfo, UnitCard, VitalsReading } from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { usePolling } from '../api/usePolling'
import { tripsOf } from '../api/trips'
import { ChatPanel } from '../components/ChatPanel'
import { HandoverView } from '../components/Handover'
import { journeyStep } from '../components/journey'
import { Plate } from '../components/Plate'
import { VitalsGrid } from '../components/VitalsGrid'
import { NEED, TRIP_STATUS, UNIT_TYPE, caseStatus, clockTime, minutesBetween, plate, telLink } from '../labels'
import { Allergy, Address, Calls } from './caseParts'
import type { Panel } from './context'
import css from './control.module.css'
import { contactProblem } from './contact'
import { ContactBox } from './ContactBox'
import { Tag } from './Mark'
import { News2Chip } from './News2Chip'
import { canCancel, canSend, primaryOf } from './recommend'
import { openFor, watchingOrder } from './order'
import { SendRecommended } from './SendRecommended'
import { useCall } from './useCall'

/**
 * The picked case in the right column, shaped by where it is: no unit yet, the send button first; a unit coming, that
 * unit; on the way to hospital, the handover and "Patient received"; only watched, two ways to cancel it and see the
 * next. On a short screen, and in the last two, the chat opens in place of the details.
 */
export function CaseDetail({ snapshot, openCase: c, stale, onClose, onPick, open, chatOnly, setChat }: {
  snapshot: LiveSnapshot
  openCase: CaseInfo
  stale: boolean
  onClose: () => void
  onPick: (caseId: string | null) => void
  open: (panel: Panel) => void
  /** the chat was asked for: on a short screen it takes the details' place */
  chatOnly: boolean
  setChat: (chat: boolean) => void
}) {
  const chat = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (chatOnly) chat.current?.querySelector('input')?.focus()
  }, [chatOnly])
  // the case's own unit first, then its backup, then the ones supporting it
  const trips = tripsOf(snapshot, c.id)
  const primary = primaryOf(snapshot, c.id)
  const transporting = primary?.status === 'TRANSPORTING'
  const watched = c.status === 'MONITORING'
  const needsSend = canSend(c) && !primary
  // it had no unit when it was opened here and has one now
  const [hadNone] = useState(!primary)
  const hospital = snapshot.facilities.find((f) => f.id === primary?.hospitalId)
  const units = trips.length > 0 && (
    <ul className={css.plainList}>
      {trips.map((t) => (
        <UnitOnCase key={t.id} trip={t} snapshot={snapshot} openCase={c} stale={stale}
                    onMore={() => open({ kind: 'service', unitId: t.unitId })} />
      ))}
    </ul>
  )
  return (
    <aside className={`${css.pane} ${css.right} ${transporting || watched ? css.tuck : ''} ${chatOnly ? css.chatOnly : ''}`}
           aria-labelledby="detail-title">
      <div className={css.titleRow}>
        <h2 id="detail-title">{c.patientName ?? c.patientId}</h2>
        <Tag band={c.band} />
        <News2Chip patientId={c.patientId} />
        <button type="button" className={css.icon} aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </div>
      <div className={css.subRow}>
        <p className={css.soft}>
          <span>{c.age !== null ? `${c.age}${c.sex ? ', ' + c.sex.toLowerCase() : ''}` : 'Age not on record'}</span>
          {', opened '}{clockTime(c.openedAt)}, {stale && 'at least '}{openFor(minutesBetween(c.openedAt, snapshot.at))} ago.{' '}
          <span>{watched ? 'Being watched' : caseStatus(c, trips)}</span>
        </p>
        <Link to={`/control/patients/${encodeURIComponent(c.patientId)}`} className={css.link}>Patient file</Link>
      </div>
      {!watched && <Progress openCase={c} primary={primary} />}
      <div className={`${css.scroll} ${css.details}`}>
        {needsSend && (
          <SendRecommended key={c.id} snapshot={snapshot} openCase={c} stale={stale}
                           onOthers={() => open({ kind: 'send', caseId: c.id })} />
        )}
        {hadNone && primary && <p className={css.sent} role="status">{plate(primary.unitId)} sent</p>}
        {!needsSend && units}
        {transporting && hospital?.phone && (
          <a className={css.btn} href={telLink(hospital.phone)} title={hospital.phone}>
            <Phone size={16} aria-hidden="true" />Call the hospital
          </a>
        )}
        {transporting && <HandoverView tripId={primary.id} />}
        {!transporting && <Calls openCase={c} />}
        {!transporting && <Address openCase={c} />}
        <Allergy patientId={c.patientId} />
        <LatestVitals patientId={c.patientId} now={snapshot.at} stale={stale} />
        {needsSend && units}
        {watched && <CancelNext snapshot={snapshot} openCase={c} stale={stale} onPick={onPick} />}
        {canCancel(c) && !watched && (
          <div className={css.row}>
            {canSend(c) && primary && (
              <button type="button" className={`${css.btn} ${css.grow}`} disabled={stale}
                      onClick={() => open({ kind: 'send', caseId: c.id })}>Send a different unit<kbd aria-hidden="true">S</kbd></button>
            )}
            <button type="button" className={`${css.btn} ${css.danger} ${primary ? '' : css.grow}`} disabled={stale}
                    onClick={() => open({ kind: 'cancel', caseId: c.id })}>Cancel case<kbd aria-hidden="true">C</kbd></button>
          </div>
        )}
      </div>
      {transporting && <Received key={primary.id} trip={primary} stale={stale} />}
      {c.urgentMessage && !chatOnly && <UrgentLine caseId={c.id} />}
      <button type="button" className={`${css.btn} ${css.chatToggle}`} onClick={() => setChat(!chatOnly)}>
        <MessageSquare size={16} aria-hidden="true" />
        {chatOnly ? 'Back to the case' : c.urgentMessage ? 'Open chat, urgent message' : 'Open chat'}
      </button>
      <div ref={chat} className={css.chat}>
        <ChatPanel key={c.id} caseId={c.id} as="CONTROL" off={stale ? 'Sending is off until the feed is back' : undefined} />
      </div>
    </aside>
  )
}

const STEPS = ['Opened', 'Unit sent', 'On scene', 'To hospital', 'Received']

// where the case is, in five steps; a time only where the service tells one
function Progress({ openCase: c, primary }: { openCase: CaseInfo; primary: TripInfo | undefined }) {
  const now = journeyStep(c.status, primary?.status) ?? 0
  const at = [c.openedAt, primary?.assignedAt]
  return (
    <ol className={css.progress} aria-label="Progress">
      {STEPS.map((step, i) => (
        <li key={step} data-state={i < now ? 'done' : i === now ? 'now' : 'next'} aria-current={i === now ? 'step' : undefined}>
          {step}{at[i] && i <= now && <small>{clockTime(at[i])}</small>}
        </li>
      ))}
    </ol>
  )
}

// the hospital has the patient: the same as the crew's complete, asked for here
function Received({ trip, stale }: { trip: TripInfo; stale: boolean }) {
  const call = useCall()
  return (
    <div className={css.received}>
      <p className={css.dim}>Only once the hospital has the patient. This closes the case and frees {plate(trip.unitId)}.</p>
      {call.error && <p role="alert" className={css.error}>{call.error}</p>}
      <button type="button" className={`${css.btn} ${css.primary} ${css.big}`} disabled={stale || call.busy}
              onClick={() => call.run(() => postJson(`/api/trips/${encodeURIComponent(trip.id)}/received`, {}))}
              onKeyDown={(e) => { if (e.repeat) e.preventDefault() }}>
        Patient received
      </button>
    </div>
  )
}

const CLOSING = ['readings are normal again', 'spoke to the family']

// a watched case: cancel it, the button's words kept as the reason, and go on to the next one
function CancelNext({ snapshot, openCase: c, stale, onPick }: {
  snapshot: LiveSnapshot; openCase: CaseInfo; stale: boolean; onPick: (caseId: string | null) => void
}) {
  const call = useCall(() => {
    const list = watchingOrder(snapshot.openCases)
    const at = list.findIndex((one) => one.id === c.id)
    onPick((list[at + 1] ?? list[at - 1])?.id ?? null)
  })
  return (
    <div className={css.stack}>
      <h3>Close this case and show the next</h3>
      {CLOSING.map((words) => (
        <button key={words} type="button" className={`${css.btn} ${css.big}`} disabled={stale || call.busy}
                onClick={() => call.run(() => postJson(`/api/cases/${encodeURIComponent(c.id)}/cancel`,
                  { reason: words[0].toUpperCase() + words.slice(1) }))}>
          Cancel: {words}
        </button>
      ))}
      <p className={css.dim}>The words on the button are kept as the reason. A later reading can open a new case.</p>
      {call.error && <p role="alert" className={css.error}>{call.error}</p>}
    </div>
  )
}

// on a short screen the chat is closed: its newest urgent line still shows
function UrgentLine({ caseId }: { caseId: string }) {
  const chat = usePolling(`urgent|${caseId}`, () => thread(caseId, 0), 5_000)
  const message = chat.data?.messages.filter((m) => m.urgent).pop()
  if (!message) return null
  return <p className={css.urgentLine} title={message.text}>{message.name}: {message.text}</p>
}

// the newest reading of the last hour, asked every 15 s
function LatestVitals({ patientId, now, stale }: { patientId: string; now: string; stale: boolean }) {
  const vitals = usePolling(`latest|${patientId}`,
    () => getJson<VitalsReading[]>(`/api/patients/${encodeURIComponent(patientId)}/vitals?hours=1`), 15_000)
  const readings = vitals.data ?? []
  const latest = readings.length > 0 ? readings[readings.length - 1] : null
  return (
    <div>
      <VitalsGrid latest={latest} size="small" patientId={patientId} />
      {latest && (
        <p className={stale ? css.warn : css.dim}>
          Read {clockTime(latest.timeStamp)}, {minutesBetween(latest.timeStamp, now)} min ago{stale && '. This screen has stopped updating'}
        </p>
      )}
    </div>
  )
}

function UnitOnCase({ trip, snapshot, openCase, stale, onMore }: {
  trip: TripInfo; snapshot: LiveSnapshot; openCase: CaseInfo; stale: boolean; onMore: () => void
}) {
  const unit = snapshot.units.find((u) => u.id === trip.unitId)
  const toHospital = trip.status === 'TRANSPORTING'
  const hospital = snapshot.facilities.find((f) => f.id === trip.hospitalId)
  const target = toHospital ? hospital : openCase
  const card = usePolling(`card|${trip.unitId}`,
    () => getJson<UnitCard>(`/api/units/${encodeURIComponent(trip.unitId)}/card`), 60_000)
  const line = card.data?.connectLine
  const problem = contactProblem(snapshot, trip)
  // an ETA from a position we no longer get would be made up
  const noPosition = problem !== null && problem.kind !== 'still'
  const minutes = useDriveMinutes(trip.id + '|' + trip.status,
    unit && trip.status !== 'ARRIVED' ? [unit.latitude, unit.longitude] : null,
    target ? [target.latitude, target.longitude] : null)
  return (
    <li className={css.box}>
      <div className={css.line}>
        <Plate id={trip.unitId} />
        {unit && <span className={css.soft}>{UNIT_TYPE[unit.type]}</span>}
        {trip.role === 'SUPPORT' && <span className={css.plain}>Support</span>}
        {trip.role === 'BACKUP' && <span className={css.plain}>Backup</span>}
        {trip.status !== 'ARRIVED' && (noPosition
          ? <span className={`${css.eta} ${css.etaUnknown}`} role="img" aria-label="No live position" title="No live position">?</span>
          : <span className={css.eta} title="Estimated drive time">
              {minutes === null ? '…' : <><b>{minutes}</b><small>min</small></>}
            </span>
        )}
      </div>
      <div className={css.line}>
        <span className={css.soft}>{toHospital && hospital ? `To ${hospital.name}` : TRIP_STATUS[trip.status]}</span>
        {toHospital && trip.needs.length > 0 && <span className={css.soft}>needs {trip.needs.map((n) => NEED[n]).join(', ')}</span>}
        {toHospital && hospital && <span className={css.soft}>{hospital.accepting ? 'The hospital is accepting' : 'The hospital is on diversion'}</span>}
        {unit?.driverName && <span className={css.soft}>{unit.driverName}</span>}
      </div>
      {problem && <ContactBox problem={problem} />}
      {!problem && trip.role === 'PRIMARY' && (trip.status === 'ASSIGNED' || trip.status === 'EN_ROUTE') && (
        <p className={css.dim}>You are alerted if the crew does not answer or stops moving.</p>
      )}
      <div className={css.row}>
        {line
          ? <a className={`${css.btn} ${css.sm} ${css.grow}`} href={telLink(line)}>
              <Phone size={14} aria-hidden="true" />Call {plate(trip.unitId)} <span className={css.soft}>{line}</span>
            </a>
          : <span className={`${css.dim} ${css.grow}`}>No connecting line yet</span>}
        {!toHospital && (
          <button type="button" className={css.icon} disabled={stale} onClick={onMore}
                  aria-label={`Take ${plate(trip.unitId)} out of service`} title="Take out of service">
            <MoreHorizontal size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  )
}
