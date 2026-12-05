import { useEffect, useRef, useState } from 'react'
import { Check, Phone } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { getJson } from '../api/client'
import { askForHelp } from '../api/me'
import type { PatientInfo } from '../api/types'
import { EMERGENCY_NUMBER } from './emergency'
import css from './help.module.css'

/** Seconds to change one's mind before help is sent. */
export const COUNTDOWN_SECONDS = 10
const RING = 2 * Math.PI * 96

type Phase = 'counting' | 'sending' | 'sent' | 'cancelled' | 'failed'
type Spot = { latitude: number; longitude: number }

/**
 * Sending help (design screen 11): ten seconds to cancel, then help is asked for. Nothing reaches the service until
 * the count ends, so Cancel works with no network. While it counts, the phone is asked where it is, so help goes
 * there (home if location is off or slow).
 */
export function CountdownPage() {
  const { patientId = '' } = useParams()
  const navigate = useNavigate()
  const home = `/patient/${encodeURIComponent(patientId)}`
  const [left, setLeft] = useState(COUNTDOWN_SECONDS)
  const [phase, setPhase] = useState<Phase>('counting')
  const [contact, setContact] = useState<string | null>(null)
  const spot = useRef<Spot | null>(null)

  useEffect(() => {
    getJson<PatientInfo>(`/api/patients/${encodeURIComponent(patientId)}`)
      .then((p) => setContact(p.emergencyContact?.name.split(' ')[0] ?? null), () => {})
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => { spot.current = { latitude: p.coords.latitude, longitude: p.coords.longitude } },
        () => {},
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

  const again = () => {
    setLeft(COUNTDOWN_SECONDS)
    setPhase('counting')
  }

  return (
    <main className={css.red}>
      {(phase === 'counting' || phase === 'sending') && (
        <>
          <h1>Sending help in</h1>
          <div className={css.timer} role="timer" aria-live="polite" aria-label={`${left} seconds left`}>
            <svg width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
              <circle cx="110" cy="110" r="96" className={css.timerBack} />
              <circle cx="110" cy="110" r="96" className={css.timerLeft} strokeDasharray={RING}
                      strokeDashoffset={RING * (1 - left / COUNTDOWN_SECONDS)} transform="rotate(-90 110 110)" />
            </svg>
            <b>{left}</b>
          </div>
          <p>We'll send the nearest ambulance to where you are{contact ? `, and you can call ${contact} from the next screen` : ''}.</p>
          <button type="button" className={css.white} disabled={phase === 'sending'} onClick={() => setPhase('cancelled')}>
            Cancel, I'm all right
          </button>
          <button type="button" className={css.plain} disabled={phase === 'sending'} onClick={() => void send()}>
            Send help now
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
