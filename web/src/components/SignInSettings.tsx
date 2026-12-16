import { useId, useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { problemText } from '../api/client'
import { saveSignIn, signInDetails, type SignInDetails } from '../api/signIn'
import { PasswordInput } from './PasswordInput'
import css from './signin.module.css'

/**
 * The signed-in person's username, email and password, folded away until opened (only then is it asked for). Used in
 * members' Settings, at the end of sign-up and in the staff menus.
 */
export function SignInSettings({ label = 'Sign-in and password', className = '' }: { label?: string; className?: string }) {
  const id = useId()
  const [details, setDetails] = useState<SignInDetails | null>(null)
  // null until typed: the box shows what is saved
  const [username, setUsername] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [current, setCurrent] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const load = async () => {
    setProblem(null)
    try {
      setDetails(await signInDetails())
    } catch (e) {
      setProblem(problemText(e))
    }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem(null)
    setSaved(false)
    try {
      setDetails(await saveSignIn({
        username: username ?? undefined,
        email: email ?? undefined,
        password: password || undefined,
        currentPassword: current || undefined,
      }))
      setPassword('')
      setCurrent('')
      setSaved(true)
    } catch (e) {
      setProblem(problemText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className={`${css.settings} ${className}`}
             onToggle={(e) => { if (e.currentTarget.open && !details) void load() }}>
      <summary><KeyRound size={20} aria-hidden="true" />{label}</summary>
      {details && (
        <form onSubmit={save} noValidate>
          <p className={css.small}>
            You can always sign in with a code. A password also works with your phone number, username or email.
            {details.googleLinked && ' Google is linked.'}
          </p>
          <div className={css.field}>
            <label htmlFor={`${id}-u`}>Username</label>
            <input id={`${id}-u`} autoComplete="username" autoCapitalize="none" spellCheck={false}
                   value={username ?? details.username ?? ''} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className={css.field}>
            <label htmlFor={`${id}-e`}>Email</label>
            <input id={`${id}-e`} type="email" autoComplete="email"
                   value={email ?? details.email ?? ''} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <PasswordInput id={`${id}-p`} autoComplete="new-password" value={password} onChange={setPassword}
                         label={details.hasPassword ? 'New password (at least 8 characters)' : 'Password (at least 8 characters)'} />
          {details.needsCurrentPassword && (
            <>
              <PasswordInput id={`${id}-c`} autoComplete="current-password" label="Current password"
                             value={current} onChange={setCurrent} />
              <p className={css.small}>Forgot it? Sign out, sign in with a code, then set a new one within 15 minutes.</p>
            </>
          )}
          {problem && <p role="alert" className={css.problem}>{problem}</p>}
          {saved && <p role="status" className={css.small}>Saved.</p>}
          <button type="submit" className={css.save} disabled={busy}>{busy ? 'Saving' : 'Save sign-in'}</button>
        </form>
      )}
      {!details && problem && <p role="alert" className={css.problem}>{problem}</p>}
    </details>
  )
}
