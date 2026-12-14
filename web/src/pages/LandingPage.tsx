import { Ambulance, Heart, HouseHeart, Phone, Plus, ShieldCheck, Siren } from 'lucide-react'
import { Link } from 'react-router'
import { Bindu } from '../components/bindu/Bindu'
import { Logo } from '../components/Logo'
import { EMERGENCY_NUMBER } from '../member/emergency'
import css from './landing.module.css'

/** The roads on the paper map; the ambulance drives along the last one (CSS offset-path). */
const ROADS = [
  'M-20 300 C 200 280, 420 360, 640 330 S 1050 250, 1460 300',
  'M760 -20 C 800 220, 720 460, 790 920',
  'M900 -20 C 940 260, 1060 480, 1020 860',
]

/** The five moments of a call, in the same words the app uses; the first two are lit. */
const STEPS = [
  { label: 'Feeling unwell', more: 'Your band notices, or you hold the button.', Icon: Heart },
  { label: 'Help is coming', more: 'The nearest ambulance sets off.', Icon: Siren },
  { label: 'Crew is there', more: 'They already know your allergies and conditions.', Icon: HouseHeart },
  { label: 'Off to hospital', more: 'The hospital knows you are coming.', Icon: Ambulance },
  { label: 'Safe and cared for', more: 'Your family sees that you arrived.', Icon: ShieldCheck },
]

/** An example of the case chat: who says what, `mine` for the family member whose screen it is. */
const CHAT = [
  { who: 'Control room', text: 'Help is on the way to Asha.' },
  { text: 'I am her daughter. I am coming too.' },
  { who: 'Suresh, driver', text: 'Six minutes out. Can anyone open the door?' },
  { text: 'The neighbour has a key.' },
]

/**
 * The landing page (design boards Landing and LandingPhone): what anyone sees at / before signing in. The promise,
 * the app on a tilted phone (on a phone screen, a small card with Bindu), the five moments of a call, the case chat,
 * and that 108 still works. Both ways in lead to the sign-in, where the same code makes a new account.
 */
