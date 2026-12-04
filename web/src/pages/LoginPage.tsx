import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Activity, Ambulance, Heart, Hospital, MessageSquareText } from 'lucide-react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { ApiError, postJson } from '../api/client'
import { currentSession, homeFor, saveSession, type Session } from '../api/auth'
import { DoodleScene } from '../components/DoodleScene'
import { Logo } from '../components/Logo'
import { ThemePicker } from '../components/ThemePicker'
import css from './login.module.css'

/** How long before a new code can be asked for (the service's own limit). */
const RESEND_SECONDS = 30
const CODE_LENGTH = 6

const ROLES = [
  { title: 'Dispatcher', icon: <Activity size={16} aria-hidden="true" /> },
  { title: 'Hospital', icon: <Hospital size={16} aria-hidden="true" /> },
  { title: 'Ambulance crew', icon: <Ambulance size={16} aria-hidden="true" /> },
  { title: 'Patient', icon: <Heart size={16} aria-hidden="true" /> },
]

/**
 * Signing in with a phone (Sign in v2, built from 21st.dev's split sign-in form and OTP input): the number, then the
 * 6-digit code sent to it. The token is kept for the tab, and the person lands on their own screen (or on the page
 * they were sent here from). The right-hand panel carries the doodle street.
 */
export function LoginPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [phone, setPhone] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const already = currentSession()
  if (already) {
    return <Navigate to={params.get('next') ?? homeFor(already)} replace />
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
      setProblem(e instanceof ApiError ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const signIn = async (code: string) => {
    setBusy(true)
    setProblem(null)
    try {
      const session = await postJson<Session>('/api/auth/token', { phone: '+91 ' + phone.replace(/\D/g, ''), code })
      saveSession(session)
      navigate(params.get('next') ?? homeFor(session), { replace: true })
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 401
        ? 'That code is wrong or has expired. Check it, or ask for a new one.'
        : e instanceof ApiError ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div className={css.page}>
      <main className={css.formSide}>
        <div className={css.themes}><ThemePicker /></div>
        {step === 'phone' && (
          <form className={css.form} onSubmit={sendCode} noValidate>
            <div className={css.head}>
              <span className={css.badge}><Logo size={26} /></span>
              <h1>Sign in to MediDispatch</h1>
              <p>We'll text you a 6-digit code.</p>
            </div>
            <div className={css.field}>
              <label htmlFor="phone">Mobile number</label>
              <div className={css.phone}>
                <span>+91</span>
                <input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98450 12345"
                       value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={problem !== null}
                       aria-describedby={problem ? 'login-problem' : undefined} />
              </div>
            </div>
            {problem && <p id="login-problem" role="alert" className={css.problem}>{problem}</p>}
            <button type="submit" className={css.primary} disabled={busy}>{busy ? 'Sending' : 'Send code'}</button>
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
                        setProblem(e instanceof ApiError ? e.message : String(e))
                      }
                    }} />
        )}
      </main>

      <aside className={css.panel}>
        <div className={css.panelTop}>
          <Logo size={22} />
          <span className={css.brand}>MediDispatch</span>
          <span className={css.place}>Emergency medical dispatch, Bengaluru</span>
        </div>
        <div className={css.story}>
          <p className={css.headline}>From the first warning sign to the hospital door.</p>
          <DoodleScene />
          <ul className={css.roles} aria-label="Who uses MediDispatch">
            {ROLES.map((r) => <li key={r.title}>{r.icon}{r.title}</li>)}
          </ul>
        </div>
      </aside>
    </div>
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
      <div className={css.head}>
        <span className={css.badgeSmall}><MessageSquareText size={20} aria-hidden="true" /></span>
        <h1>Check your phone</h1>
        <p>Sent to +91 {phone.replace(/\D/g, '').replace(/(\d{5})(\d{5})/, '$1 $2')}.</p>
      </div>
      <div className={css.field}>
        <label htmlFor="code">Verification code</label>
        <div className={css.codeWrap} onClick={() => input.current?.focus()}>
          <input id="code" ref={input} className={css.codeInput} inputMode="numeric" autoComplete="one-time-code"
                 maxLength={CODE_LENGTH} value={code} autoFocus
                 onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
                 onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                 aria-invalid={problem !== null} aria-describedby={problem ? 'code-problem' : undefined} />
          <div className={css.boxes} aria-hidden="true">{boxes}</div>
        </div>
      </div>
      {problem && <p id="code-problem" role="alert" className={css.problem}>{problem}</p>}
      <button type="submit" className={css.primary} disabled={busy || code.length < CODE_LENGTH}>
        {busy ? 'Signing in' : 'Sign in'}
      </button>
      <div className={css.row}>
        <button type="button" className={css.link} onClick={onChangeNumber}>Change number</button>
        {left > 0
          ? <span className={css.countdown}>New code in 0:{String(left).padStart(2, '0')}</span>
          : <button type="button" className={css.link} onClick={() => { setLeft(RESEND_SECONDS); setCode(''); onResend() }}>
              Send a new code
            </button>}
      </div>
    </form>
  )
}
