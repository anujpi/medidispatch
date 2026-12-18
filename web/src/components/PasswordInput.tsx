import { useState } from 'react'
import css from './signin.module.css'

/**
 * A labelled password box with a Show/Hide button (design board SignIn). `invalid` marks the box amber, never red:
 * a wrong password is a mistake, not an emergency; `describedBy` points at the message that says what went wrong.
 */
export function PasswordInput({ id, label, value, onChange, autoComplete, invalid = false, describedBy }: {
  id: string; label: string; value: string; onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  invalid?: boolean
  describedBy?: string
}) {
  const [shown, setShown] = useState(false)
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      <div className={css.withEye}>
        <input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} value={value}
               onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined}
               aria-describedby={describedBy} />
        <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label="Show password">
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  )
}
