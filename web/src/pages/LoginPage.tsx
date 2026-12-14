import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, CircleAlert, Phone } from 'lucide-react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { ApiError, postJson, problemText } from '../api/client'
import { currentSession, forgetExpired, homeFor, saveSession, sessionExpired, type Session } from '../api/auth'
import { Bindu } from '../components/bindu/Bindu'
import { EMERGENCY_NUMBER } from '../member/emergency'
import css from './login.module.css'

/** How long before a new code can be asked for (the service's own limit). */
const RESEND_SECONDS = 30
const CODE_LENGTH = 6

/**
 * Signing in with a phone (design boards SignIn, SignUpCode, SessionExpired): the number, then the 6-digit code sent
 * to it. One code both signs in and makes an account, and staff use the same page (?as=staff). The token is kept for
 * the tab, and the person lands on their own screen (or on the page they were sent here from). A member whose sign-in
 * ran out is told so first, with 108 one press away.
 */
export function LoginPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [phone, setPhone] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [expired, setExpired] = useState(sessionExpired)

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
      setProblem(problemText(e))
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
        : problemText(e))
      setBusy(false)
    }
  }

  if (expired) {
    return (
      <main className={css.page}>
        <div className={css.intro}>
          <h1>You're signed out</h1>
          <p>Sign in again to hold for help. In an emergency you can still call {EMERGENCY_NUMBER}.</p>
        </div>
        <div className={css.bottom}>
          <a href={`tel:${EMERGENCY_NUMBER}`} className={css.call}><Phone size={22} aria-hidden="true" />Call {EMERGENCY_NUMBER}</a>
          <button type="button" className={css.primary} onClick={() => { forgetExpired(); setExpired(false) }}>
            Sign in to ask for help here
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className={css.page}>
      {step === 'phone' && (
        <form className={`${css.form} ${css.centred}`} onSubmit={sendCode} noValidate>
          <Link to="/" className={css.mascot} aria-label="MediDispatch home"><Bindu pose="wave" size={96} /></Link>
          <h1 className={css.hero}>Help that comes before you call</h1>
          <p className={css.lead}>{params.get('as') === 'staff'
            ? "Sign in with the mobile number your hospital or ambulance service gave us. We'll send you a 6-digit code."
            : "We watch your band's readings. If they turn bad, an ambulance is sent by itself."}</p>
          <div className={css.field}>
            <label htmlFor="phone">Mobile number</label>
            <div className={css.phone}>
              <span>+91</span>
              <input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98450 12345"
                     value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={problem !== null}
                     aria-describedby={problem ? 'login-problem' : undefined} />
            </div>
          </div>
          {problem && <p id="login-problem" role="alert" className={css.problem}><CircleAlert size={16} aria-hidden="true" />{problem}</p>}
          <button type="submit" className={css.primary} disabled={busy}>{busy ? 'Sending' : 'Send me a code'}</button>
          {params.get('as') !== 'staff' && <p className={css.note}>New here? The same code makes your account.</p>}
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
      {problem && <p id="code-problem" role="alert" className={css.problem}><CircleAlert size={16} aria-hidden="true" />{problem}</p>}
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
          <li>There is no password to forget: every sign-in uses a fresh code.</li>
          <li>Changed your number? Sign in with the new one and make a new account; moving your old one over comes later.</li>
        </ul>
      </details>
      <button type="submit" className={`${css.primary} ${css.foot}`} disabled={busy || code.length < CODE_LENGTH}>
        {busy ? 'Signing in' : 'Continue'}
      </button>
    </form>
  )
}
