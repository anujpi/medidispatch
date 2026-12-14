import type { RiskBand } from '../api/types'
import { BAND } from '../labels'
import css from './control.module.css'
import { SHAPE } from './shapes'

/** The urgency's own shape, in its colour. */
export function Mark({ band, size = 12 }: { band: RiskBand; size?: number }) {
  return (
    <svg className={`${css.mark} ${css[band]}`} width={size} height={size} viewBox="-12 -12 24 24" aria-hidden="true">
      <path d={SHAPE[band]} />
    </svg>
  )
}

export function Tag({ band }: { band: RiskBand }) {
  return <span className={`${css.tag} ${css[band]}`}>{BAND[band]}</span>
}
