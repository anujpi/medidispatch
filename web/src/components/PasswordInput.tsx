import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import css from './signin.module.css'

/** A labelled password box with a show/hide button. */
export function PasswordInput({ id, label, value, onChange, autoComplete }: {
  id: string; label: string; value: string; onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
}) {
  const [shown, setShown] = useState(false)
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      <div className={css.withEye}>
        <input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} value={value}
               onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label="Show password">
          {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}
