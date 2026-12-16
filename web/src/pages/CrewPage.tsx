import { useRef, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, FileText, MessageCircle, Navigation, Phone, WifiOff } from 'lucide-react'
import { useParams } from 'react-router'
import { crewQuick } from '../api/chat'
import { getJson, postJson, problemText } from '../api/client'
import type {
  Capability, CaseInfo, FacilityInfo, MedicalRecordInfo, News2Info, PatientInfo, TripInfo, UnitCard, UnitInfo,
  VitalsReading,
} from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { Bindu } from '../components/bindu/Bindu'
import { ChatPanel } from '../components/ChatPanel'
import { ErrorPanel } from '../components/ErrorPanel'
import { HandoverForm } from '../components/Handover'
import { PatientRecord } from '../components/PatientRecord'
import { VitalsGrid } from '../components/VitalsGrid'
import {
  BAND, NEED, STAFF_ROLE, UNIT_TYPE, ageSex, clockTime, directions, isAmbulance, personLine, plate, telLink, whyHospital,
} from '../labels'
import { HelpMap } from '../member/HelpMap'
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
}

// the unit, its trip (204 = none), the trip's case and, while transporting, its hospital; then the latest vitals
async function loadCall(unitId: string): Promise<Call> {
  const id = encodeURIComponent(unitId)
  const unit = await getJson<UnitInfo>(`/api/units/${id}`)
  const trip = (await getJson<TripInfo | undefined>(`/api/units/${id}/trip`)) ?? null
  if (!trip) return { unit, trip: null, patientCase: null, hospital: null, vitals: [] }
  const patientCase = await getJson<CaseInfo>(`/api/cases/${encodeURIComponent(trip.caseId)}`)
  const hospital = trip.hospitalId ? await getJson<FacilityInfo>(`/api/facilities/${encodeURIComponent(trip.hospitalId)}`) : null
  const vitals = await getJson<VitalsReading[]>(`/api/patients/${encodeURIComponent(patientCase.patientId)}/vitals?hours=1`)
  return { unit, trip, patientCase, hospital, vitals }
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
  const [done, setDone] = useState<{ id: string; seen: boolean } | null>(null)
  const [riding, setRiding] = useState<string | null>(null)
  if (data) {
    const now = data.trip?.status === 'TRANSPORTING' ? data.trip.id : null
    if (data.trip && now !== riding) setRiding(now)
    if (!data.trip && riding) {
      if (done?.id !== riding) setDone({ id: riding, seen: false })
      setRiding(null)
    }
  }

  const offline = !!data && !!error?.unreachable
  const phone = control.data?.phone ?? null
  // the last answer may still hold the trip just finished
  const trip = data?.trip && data.trip.id !== done?.id ? data.trip : null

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
      {data && (trip && data.patientCase
        ? <CallScreen key={trip.id} call={data} trip={trip} patient={data.patientCase} offline={offline}
                      controlPhone={phone} onFinished={() => setDone({ id: trip.id, seen: false })} />
        : (
          <div className={css.screen}>
            <Top unit={data.unit} state={data.unit.status === 'OFFLINE' ? 'Off duty' : 'Free'} />
            {offline && <NoNet phone={phone} />}
            {data.unit.status === 'OFFLINE' ? <OffDuty unitId={unitId} />
              : done && !done.seen ? <Done unit={data.unit} onReady={() => setDone({ ...done, seen: true })} />
                : <Waiting unit={data.unit} card={card.data} />}
          </div>
        ))}
    </AppShell>
  )
}

function Top({ unit, state }: { unit: UnitInfo; state: 'Free' | 'On a trip' | 'Off duty' }) {
  return (
    <div className={css.top}>
      <span className={css.plate}>{plate(unit.id)}</span>
      <span>{UNIT_TYPE[unit.type]}</span>
      <span className={css.pill} data-state={state}><span className={css.dot} />{state}</span>
    </div>
  )
}

function NoNet({ phone }: { phone: string | null }) {
  return (
    <>
      <div className={css.net} role="alert">
        <WifiOff size={28} aria-hidden="true" />
        <div>
          <h2>No internet</h2>
          <p>Your steps can't be sent. Call the control room and tell them where you are.</p>
          <p>This screen comes back by itself when the connection does.</p>
        </div>
      </div>
      {phone && <a className={css.primary} href={telLink(phone)}><Phone size={22} aria-hidden="true" />Call the control room</a>}
    </>
  )
}

