import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronLeft, Phone } from 'lucide-react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { ApiError, postJson, problemText } from '../api/client'
import { currentSession, forgetExpired, homeFor, saveSession, sessionExpired, type Session } from '../api/auth'
import { authConfig, codeSignIn, googleSignIn, passwordSignIn } from '../api/signIn'
import { Bindu, type BinduPose } from '../components/bindu/Bindu'
import { Plate } from '../components/Plate'
import { PasswordInput } from '../components/PasswordInput'
import { EMERGENCY_NUMBER } from '../member/emergency'
import { GoogleButton } from './GoogleButton'
import css from './login.module.css'

/** How long before a new code can be asked for (the service's own limit). */
const RESEND_SECONDS = 30
const CODE_LENGTH = 6

/**
 * Signing in (design boards SignIn, SignUpCode, SessionExpired): a password with a phone number, username or email; or
 * a 6-digit code sent to the phone; or a linked Google account. A code also makes a new account, and staff use the same
 * page (?as=staff). The token is kept for the tab (30 days for a member who asks), and the person lands on their own
 * screen (or on the page they were sent here from). A member whose sign-in ran out is told so first, with 108 one
 * press away.
 */
export function LoginPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [step, setStep] = useState<'password' | 'phone' | 'code'>('password')
  const [creating, setCreating] = useState(false)
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [clientId, setClientId] = useState<string | null>(null)
  // a Google sign-in that has no phone yet: linked once a code proves one
  const [linking, setLinking] = useState<string | null>(null)
  const [phone, setPhone] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [expired, setExpired] = useState(sessionExpired)

  useEffect(() => {
    // without the answer there is simply no Google button
    authConfig().then((c) => setClientId(c.googleClientId)).catch(() => {})
  }, [])

  // only a path inside this app: never another site's address
  const asked = params.get('next')
  const next = asked && /^\/(?![/\\])/.test(asked) ? asked : null
  const already = currentSession()
  if (already) {
    return <Navigate to={next ?? homeFor(already)} replace />
  }
  const staff = params.get('as') === 'staff'

  const arrive = (session: Session) => {
    saveSession(session)
    navigate(next ?? homeFor(session), { replace: true })
  }

  const toStep = (to: 'password' | 'phone', isNew = false) => {
    setProblem(null)
    setCreating(isNew)
    setStep(to)
  }

  const withPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (!identifier.trim() || !password) {
      setProblem('Enter your phone number, username or email, and your password.')
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      arrive(await passwordSignIn(identifier.trim(), password, remember))
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 401
        ? "That number and password don't match. Try again, or get a sign-in code."
        : problemText(e))
      setBusy(false)
    }
  }

  const withGoogle = async (credential: string) => {
    setProblem(null)
    try {
      arrive(await googleSignIn(credential, remember))
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setLinking(credential)
        setStep('phone')
        return
      }
      setProblem(problemText(e))
    }
  }

  const sendCode = async (event: FormEvent) => {
    event.preventDefault()
    const digits = phone.replace(/\D/g, '')
    if (digits.length !== 10) {
      setProblem('Enter your 10-digit mobile number.')
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await postJson('/api/auth/code', { phone: '+91 ' + digits })
      setStep('code')
    } catch (e) {
      setProblem(problemText(e))
    } finally {
      setBusy(false)
    }
  }

  const signIn = async (code: string) => {
    setBusy(true)
    setProblem(null)
    try {
      arrive(await codeSignIn('+91 ' + phone.replace(/\D/g, ''), code, remember, linking))
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 401
        ? 'That code is wrong or has expired. Check it, or ask for a new one.'
        : problemText(e))
      setBusy(false)
    }
  }

  if (expired) {
    return (
      <Shell pose="driver">
        <div className={css.intro}>
          <h1>You're signed out</h1>
          <p>Sign in again to hold for help. In an emergency you can still call {EMERGENCY_NUMBER}.</p>
        </div>
        <div className={css.bottom}>
          <a href={`tel:${EMERGENCY_NUMBER}`} className={`btn-help ${css.wide}`}>
            <Phone size={22} aria-hidden="true" />Call {EMERGENCY_NUMBER}
          </a>
          <button type="button" className={`btn-primary ${css.wide}`} onClick={() => { forgetExpired(); setExpired(false) }}>
            Sign in to ask for help here
          </button>
        </div>
      </Shell>
    )
  }

  const keep = (
    <label className={css.keep}>
      <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
      <span>Keep me signed in<small>For members, on your own phone: 30 days.</small></span>
    </label>
  )
  const problemLine = problem && (
    <p id="login-problem" role="alert" className={css.problem}>{problem}</p>
  )
  const intro = <h1 className={css.hero}>Help that comes before you call.</h1>
  // she scratches her head when something went wrong: small, off to the side, never red
  const pose: BinduPose = problem ? 'scratch' : 'wave'

  return (
    <Shell pose={pose}>
      {step === 'password' && (
        <form className={`${css.form} ${css.centred}`} onSubmit={withPassword} noValidate>
          {intro}
          <p className={css.lead}>{staff
            ? 'Staff sign in with a password, or with a code sent to the number your hospital or ambulance service gave us.'
            : 'If your readings turn dangerous, we send an ambulance and tell you first.'}</p>
          <div className={css.field}>
            <label htmlFor="identifier">Phone number or username</label>
            <div className={css.phone}>
              <input id="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false}
                     value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
            </div>
          </div>
          <PasswordInput id="password" label="Password" autoComplete="current-password" value={password}
                         onChange={setPassword} invalid={problem !== null} describedBy={problem ? 'login-problem' : undefined} />
          {problemLine}
          <button type="button" className={css.link} onClick={() => toStep('phone')}>Get a sign-in code</button>
          {keep}
          <button type="submit" className={`btn-primary ${css.wide}`} disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
          {clientId && <GoogleButton clientId={clientId} onCredential={withGoogle} />}
          {!staff && (
            <p className={css.note}>
              New here? <button type="button" className={css.link} onClick={() => toStep('phone', true)}>Create an account</button>
            </p>
          )}
        </form>
      )}
      {step === 'phone' && (
        <form className={`${css.form} ${css.centred}`} onSubmit={sendCode} noValidate>
          {intro}
          <p className={css.lead}>{linking
            ? "This Google account is new here. Prove your mobile number once and we'll link them."
            : creating
              ? "Enter your mobile number. We'll send a 6-digit code to start your account."
              : "We'll send a 6-digit code to your mobile number."}</p>
          <div className={css.field}>
            <label htmlFor="phone">Mobile number</label>
            <div className={css.phone}>
              <span>+91</span>
              <input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98450 12345"
                     value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={problem !== null}
                     aria-describedby={problem ? 'login-problem' : undefined} />
            </div>
          </div>
          {keep}
          {problemLine}
          <button type="submit" className={`btn-primary ${css.wide}`} disabled={busy}>{busy ? 'Sending' : 'Send me a code'}</button>
          <button type="button" className={`btn-secondary ${css.wide}`} onClick={() => { setLinking(null); toStep('password') }}>
            Use a password instead
          </button>
          {!staff && <p className={css.note}>New here? The same code makes your account.</p>}
        </form>
      )}
      {step === 'code' && (
        <CodeStep phone={phone} busy={busy} problem={problem} onSubmit={signIn}
                  onChangeNumber={() => { setStep('phone'); setProblem(null) }}
                  onResend={async () => {
                    setProblem(null)
                    try {
                      await postJson('/api/auth/code', { phone: '+91 ' + phone.replace(/\D/g, '') })
                    } catch (e) {
                      setProblem(problemText(e))
                    }
                  }} />
      )}
      {/* someone in trouble may land here signed out: the way to help is one tap, on both steps */}
      <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}><Phone size={14} aria-hidden="true" />Emergency? Call {EMERGENCY_NUMBER}</a>
    </Shell>
  )
}

