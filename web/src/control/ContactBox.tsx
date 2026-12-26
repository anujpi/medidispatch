import { CirclePause, MapPinOff, WifiOff } from 'lucide-react'
import type { ContactProblem } from './contact'
import css from './control.module.css'

const ICON = { silent: WifiOff, still: CirclePause, never: MapPinOff }

/** A marked trip, spelled out: what is wrong and what happens next. The icon and words say it, not only the colour. */
export function ContactBox({ problem }: { problem: ContactProblem }) {
  const Icon = ICON[problem.kind]
  return (
    <div className={css.lostBox}>
      <h3><Icon size={16} aria-hidden="true" />{problem.title}</h3>
      {problem.lines.map((line) => <p key={line}>{line}</p>)}
    </div>
  )
}
