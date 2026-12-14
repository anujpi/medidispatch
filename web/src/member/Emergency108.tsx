import { Phone } from 'lucide-react'
import { EMERGENCY_NUMBER } from './emergency'
import css from './help.module.css'

/** The always-there way out on the help screens: a bar at the top that dials the ambulance. */
export function Emergency108() {
  return (
    <a className={css.bar108} href={`tel:${EMERGENCY_NUMBER}`}>
      <Phone size={20} aria-hidden="true" />
      <span>Emergency: <b>call {EMERGENCY_NUMBER}</b>.</span>
    </a>
  )
}
