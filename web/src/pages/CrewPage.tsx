import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, Check, ChevronLeft, FileText, MessageCircle, Navigation, Phone, WifiOff } from 'lucide-react'
import { useParams } from 'react-router'
import { crewQuick, sendChat } from '../api/chat'
import { getJson, postJson, problemText } from '../api/client'
import type {
  Capability, CaseInfo, CrewBackup, FacilityInfo, MedicalRecordInfo, News2Info, PatientInfo, TripInfo, UnitCard, UnitInfo,
  VitalsReading,
} from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { Bindu, type BinduPose } from '../components/bindu/Bindu'
import { ChatPanel } from '../components/ChatPanel'
import { ErrorPanel } from '../components/ErrorPanel'
import { HandoverForm } from '../components/Handover'
import { PatientRecord } from '../components/PatientRecord'
import { Plate } from '../components/Plate'
import { VitalsGrid } from '../components/VitalsGrid'
import {
  BAND, NEED, NO_ALLERGIES, STAFF_ROLE, UNIT_TYPE, ageSex, clockTime, directions, isAmbulance, personLine, plate, telLink, whyHospital,
} from '../labels'
import { HelpMap } from '../member/HelpMap'
import { alertNewCall, deviceStatus, spo2Line, useCrewPosition, useWakeLock } from './crewDevice'
import { SwipeToFinish } from './SwipeToFinish'
import css from './crew.module.css'

/** How often the crew's call is asked for again. Every step is safe to repeat, so a quick poll is harmless. */
const CREW_POLL_MS = 3_000

/** How long "Accept the call" can be taken back. */
export const UNDO_MS = 3000

const NEEDS: Capability[] = ['CARDIAC', 'STROKE', 'TRAUMA', 'PAEDIATRIC']

interface Call {
  unit: UnitInfo
  trip: TripInfo | null
  patientCase: CaseInfo | null
  hospital: FacilityInfo | null
  vitals: VitalsReading[]
  /** the second unit sent to this call, while the main crew is still driving to the patient */
  backup: CrewBackup | null
}

// the unit, its trip (204 = none), the trip's case and, while transporting, its hospital; then the latest vitals
async function loadCall(unitId: string): Promise<Call> {
  const id = encodeURIComponent(unitId)
  const unit = await getJson<UnitInfo>(`/api/units/${id}`)
  const trip = (await getJson<TripInfo | undefined>(`/api/units/${id}/trip`)) ?? null
  if (!trip) return { unit, trip: null, patientCase: null, hospital: null, vitals: [], backup: null }
  const patientCase = await getJson<CaseInfo>(`/api/cases/${encodeURIComponent(trip.caseId)}`)
  const hospital = trip.hospitalId ? await getJson<FacilityInfo>(`/api/facilities/${encodeURIComponent(trip.hospitalId)}`) : null
  const vitals = await getJson<VitalsReading[]>(`/api/patients/${encodeURIComponent(patientCase.patientId)}/vitals?hours=1`)
  // a failed ask is "no second unit": the call screen never breaks over it
  const backup = drivingToPatient(trip)
    ? await getJson<CrewBackup | undefined>(`/api/units/${id}/backup`).then((b) => b ?? null, () => null)
    : null
  return { unit, trip, patientCase, hospital, vitals, backup }
}

/** The main unit on its way to the patient: the only trip a second unit is sent to back up. */
function drivingToPatient(trip: TripInfo): boolean {
  return trip.role === 'PRIMARY' && (trip.status === 'ASSIGNED' || trip.status === 'EN_ROUTE')
}

/**
 * The crew's phone (design boards Crew*): one screen per moment of a call, and one next step on each. Waiting, a new
 * call, accept (with a few seconds to undo), the drive, on scene, what the patient needs, the drive to hospital with
 * the handover, and done; off duty when the unit is out of service. Every step is safe to repeat, and nothing says
 * "sent" or "saved" unless the service answered.
 */