export function LandingPage() {
  return (
    <div className={css.page}>
      <div className={css.top}>
        <svg className={css.map} viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
          <defs>
            <pattern id="landing-grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path d="M44 0H0V44" className={css.grid} />
            </pattern>
          </defs>
          <rect width="1440" height="900" fill="url(#landing-grid)" />
          {ROADS.map((d, i) => <path key={d} d={d} className={css.road} strokeWidth={[22, 18, 14][i]} />)}
        </svg>
        <div className={css.traffic} aria-hidden="true">
          <span className={css.ambulance} style={{ offsetPath: `path('${ROADS[2]}')` }}>
            <Plus size={14} strokeWidth={3} />
          </span>
        </div>

        <header className={css.nav}>
          <span className={css.brand}><Logo size={28} />MediDispatch</span>
          <span className={css.spacer} />
          <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}>
            <Phone size={16} aria-hidden="true" /><span className={css.wide}>Emergency? </span>Call {EMERGENCY_NUMBER}
          </a>
          <Link to="/login" className={css.signIn}>Sign in</Link>
          <Link to="/login" className={`${css.go} ${css.goSmall}`}>Get started</Link>
        </header>

        <div className={css.heroRow}>
          <main className={css.hero}>
            <h1>Help that comes{' '}<br />before you call.</h1>
            <p>
              Your band watches your heart while you get on with life. If something's wrong, or you hold one button,
              the nearest ambulance sets off and your family can follow it.
            </p>
            <div className={css.actions}>
              <Link to="/login" className={css.go}>Get started</Link>
              <Link to="/login?as=staff" className={css.ghost}>I'm a hospital or crew</Link>
            </div>
            <small>In an emergency call {EMERGENCY_NUMBER}.</small>
          </main>

          <div className={css.stage}>
            <Bindu pose="wave" size={112} className={css.waver} />
            <div className={css.phone} aria-hidden="true">
              <div className={css.screen}>
                <svg viewBox="0 0 300 640" className={css.phoneMap}>
                  <g className={css.parks}>
                    <path d="M8 112Q40 88 74 114Q88 150 56 168Q18 182 6 150Z" />
                    <path d="M164 254Q202 230 234 260Q242 306 204 314Q156 310 164 254Z" />
                    <path d="M86 42Q124 28 146 58Q140 88 108 88Q78 78 86 42Z" />
                  </g>
                  <path d="M232 158Q276 142 298 176Q312 220 272 238Q232 250 220 212Q212 176 232 158Z" fill="#bbd3e0" />
                  <g className={css.streets} strokeWidth="10">
                    <path d="M-20 96C60 124 124 68 200 114S300 146 330 126" />
                    <path d="M54 -20C70 100 42 220 92 440" />
                    <path d="M240 -20C218 120 262 210 210 440" />
                    <path d="M-20 270C80 240 170 300 330 242" />
                  </g>
                  <g className={css.streets} strokeWidth="4">
                    <path d="M-20 188H320M152 -20V420M-20 358C90 376 200 330 320 368M-20 40L320 210" />
                  </g>
                  <path d="M224 92C212 132 188 96 152 134S96 188 100 300" className={css.route} />
                  <circle cx="100" cy="300" r="26" fill="#f4a950" opacity=".3" />
                  <circle cx="100" cy="300" r="10" fill="#2a1f18" stroke="#a86200" strokeWidth="4" />
                </svg>
                <span className={css.unit}><Ambulance size={24} /></span>
                <div className={css.sheet}>
                  <span className={css.grip} />
                  <b>Ambulance in <span className="display">6 min</span></b>
                  <span className={css.bars}><i /><i /><i /></span>
                  <div className={css.driver}>
                    <span className={css.face}>S</span>
                    <div><b>Suresh</b><small>Ambulance 3</small></div>
                    <span className={css.plate}>KA 05 AB 1234</span>
                  </div>
                  <div className={css.pills}><span>Message</span><span><Phone size={16} />Call Suresh</span></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* a phone screen has no room for the tilted phone: Bindu and one card stand in for it */}
        <div className={css.peek} aria-hidden="true">
          <Bindu pose="wave" size={80} />
          <div><b className="display">Ambulance in 6 min</b><span>Suresh, ALS-3</span></div>
        </div>
      </div>

      <div className={css.body}>
        <section aria-labelledby="story-title">
          <h2 id="story-title">What happens when someone needs help</h2>
          <figure className={css.story} aria-label="How a call unfolds">
            <Bindu pose="idle" size={48} className={css.rider} />
            <ol>
              {STEPS.map(({ label, more, Icon }, i) => (
                <li key={label} className={i < 2 ? css.lit : undefined} aria-current={i === 1 ? 'step' : undefined}>
                  <span className={css.dot}><Icon size={24} aria-hidden="true" /></span>
                  <span><b>{label}</b><span className={css.more}>{more}</span></span>
                </li>
              ))}
            </ol>
            <figcaption>Help is on its way to Asha.</figcaption>
          </figure>
        </section>

        <section className={css.together} aria-labelledby="together-title">
          <div>
            <h2 id="together-title">Nobody has to wait alone</h2>
            <p>The family you add see that help is coming and where the ambulance is, and can talk to the crew. The
              crew and the hospital already know the allergies and conditions you told us about.</p>
            <p>And MediDispatch doesn't replace {EMERGENCY_NUMBER}. If the app can't reach us, it gives you a button
              that calls {EMERGENCY_NUMBER}.</p>
            <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}>
              <Phone size={16} aria-hidden="true" />Call {EMERGENCY_NUMBER}
            </a>
          </div>
          <div className={css.chat} aria-hidden="true">
            <b>Asha's help team</b>
            {CHAT.map(({ who, text }) => (
              <div key={text} className={who ? undefined : css.mine}>
                {who && <small>{who}</small>}
                <span>{text}</span>
              </div>
            ))}
          </div>
        </section>

        <footer className={css.end}>
          <Link to="/login" className={css.go}>Get started</Link>
          <span>Bengaluru only, for now.</span>
          <Bindu pose="sleep" size={64} className={css.sleeper} />
        </footer>
      </div>
    </div>
  )
}
