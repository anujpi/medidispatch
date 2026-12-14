import { Bindu } from '../../components/bindu/Bindu'
import css from './welcome.module.css'

/** The four bars at the top of sign-up (about you, where home is, for the crew, emergency contact), Bindu sitting on this one. */
export function Steps({ at }: { at: 1 | 2 | 3 | 4 }) {
  return (
    <ol className={css.steps} aria-label={`Step ${at} of 4`}>
      {[1, 2, 3, 4].map((n) => (
        <li key={n} className={n <= at ? css.stepOn : css.step} aria-current={n === at ? 'step' : undefined}>
          {n === at && <Bindu size={48} pose="idle" className={css.rider} />}
        </li>
      ))}
    </ol>
  )
}
