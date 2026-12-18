import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, CircleCheck, Info, MapPin, Phone, WifiOff } from 'lucide-react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { getJson } from '../api/client'
import { askForHelp } from '../api/me'
import { Bindu } from '../components/bindu/Bindu'
import type { PatientInfo } from '../api/types'
import { EMERGENCY_NUMBER } from './emergency'
import { Emergency108 } from './Emergency108'
import css from './help.module.css'


/** Seconds to change one's mind before help is sent. */
export const COUNTDOWN_SECONDS = 10
const RING = 2 * Math.PI * 100
/** the seconds read out loud */
const SPOKEN = [10, 5, 3, 2, 1]

type Phase = 'counting' | 'sending' | 'cancelled' | 'failed'
type Spot = { latitude: number; longitude: number }
/** where help will go: still asking the phone, where the phone is, or home (location off, refused or too slow) */
type Where = 'finding' | 'here' | 'home'

/**
 * Sending help (design screen 11): ten seconds to cancel, then help is asked for. Nothing reaches the service until
 * the count ends, so Cancel works with no network. While it counts, the phone is asked where it is, so help goes
 * there (home if location is off or slow), and the screen says which, so nobody waits at the wrong door. Once sent
 * it goes straight to who is coming.
 * Sending now is the big button; cancelling is the smaller one under it, since the count sends by itself anyway.
 */