function Waiting({ unit, card }: { unit: UnitInfo; card: UnitCard | null }) {
  const pose = unit.type === 'NURSE' ? 'nurse' : unit.type === 'DOCTOR' ? 'doctor' : 'driver'
  const vehicle = [card?.vehicleNumber, card?.baseName && `based at ${card.baseName}`].filter((x) => x).join(', ')
  return (
    <>
      <div className={css.calm}>
        <Bindu pose={pose} size={144} />
        <h1>No call right now</h1>
        <p className={css.lead}>The next one shows up here. Keep this screen open.</p>
      </div>
      {card && (
        <div className={css.card}>
          <dl className={css.facts}>
            {vehicle && <div><dt>Vehicle</dt><dd>{vehicle}</dd></div>}
            {card.staff?.length > 0 && (
              <div><dt>On board</dt><dd>{card.staff.map((s) => `${s.name}, ${STAFF_ROLE[s.role]}`).join('. ')}</dd></div>
            )}
            <div><dt>Calls today</dt><dd>{card.tripsToday}</dd></div>
          </dl>
        </div>
      )}
    </>
  )
}

function Done({ unit, onReady }: { unit: UnitInfo; onReady: () => void }) {
  return (
    <>
      <div className={css.calm}>
        <Bindu pose="wave" size={160} />
        <h1 className={css.hero}>Call finished</h1>
        <p className={css.lead}>Thank you. {isAmbulance(unit.type) ? 'Your ambulance is' : 'You are'} free for the next call.</p>
      </div>
      <button type="button" className={css.primary} onClick={onReady}>Ready for the next call</button>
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
        <h1>You're off duty</h1>
        <p className={css.lead}>No calls are sent to you until you say you're ready.</p>
      </div>
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <button type="button" className={css.primary} disabled={busy} onClick={ready}>{busy ? 'Sending…' : 'Ready again'}</button>
    </>
  )
}

type View = 'main' | 'patient' | 'needs' | 'handover' | 'chat'

/** Under 16: a child, as the service counts it (paediatric care, no NEWS2). */
const isChild = (c: CaseInfo) => c.age != null && c.age < 16

const first = (name: string) => name.split(' ')[0]

