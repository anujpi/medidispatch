import { useEffect, useState } from 'react'
import { ChevronLeft, CircleCheck, Hospital, Loader, MessageCircle, Phone, TriangleAlert, WifiOff } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { thread } from '../api/chat'
import { ApiError, getJson } from '../api/client'
import { cancelHelp, helpOrNone } from '../api/me'
import type { CaseInfo, HelpInfo, PatientInfo, ResourceType } from '../api/types'
import { usePolling } from '../api/usePolling'
import { Bindu, type BinduPose } from '../components/bindu/Bindu'
import { BottomSheet } from './BottomSheet'
import { alsoComing, caseWords, crewLastSeen, unitWord, whoIsComing } from './coming'
import { EMERGENCY_NUMBER, FROM_HOLD } from './emergency'
import { Emergency108 } from './Emergency108'
import { helperWords } from './helperWords'
import { Modal } from './Modal'
import { clockTime, plate } from '../labels'
import { HelpMap } from './HelpMap'
import { HoldButton } from './HoldButton'
import css from './help.module.css'

/** how often the page asks where help is; the map glides the unit over the same time, so it never stands still */
const REFRESH_MS = 2_000

/** after this long with nobody sent, the screen tells the patient to call 108 */
const LINGER_MS = 120_000

/**
 * Help is coming (design screen 12): a full-screen map with the unit driving to you, a 108 bar across the top, and a
 * sheet with the minutes, who is coming, Message and Call, and "I'm all right, cancel help". Before a unit is sent it
 * says it is looking, and after two minutes to call 108. When the case closes while the screen is open, it says how it
 * ended. Refreshes every 2 seconds.
 */