export function CountdownPage() {
  const { patientId = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [allowed] = useState(() => (location.state as { hold?: boolean } | null)?.hold === true)
  // wipe the state once read, so a reload of this address cannot start the countdown again
  useEffect(() => {
    if (allowed) navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!allowed) return <Navigate to={`/patient/${encodeURIComponent(patientId)}`} replace />
  return <Countdown patientId={patientId} />
}

function Countdown({ patientId }: { patientId: string }) {
  const navigate = useNavigate()
  const home = `/patient/${encodeURIComponent(patientId)}`
  const [left, setLeft] = useState(COUNTDOWN_SECONDS)
  const [phase, setPhase] = useState<Phase>('counting')
  const [contact, setContact] = useState<PatientInfo['emergencyContact']>(null)
  const spot = useRef<Spot | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [where, setWhere] = useState<Where>(navigator.geolocation ? 'finding' : 'home')

  // asks the phone where it is; until it answers, help goes home
  const locate = useCallback(() => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (p) => {
        spot.current = { latitude: p.coords.latitude, longitude: p.coords.longitude }
        setWhere('here')
      },
      () => setWhere('home'),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
    )
  }, [])

  useEffect(() => {
    getJson<PatientInfo>(`/api/patients/${encodeURIComponent(patientId)}`)
      .then((p) => setContact(p.emergencyContact), () => {})
    locate()
  }, [patientId, locate])

  useEffect(() => {
    const check = () => setOnline(navigator.onLine)
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [])

  const send = async () => {
    setPhase('sending')
    try {
      await askForHelp(spot.current)
      navigate(`${home}/help`, { replace: true, viewTransition: true, state: { sent: true } })
    } catch {
      setPhase('failed')
    }
  }

  // the count is read from a fixed deadline, not counted down by chained timeouts, so a busy or backgrounded
  // phone cannot make ten seconds last longer (the ring and the number follow the clock)
  const deadline = useRef(0)
  const sender = useRef(send)
  useEffect(() => {
    sender.current = send
  })
  useEffect(() => {
    if (phase !== 'counting') return
    deadline.current = Date.now() + COUNTDOWN_SECONDS * 1000
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining === 0) {
        window.clearInterval(timer)
        void sender.current()
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [phase])

  // a screen reader hears the count at the moments that matter, not every second over the buttons
  const said = phase === 'sending' ? 'Sending help' : SPOKEN.includes(left) ? `${left}` : ''

  const [whereTitle, whereText] = where === 'here' ? ['We found where you are', 'Sending to where you are now.']
    : where === 'home' ? ["We can't find you.", 'Sending to your home address. Somewhere else? Tell the crew.']
      : ['Finding where you are', "Your home address if we can't."]
  const first = contact?.name.split(' ')[0]

  const again = () => {
    setLeft(COUNTDOWN_SECONDS)
    setPhase('counting')
  }
  const goHome = () => navigate(home, { replace: true, viewTransition: true })
  const call108 = `tel:${EMERGENCY_NUMBER}`

  return (
    <main className={css.screen}>
      {(phase === 'counting' || phase === 'sending') && (
        <>
          <Emergency108 />
          <h1>Sending help in <span>{left}.</span></h1>
          <p className={css.sub} role={online ? undefined : 'alert'}>
            {online ? 'An ambulance is sent when this reaches 0.' : `No connection. Call ${EMERGENCY_NUMBER} for an ambulance.`}
          </p>
          <p className={css.hidden} aria-live="assertive" aria-atomic="true">{said}</p>
          <div className={css.timer} role="timer" aria-label={`${left} seconds left`}>
            <svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
              <circle cx="110" cy="110" r="100" className={css.timerBack} />
              <circle cx="110" cy="110" r="100" className={css.timerLeft} strokeDasharray={RING}
                      strokeDashoffset={RING * (1 - left / COUNTDOWN_SECONDS)} transform="rotate(-90 110 110)" />
              <circle cx="110" cy="110" r="76" className={css.timerDisc} />
            </svg>
            <b>{left}</b>
          </div>
          <div className={css.card}>
            <div className={css.cardRow} aria-live="polite">
              {where === 'here' ? <CircleCheck size={22} className={css.okIcon} aria-hidden="true" />
                : where === 'home' ? <Info size={22} className={css.watchIcon} aria-hidden="true" />
                  : <MapPin size={22} aria-hidden="true" />}
              <div><b>{whereTitle}</b><span>{whereText}</span></div>
              {/* small and calm, off to the side, away from Send, Cancel and 108 (board M2PatientCountdown) */}
              <Bindu pose="idle" size={40} className={css.cornerBindu} passive />
            </div>
            {where === 'home' && navigator.geolocation && (
              <button type="button" className={css.quiet} onClick={() => { setWhere('finding'); locate() }}>Try again</button>
            )}
          </div>
          {contact && (
            <div className={css.contact}>
              <p>{first} is not messaged by the app. Call them if you want them to know.</p>
              <a className={css.quiet} href={`tel:${contact.phone}`}><Phone size={20} aria-hidden="true" />Call {first}</a>
            </div>
          )}
          <div className={css.actions}>
            <button type="button" className={css.redBtn} disabled={phase === 'sending'} onClick={() => void send()}>
              Send help now
            </button>
            <button type="button" className={css.quiet} disabled={phase === 'sending'} onClick={() => setPhase('cancelled')}>
              I'm all right, cancel
            </button>
            <a className={css.textLink} href={call108}>Or call {EMERGENCY_NUMBER} yourself</a>
          </div>
        </>
      )}
      {phase === 'cancelled' && (
        <>
          <Bindu pose="idle" size={112} className={css.mascot} />
          <h1>Okay, nothing was sent</h1>
          <p className={css.sub}>Glad you're all right.</p>
          <div className={css.actions}>
            <button type="button" className={css.accentBtn} onClick={goHome}>Back to Home</button>
            <button type="button" className={css.quiet} onClick={again}>Start the countdown again</button>
            <a className={css.outlineBtn} href={call108}><Phone size={20} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
          </div>
        </>
      )}
      {phase === 'failed' && (
        <div className={css.failed}>
          <button type="button" className={css.roundBtn} aria-label="Back home" onClick={goHome}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <WifiOff size={52} className={css.watchIcon} aria-hidden="true" />
          <h1>We couldn't reach the service</h1>
          <p className={css.sub}>Your call for help may not have gone through. Call {EMERGENCY_NUMBER} for an ambulance.</p>
          <div className={css.actions}>
            <a className={css.redBtn} href={call108}><Phone size={20} aria-hidden="true" /> Call {EMERGENCY_NUMBER}</a>
            <button type="button" className={css.quiet} onClick={() => void send()}>Try again</button>
          </div>
        </div>
      )}
    </main>
  )
}