function CallScreen({ call, trip, patient, offline, controlPhone, onFinished }: {
  call: Call; trip: TripInfo; patient: CaseInfo; offline: boolean; controlPhone: string | null; onFinished: () => void
}) {
  const { unit, hospital } = call
  const patientId = encodeURIComponent(patient.patientId)
  const info = usePolling(`patient|${patientId}`, () => getJson<PatientInfo>(`/api/patients/${patientId}`), 60_000)
  const record = usePolling(`allergies|${patientId}`,
    () => getJson<MedicalRecordInfo>(`/api/patients/${patientId}/record`), 60_000)
  const news2 = usePolling(`crew-news2|${patientId}`, () => getJson<News2Info>(`/api/patients/${patientId}/news2`), 30_000)

  // where the crew is within the call; a new trip status starts from its main screen with nothing pending
  const fresh = { status: trip.status, view: 'main' as View, busy: false, accepting: false, problem: null as string | null }
  const [ui, setUi] = useState(fresh)
  if (ui.status !== trip.status) setUi(fresh)
  const show = (view: View) => setUi((u) => ({ ...u, view, problem: null }))

  // a child needs paediatric care, ticked already (the service adds it anyway)
  const [needs, setNeeds] = useState<Capability[]>(isChild(patient) ? ['PAEDIATRIC'] : [])
  const [handover, setHandover] = useState<{ unsaved: boolean; savedAt: string | null }>({ unsaved: false, savedAt: null })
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
  const transports = trip.role === 'PRIMARY' && ambulance   // only ambulances take a patient to hospital
  const writes = trip.role === 'PRIMARY' && (trip.status === 'ARRIVED' || toHospital)
  const who = patient.patientName ?? patient.patientId
  const line = personLine(patient.patientName, patient.patientId, patient.age, patient.sex)
  const scored = news2.data && news2.data.scored !== false ? news2.data : null
  const band = `${BAND[patient.band]}${scored ? `, NEWS2 ${scored.score}` : ''}`
  const contact = info.data?.emergencyContact ?? null
  const allergies = record.data
    ? record.data.allergies.map((a) => a.substance).join(', ') || 'None recorded. Ask.'
    : record.error ? 'Not available. Ask.' : 'Loading'
  const latest = call.vitals.length > 0 ? call.vitals[call.vitals.length - 1] : null
  const vitals = <VitalsGrid latest={latest} size="small" flags patientId={patient.patientId} />

  const allergy = (
    <div className={css.allergy}>
      <span>Allergy</span>
      <b>{allergies}</b>
    </div>
  )
  const maps = target && (
    <a className={css.secondary} href={directions(target.latitude, target.longitude)} target="_blank" rel="noreferrer">
      <Navigation size={22} aria-hidden="true" />Open in Maps
    </a>
  )
  const ring = (number: string, label: string) => (
    <a className={css.secondary} href={telLink(number)}><Phone size={20} aria-hidden="true" />{label}</a>
  )
  const to = (view: View, label: string, icon: ReactNode, style = css.secondary) => (
    <button type="button" className={style} onClick={() => show(view)}>{icon}{label}</button>
  )
  const chatButton = to('chat', unread ? 'Chat, new message' : 'Chat', <MessageCircle size={20} aria-hidden="true" />,
    unread ? `${css.secondary} ${css.unread}` : css.secondary)
  const detailsButton = to('patient', 'Patient', <FileText size={20} aria-hidden="true" />)
  const handoverButton = (style?: string) => to('handover', 'Handover', <FileText size={20} aria-hidden="true" />, style)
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
  const address = patient.address && <p className={css.lead}>{patient.address}</p>
  const problem = ui.problem && <p role="alert" className={css.problem}>{ui.problem}</p>
  const support = trip.role === 'SUPPORT' && <p className={css.note}>You are the first responder; an ambulance is also coming.</p>
  const finish = (label: string) => (
    // a slide: finishing cannot be undone, so a pocket tap must not do it
    <SwipeToFinish key={ui.problem ?? ''} label={label} busy={ui.busy} onDone={() => run('complete', undefined, onFinished)} />
  )
  const head = (title: string, sub: string) => (
    <div className={css.head}>
      <button type="button" className={css.back} aria-label="Back" onClick={() => show('main')}>
        <ChevronLeft size={24} aria-hidden="true" />
      </button>
      <div>
        <h1>{title}</h1>
        <span>{sub}</span>
      </div>
    </div>
  )

  function main(): ReactNode {
    // without internet: what was last known, the ways to ring someone, and no step that would pretend to be sent
    if (offline && !ui.accepting) {
      return (
        <>
          <NoNet phone={controlPhone} />
          {problem}
          <div>
            <h2 className={css.name}>{line}</h2>
            {address}
            <p className={css.note}>{band}. Allergy: {allergies}</p>
          </div>
          {map}
          {maps}
          {patient.phone && ring(patient.phone, `Call ${first(who)}`)}
          {contact && ring(contact.phone, `Call ${first(contact.name)}`)}
        </>
      )
    }
    switch (trip.status) {
      case 'ASSIGNED':
        return (
          <>
            <div className={css.newCall} role="alert">
              <h1 className={css.hero}>New call</h1>
              <span className={css.band} data-band={patient.band}>{BAND[patient.band]}</span>
              <div>
                <h2 className={css.name}>{line}</h2>
                <p className={css.lead}>
                  {scored && `NEWS2 ${scored.score}. `}
                  {patient.askedForHelp ? 'They asked for help.' : 'Their readings turned dangerous.'}
                </p>
                {address}
              </div>
              {eta}
            </div>
            {map}
            {support}
            <div className={css.foot}>
              {problem}
              {ui.accepting ? (
                <div className={css.undo} role="status">
                  <span>Accepting the call</span>
                  <div className={css.meter} aria-hidden="true"><div style={{ animationDuration: `${UNDO_MS}ms` }} /></div>
                  <button type="button" className={css.secondary} onClick={undo}>Undo</button>
                </div>
              ) : (
                <button type="button" className={css.primary} disabled={ui.busy} onClick={accept}>
                  <Check size={22} aria-hidden="true" />{ui.busy ? 'Sending…' : 'Accept the call'}
                </button>
              )}
            </div>
          </>
        )
      case 'EN_ROUTE':
        return (
          <>
            <div className={css.who}>
              <div>
                <h1 className={css.name}>{line}</h1>
                <span>{band}</span>
              </div>
              {detailsButton}
            </div>
            {address}
            {eta}
            {map}
            {maps}
            <div className={css.row}>
              {patient.phone && ring(patient.phone, `Call ${first(who)}`)}
              {contact && ring(contact.phone, `Call ${first(contact.name)}`)}
              {chatButton}
            </div>
            {contact && <p className={css.note}>{contact.name} is their emergency contact.</p>}
            {support}
            <div className={css.foot}>
              {problem}
              {/* a slide, like finishing: a pocket tap must not tell the family the crew is there */}
              <SwipeToFinish key={ui.problem ?? ''} label="Arrived at the patient" busy={ui.busy}
                             onDone={() => run('arrive')} />
            </div>
          </>
        )
      case 'ARRIVED':
        return (
          <>
            <h1 className={css.hero}>
              {trip.role === 'SUPPORT' ? 'Stay with them until the ambulance comes'
                : ambulance ? 'Check them, then choose' : 'Check them, then finish'}
            </h1>
            <div className={css.who}>
              <h2 className={css.name}>{line}</h2>
              <span className={css.band} data-band={patient.band}>{BAND[patient.band]}</span>
            </div>
            {allergy}
            {vitals}
            <div className={css.row}>
              {detailsButton}
              {chatButton}
              {writes && handoverButton()}
            </div>
            <div className={css.foot}>
              {problem}
              {transports && (
                <>
                  <button type="button" className={css.primary} disabled={ui.busy} onClick={() => show('needs')}>
                    Take to hospital
                  </button>
                  <p className={css.or}>If no hospital is needed</p>
                </>
              )}
              {finish('Treated here, finish the call')}
            </div>
          </>
        )
      default:
        return (
          <>
            <div>
              <h1>{hospital?.name ?? 'The hospital'}</h1>
              {hospital && <p className={css.note}>{whyHospital(trip.needs, hospital)}</p>}
              <p className={css.note}>
                Taking {line}{trip.needs.length > 0 && `, needs ${trip.needs.map((n) => NEED[n].toLowerCase()).join(' and ')} care`}
              </p>
            </div>
            {handover.savedAt && !handover.unsaved && (
              <p className={css.saved} role="status"><Check size={20} aria-hidden="true" />Handover saved at {clockTime(handover.savedAt)}</p>
            )}
            {handover.unsaved && <p className={css.warn} role="status">Handover not saved yet</p>}
            {eta}
            {map}
            <div className={css.row}>
              {maps}
              {hospital?.phone && ring(hospital.phone, 'Call them')}
            </div>
            <div className={css.row}>
              {writes && handoverButton(css.primary)}
              {detailsButton}
              {chatButton}
            </div>
            <div className={css.foot}>
              {problem}
              {finish('Handed over at the hospital')}
            </div>
          </>
        )
    }
  }

  return (
    <div className={css.screen}>
      {ui.view === 'main' && <Top unit={unit} state="On a trip" />}
      {ui.view !== 'main' && offline && <NoNet phone={controlPhone} />}
      {ui.view === 'main' && main()}

      {ui.view === 'patient' && (
        <>
          {head(line, latest ? `Readings from ${clockTime(latest.timeStamp)}` : 'No readings yet')}
          {allergy}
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
            <button type="button" className={css.primary} disabled={ui.busy || offline}
                    onClick={() => run('transport', { needs })}>
              {ui.busy ? 'Sending…' : 'Find the hospital'}
            </button>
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
          {head(who, 'Family and control see this')}
          <div className={css.chat}>
            <ChatPanel key={trip.caseId} caseId={trip.caseId} as="CREW" quick={crewQuick(trip.status)}
                       onTheirs={(seq) => setChat((c) => ({ ...c, latest: seq }))} />
          </div>
        </div>
      </div>
    </div>
  )
}
