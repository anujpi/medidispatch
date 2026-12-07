import { useEffect, useRef, useState } from 'react'
import { Check, MapPin, Phone } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { getJson } from '../api/client'
import { askForHelp } from '../api/me'
import type { PatientInfo } from '../api/types'
import { EMERGENCY_NUMBER } from './emergency'
import css from './help.module.css'

/** Seconds to change one's mind before help is sent. */
export const COUNTDOWN_SECONDS = 10
const RING = 2 * Math.PI * 96
/** the seconds read out loud */
const SPOKEN = [10, 5, 3, 2, 1]

type Phase = 'counting' | 'sending' | 'sent' | 'cancelled' | 'failed'
type Spot = { latitude: number; longitude: number }
/** where help will go: still asking the phone, where the phone is, or home (location off, refused or too slow) */
type Where = 'finding' | 'here' | 'home'

/** How long "Help has been sent" stays before the screen moves on to who is coming. */
const SENT_PAUSE_MS = 2500

/**
 * Sending help (design screen 11): ten seconds to cancel, then help is asked for. Nothing reaches the service until
 * the count ends, so Cancel works with no network. While it counts, the phone is asked where it is, so help goes
 * there (home if location is off or slow), and the screen says which, so nobody waits at the wrong door.
 * Sending now is the big button; cancelling is the smaller one under it, since the count sends by itself anyway.
 */
export function CountdownPage() {
  const { patientId = '' } = useParams()
  const navigate = useNavigate()
  const home = `/patient/${encodeURIComponent(patientId)}`
  const [left, setLeft] = useState(COUNTDOWN_SECONDS)
  const [phase, setPhase] = useState<Phase>('counting')
  const [contact, setContact] = useState<string | null>(null)
  const spot = useRef<Spot | null>(null)
  const [where, setWhere] = useState<Where>(navigator.geolocation ? 'finding' : 'home')

  useEffect(() => {
    getJson<PatientInfo>(`/api/patients/${encodeURIComponent(patientId)}`)
      .then((p) => setContact(p.emergencyContact?.name.split(' ')[0] ?? null), () => {})
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          spot.current = { latitude: p.coords.latitude, longitude: p.coords.longitude }
          setWhere('here')
        },
        () => setWhere('home'),
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
      )
    }
  }, [patientId])

  const send = async () => {
    setPhase('sending')
    try {
      await askForHelp(spot.current)
      setPhase('sent')
    } catch {
      setPhase('failed')
    }
  }

  useEffect(() => {
    if (phase !== 'counting') return
    const timer = window.setTimeout(() => {
      if (left <= 1) {
        setLeft(0)
        void send()
      } else {
        setLeft(left - 1)
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [left, phase])

  // a moment to read "Help has been sent", then on to who is coming (the button skips the wait)
  useEffect(() => {
    if (phase !== 'sent') return
    const timer = window.setTimeout(() => navigate(`${home}/help`, { replace: true, viewTransition: true }), SENT_PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [phase, home, navigate])

  // a screen reader hears the count at the moments that matter, not every second over the buttons
  const said = phase === 'sending' ? 'Sending help' : SPOKEN.includes(left) ? `${left}` : ''

  const goingTo = where === 'here' ? 'Sending to where you are now'
    : where === 'home' ? 'Sending to your home address. Your location is off'
      : 'Finding where you are. Your home address if we can\'t'

  const again = () => {
    setLeft(COUNTDOWN_SECONDS)
    setPhase('counting')
  }

  return (
    <main className={css.red}>
      {(phase === 'counting' || phase === 'sending') && (
        <>
          <h1>Sending help in</h1>
          <p className={css.hidden} aria-live="assertive" aria-atomic="true">{said}</p>
          <div className={css.timer} role="timer" aria-label={`${left} seconds left`}>
            <svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
              <circle cx="110" cy="110" r="96" className={css.timerBack} />
              <circle cx="110" cy="110" r="96" className={css.timerLeft} strokeDasharray={RING}
                      strokeDashoffset={RING * (1 - left / COUNTDOWN_SECONDS)} transform="rotate(-90 110 110)" />
            </svg>
            <b>{left}</b>
          </div>
          <p className={css.goingTo} aria-live="polite"><MapPin size={16} aria-hidden="true" />{goingTo}.</p>
          <p>The nearest ambulance comes to you{contact ? `, and you can call ${contact} from the next screen` : ''}.</p>
          <button type="button" className={css.white} disabled={phase === 'sending'} onClick={() => void send()}>
            Send help now
          </button>
          <button type="button" className={css.outline} disabled={phase === 'sending'} onClick={() => setPhase('cancelled')}>
            Cancel, I'm all right
          </button>
        </>
      )}
      {phase === 'sent' && (
        <>
          <span className={css.tick} aria-hidden="true"><Check size={52} /></span>
          <h1>Help has been sent</h1>
          <p>Stay where you are. Unlock the door if you can.</p>
          <Link viewTransition className={css.white} to={`${home}/help`} replace>See who is coming</Link>
        </>
      )}
      {phase === 'cancelled' && (
        <>
          <h1 className={css.spaced}>Okay, nothing was sent</h1>
          <p>Glad you're all right.</p>
          <button type="button" className={css.white} onClick={() => navigate(home, { replace: true, viewTransition: true })}>Back home</button>
          <button type="button" className={css.plain} onClick={again}>Start the countdown again</button>
        </>
      )}
      {phase === 'failed' && (
        <>
          <h1 className={css.spaced}>We couldn't reach the service</h1>
          <p>Call the ambulance directly. We will keep trying if you press Try again.</p>
          <a className={css.white} href={`tel:${EMERGENCY_NUMBER}`}><Phone size={20} aria-hidden="true" /> Call {EMERGENCY_NUMBER}</a>
          <button type="button" className={css.plain} onClick={() => void send()}>Try again</button>
        </>
      )}
    </main>
  )
}
