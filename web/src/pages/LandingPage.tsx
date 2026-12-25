import { useEffect, useRef, useState } from 'react'
import { Ambulance, Heart, HouseHeart, Phone, ShieldCheck, Siren } from 'lucide-react'
import { Link } from 'react-router'
import { Bindu } from '../components/bindu/Bindu'
import { Plate } from '../components/Plate'
import { EMERGENCY_NUMBER } from '../member/emergency'
import css from './landing.module.css'

/** The five moments of a call, in the same words the app uses; the first two are lit. */
const STEPS = [
  { label: 'Feeling unwell', more: 'Your band notices, or you hold the button.', Icon: Heart },
  { label: 'Help is coming', more: 'The nearest ambulance sets off.', Icon: Siren },
  { label: 'Crew is there', more: 'They already know your allergies and conditions.', Icon: HouseHeart },
  { label: 'Off to hospital', more: 'The hospital knows you are coming.', Icon: Ambulance },
  { label: 'Safe and cared for', more: 'Your family sees that you arrived.', Icon: ShieldCheck },
]

/** How long a press must last to count as "hold" (Bindu steers the ambulance a little way). */
const HOLD_MS = 500
/** How long the ambulance stays away from its spot after a hold. */
const DRIVE_MS = 1600
/** How long the honk and the blinking lights last. */
const HONK_MS = 700

/**
 * The landing page (design boards Landing and LandingPhone): what anyone sees at / before signing in. The promise and
 * a road scene (a road sign, Bindu driving ALS 3, its number plate), then the five moments of a call and the note that
 * 108 still works. Tap the plate: Bindu honks and the lights blink once. Hold it: she steers it a little way along the
 * road. Both ways in lead to the sign-in, where the same code makes a new account.
 */
export function LandingPage() {
  const [honk, setHonk] = useState(false)
  const [driving, setDriving] = useState(false)
  const held = useRef<number | null>(null)
  const timers = useRef<number[]>([])
  const heldLong = useRef(false)

  // nothing may fire after the page is left
  useEffect(() => () => {
    timers.current.forEach(window.clearTimeout)
    if (held.current !== null) window.clearTimeout(held.current)
  }, [])

  const later = (work: () => void, ms: number) => {
    timers.current.push(window.setTimeout(work, ms))
  }
  const press = () => {
    heldLong.current = false
    held.current = window.setTimeout(() => {
      heldLong.current = true
      setDriving(true)
      later(() => setDriving(false), DRIVE_MS)
    }, HOLD_MS)
  }
  const release = () => {
    if (held.current !== null) window.clearTimeout(held.current)
    held.current = null
  }
  const tap = () => {
    // a hold already did its trick; only a short press honks
    if (heldLong.current) return
    setHonk(true)
    later(() => setHonk(false), HONK_MS)
  }

  return (
    <div className={css.page}>
      <div className={css.top}>
        <header className={css.nav}>
          <span className={css.brand}>MediDispatch</span>
          <span className={css.spacer} />
          <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}>
            Emergency? Call <b>{EMERGENCY_NUMBER}</b>
          </a>
          <Link to="/login" className={css.signIn}>Sign in</Link>
        </header>

        <main className={css.hero}>
          <h1>Help that comes{' '}<br />before you call.</h1>
          <p className={css.promise}>If your readings turn dangerous, we send an ambulance and tell you first.</p>
          <p className={css.more}>
            A band checks your heart and oxygen. Or hold one button when something feels wrong. Your family can watch
            the ambulance come.
          </p>
          <div className={css.actions}>
            <Link to="/login" className="btn-primary">Get started</Link>
            <Link to="/login?as=staff" className="btn-secondary">I'm a hospital or crew</Link>
          </div>
        </main>

        <div className={css.scene}>
          <div className={css.signboard} aria-hidden="true">
            <div className={css.board}>
              <span>Asha's home</span>
              <b className="display">6 min</b>
              <small>ALS 3 is on its way</small>
            </div>
            <i className={css.post} />
          </div>
          <div className={css.road} aria-hidden="true">
            <span className={`${css.side} ${css.sideLeft}`}><Plate id="KA 05 HZ 2290" size="sm" /></span>
            <span className={`${css.side} ${css.sideRight}`}><Plate id="KA 01 EC 4471" size="sm" /></span>
          </div>
          <div className={`${css.rig} ${driving ? css.rigAway : ''}`}>
            {honk && <span className={css.honk} role="status">Honk!</span>}
            <Bindu pose={driving ? 'steer' : 'driver'} size={112} />
            <button type="button" className={`${css.plateBtn} ${honk ? css.blink : ''}`} aria-label="Honk the horn of ALS 3"
                    onPointerDown={press} onPointerUp={release} onPointerLeave={release} onPointerCancel={release}
                    onClick={tap}>
              <Plate id="als 3" size="lg" />
            </button>
          </div>
          <p className={css.foot}>
            <span>Bengaluru only, for now. In an emergency, call <a href={`tel:${EMERGENCY_NUMBER}`}>{EMERGENCY_NUMBER}</a>.</span>
            <span className={css.hint}>
              <span className={css.long}>Tap the plate: Bindu honks, the lights blink once. Hold: she steers it a little way along the road.</span>
              <span className={css.short}>Tap the plate: Bindu honks.</span>
            </span>
          </p>
        </div>
      </div>

      <div className={css.body}>
        <section aria-labelledby="story-title">
          <h2 id="story-title">What happens when someone needs help</h2>
          <figure className={css.story} aria-label="How a call unfolds">
            <ol>
              {STEPS.map(({ label, more, Icon }, i) => (
                <li key={label} className={i < 2 ? css.lit : undefined} aria-current={i === 1 ? 'step' : undefined}>
                  <span className={css.dot}><Icon size={24} aria-hidden="true" /></span>
                  <span><b>{label}</b><span className={css.step}>{more}</span></span>
                </li>
              ))}
            </ol>
            <figcaption>Help is on its way to Asha.</figcaption>
          </figure>
        </section>

        <section className={css.together} aria-labelledby="together-title">
          <h2 id="together-title">Nobody has to wait alone</h2>
          <p>The family you add see that help is coming and where the ambulance is, and can talk to the crew. The
            crew and the hospital already know the allergies and conditions you told us about.</p>
          <p>And MediDispatch doesn't replace {EMERGENCY_NUMBER}. If the app can't reach us, it gives you a button
            that calls {EMERGENCY_NUMBER}.</p>
          <a href={`tel:${EMERGENCY_NUMBER}`} className="btn-help">
            <Phone size={18} aria-hidden="true" />Call {EMERGENCY_NUMBER}
          </a>
        </section>
        <footer className={css.end}>
          <Link to="/login" className="btn-primary">Get started</Link>
          <Bindu pose="sleep" size={64} className={css.sleeper} place="landing" label="Play with Bindu" />
        </footer>
      </div>
    </div>
  )
}
