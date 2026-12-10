import { useState } from 'react'
import { ChevronLeft, ChevronRight, CircleX, Hospital, Loader, MessageCircle, Phone, ShieldAlert, UserRound } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, getJson } from '../api/client'
import { cancelHelp, helpOrNone } from '../api/me'
import type { HelpInfo, PatientInfo, ResourceType } from '../api/types'
import { usePolling } from '../api/usePolling'
import { BottomSheet } from './BottomSheet'
import { EMERGENCY_NUMBER } from './emergency'
import { helperWords } from './helperWords'
import { plate } from '../labels'
import { HelpMap } from './HelpMap'
import { HoldButton } from './HoldButton'
import css from './help.module.css'

/** how often the page asks where help is; the map glides the unit over the same time, so it never stands still */
const REFRESH_MS = 2_000

const STAGES = ['Sent', 'On the way', 'With you', 'To hospital']

/**
 * Help is coming (design screen 12), laid out like a ride app: a quiet full-screen map with the unit driving to
 * you; over it a back button and an always-there 108 button; and a sheet that reads top to bottom: one status line
 * ("Ambulance arriving in 6 min"), a tip that changes every few seconds, a thin progress bar, then who is coming
 * with the unit's plate biggest, a call button, the emergency contact, and "I'm all right, cancel help".
 * The sheet rests at three heights: all the way down (just the status), the middle (and who is coming, to call)
 * and all the way up (and the emergency contact and cancel).
 * Refreshes every 2 seconds.
 */
export function EmergencyPage() {
  const { patientId = '' } = useParams()
  const navigate = useNavigate()
  const id = encodeURIComponent(patientId)
  const home = `/patient/${id}`
  const { data, error } = usePolling(patientId, () => Promise.all([
    helpOrNone(patientId),
    getJson<PatientInfo>(`/api/patients/${id}`),
  ]), REFRESH_MS)
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  if (!data) {
    return (
      <main className={css.page}>
        {error
          ? <p role="alert" className={css.problem}>We can't reach the service. If you need help now, call {EMERGENCY_NUMBER}.</p>
          : <p className={css.muted}><Loader size={16} aria-hidden="true" /> Loading</p>}
      </main>
    )
  }
  const [help, me] = data
  if (!help) {
    return (
      <main className={css.page}>
        {/* someone may land here thinking they asked, or just after a case closed: never a dead end */}
        <h1>You haven't asked for help</h1>
        <p className={css.lead}>If you need it now, hold the button. We send the nearest ambulance and tell your people.</p>
        <div className={css.noneHold}>
          <HoldButton onHeld={() => navigate(`${home}/sos`, { viewTransition: true })} />
        </div>
        <a className={css.call108} href={`tel:${EMERGENCY_NUMBER}`}><Phone size={18} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
        <Link viewTransition className={css.back} to={home}>Back home</Link>
      </main>
    )
  }

  const trip = help.tripStatus
  const coming = trip === 'ASSIGNED' || trip === 'EN_ROUTE'
  const here = trip === 'ARRIVED'
  const toHospital = trip === 'TRANSPORTING'
  const stage = toHospital ? 3 : here ? 2 : trip ? 1 : 0
  const eta = help.etaMinutes
  const what = unitWord(help.unitType)
  // the phone is the unit's connecting line, never the driver's own number
  const driver = help.driverName && help.connectLine ? { name: help.driverName, phone: help.connectLine } : null
  const contact = me.emergencyContact
  const canCancel = !here && !toHospital
  const unitAt: [number, number] | null = help.unitLatitude != null && help.unitLongitude != null
    ? [help.unitLatitude, help.unitLongitude] : null

  const title = here ? helperWords(help.unitType ?? undefined).here
    : toHospital ? (eta != null ? `At ${help.hospitalName ?? 'hospital'} in ${eta} min` : `On the way to ${help.hospitalName ?? 'hospital'}`)
      : coming ? (eta == null ? `${what} on the way` : eta < 1 ? `${what} arriving now` : `${what} arriving in ${eta} min`)
        : 'Finding the nearest ambulance'
  const tips = tipsFor(trip, driver?.name)

  // on the way, the bar fills as the minutes go down (15 minutes or more is the start)
  const along = coming && eta != null ? 1 - Math.min(eta, 15) / 15 : 0
  const filled = [0.08, 0.25 + 0.5 * along, 0.85, 1][stage]

  const callOff = async () => {
    setProblem(null)
    try {
      await cancelHelp()
      navigate(home, { replace: true, viewTransition: true })
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 409 ? 'The crew is already with you.' : "That didn't go through. Try again.")
      setAsking(false)
    }
  }

  return (
    <main className={css.track}>
      <HelpMap home={[help.patientLatitude, help.patientLongitude]} unit={coming || toHospital ? unitAt : null}
               hospital={help.hospitalLatitude != null && help.hospitalLongitude != null
                 ? [help.hospitalLatitude, help.hospitalLongitude] : null}
               riding={toHospital} minutes={coming || toHospital ? eta : null} glideMs={REFRESH_MS} />
      <Link viewTransition className={css.round} to={home} aria-label="Back home"><ChevronLeft size={22} aria-hidden="true" /></Link>

      <BottomSheet label="Your help" over={(
        <a className={css.sos} href={`tel:${EMERGENCY_NUMBER}`} aria-label={`Call ${EMERGENCY_NUMBER}`}>
          <ShieldAlert size={18} aria-hidden="true" />{EMERGENCY_NUMBER}
        </a>
      )} top={(
        <div className={css.statusBlock}>
          <h1>{title}</h1>
          <p className={css.tips}>{tips[0]}</p>
          <div className={css.progress} role="img" aria-label={`Step ${stage + 1} of 4: ${STAGES[stage]}`}>
            <span style={{ width: `${Math.round(filled * 100)}%` }} />
          </div>
          <ol className={css.stages} aria-hidden="true">
            {STAGES.map((s, i) => <li key={s} data-at={i === stage || undefined} data-done={i < stage || undefined}>{s}</li>)}
          </ol>
        </div>
      )} middle={(
        <>
          {(driver || help.unitId) && (
            <div className={css.crew}>
              <div className={css.who}>
                <span>{driver ? driver.name : what}</span>
                {help.unitId && <b className={css.plate} aria-label={`Unit ${help.unitId}`}>{plate(help.unitId)}</b>}
                <span>{unitKind(help.unitType)}</span>
              </div>
              <div className={css.vehicle} aria-hidden="true">
                <Van />
                {driver && <span>{driver.name[0]}</span>}
              </div>
            </div>
          )}

          <div className={css.talk}>
              <Link viewTransition className={css.pill} to={`${home}/help/chat`}>
                <MessageCircle size={18} aria-hidden="true" />Message
              </Link>
              {driver && (
                <a className={css.pill} href={`tel:${driver.phone}`} aria-label={`Call ${driver.name}, the driver`}>
                  <Phone size={18} aria-hidden="true" />Call {driver.name}
                </a>
              )}
              {help.hospitalPhone && !driver && (
                <a className={css.pill} href={`tel:${help.hospitalPhone}`} aria-label={`Call ${help.hospitalName ?? 'the hospital'}`}>
                  <Phone size={18} aria-hidden="true" />Call hospital
                </a>
              )}
          </div>
          {/* with a driver to call too, the hospital gets its own named row: two bare phone icons side by side get mixed up */}
          {help.hospitalPhone && driver && (
            <a className={css.row} href={`tel:${help.hospitalPhone}`} aria-label={`Call ${help.hospitalName ?? 'the hospital'}`}>
              <Hospital size={20} aria-hidden="true" />
              <span>Call {help.hospitalName ?? 'the hospital'}</span>
            </a>
          )}
          {contact && (
            <a className={css.row} href={`tel:${contact.phone}`} aria-label={`Call ${contact.name}, your emergency contact`}>
              <UserRound size={20} aria-hidden="true" />
              <span>Call {contact.name.split(' ')[0]}, your emergency contact</span>
              <ChevronRight size={16} aria-hidden="true" />
            </a>
          )}
        </>
      )}>
        {tips.length > 1 && (
          <ul className={css.tipList} aria-label="While you wait">
            {tips.slice(1).map((t) => <li key={t}>{t}</li>)}
          </ul>
        )}

        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        {canCancel && !asking && (
          <button type="button" className={css.row} onClick={() => setAsking(true)}>
            <CircleX size={20} aria-hidden="true" /><span>I'm all right, cancel help</span>
          </button>
        )}
        {canCancel && asking && (
          <div className={css.confirm} role="group" aria-label="Cancel help?">
            <p>Are you sure? {trip ? 'The ambulance will turn back.' : 'No one will be sent.'}</p>
            <button type="button" className={css.cancelYes} onClick={() => void callOff()}>Yes, cancel help</button>
            <button type="button" className={css.keep} onClick={() => setAsking(false)}>No, keep it coming</button>
          </div>
        )}
      </BottomSheet>
    </main>
  )
}

