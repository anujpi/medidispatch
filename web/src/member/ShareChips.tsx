import type { Sharing } from '../api/people'
import css from './people.module.css'

const WORDS: [keyof Sharing, string][] = [['location', 'Location'], ['record', 'Medical record'], ['insurance', 'Insurance']]

/** The three things a member chooses to share with someone, as toggle chips under a title. */
export function ShareChips({ title, value, onChange }:
                             { title: string; value: Sharing; onChange: (next: Sharing) => void }) {
  return (
    <div className={css.share} role="group" aria-label={title}>
      <span>{title}</span>
      <div className={css.chips}>
        {WORDS.map(([k, label]) => (
          <button key={k} type="button" className={css.chip} aria-pressed={value[k]}
                  onClick={() => onChange({ ...value, [k]: !value[k] })}>{label}</button>
        ))}
      </div>
    </div>
  )
}
