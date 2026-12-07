import { useEffect, useState } from 'react'
import { Heart, Phone, Plus } from 'lucide-react'
import { EMERGENCY_NUMBER } from '../member/emergency'
import { Link } from 'react-router'
import { JourneyStrip } from '../components/JourneyStrip'
import type { JourneyStep } from '../components/journey'
import { Logo } from '../components/Logo'
import css from './landing.module.css'

/** The roads on the paper map; the ambulances drive along the same curves (CSS offset-path). */
const ROADS = [
  'M-20 300 C 200 280, 420 360, 640 330 S 1050 250, 1300 300',
  'M560 -20 C 590 200, 520 420, 600 860',
  'M820 -20 C 860 260, 980 480, 940 860',
  'M-20 640 C 300 600, 700 700, 1300 560',
]

/** How long the story of a call stays on each step before moving on. */
export const STORY_STEP_MS = 2600

/**
 * The landing page (design board L1, Dec 6): what anyone sees at / before signing in. A paper map of Bengaluru
 * with ambulances driving its roads and people's pins pulsing, the promise in one line, and the app on a tilted phone
 * showing Help is coming (on a phone, upright under the buttons). Below it, the answers someone wants before giving a
 * phone number: what happens in a call, who sees what, and that 108 still works. Both ways in lead to the sign-in,
 * where the same code makes a new account. Inspired by 21st.dev's GoRide hero (by clevision), rebuilt in CSS with
 * the app's own tokens, so it follows the theme. Everything that moves stops under reduced motion.
 */
export function LandingPage() {
  const step = useStoryStep()
  return (
    <div className={css.page}>
      <div className={css.top}>
      <svg className={css.map} viewBox="0 0 1280 820" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern id="landing-grid" width="44" height="44" patternUnits="userSpaceOnUse">
            <path d="M44 0H0V44" className={css.grid} />
          </pattern>
        </defs>
        <rect width="1280" height="820" fill="url(#landing-grid)" />
        <rect x="610" y="520" width="150" height="110" rx="18" className={css.park} />
        <rect x="1010" y="40" width="210" height="120" rx="22" className={css.park} />
        <ellipse cx="700" cy="170" rx="95" ry="55" className={css.lake} />
        <ellipse cx="1150" cy="690" rx="120" ry="70" className={css.lake} />
        {ROADS.map((d, i) => <path key={d} d={d} className={css.road} strokeWidth={[22, 18, 14, 16][i]} />)}
        <text x="640" y="110" className={css.place}>Indiranagar</text>
        <text x="560" y="780" className={css.place}>Jayanagar</text>
        <text x="40" y="790" className={css.place}>Koramangala</text>
      </svg>
      <div className={css.traffic} aria-hidden="true">
        {[0, 1, 3].map((road, i) => (
          <span key={road} className={css.ambulance} data-n={i} style={{ offsetPath: `path('${ROADS[road]}')` }}>
            <Plus size={14} strokeWidth={3} />
          </span>
        ))}
        <span className={css.pin} data-n="0" />
        <span className={css.pin} data-n="1" />
        <span className={css.pin} data-n="2" />
      </div>

      <header className={css.nav}>
        <span className={css.brand}><Logo size={28} /><span className={css.brandWord}>MediDispatch</span></span>
        <span className={css.spacer} />
        <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}><Phone size={14} aria-hidden="true" /><span className={css.wide}>Emergency? </span>Call {EMERGENCY_NUMBER}</a>
        <Link to="/login" className={css.signIn}>Sign in</Link>
        <Link to="/login" className={`${css.go} ${css.goSmall}`}>Get started</Link>
      </header>

      <div className={css.heroGrid}>
      <main className={css.hero}>
        <h1>Help,{' '}<br />one press away.</h1>
        <p>
          Your band watches your heart while you get on with life. If something's wrong, or you hold one button, the
          nearest ambulance sets off and your family can follow it.
        </p>
        <div className={css.actions}>
          <Link to="/login" className={css.go}>Get started</Link>
          <Link to="/login?as=staff" className={css.ghost}>I'm a hospital or crew</Link>
        </div>
      </main>

      <div className={css.stage}>
      <div className={css.float} data-n="0" aria-hidden="true">
        <i className={css.heart}><Heart size={16} fill="currentColor" /></i>
        <div><b>Appa's heart is back to normal</b><small>72 bpm, just now</small></div>
      </div>

      <div className={css.phone} aria-hidden="true">
        <div className={css.screen}>
          <svg viewBox="0 0 280 600" className={css.phoneMap}>
            <path d="M-10 120 C 80 140, 160 90, 290 130" className={css.road} strokeWidth="12" />
            <path d="M60 -10 C 80 160, 40 260, 90 620" className={css.road} strokeWidth="10" />
            <path d="M200 -10 C 220 200, 170 300, 230 620" className={css.road} strokeWidth="10" />
            <rect x="120" y="40" width="70" height="50" rx="10" className={css.park} />
            <path d="M200 60 C 220 160, 120 180, 140 290" className={css.route} />
            <circle cx="140" cy="290" r="22" className={css.youHalo} />
            <circle cx="140" cy="290" r="9" className={css.you} />
            <rect x="186" y="46" width="28" height="28" rx="9" className={css.unit} />
            <path d="M200 54v12M194 60h12" className={css.unitCross} />
          </svg>
          <span className={css.eta}>6<small>min</small></span>
          <div className={css.sheet}>
            <span className={css.grip} />
            <b>Ambulance arriving in 6 min</b>
            <span className={css.progress}><span /></span>
            <div className={css.driver}>
              <span className={css.driverMark}>SM</span>
              <div><b>Suresh, ALS-3</b><small>Your people can see this</small></div>
              <span className={css.call}><Phone size={16} /></span>
            </div>
            <span className={css.hold}>Message the crew</span>
          </div>
        </div>
      </div>
      </div>
      </div>
      </div>

      <section className={css.section} aria-labelledby="story-title">
        <h2 id="story-title">What happens when someone needs help</h2>
        <figure className={css.story} aria-label="How a call unfolds">
          <JourneyStrip step={step} name="Asha" />
        </figure>
      </section>

      <section className={`${css.section} ${css.facts}`} aria-label="Before you sign up">
        <div className={css.lead}>
          <h3>108 still works</h3>
          <p>MediDispatch doesn't replace 108. If the app can't reach us, it gives you a button that calls 108.</p>
          <a href={`tel:${EMERGENCY_NUMBER}`}><Phone size={16} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
        </div>
        <div>
          <h3>Your people follow along</h3>
          <p>The family and friends you add see that help is coming and where the ambulance is, and can talk in the case
            chat. You choose who also sees your location, medical record and insurance.</p>
        </div>
        <div>
          <h3>The crew arrives knowing you</h3>
          <p>The crew and the hospital see what you tell us about yourself, like allergies and conditions, when you need
            help. The hospital knows you are coming before the doors open.</p>
        </div>
      </section>

      <footer className={css.end}>
        <Link to="/login" className={css.go}>Get started</Link>
        <span>Bengaluru only, for now.</span>
      </footer>
    </div>
  )
}

/** Moves the story one step every {@link STORY_STEP_MS}, round and round; with reduced motion it stays on "Help is coming". */
function useStoryStep(): JourneyStep {
  const [step, setStep] = useState<JourneyStep>(1)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setStep((s) => ((s + 1) % 5) as JourneyStep), STORY_STEP_MS)
    return () => window.clearInterval(timer)
  }, [])
  return step
}