function tipsFor(trip: HelpInfo['tripStatus'], driver: string | undefined): string[] {
  const phone = driver ? `Keep your phone close, ${driver} may call` : 'Keep your phone close'
  if (trip === 'ASSIGNED') return ['Unlock your front door if you can', 'The crew is getting ready to leave', phone]
  if (trip === 'EN_ROUTE') return ['Unlock your front door if you can', 'Sit or lie down somewhere comfortable', phone]
  if (trip === 'ARRIVED') return ['Let the crew in', 'Tell them how you feel and what you take']
  if (trip === 'TRANSPORTING') return ['Keep your ID and medicines with you', 'The hospital knows you are coming']
  return ['Stay where you are', 'Finding the nearest ambulance for you', 'Keep your phone close']
}

function unitWord(type: ResourceType | null): string {
  if (type === 'NURSE') return 'Nurse'
  if (type === 'DOCTOR') return 'Doctor'
  return 'Ambulance'
}

function unitKind(type: ResourceType | null): string {
  if (type === 'AMBULANCE_ALS') return 'Advanced life support ambulance'
  if (type === 'AMBULANCE_BLS') return 'Basic life support ambulance'
  if (type === 'NURSE') return 'Visiting nurse'
  if (type === 'DOCTOR') return 'Visiting doctor'
  return 'On the way'
}

function Van() {
  // theme colours, so it sits right on the sheet in every theme
  const body = { fill: 'var(--surface)', stroke: 'var(--line-strong)', strokeWidth: 1.5 }
  const red = { fill: 'var(--critical)' }
  const dark = { fill: 'var(--text)' }
  return (
    <svg width="74" height="44" viewBox="0 0 74 44">
      <path d="M3 34V14a4 4 0 0 1 4-4h38l14 10h8a4 4 0 0 1 4 4v10z" style={body} />
      <rect x="3" y="24" width="68" height="4" style={red} />
      <path d="M22 13v9M17.5 17.5h9" style={{ stroke: 'var(--critical)', strokeWidth: 3 }} />
      <path d="M47 12l10 8H47z" style={dark} />
      <circle cx="16" cy="36" r="5" style={dark} />
      <circle cx="58" cy="36" r="5" style={dark} />
    </svg>
  )
}