/**
 * The page around every step (boards SignIn and SignInPhone): the wordmark (a link back to the landing page), the step
 * itself on the left, and on a wide screen the same road scene as the landing page on the right, with Bindu driving ALS 3.
 */
function Shell({ pose, children }: { pose: BinduPose; children: ReactNode }) {
  return (
    <main className={css.page}>
      <div className={css.left}>
        <div className={css.head}>
          <Link to="/" className={css.brand} aria-label="MediDispatch home">MediDispatch</Link>
          <Bindu pose={pose} size={64} className={css.corner} place="sign-in" label="Play with Bindu" />
        </div>
        {children}
      </div>
      <aside className={css.scene} aria-hidden="true">
        <div className={css.signboard}>
          <div className={css.board}>
            <span>Asha's home</span>
            <b className="display">6 min</b>
            <small>ALS 3 is on its way</small>
          </div>
          <i className={css.post} />
        </div>
        <div className={css.road} />
        <div className={css.rig}>
          <Bindu pose={pose === 'wave' ? 'driver' : pose} size={112} />
          <span className={css.plate}><Plate id="als 3" size="lg" /></span>
        </div>
      </aside>
    </main>
  )
}

// the code: six boxes drawn over ONE real input, so typing, paste, SMS autofill and screen readers all just work
function CodeStep({ phone, busy, problem, onSubmit, onChangeNumber, onResend }: {
  phone: string
  busy: boolean
  problem: string | null
  onSubmit: (code: string) => void
  onChangeNumber: () => void
  onResend: () => void
}) {
  const [code, setCode] = useState('')
  const [focused, setFocused] = useState(true)
  const [left, setLeft] = useState(RESEND_SECONDS)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (left <= 0) return
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (code.length === CODE_LENGTH) onSubmit(code)
  }

  const boxes = []
  for (let i = 0; i < CODE_LENGTH; i++) {
    const active = focused && (i === code.length || (i === CODE_LENGTH - 1 && code.length === CODE_LENGTH))
    if (i === 3) boxes.push(<span key="gap" className={css.gap} />)
    boxes.push(
      <span key={i} className={`${css.box} ${active ? css.boxActive : ''} ${problem ? css.boxWrong : ''}`}>
        {code[i] ?? ''}
        {active && code.length < CODE_LENGTH && <span className={css.caret} />}
      </span>,
    )
  }

  return (
    <form className={css.form} onSubmit={submit}>
      <button type="button" className={css.back} onClick={onChangeNumber} aria-label="Back"><ChevronLeft size={20} aria-hidden="true" /></button>
      <h1>Enter the code</h1>
      <p className={css.lead}>Six digits for +91 {phone.replace(/\D/g, '').replace(/(\d{5})(\d{5})/, '$1 $2')}.</p>
      <div className={css.field}>
        <label htmlFor="code">Verification code</label>
        <div className={css.codeWrap} onClick={() => input.current?.focus()}>
          <input id="code" ref={input} className={css.codeInput} inputMode="numeric" autoComplete="one-time-code"
                 maxLength={CODE_LENGTH} value={code} autoFocus
                 onChange={(e) => {
                   const next = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)
                   setCode(next)
                   // the sixth digit (typed, pasted or filled from the text) sends itself
                   if (next.length === CODE_LENGTH && next !== code && !busy) onSubmit(next)
                 }}
                 onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                 aria-invalid={problem !== null} aria-describedby={problem ? 'code-problem' : undefined} />
          <div className={css.boxes} aria-hidden="true">{boxes}</div>
        </div>
      </div>
      {problem && <p id="code-problem" role="alert" className={css.problem}>{problem}</p>}
      {left > 0
        ? <span className={css.countdown}>Send a new code in <b>{left} s</b></span>
        : <button type="button" className={css.link} onClick={() => { setLeft(RESEND_SECONDS); setCode(''); onResend() }}>
            Send a new code
          </button>}
      <button type="button" className={css.link} onClick={onChangeNumber}>Change number</button>
      <details className={css.help}>
        <summary>Can't get the code?</summary>
        <ul>
          <li>Check the number above is yours. If not, choose Change number.</li>
          <li>Texts can take a minute. After 30 seconds you can ask for a new code, up to 3 an hour.</li>
          <li>Changed your number? Sign in with the new one and make a new account; moving your old one over comes later.</li>
        </ul>
      </details>
      <button type="submit" className={`btn-primary ${css.wide} ${css.foot}`} disabled={busy || code.length < CODE_LENGTH}>
        {busy ? 'Signing in' : 'Continue'}
      </button>
    </form>
  )
}
