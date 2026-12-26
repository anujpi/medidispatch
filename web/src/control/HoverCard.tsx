import { Ambulance, HeartPulse, Hospital, Phone, Plus, Stethoscope } from 'lucide-react'
import { getJson } from '../api/client'
import type { CaseInfo, FacilityInfo, LiveSnapshot, MedicalRecordInfo, News2Info, UnitCard } from '../api/types'
import { usePolling } from '../api/usePolling'
import { TriageTag } from '../components/TriageTag'
import { BAND, NEED, caseStatus, STAFF_ROLE, TRIP_STATUS, UNIT_TYPE, clockTime, minutesBetween, personLine, plate } from '../labels'
import { contactProblem, unitProblem, type ContactProblem } from './contact'
import css from './hover.module.css'
import type { Anchor, HoverTarget } from './hoverState'

const CARD_WIDTH = 300
const GAP = 8

/**
 * The hover card: who or what a map marker (or fleet row) is and how to reach it. A unit's card is asked from the
 * service (its people, vehicle and connecting line are not in the live feed); a hospital's and a case's are built
 * from the live picture, plus the patient's allergies and NEWS2 score. The only numbers shown are a unit's
 * connecting line and a hospital's public desk: personal phones never reach this screen.
 */
export function HoverCard({ target, snapshot, onEnter, onLeave }: {
  target: HoverTarget
  snapshot: LiveSnapshot
  onEnter: () => void
  onLeave: () => void
}) {
  let body = null
  let label = ''
  if (target.kind === 'unit') {
    body = <UnitBody unitId={target.id} problem={unitProblem(snapshot, target.id)} />
    label = `Unit ${target.id}`
  } else if (target.kind === 'facility') {
    const f = snapshot.facilities.find((one) => one.id === target.id)
    if (f) {
      body = <FacilityBody facility={f} snapshot={snapshot} />
      label = f.name
    }
  } else {
    const c = snapshot.openCases.find((one) => one.id === target.id)
    if (c) {
      body = <CaseBody openCase={c} snapshot={snapshot} />
      label = c.patientName ?? c.patientId
    }
  }
  if (body === null) {
    return null          // the hospital or case is gone from the live picture
  }
  return (
    <div className={css.card} style={placement(target.anchor)} role="region" aria-label={label}
         onMouseEnter={onEnter} onMouseLeave={onLeave}>
      {body}
    </div>
  )
}

// above the anchor when there is room, else below; never off the sides of the window
function placement(a: Anchor): React.CSSProperties {
  const left = Math.min(Math.max(a.x - CARD_WIDTH / 2, GAP), window.innerWidth - CARD_WIDTH - GAP)
  if (a.top > 320) {
    return { left, bottom: window.innerHeight - a.top + GAP, width: CARD_WIDTH }
  }
  return { left, top: a.bottom + GAP, width: CARD_WIDTH }
}

function UnitBody({ unitId, problem }: { unitId: string; problem: ContactProblem | null }) {
  const { data: card, error } = usePolling(unitId, () => getJson<UnitCard>(`/api/units/${unitId}/card`), 10_000)
  if (!card) {
    return <p className={css.small}>{error ? 'Could not load this unit.' : 'Loading…'}</p>
  }
  const icon = card.type === 'DOCTOR' ? <Stethoscope size={20} aria-hidden="true" />
    : card.type === 'NURSE' ? <HeartPulse size={20} aria-hidden="true" />
      : <Ambulance size={20} aria-hidden="true" />
  const alone = card.type === 'NURSE' || card.type === 'DOCTOR'
  const person = alone && card.staff.length > 0 ? card.staff[0] : null
  const role = card.trip?.role
  const state = card.status === 'ASSIGNED' ? (role === 'SUPPORT' ? 'Helping' : role === 'BACKUP' ? 'Backup' : 'On a trip')
    : card.status === 'AVAILABLE' ? 'Free' : 'Offline'
  const tone = card.status === 'ASSIGNED' ? css.busy : card.status === 'AVAILABLE' ? css.free : css.off
  return (
    <>
      <div className={css.head}>
        <span className={`${css.icon} ${tone}`}>{icon}</span>
        <div className={css.title}>
          <strong>{person ? person.name : plate(card.id)}</strong>
          <span className={css.sub}>
            {person
              ? [plate(card.id), person.qualification].filter((x) => x).join(', ')
              : [UNIT_TYPE[card.type], card.vehicleNumber].filter((x) => x).join(', ')}
          </span>
        </div>
        <span className={`${css.chip} ${tone}`}>{state}</span>
      </div>
      {card.trip && <TripLine trip={card.trip} />}
      {problem && <p className={css.lost}><strong>{problem.title}.</strong> {problem.lines[0]}</p>}
      {!card.trip && card.baseName && card.status === 'AVAILABLE' && (
        <p className={css.small}>Waiting at <strong>{card.baseName}</strong>.</p>
      )}
      {!alone && card.staff.length > 0 && (
        <div className={css.block}>
          <span className={css.label}>On board</span>
          {card.staff.map((s) => (
            <span key={s.name + s.role} className={css.small}><strong>{s.name}</strong>, {STAFF_ROLE[s.role]}</span>
          ))}
        </div>
      )}
      <CallLine line={card.connectLine} note={alone && person ? `Connects to ${person.name.split(' ')[0]}`
        : 'Connects to whoever is on board'} />
      <p className={css.foot}>
        {[card.baseName && !alone ? `Based at ${card.baseName}` : null,
          card.tripsToday === 1 ? '1 trip today' : `${card.tripsToday} trips today`,
          card.lastProblem ? `${card.lastProblem.status === 'FAILED' ? 'Broke down' : 'Did not answer'} ${
            dayWord(card.lastProblem.startedAt)}` : null,
        ].filter((x) => x).join('. ')}
      </p>
    </>
  )
}