export function CrewPage() {
  const { unitId = '' } = useParams()
  const id = encodeURIComponent(unitId)
  const { data, error, loading } = usePolling(`crew|${unitId}`, () => loadCall(unitId), CREW_POLL_MS)
  // both asked while there is signal, so they are still here without it
  const card = usePolling(`card|${unitId}`, () => getJson<UnitCard>(`/api/units/${id}/card`), 30_000)
  const control = usePolling('control-room', () => getJson<{ phone: string | null }>('/api/control-room'), 60_000)

  // a call is over when this phone finished it, or a ride to hospital left the list (the hospital received them)
  const [done, setDone] = useState<{ id: string; seen: boolean; confirmed?: boolean } | null>(null)
  const [riding, setRiding] = useState<string | null>(null)
  if (data) {
    const now = data.trip?.status === 'TRANSPORTING' ? data.trip.id : null
    if (data.trip && now !== riding) setRiding(now)
    if (!data.trip && riding) {
      if (done?.id !== riding) setDone({ id: riding, seen: false, confirmed: true })
      setRiding(null)
    }
  }

  const offline = !!data && !!error?.unreachable
  const phone = control.data?.phone ?? null
  // the last answer may still hold the trip just finished
  const trip = data?.trip && data.trip.id !== done?.id ? data.trip : null
  // while a call is on: the screen stays awake and the position goes to the control room every few seconds
  const awake = useWakeLock(!!data && data.unit.status !== 'OFFLINE')
  const positionHint = useCrewPosition(unitId, !!trip)

  return (
    <AppShell app="Crew" narrow>
      {error && !offline && <ErrorPanel error={error} notFound={`No unit with the id "${unitId}"`} />}
      {loading && !data && !error && (
        <div className={css.screen} aria-busy="true" aria-label="Loading your call">
          <span className={`${css.skeleton} ${css.skeletonTop}`} />
          <span className={`${css.skeleton} ${css.skeletonMap}`} />
          <span className={`${css.skeleton} ${css.skeletonTop}`} />
        </div>
      )}
      {trip && positionHint && <p role="alert" className={css.problem}>{positionHint}</p>}
      {data && (trip && data.patientCase
        ? <CallScreen key={trip.id} call={data} trip={trip} patient={data.patientCase} offline={offline}
                      controlPhone={phone} awake={awake} onFinished={() => setDone({ id: trip.id, seen: false })} />
        : (
          <div className={css.screen}>
            <Top unit={data.unit} state={data.unit.status === 'OFFLINE' ? 'Off duty' : 'Free'} />
            {offline && <NoNet phone={phone} />}
            {data.unit.status === 'OFFLINE' ? <OffDuty unitId={unitId} />
              : done && !done.seen ? <Done unit={data.unit} confirmed={!!done.confirmed} onReady={() => setDone({ ...done, seen: true })} />
                : <Waiting unit={data.unit} card={card.data} awake={awake} />}
          </div>
        ))}
    </AppShell>
  )
}

/** The line every call state shares: how a new call will reach this phone. */
function Device({ awake }: { awake: boolean }) {
  return <p className={css.device}><Bell size={16} aria-hidden="true" />{deviceStatus(awake)}</p>
}

/** The unit's plate and type, with its state on the right (a free or off-duty unit). */
function Top({ unit, state }: { unit: UnitInfo; state: 'Free' | 'Off duty' }) {
  return (
    <div className={css.top}>
      <Plate id={unit.id} label={`Unit ${unit.id.toUpperCase()}`} />
      <span>{UNIT_TYPE[unit.type]}</span>
      <span className={`${css.pill} ${css.topEnd}`} data-state={state}><span className={css.dot} />{state}</span>
    </div>
  )
}

