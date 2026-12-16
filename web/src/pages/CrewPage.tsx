import { useRef, useState } from 'react'
import { Ambulance, Navigation } from 'lucide-react'
import { useParams } from 'react-router'
import { getJson, postJson, problemText } from '../api/client'
import type { Capability, CaseInfo, FacilityInfo, TripInfo, UnitInfo, VitalsReading } from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { usePolling } from '../api/usePolling'
import { AppShell } from '../components/AppShell'
import { ErrorPanel } from '../components/ErrorPanel'
import { PatientRecord } from '../components/PatientRecord'
import { TriageTag } from '../components/TriageTag'
import { VitalsGrid } from '../components/VitalsGrid'
import { NEED, UNIT_TYPE, ageSex, directions, isAmbulance, plate, whyHospital } from '../labels'
import styles from './pages.module.css'
import { ChatPanel } from '../components/ChatPanel'
import { HandoverForm } from '../components/Handover'
import { HelpMap } from '../member/HelpMap'
import { SwipeToFinish } from './SwipeToFinish'
import { crewQuick } from '../api/chat'
import chat from '../components/chat.module.css'
import css from './screens.module.css'

/** How often the crew's call is asked for again. Every step is safe to repeat, so a quick poll is harmless. */
const CREW_POLL_MS = 3_000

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
 * The crew's phone: one plain instruction (where to go next, how long it takes by road, why that hospital, and a link
 * that opens the phone's own maps), a small map of the road, the patient and their latest vitals, and the next step:
 * accept, arrived or take to hospital (with what the patient needs) as one large button; finishing the call, which
 * cannot be undone, as a slide to the end. Every step is safe to repeat, so a tap on a weak network can be tried again.
 */
export function CrewPage() {
  const { unitId = '' } = useParams()
  const { data, error, loading } = usePolling(`crew|${unitId}`, () => loadCall(unitId), CREW_POLL_MS)

  return (
    <AppShell app="Crew" narrow>
      {error && <ErrorPanel error={error} notFound={`No unit with the id "${unitId}"`} />}
      {loading && !data && !error && (
        <div className={css.phone} aria-busy="true" aria-label="Loading your call">
          <span className={`${css.skeleton} ${css.skeletonTop}`} />
          <span className={`${css.skeleton} ${css.skeletonCard}`} />
          <span className={`${css.skeleton} ${css.skeletonMap}`} />
        </div>
      )}
      {data && <CallScreen call={data} />}
    </AppShell>
  )
}

function CallScreen({ call }: { call: Call }) {
  const { unit, trip, patientCase, hospital } = call
  const toHospital = trip?.status === 'TRANSPORTING'
  const target = toHospital ? hospital : patientCase
  const minutes = useDriveMinutes(trip ? `${trip.id}|${trip.status === 'TRANSPORTING' ? 'h' : 'p'}` : 'none',
    [unit.latitude, unit.longitude], target ? [target.latitude, target.longitude] : null)

  return (
    <div className={css.phone}>
      <div className={css.phoneTop}>
        <span className={css.unitId}>{plate(unit.id)}</span>
        <span className={styles.muted}>{UNIT_TYPE[unit.type]}</span>
        <span className={`${styles.pill} ${unit.status === 'ASSIGNED' ? styles.pillBusy : unit.status === 'OFFLINE' ? styles.pillOff : ''}`}>
          {unit.status === 'AVAILABLE' ? 'Free' : unit.status === 'ASSIGNED' ? 'On a trip' : 'Offline'}
        </span>
      </div>

      {!trip && (
        <section className={`${styles.panel} ${styles.empty}`}>
          <Ambulance size={24} className={styles.emptyIcon} aria-hidden="true" />
          <strong>No call</strong>
          <span>Your next call appears here the moment dispatch sends you. Keep this screen open.</span>
        </section>
      )}

      {trip && patientCase && (
        <>
          <section className={css.instruction} aria-label="Where to go">
            <span className={css.instructionLabel}>{instructionLabel(trip)}</span>
            {/* on scene the patient card below names them; this card says what to do now */}
            <h1>{trip.status === 'ARRIVED' ? onScene(trip)
              : toHospital ? hospital?.name ?? 'the hospital' : patientCase.patientName ?? patientCase.patientId}</h1>
            {toHospital && hospital && <span className={css.instructionWhy}>{whyHospital(trip.needs, hospital)}</span>}
            {trip.status !== 'ARRIVED' && (
              <span className={css.instructionEta}>
                <span className={css.instructionMinutes}>{minutes ?? '…'}</span> min by road, siren on
              </span>
            )}
            {trip.status !== 'ARRIVED' && target && (
              <a className={css.openMaps} href={directions(target.latitude, target.longitude)} target="_blank" rel="noreferrer">
                <Navigation size={18} aria-hidden="true" /> Open in Maps
              </a>
            )}
            {trip.role === 'SUPPORT' && <span className={css.instructionLabel}>You are the first responder; an ambulance is also coming.</span>}
          </section>

          {trip.status === 'ARRIVED' && <NextStep trip={trip} child={isChild(patientCase)} canCarry={isAmbulance(unit.type)} />}

          {trip.status !== 'ARRIVED' && (
            <div className={css.crewMap}>
              <HelpMap crew home={[patientCase.latitude, patientCase.longitude]} unit={[unit.latitude, unit.longitude]}
                       hospital={hospital ? [hospital.latitude, hospital.longitude] : null} riding={toHospital}
                       minutes={minutes} glideMs={CREW_POLL_MS} />
            </div>
          )}

          <section className={`${styles.panel} ${css.patientCard}`} aria-label="Patient">
            <div className={css.patientHead}>
              <h2>{patientCase.patientName ?? patientCase.patientId}</h2>
              {patientCase.age !== null && <span className={styles.muted}>{ageSex(patientCase.age, patientCase.sex)}</span>}
              <TriageTag band={patientCase.band} />
            </div>
            {trip.needs.length > 0 && <p className={css.patientNeeds}>Needs {trip.needs.map((n) => NEED[n].toLowerCase()).join(' and ')} care</p>}
            <div className={css.patientRecord}><PatientRecord patientId={patientCase.patientId} /></div>
            <VitalsGrid latest={call.vitals.length > 0 ? call.vitals[call.vitals.length - 1] : null} size="small"
                        patientId={patientCase.patientId} />
          </section>

          {trip.role === 'PRIMARY' && (trip.status === 'ARRIVED' || trip.status === 'TRANSPORTING') && (
            <HandoverForm key={trip.id} tripId={trip.id} />
          )}

          {trip.status !== 'ARRIVED' && <NextStep trip={trip} bar />}
          <div className={chat.box}>
            <ChatPanel key={trip.caseId} caseId={trip.caseId} as="CREW" quick={crewQuick(trip.status)} />
          </div>
        </>
      )}
    </div>
  )
}