export function EmergencyPage() {
  const { patientId = '' } = useParams()
  const navigate = useNavigate()
  const id = encodeURIComponent(patientId)
  // came straight from the countdown
  const sent = useLocation().state?.sent === true
  const home = `/patient/${id}`
  const { data, error } = usePolling(patientId, () => Promise.all([
    helpOrNone(patientId),
    getJson<PatientInfo>(`/api/patients/${id}`),
  ]), REFRESH_MS)
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [cancelled, setCancelled] = useState(false)
  // the last open case seen, to say how it ended once it closes
  const [seen, setSeen] = useState<HelpInfo | null>(null)
  const latest = data?.[0]
  if (latest && latest !== seen) setSeen(latest)

  const chat = usePolling(latest?.caseId ?? '', async () => (latest ? thread(latest.caseId, 0) : null), 4_000)
  const said = chat.data?.messages.filter((m) => m.kind === 'TEXT' && !m.mine).at(-1)

  // when the case opened (the service's clock, like help.at), for how long nobody has been sent
  const searchingCase = latest && !latest.tripStatus ? latest.caseId : null
  const [opened, setOpened] = useState<{ id: string; at: string } | null>(null)
  useEffect(() => {
    if (!searchingCase) return
    getJson<CaseInfo>(`/api/cases/${encodeURIComponent(searchingCase)}`)
      .then((c) => setOpened({ id: searchingCase, at: c.openedAt }), () => {})
  }, [searchingCase])

  const call108 = `tel:${EMERGENCY_NUMBER}`
  if (cancelled) {
    return (
      <Ended title="Help is cancelled" home={home} mascot="idle" lines={['No one is on the way now.',
        `A new worrying reading will send help again. If you feel worse, hold for help or call ${EMERGENCY_NUMBER}.`]} />
    )
  }
  if (!data) {
    return (
      <main className={css.page}>
        <Emergency108 />
        {error
          ? <p role="alert" className={css.problem}>We can't reach the service. If you need help now, call {EMERGENCY_NUMBER}.</p>
          : <p className={css.muted}><Loader size={16} aria-hidden="true" /> Loading</p>}
      </main>
    )
  }
  const [help, me] = data
  if (!help) {
    // the case closed while we watched: say how it ended, as far as the service told us
    if (seen?.tripStatus === 'TRANSPORTING') {
      return (
        <Ended title="You're at the hospital" home={home} mascot="steer"
               lines={[`The team at ${seen.hospitalName ?? 'the hospital'} is looking after you now.`]} />
      )
    }
    if (seen?.tripStatus === 'ARRIVED') {
      return (
        <Ended title="Your visit has finished" home={home} mascot={endedBy(seen.unitType)}
               lines={[`If you feel worse, hold for help or call ${EMERGENCY_NUMBER}.`]} />
      )
    }
    if (seen) {
      return (
        <Ended title="This call has been closed" home={home}
               lines={['No one is on the way now.', `If you feel unwell, hold for help or call ${EMERGENCY_NUMBER}.`]} />
      )
    }
    return (
      <main className={css.page}>
        <Emergency108 />
        {/* someone may land here thinking they asked, or just after a case closed: never a dead end */}
        <h1>You haven't asked for help</h1>
        <p className={css.lead}>If you need it now, hold the button. We send the nearest ambulance.</p>
        <div className={css.noneHold}>
          <HoldButton onHeld={() => navigate(`${home}/sos`, { viewTransition: true, state: FROM_HOLD })} />
        </div>
        <a className={css.outlineBtn} href={call108}><Phone size={18} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
        <Link viewTransition className={css.back} to={home}>Back home</Link>
      </main>
    )
  }

  const trip = help.tripStatus
  const coming = trip === 'ASSIGNED' || trip === 'EN_ROUTE'
  const here = trip === 'ARRIVED'
  const toHospital = trip === 'TRANSPORTING'
  const stage = here ? 2 : trip ? 1 : 0
  const stages = [help.askedForHelp ? 'Asked' : 'Noticed', 'On its way', 'Here']
  // who is coming: the second unit when contact with the first is lost
  const who = whoIsComing(help)
  const words = caseWords(help)
  const also = alsoComing(help)
  const lost = who.state === 'bothLost' || who.state === 'noneFree'
  const eta = who.etaMinutes
  // before a unit is sent the band says what will be: a nurse for MEDIUM, else an ambulance
  const what = unitWord(help.unitType ?? (help.band === 'MEDIUM' ? 'NURSE' : null))
  const nurse = who.unitType === 'NURSE' || who.unitType === 'DOCTOR'
  const watching = !trip && !help.askedForHelp && (help.status === 'MONITORING' || help.status === 'STABILISED')
  const waited = !trip && opened?.id === help.caseId ? Date.parse(help.at) - Date.parse(opened.at) : 0
  const lingering = !watching && waited >= LINGER_MS
  // the phone is the unit's connecting line, never the driver's own number
  const driver = who.driverName && who.connectLine ? { name: who.driverName, phone: who.connectLine } : null
  const call108Now = lingering || !!words?.callNow
  const contact = me.emergencyContact
  const first = contact?.name.split(' ')[0]
  const canCancel = !here && !toHospital
  const unitAt: [number, number] | null = who.unitLatitude != null && who.unitLongitude != null
    ? [who.unitLatitude, who.unitLongitude] : null

  const title = words ? (words.minutes == null ? words.title
    : <>{words.title} in <span className={css.bigSecond}>{words.minutes} min</span></>)
    : here ? helperWords(help.unitType ?? undefined).here
    : toHospital ? (
      <>
        {eta != null && <><span className={css.big}>{eta} min</span>{' '}</>}
        <span>to {help.hospitalName ?? 'hospital'}</span>
      </>
    ) : coming ? (eta == null ? `${what} on the way` : eta < 1 ? `${what} arriving now`
      : <>{what} in <span className={css.big}>{eta} min</span></>)
      : watching ? "We're keeping an eye on you"
        : lingering ? `No ${what.toLowerCase()} free yet. Call ${EMERGENCY_NUMBER} now`
          : `Finding the nearest ${what.toLowerCase()}`
  // a crew out of contact is not "getting ready to leave": the tips for a unit on its way
  const tips = tipsFor(who.state === 'usual' || who.state === 'second' ? who.tripStatus : 'EN_ROUTE', driver?.name)
  const line = words ? words.line : watching ? 'No one has been sent.'
    : lingering ? 'We keep looking while you call.'
      : here ? "Let them in if you can. If you can't get up, send a message."
        : toHospital ? tips[0]
          : !help.askedForHelp ? 'Your readings showed something worrying.'
            : !trip ? 'The control room has your call.'
              : tips[0]

  const callOff = async () => {
    setProblem(null)
    try {
      await cancelHelp()
      setCancelled(true)
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 409 ? 'The crew is already with you.' : "That didn't go through. Try again.")
    }
    setAsking(false)
  }

  const contactRow = contact && (
    <div className={css.contact}>
      <p>{first} is not messaged by the app. Call them if you want them to know.</p>
      <a className={css.quiet} href={`tel:${contact.phone}`} aria-label={`Call ${contact.name}, your emergency contact`}>
        <Phone size={20} aria-hidden="true" />Call {first}
      </a>
    </div>
  )

  return (
    <main className={css.track} data-searching={(!trip && !watching) || undefined}>
      <HelpMap home={[help.patientLatitude, help.patientLongitude]} unit={coming || toHospital ? unitAt : null}
               unitId={who.unitId} lastSeen={crewLastSeen(help)}
               hospital={help.hospitalLatitude != null && help.hospitalLongitude != null
                 ? [help.hospitalLatitude, help.hospitalLongitude] : null}
               riding={toHospital} minutes={coming || toHospital ? eta : null} glideMs={REFRESH_MS} />
      <Emergency108 />
      <Link viewTransition className={css.round} to={home} aria-label="Back home"><ChevronLeft size={22} aria-hidden="true" /></Link>

      <BottomSheet label="Your help" top={(
        <div className={css.statusBlock}>
          {sent && !trip && <p className={css.sent} role="status"><CircleCheck size={18} aria-hidden="true" />Help has been sent</p>}
          <h1>{title}</h1>
          <p className={css.tips}>{line}</p>
          {words?.callNow && <p className={css.callNow}>Call {EMERGENCY_NUMBER} now. Do not wait for us.</p>}
          {/* read out when the case changes; the minutes are left out so a poll does not repeat it */}
          <p className={css.hidden} role="status">{words?.spoken ?? also?.spoken ?? ''}</p>
          {waited > 0 && !watching && <p className={css.waited}>{help.askedForHelp ? 'Asked' : 'Noticed'} {clock(waited)} ago</p>}
          {error && <p role="alert" className={css.problem}>We can't reach the service, so this may be out of date.</p>}
        </div>
      )} middle={(
        <div className={css.sheetBody}>
          {!lost && (driver || who.unitId) && (
            <div className={css.crew}>
              <span className={css.avatar} aria-hidden="true">{(driver?.name ?? unitWord(who.unitType))[0]}</span>
              <div className={css.who}>
                <b>{driver ? `${driver.name} is ${nurse ? `your ${unitWord(who.unitType).toLowerCase()}` : 'driving'}`
                  : `Your ${unitWord(who.unitType).toLowerCase()}`}</b>
                <span>{unitKind(who.unitType)}</span>
              </div>
              {who.unitId && <b className={css.plate} aria-label={`Unit ${who.unitId}`}>{plate(who.unitId)}</b>}
            </div>
          )}
          {words?.rows.map((r) => (
            <p key={r} className={css.lostRow}><WifiOff size={18} aria-hidden="true" />{r}</p>
          ))}
          {also && <p className={css.alsoRow}>{also.row}</p>}

          {!toHospital && !watching && (
            <div>
              <div className={css.progress} role="img" aria-label={`Step ${stage + 1} of 3: ${stages[stage]}`}>
                {stages.map((s, i) => <span key={s} data-on={i <= stage || undefined} />)}
              </div>
              <ol className={css.stages} aria-hidden="true">
                {stages.map((s, i) => <li key={s} data-on={i <= stage || undefined}>{s}</li>)}
              </ol>
            </div>
          )}

          {toHospital && (
            <div className={css.card}>
              <div className={css.cardRow}>
                <CircleCheck size={22} className={css.okIcon} aria-hidden="true" />
                <div><b>The hospital can see your health details</b><span>What you told us about allergies and conditions</span></div>
              </div>
            </div>
          )}
          {toHospital && contactRow}

          {call108Now && (
            <a className={css.redBtn} href={call108}><Phone size={20} aria-hidden="true" />Call {EMERGENCY_NUMBER} now</a>
          )}
          {nurse && !toHospital && (
            <Link viewTransition className={css.outlineBtn} to={`${home}/sos`} state={FROM_HOLD}>
              <TriangleAlert size={20} aria-hidden="true" />I feel worse, get an ambulance
            </Link>
          )}
          {said && (
            <Link viewTransition className={`${css.card} ${css.lastSaid}`} to={`${home}/help/chat`}>
              <MessageCircle size={22} aria-hidden="true" />
              <span><b>{said.name}, {clockTime(said.at)}</b><span>{said.text}</span></span>
              <strong>Reply</strong>
            </Link>
          )}
          <div className={css.talk}>
            {driver && (
              <a className={nurse || here ? css.accentBtn : css.quiet} href={`tel:${driver.phone}`}
                 aria-label={`Call ${driver.name}${nurse ? '' : ', the driver'}`}>
                <Phone size={20} aria-hidden="true" />Call {driver.name}
              </a>
            )}
            <Link viewTransition className={css.quiet} to={`${home}/help/chat`}>
              <MessageCircle size={20} aria-hidden="true" />{lost ? 'Message the control room' : 'Message'}
            </Link>
            {help.hospitalPhone && !driver && (
              <a className={css.quiet} href={`tel:${help.hospitalPhone}`} aria-label={`Call ${help.hospitalName ?? 'the hospital'}`}>
                <Phone size={20} aria-hidden="true" />Call hospital
              </a>
            )}
          </div>
          {!toHospital && !here && !call108Now && (
            <a className={css.outlineBtn} href={call108}><Phone size={20} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
          )}

          {problem && <p role="alert" className={css.problem}>{problem}</p>}
          {canCancel && (
            <button type="button" className={css.quiet} onClick={() => setAsking(true)}>I'm all right, cancel help</button>
          )}
        </div>
      )}>
        <div className={css.sheetBody}>
          {!toHospital && contactRow}
          {help.hospitalPhone && driver && (
            <a className={css.quiet} href={`tel:${help.hospitalPhone}`} aria-label={`Call ${help.hospitalName ?? 'the hospital'}`}>
              <Hospital size={20} aria-hidden="true" />Call {help.hospitalName ?? 'the hospital'}
            </a>
          )}
          <ul className={css.tipList} aria-label="While you wait">
            {tips.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      </BottomSheet>

      {canCancel && asking && (
        <Modal label="Cancel help?" className={css.cancelSheet} onClose={() => setAsking(false)}>
          <div className={css.sheetBody}>
            <h2>{help.backup ? `Cancel both ${what.toLowerCase()}s?` : trip ? `Cancel the ${what.toLowerCase()}?` : 'Cancel help?'}</h2>
            <p>
              {!trip ? 'No one will be sent.'
                : help.backup ? `If you cancel, both ${what.toLowerCase()}s turn back.`
                : driver && eta != null ? `${driver.name} is ${eta} minutes away. If you cancel, they turn back.`
                  : `If you cancel, the ${what.toLowerCase()} turns back.`}
            </p>
            <p>A new worrying reading will send help again.</p>
            <button type="button" className={css.accentBtn} onClick={() => setAsking(false)}>Keep help coming</button>
            <button type="button" className={css.quiet} onClick={() => void callOff()}>Yes, cancel help</button>
          </div>
        </Modal>
      )}
    </main>
  )
}

/** The calm (or plain) screen after a case is over. The mascot only on good endings. */
function Ended({ title, lines, home, mascot }: { title: string; lines: string[]; home: string; mascot?: BinduPose }) {
  return (
    <main className={css.screen}>
      {mascot && <Bindu pose={mascot} size={112} className={css.mascot} />}
      <h1>{title}</h1>
      {lines.map((l) => <p key={l} className={css.sub}>{l}</p>)}
      <div className={css.actions}>
        <Link viewTransition className={css.accentBtn} to={home} replace>Back to Home</Link>
        <a className={css.outlineBtn} href={`tel:${EMERGENCY_NUMBER}`}><Phone size={20} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
      </div>
    </main>
  )
}

/** Who she dresses as once a visit is over: whoever came. */
function endedBy(type: ResourceType | null): BinduPose {
  if (type === 'NURSE') return 'thermo'
  return type === 'AMBULANCE_ALS' || type === 'AMBULANCE_BLS' ? 'steer' : 'saved'
}

/** minutes and seconds, "2:05" */
function clock(ms: number): string {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function tipsFor(trip: HelpInfo['tripStatus'], driver: string | undefined): string[] {
  const phone = driver ? `Keep your phone close, ${driver} may call` : 'Keep your phone close'
  if (trip === 'ASSIGNED') return ['Unlock your front door if you can', 'The crew is getting ready to leave', phone]
  if (trip === 'EN_ROUTE') return ['Unlock your front door if you can', 'Sit or lie down somewhere comfortable', phone]
  if (trip === 'ARRIVED') return ['Let the crew in', 'Tell them how you feel and what you take']
  if (trip === 'TRANSPORTING') return ['Keep your ID and medicines with you', 'The hospital knows you are coming']
  return ['Stay where you are', phone]
}

function unitKind(type: ResourceType | null): string {
  if (type === 'AMBULANCE_ALS') return 'Advanced life support ambulance'
  if (type === 'AMBULANCE_BLS') return 'Basic life support ambulance'
  if (type === 'NURSE') return 'Visiting nurse'
  if (type === 'DOCTOR') return 'Visiting doctor'
  return 'On the way'
}
