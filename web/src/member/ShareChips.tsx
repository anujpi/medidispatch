import { Lock } from 'lucide-react'
import type { Sharing } from '../api/people'
import css from './people.module.css'

const WORDS: [keyof Sharing, string][] = [['location', 'Where you are'], ['record', 'Medical record'], ['insurance', 'Insurance']]

/**
 * The three things a member chooses to share with someone, as switches under a title; {@code locked} adds the row
 * for what is always shared.
 */
export function ShareChips({ title, value, onChange, locked }:
                             { title: string; value: Sharing; onChange: (next: Sharing) => void; locked?: boolean }) {
  return (
    <div className={css.share} role="group" aria-label={title}>
      <span className={css.shareTitle}>{title}</span>
      <div className={css.group}>
        {locked && (
          <div className={css.line}>
            <span><b>Vitals and calls for help</b><span>Always shared</span></span>
            <Lock size={18} className={css.lock} aria-hidden="true" />
          </div>
        )}
        {WORDS.map(([k, label]) => (
          <button key={k} type="button" role="switch" aria-checked={value[k]} aria-label={label} className={css.line}
                  onClick={() => onChange({ ...value, [k]: !value[k] })}>
            <span><b>{label}</b><span>{value[k] ? 'Shared' : 'Not shared'}</span></span>
            <span className={css.switch} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}