function NoNet({ phone, toPatient }: { phone: string | null; toPatient?: boolean }) {
  return (
    <>
      <div className={css.net} role="alert">
        <WifiOff size={28} aria-hidden="true" />
        <div>
          <h2>No internet</h2>
          <p>Your steps can't be sent. Call the control room and tell them where you are.</p>
          {toPatient && <p>The control room can't see you and may send a second ambulance. Keep going.</p>}
          <p>This screen comes back by itself when the connection does.</p>
        </div>
      </div>
      {phone && <a className={`btn-primary ${css.act}`} href={telLink(phone)}><Phone size={22} aria-hidden="true" />Call the control room</a>}
    </>
  )
}

/** Told to the main crew when a second unit was sent to their call: what happened, and to keep going. */
function SecondSent({ backup, stillLost, patientName }: { backup: CrewBackup; stillLost: boolean; patientName: string }) {
  const eta = backup.etaMinutes
  return (
    <>
      <div className={css.second} role="status">
        {stillLost ? <WifiOff size={24} aria-hidden="true" /> : <Check size={24} aria-hidden="true" />}
        <div>
          <h2>{stillLost ? 'The control room has lost contact with you' : "You're back. Control can see you."}</h2>
          <p>{stillLost ? `${plate(backup.unitId)} was also sent to ${patientName}.`
            : `While you were out of contact, ${plate(backup.unitId)} was also sent to ${patientName}.`}</p>
          <p><b>Keep going. Whoever arrives first takes the case.</b></p>
        </div>
      </div>
      <p className={css.alsoLine}>
        <Plate id={backup.unitId} size="sm" label={`Unit ${plate(backup.unitId)}`} />
        {eta == null ? 'Also on the way' : `Also on the way, about ${Math.max(1, eta)} min`}
      </p>
    </>
  )
}

function Waiting({ unit, card, awake }: { unit: UnitInfo; card: UnitCard | null; awake: boolean }) {
  const pose = unit.type === 'NURSE' ? 'nurse' : unit.type === 'DOCTOR' ? 'doctor' : 'driver'
  // a row only when there is something to say: a nurse on foot has no vehicle number
  return (
    <>
      <Device awake={awake} />
      <div className={css.calm}>
        <Bindu pose={pose} size={112} place="crew" label="Play with Bindu" />
        <h1>No call right now</h1>
        <p className={css.lead}>The next one shows up here with sound and vibration. You can lock the phone.</p>
      </div>
      {card && (
        <dl className={css.facts}>
          {card.vehicleNumber && <div><dt>Vehicle</dt><dd>{card.vehicleNumber}</dd></div>}
          {card.baseName && <div><dt>Based at</dt><dd>{card.baseName}</dd></div>}
          {card.staff?.length > 0 && (
            <div><dt>On board</dt><dd>{card.staff.map((s) => `${s.name}, ${STAFF_ROLE[s.role]}`).join('. ')}</dd></div>
          )}
          <div><dt>Calls today</dt><dd>{card.tripsToday}</dd></div>
        </dl>
      )}
    </>
  )
}

function Done({ unit, confirmed, onReady }: { unit: UnitInfo; confirmed: boolean; onReady: () => void }) {
  return (
    <>
      <div className={css.calm}>
        <Bindu pose="party" size={144} place="crew" label="Play with Bindu" />
        <h1 className={css.hero}>Call finished</h1>
        {confirmed && <p className={css.saved} role="status"><Check size={20} aria-hidden="true" />Hospital confirmed</p>}
        <p className={css.lead}>Thank you. {isAmbulance(unit.type) ? 'Your ambulance is' : 'You are'} free for the next call.</p>
      </div>
      <button type="button" className={`btn-primary ${css.act}`} onClick={onReady}>Ready for the next call</button>
    </>
  )
}

// out of service (a missed call, a breakdown, or the control room's doing): nothing is sent until the crew says so
function OffDuty({ unitId }: { unitId: string }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const ready = () => {
    setBusy(true)
    setProblem(null)
    postJson(`/api/units/${encodeURIComponent(unitId)}/back-in-service`).then(
      () => {},   // the next poll shows the unit free
      (e: unknown) => { setBusy(false); setProblem(problemText(e)) },
    )
  }
  return (
    <>
      <div className={css.calm}>
        <Bindu pose="sleep" size={96} place="crew" label="Play with Bindu" />
        <h1>You're off duty</h1>
        <p className={css.lead}>No calls are sent to you until you say you're ready.</p>
      </div>
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <button type="button" className={`btn-primary ${css.act}`} disabled={busy} onClick={ready}>{busy ? 'Sending…' : 'Ready again'}</button>
    </>
  )
}

type View = 'main' | 'patient' | 'needs' | 'handover' | 'chat'

/** Under 16: a child, as the service counts it (paediatric care, no NEWS2). */
const isChild = (c: CaseInfo) => c.age != null && c.age < 16

const first = (name: string) => name.split(' ')[0]

function CallScreen({ call, trip, patient, offline, controlPhone, awake, onFinished }: {
  call: Call; trip: TripInfo; patient: CaseInfo; offline: boolean; controlPhone: string | null; awake: boolean
  onFinished: () => void
}) {
  const { unit, hospital } = call
  const patientId = encodeURIComponent(patient.patientId)
  const info = usePolling(`patient|${patientId}`, () => getJson<PatientInfo>(`/api/patients/${patientId}`), 60_000)
  const record = usePolling(`allergies|${patientId}`,
    () => getJson<MedicalRecordInfo>(`/api/patients/${patientId}/record`), 60_000)
  const news2 = usePolling(`crew-news2|${patientId}`, () => getJson<News2Info>(`/api/patients/${patientId}/news2`), 30_000)

  // a new call (this screen is made once per trip): chime and buzz so it is noticed in a pocket
  useEffect(() => {
    if (trip.status === 'ASSIGNED') alertNewCall()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // where the crew is within the call; a new trip status starts from its main screen with nothing pending
  const fresh = { status: trip.status, view: 'main' as View, busy: false, accepting: false, problem: null as string | null }
  const [ui, setUi] = useState(fresh)
  if (ui.status !== trip.status) setUi(fresh)
  const show = (view: View) => setUi((u) => ({ ...u, view, problem: null }))

  // a child needs paediatric care, ticked already (the service adds it anyway)
  const [needs, setNeeds] = useState<Capability[]>(isChild(patient) ? ['PAEDIATRIC'] : [])
  const [handover, setHandover] = useState<{ unsaved: boolean; savedAt: string | null }>({ unsaved: false, savedAt: null })
  const [treat, setTreat] = useState<{ open: boolean; reason: string }>({ open: false, reason: '' })
  const [chat, setChat] = useState({ latest: 0, read: 0 })
  const unread = ui.view !== 'chat' && chat.latest > chat.read
  if (ui.view === 'chat' && chat.read !== chat.latest) setChat({ ...chat, read: chat.latest })

  const toHospital = trip.status === 'TRANSPORTING'
  const target = toHospital ? hospital : patient
  const minutes = useDriveMinutes(`${trip.id}|${toHospital ? 'h' : 'p'}`,
    [unit.latitude, unit.longitude], target ? [target.latitude, target.longitude] : null)

  // busy stays on after a yes until the next poll shows the new status, so two taps never send a step twice
  const run = (step: string, body?: unknown, after?: () => void) => {
    setUi((u) => ({ ...u, accepting: false, busy: true, problem: null }))
    postJson(`/api/trips/${encodeURIComponent(trip.id)}/${step}`, body).then(
      () => after?.(),
      (e: unknown) => setUi((u) => ({ ...u, busy: false, problem: problemText(e) })),
    )
  }
  // there is no un-accept in the service, so Undo is a short wait before the accept is sent
  // (leaving the page in that wait still sends it: the tap meant yes)
  const acceptTimer = useRef(0)
  const accept = () => {
    setUi((u) => ({ ...u, accepting: true, problem: null }))
    acceptTimer.current = window.setTimeout(() => run('accept'), UNDO_MS)
  }
  const undo = () => {
    window.clearTimeout(acceptTimer.current)
    setUi((u) => ({ ...u, accepting: false }))
  }

  const ambulance = isAmbulance(unit.type)
  const toPatient = ambulance && drivingToPatient(trip)
  const transports = trip.role === 'PRIMARY' && ambulance   // only ambulances take a patient to hospital
  const writes = trip.role === 'PRIMARY' && (trip.status === 'ARRIVED' || toHospital)
  const who = patient.patientName ?? patient.patientId
  const line = personLine(patient.patientName, patient.patientId, patient.age, patient.sex)
  const scored = news2.data && news2.data.scored !== false ? news2.data : null
  const contact = info.data?.emergencyContact ?? null
  const latest = call.vitals.length > 0 ? call.vitals[call.vitals.length - 1] : null
  const vitals = <VitalsGrid latest={latest} size="small" flags patientId={patient.patientId} />

  // allergies: said only once they are known. "Loading" is never shown as if it were a clinical answer
  const allergyText = record.data
    ? (record.data.allergies.length > 0
      ? `Allergy: ${record.data.allergies.map((a) => a.substance).join(', ')}`
      : `${NO_ALLERGIES}. Ask.`)
    : record.error ? 'Allergies not available. Ask.' : null
  const conditionNames = record.data?.conditions.map((c) => c.name).join(', ') ?? ''
  const spo2 = latest ? spo2Line(latest.spo2, record.data?.spo2TargetLowered === true, patient.sex) : null

  /** how sick, first: band, NEWS2, and the oxygen number big (with its plain words when the target is lowered) */
  const triage = (withSpo2: boolean) => (
    <>
      <div className={css.triage}>
        <span className={css.band} data-band={patient.band}>{BAND[patient.band]}</span>
        {scored && <span className={css.news}>NEWS2 {scored.score}</span>}
        {withSpo2 && spo2 && <span className={css.spo2} data-bad={spo2.bad}>{spo2.value}</span>}
      </div>
      {withSpo2 && spo2?.note && <p className={css.spo2Words} data-bad={spo2.bad}>{spo2.note}</p>}
    </>
  )
  /** what the patient has, one line, above any control that acts on them */
  const strip = (allergyText || conditionNames) && (
    <p className={css.conditions}>
      {conditionNames && `${conditionNames}. `}{allergyText && <b>{allergyText}</b>}
    </p>
  )
  const maps = (label = 'Open in Maps') => target && (
    <a className="btn-secondary" href={directions(target.latitude, target.longitude)} target="_blank" rel="noreferrer">
      <Navigation size={20} aria-hidden="true" />{label}
    </a>
  )
  const ring = (number: string, label: string) => (
    <a className="btn-secondary" href={telLink(number)}><Phone size={20} aria-hidden="true" />{label}</a>
  )
  const to = (view: View, label: string, icon: ReactNode, style = 'btn-secondary') => (
    <button type="button" className={style} onClick={() => show(view)}>{icon}{label}</button>
  )
  const detailsButton = to('patient', 'Patient', <FileText size={20} aria-hidden="true" />)
  const handoverButton = (label: string, style?: string) => to('handover', label, <FileText size={20} aria-hidden="true" />, style)
  const eta = (
    <p className={css.eta}>
      <b>{minutes ?? '…'}</b>
      <span>min by road, siren on</span>
    </p>
  )
  const map = (
    <div className={css.map}>
      <HelpMap crew home={[patient.latitude, patient.longitude]} unit={[unit.latitude, unit.longitude]}
               hospital={hospital ? [hospital.latitude, hospital.longitude] : null} riding={toHospital}
               minutes={minutes} glideMs={CREW_POLL_MS} />
    </div>
  )
  const address = patient.address && <p className={css.where}>{patient.address}</p>
  const problem = ui.problem && <p role="alert" className={css.problem}>{ui.problem}</p>
  // what a crew that is not the main unit is told about the others on the way
  const others = trip.role === 'SUPPORT' ? <p className={css.note}>You are the first responder; an ambulance is also coming.</p>
    : trip.role === 'BACKUP' ? (
      <p className={css.note}>
        You are the backup. Contact with the first crew was lost, but they may still arrive. Whoever reaches the patient
        first takes the case.
      </p>
    ) : null
  // no hospital for a High or Critical patient is a decision others may ask about: it needs a reason, kept in the case chat
  const serious = patient.band === 'HIGH' || patient.band === 'CRITICAL'
  const treatHere = () => {
    const reason = treat.reason.trim()
    if (!serious) { run('complete', undefined, onFinished); return }
    setUi((u) => ({ ...u, busy: true, problem: null }))
    sendChat(trip.caseId, `Treated here, no hospital. Reason: ${reason}`).then(
      () => run('complete', undefined, onFinished),
      (e: unknown) => setUi((u) => ({ ...u, busy: false, problem: problemText(e) })),
    )
  }
  // a slide: finishing cannot be undone, so a pocket tap must not do it (a plain button is there for screen readers)
  const slide = (label: string, onDone: () => void, name?: string) => (
    <SwipeToFinish key={ui.problem ?? ''} label={label} name={name} busy={ui.busy} onDone={onDone} />
  )
  const finish = (label: string) => slide(label, () => run('complete', undefined, onFinished))
  const head = (title: string, sub: string) => (
    <div className={css.head}>
      <button type="button" className={css.back} aria-label="Back" onClick={() => show('main')}>
        <ChevronLeft size={24} aria-hidden="true" />
      </button>
      <div>
        <h1>{title}</h1>
        <span>{sub}</span>
      </div>
      <span className={css.topEnd}><Bindu pose={pose} size={40} place="crew" urgent /></span>
    </div>
  )

  // the header of every live state: the plate, what is happening, Bindu small off to the side, Chat
  const stateName = { ASSIGNED: 'New call', EN_ROUTE: 'To patient', ARRIVED: 'On scene', TRANSPORTING: 'To hospital' } as const
  const pose: BinduPose = toHospital ? 'hug' : trip.status === 'ARRIVED' ? (unit.type === 'NURSE' ? 'nurse' : 'doctor')
    : trip.status === 'EN_ROUTE' ? 'steer' : 'driver'
  const header = (
    <div className={css.top}>
      <Plate id={unit.id} label={`Unit ${unit.id.toUpperCase()}`} />
      <span className={css.state}>{stateName[trip.status as keyof typeof stateName] ?? 'On a trip'}</span>
      <span className={css.topEnd}>
        <Bindu pose={pose} size={40} place="crew" urgent />
        {trip.status !== 'ASSIGNED' && (
          <button type="button" className={`btn-secondary ${css.chatBtn} ${unread ? css.unread : ''}`} onClick={() => show('chat')}>
            <MessageCircle size={20} aria-hidden="true" />{unread ? 'Chat, new message' : 'Chat'}
          </button>
        )}
      </span>
    </div>
  )

  function main(): ReactNode {
    // without internet: what was last known, the ways to ring someone, and no step that would pretend to be sent
    if (offline && !ui.accepting) {
      return (
        <>
          <NoNet phone={controlPhone} toPatient={toPatient} />
          {problem}
          {triage(true)}
          <div>
            <h2 className={css.patientName}>{line}</h2>
            {address}
            {strip}
          </div>
          {map}
          {maps()}
          {patient.phone && ring(patient.phone, `Call ${first(who)}`)}
          {contact && ring(contact.phone, `Call ${first(contact.name)}`)}
        </>
      )
    }
    switch (trip.status) {
      case 'ASSIGNED':
        return (
          <>
            <Device awake={awake} />
            <div role="alert" className={css.group}>
              {triage(false)}
              <div>
                <h1 className={css.patientName}>{line}</h1>
                {strip}
              </div>
              {vitals}
              {spo2?.note && <p className={css.spo2Words} data-bad={spo2.bad}>{spo2.value}, {spo2.note.toLowerCase()}</p>}
              <p className={css.note}>{patient.askedForHelp ? 'They asked for help.' : 'Their readings turned dangerous.'}</p>
              {eta}
              {address}
            </div>
            {others}
            {map}
            <div className={css.foot}>
              {problem}
              {ui.accepting ? (
                <div className={css.undo} role="status">
                  <span>Accepting the call</span>
                  <div className={css.meter} aria-hidden="true"><div style={{ animationDuration: `${UNDO_MS}ms` }} /></div>
                  <button type="button" className="btn-secondary" onClick={undo}>Undo</button>
                  <p className={css.small}>After 3 seconds the call is sent and the driving screen opens. Undo holds it back.</p>
                </div>
              ) : (
                <button type="button" className={`btn-primary ${css.act}`} disabled={ui.busy} onClick={accept}>
                  <Check size={22} aria-hidden="true" />{ui.busy ? 'Sending…' : 'Accept the call'}
                </button>
              )}
            </div>
          </>
        )
      case 'EN_ROUTE':
        return (
          <>
            {triage(true)}
            <div>
              <h1 className={css.patientName}>{line}</h1>
              {spo2?.note && <p className={css.spo2Words} data-bad={spo2.bad}>{spo2.note}</p>}
              {strip}
              {address}
            </div>
            {others}
            {eta}
            {map}
            <div className={css.row}>
              {maps()}
              {patient.phone && ring(patient.phone, `Call ${first(who)}`)}
              {contact && ring(contact.phone, `Call ${first(contact.name)}`)}
              {detailsButton}
            </div>
            {contact && <p className={css.note}>{contact.name} is their emergency contact.</p>}
            <div className={css.foot}>
              {problem}
              {/* a slide, like finishing: a pocket tap must not tell the family the crew is there */}
              {slide('Arrived', () => run('arrive'), 'Arrived at the patient')}
            </div>
          </>
        )
      case 'ARRIVED':
        return (
          <>
            <div>
              <h1 className={css.patientName}>{line}</h1>
              {strip}
            </div>
            <div className={css.card}>
              {triage(true)}
              {spo2?.note && <p className={css.spo2Words} data-bad={spo2.bad}>{spo2.note}</p>}
              {vitals}
            </div>
            <div className={css.next}>
              <h2>What next</h2>
              <p className={css.lead}>
                {trip.role === 'SUPPORT' ? 'Stay with them until the ambulance comes'
                  : ambulance ? 'Check them, then choose' : 'Check them, then finish'}
              </p>
              {!ambulance && trip.role === 'PRIMARY' && <p className={css.note}>If they get worse, control sends an ambulance and you stay until it comes.</p>}
              <div className={css.row}>
                {detailsButton}
                {writes && handoverButton('Write handover note')}
              </div>
              {transports && (
                <div className={css.quietStep}>
                  {!treat.open
                    ? <button type="button" className={css.linkBtn} onClick={() => setTreat({ ...treat, open: true })}>No hospital needed? Treat here</button>
                    : (
                      <>
                        {serious && (
                          <label>
                            Why is no hospital needed? ({BAND[patient.band]} patient)
                            <textarea rows={2} maxLength={300} value={treat.reason}
                                      onChange={(e) => setTreat({ ...treat, reason: e.target.value })} />
                          </label>
                        )}
                        <button type="button" className="btn-secondary"
                                disabled={ui.busy || (serious && treat.reason.trim().length < 3)} onClick={treatHere}>
                          {ui.busy ? 'Sending…' : 'Finish the call, treated here'}
                        </button>
                      </>
                    )}
                </div>
              )}
            </div>
            <div className={css.foot}>
              {problem}
              {/* one sticky action: the hospital for an ambulance, finishing for a nurse or doctor */}
              {transports
                ? (
                  <>
                    <button type="button" className={`btn-primary ${css.act}`} disabled={ui.busy} onClick={() => show('needs')}>Take to hospital</button>
                    <p className={css.small}>Next: you choose what {patient.sex === 'FEMALE' ? 'she' : patient.sex === 'MALE' ? 'he' : 'they'} need{patient.sex === 'FEMALE' || patient.sex === 'MALE' ? 's' : ''} there.</p>
                  </>
                )
                : (
                  <>
                    {finish('Finish the call')}
                    <p className={css.small}>Screen readers and switch users get a plain "Finish the call" button instead of the slide.</p>
                  </>
                )}
            </div>
          </>
        )
      default:
        return (
          <>
            {triage(true)}
            <div>
              <h1 className={css.patientName}>{line}</h1>
              {spo2?.note && <p className={css.spo2Words} data-bad={spo2.bad}>{spo2.note}</p>}
            </div>
            <div>
              <h2 className={css.hospital}>{hospital?.name ?? 'The hospital'}</h2>
              {hospital && <p className={css.note}>{whyHospital(trip.needs, hospital)}</p>}
              {trip.needs.length > 0 && (
                <p className={css.note}>{patient.sex === 'FEMALE' ? 'She' : patient.sex === 'MALE' ? 'He' : 'They'} need{patient.sex === 'FEMALE' || patient.sex === 'MALE' ? 's' : ''} {trip.needs.map((n) => NEED[n].toLowerCase()).join(' and ')} care.</p>
              )}
            </div>
            {handover.savedAt && !handover.unsaved && (
              <p className={css.saved} role="status"><Check size={20} aria-hidden="true" />Handover saved at {clockTime(handover.savedAt)}. The hospital sees it now.</p>
            )}
            {handover.unsaved && <p className={css.warn} role="status">Handover not saved yet</p>}
            {eta}
            {map}
            <div className={css.row}>
              {maps('Maps')}
              {hospital?.phone && ring(hospital.phone, 'Call desk')}
              {writes && handoverButton('Handover', 'btn-secondary')}
            </div>
            <div className={css.row}>{detailsButton}</div>
            <div className={css.foot}>
              {problem}
              {slide('Patient handed over', () => run('complete', undefined, onFinished))}
              <p className={css.small}>Screen readers and switch users get a plain "Patient handed over" button instead of the slide.</p>
            </div>
          </>
        )
    }
  }

  return (
    <div className={css.screen}>
      {ui.view === 'main' && header}
      {ui.view !== 'main' && offline && <NoNet phone={controlPhone} toPatient={toPatient} />}
      {ui.view === 'main' && !offline && call.backup && drivingToPatient(trip) && (
        <SecondSent backup={call.backup} stillLost={!!trip.contactLostAt}
                    patientName={patient.patientName ? first(patient.patientName) : 'your patient'} />
      )}
      {ui.view === 'main' && main()}

      {ui.view === 'patient' && (
        <>
          {head(line, latest ? `Readings from ${clockTime(latest.timeStamp)}` : 'No readings yet')}
          {triage(true)}
          {strip}
          {scored && (
            <div className={css.card}>
              <h2>NEWS2 {scored.score}, {BAND[scored.band].toLowerCase()}</h2>
              {scored.factors?.length > 0 && <ul className={css.factors}>{scored.factors.map((f) => <li key={f}>{f}</li>)}</ul>}
            </div>
          )}
          {vitals}
          <div className={css.card}><PatientRecord patientId={patient.patientId} noAllergies /></div>
          {patient.age !== null && <p className={css.note}>{ageSex(patient.age, patient.sex)}{patient.address && `, ${patient.address}`}</p>}
          {patient.phone && ring(patient.phone, `Call ${first(who)}`)}
          {contact && ring(contact.phone, `Call ${contact.name}`)}
        </>
      )}

      {ui.view === 'needs' && (
        <>
          {head('Take to hospital', line)}
          <fieldset className={css.needs}>
            <legend>What does the patient need there?</legend>
            <p className={css.lead}>Leave all clear for the nearest emergency department.</p>
            <div>
              {NEEDS.map((n) => (
                <label key={n}>
                  <input type="checkbox" checked={needs.includes(n)}
                         onChange={() => setNeeds(needs.includes(n) ? needs.filter((x) => x !== n) : [...needs, n])} />
                  {NEED[n]}
                </label>
              ))}
            </div>
          </fieldset>
          <p className={css.note}>The app picks the hospital and tells them you are coming.</p>
          <div className={css.foot}>
            {problem}
            <button type="button" className={`btn-primary ${css.act}`} disabled={ui.busy || offline}
                    onClick={() => run('transport', { needs })}>
              {ui.busy ? 'Sending…' : 'Find the hospital'}
            </button>
            {offline && <p className={css.small}>Disabled until the connection is back. Nothing you ticked is lost.</p>}
          </div>
        </>
      )}

      {/* kept while hidden, so leaving these screens loses neither what was typed nor a new message */}
      {writes && (
        <div hidden={ui.view !== 'handover'}>
          <div className={css.screen}>
            {head('Handover', 'The hospital reads this before you arrive')}
            <HandoverForm tripId={trip.id} onEdit={() => setHandover((h) => ({ ...h, unsaved: true }))}
                          onSaved={(savedAt) => { setHandover({ unsaved: false, savedAt }); if (toHospital) show('main') }} />
          </div>
        </div>
      )}
      <div hidden={ui.view !== 'chat'}>
        <div className={css.screen}>
          {head('Chat', `${who}: family and control see this`)}
          <div className={css.chat}>
            <ChatPanel key={trip.caseId} caseId={trip.caseId} as="CREW" quick={crewQuick(trip.status)}
                       onTheirs={(seq) => setChat((c) => ({ ...c, latest: seq }))} />
          </div>
        </div>
      </div>
    </div>
  )
}
