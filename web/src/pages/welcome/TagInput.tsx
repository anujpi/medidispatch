import { useState } from 'react'
import { X } from 'lucide-react'
import css from './welcome.module.css'

/** A short list typed one item at a time (allergies, conditions): Enter or a comma adds, the cross removes. */
export function TagInput({ id, label, placeholder, values, onChange }: {
  id: string
  label: string
  placeholder: string
  values: string[]
  onChange: (values: string[]) => void
}) {
  const [draft, setDraft] = useState('')

  const add = () => {
    const text = draft.trim()
    if (text && !values.includes(text)) onChange([...values, text])
    setDraft('')
  }

  return (
    <div className={css.field}>
      <label htmlFor={id}>{label} <span className={css.optional}>press Enter after each</span></label>
      <div className={css.tags}>
        {values.map((v) => (
          <span key={v} className={css.tag}>
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
              <X size={14} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input id={id} value={draft} placeholder={values.length ? '' : placeholder}
               onChange={(e) => setDraft(e.target.value)} onBlur={add}
               onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } }} />
      </div>
    </div>
  )
}