function TripLine({ trip }: { trip: NonNullable<UnitCard['trip']> }) {
  const who = trip.patientName ?? 'a patient'
  if (trip.hospitalName && trip.status === 'TRANSPORTING') {
    return <p className={css.small}>Taking <strong>{who}</strong> to <strong>{trip.hospitalName}</strong>.</p>
  }
  const band = trip.band ? `, ${BAND[trip.band].toLowerCase()}` : ''
  if (trip.role === 'SUPPORT') {
    return <p className={css.small}>First on the scene for <strong>{who}</strong>{band}. {TRIP_STATUS[trip.status]}.</p>
  }
  if (trip.role === 'BACKUP') {
    return <p className={css.small}>Backup, going to <strong>{who}</strong>{band}. {TRIP_STATUS[trip.status]}.</p>
  }
  return <p className={css.small}>Going to <strong>{who}</strong>{band}. {TRIP_STATUS[trip.status]}.</p>
}

function FacilityBody({ facility: f, snapshot }: { facility: FacilityInfo; snapshot: LiveSnapshot }) {
  const hospital = f.kind === 'HOSPITAL'
  let coming = 0
  for (const t of snapshot.activeTrips) {
    if (t.status === 'TRANSPORTING' && t.hospitalId === f.id) coming++
  }
  let fleet = 0
  let free = 0
  for (const u of snapshot.units) {
    if (u.baseId === f.id) {
      fleet++
      if (u.status === 'AVAILABLE') free++
    }
  }
  const treats = f.capabilities.map((c) => NEED[c]).join(', ')
  return (
    <>
      <div className={css.head}>
        <span className={`${css.icon} ${css.free}`}>
          {hospital ? <Hospital size={20} aria-hidden="true" /> : <Plus size={20} aria-hidden="true" />}
        </span>
        <div className={css.title}>
          <strong>{f.name}</strong>
          <span className={css.sub}>{hospital ? `Hospital${treats ? ': ' + treats : ''}` : 'Clinic'}</span>
        </div>
        {hospital && (
          <span className={`${css.chip} ${f.accepting ? css.free : css.off}`}>
            {f.accepting ? 'Accepting' : 'On diversion'}
          </span>
        )}
      </div>
      <p className={css.small}>
        {hospital && <><strong>{coming === 1 ? '1 patient' : `${coming} patients`}</strong> coming in. </>}
        {fleet === 0 ? 'No units based here.' : `${free} of its ${fleet} ${fleet === 1 ? 'unit' : 'units'} free.`}
      </p>
      {f.phone && <CallLine line={f.phone} note={hospital ? 'Emergency desk' : 'Front desk'} />}
    </>
  )
}

function CaseBody({ openCase: c, snapshot }: { openCase: CaseInfo; snapshot: LiveSnapshot }) {
  const record = usePolling(`record|${c.patientId}`,
    () => getJson<MedicalRecordInfo>(`/api/patients/${c.patientId}/record`), 30_000)
  const news2 = usePolling(`news2|${c.patientId}`,
    () => getJson<News2Info>(`/api/patients/${c.patientId}/news2`), 15_000)
  let coming: string | null = null
  for (const t of snapshot.activeTrips) {
    if (t.caseId === c.id && t.role === 'PRIMARY') {
      const problem = contactProblem(snapshot, t)
      coming = `${plate(t.unitId)} ${TRIP_STATUS[t.status].toLowerCase()}${problem ? `, ${problem.short}` : ''}`
    }
  }
  const waited = minutesBetween(c.openedAt, snapshot.at)
  const allergies = record.data ? record.data.allergies.map((a) => a.substance) : []
  return (
    <>
      <div className={css.head}>
        <div className={css.title}>
          <strong>{personLine(c.patientName, c.patientId, c.age, c.sex)}</strong>
          <span className={css.sub}>{caseStatus(c, snapshot.activeTrips)}, opened {clockTime(c.openedAt)}</span>
        </div>
        <TriageTag band={c.band} waiting={c.status === 'ALERTED'} />
      </div>
      <p className={css.small}>
        {news2.data && (news2.data.scored === false ? <>under 16, no NEWS2, </> : <>NEWS2 <strong>{news2.data.score}</strong>, </>)}
        {c.status === 'ALERTED' ? 'waiting' : 'open'} {waited} min, {coming ?? 'no unit yet'}
      </p>
      {allergies.length > 0 && <p className={css.allergy}>Allergic to {allergies.join(', ')}</p>}
      <p className={css.foot}>Click to open the case</p>
    </>
  )
}

function CallLine({ line, note }: { line: string | null; note: string }) {
  if (!line) {
    return <p className={css.foot}>No connecting line yet</p>
  }
  return (
    <a className={css.line} href={`tel:${line.replace(/\s/g, '')}`}>
      <Phone size={16} aria-hidden="true" />
      <span className={css.lineText}><strong>{line}</strong><span>{note}</span></span>
    </a>
  )
}

// "today", "yesterday" or "3 days ago", by Bengaluru days
function dayWord(iso: string): string {
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const then = Date.parse(day(new Date(iso)))
  const now = Date.parse(day(new Date()))
  const days = Math.round((now - then) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}