function instructionLabel(trip: TripInfo): string {
  switch (trip.status) {
    case 'ASSIGNED': return 'New call. Go to'
    case 'EN_ROUTE': return 'Go to'
    case 'ARRIVED': return 'On scene'
    default: return 'Take the patient to'
  }
}

function onScene(trip: TripInfo): string {
  return trip.role === 'PRIMARY' ? 'Check them, then choose what they need' : 'Stay with them until the ambulance comes'
}

// the one next step for this trip; a refusal shows the service's words
// one control (accept, arrived, handed over) rides along the bottom of the phone, in reach of a thumb at a glance;
// on scene the choice of needs is longer, so it sits right under the card that asks for it
/** How long "Accept the call" can be taken back. */
export const UNDO_MS = 3000

/** Under 16: a child, as the service counts it (paediatric care, no NEWS2). */
const isChild = (c: CaseInfo | null) => c?.age != null && c.age < 16

function NextStep({ trip, bar, child, canCarry }: { trip: TripInfo; bar?: boolean; child?: boolean; canCarry?: boolean }) {
  // a child needs paediatric care, ticked already (the service adds it anyway)
  const [needs, setNeeds] = useState<Capability[]>(child ? ['PAEDIATRIC'] : [])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const id = encodeURIComponent(trip.id)

  const run = (path: string, body?: unknown) => {
    setBusy(true)
    setProblem(null)
    postJson(path, body).then(
      () => setBusy(false),
      (e: unknown) => {
        setBusy(false)
        setProblem(problemText(e))
      },
    )
  }
  // there is no un-accept in the service, so Undo is a short wait before the accept is sent
  // (leaving the page in that wait still sends it: the tap meant yes)
  const [accepting, setAccepting] = useState(false)
  const acceptTimer = useRef(0)
  const accept = () => {
    setAccepting(true)
    acceptTimer.current = window.setTimeout(() => { setAccepting(false); run(`/api/trips/${id}/accept`) }, UNDO_MS)
  }
  const undo = () => { window.clearTimeout(acceptTimer.current); setAccepting(false) }
  const toggle = (n: Capability) => {
    setNeeds(needs.includes(n) ? needs.filter((x) => x !== n) : [...needs, n])
  }

  return (
    <div className={`${css.nextStep} ${bar ? css.stepBar : ''}`}>
      {problem && <p role="alert" className={css.stepProblem}>{problem}</p>}
      {trip.status === 'ASSIGNED' && (accepting
        ? (
          <div className={css.undoRow} role="status">
            <span>Accepting the call</span>
            <button type="button" onClick={undo}>Undo</button>
          </div>
        ) : (
          <button type="button" className={css.bigButton} disabled={busy} onClick={accept}>
            {busy ? 'Sending…' : 'Accept the call'}
          </button>
        ))}
      {trip.status === 'EN_ROUTE' && (
        // a slide, like finishing: a pocket tap must not tell the family the crew is there
        <SwipeToFinish key={problem ?? ''} label="Arrived at the patient" busy={busy}
                       onDone={() => run(`/api/trips/${id}/arrive`)} />
      )}
      {trip.status === 'ARRIVED' && trip.role === 'PRIMARY' && canCarry && (
        <>
          <fieldset className={css.needs}>
            <legend>What does the patient need at hospital?</legend>
            <p className={css.needsHint}>Leave all clear for the nearest emergency department.</p>
            {NEEDS.map((n) => (
              <label key={n} className={css.needChoice}>
                <input type="checkbox" checked={needs.includes(n)} onChange={() => toggle(n)} /> {NEED[n]}
              </label>
            ))}
          </fieldset>
          <button type="button" className={css.bigButton} disabled={busy}
                  onClick={() => run(`/api/trips/${id}/transport`, { needs })}>{busy ? 'Sending…' : 'Take to hospital'}</button>
        </>
      )}
      {trip.status === 'ARRIVED' && (
        <div className={css.finishApart}>
          {trip.role === 'PRIMARY' && canCarry && <span className={css.finishOr}>Or, if no hospital is needed</span>}
          <SwipeToFinish key={problem ?? ''} label="Treated here, finish the call" busy={busy}
                         onDone={() => run(`/api/trips/${id}/complete`)} />
        </div>
      )}
      {trip.status === 'TRANSPORTING' && (
        <SwipeToFinish key={problem ?? ''} label="Handed over at the hospital" busy={busy}
                       onDone={() => run(`/api/trips/${id}/complete`)} />
      )}
    </div>
  )
}
