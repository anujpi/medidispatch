import css from './welcome.module.css'

/** The three dots at the top of sign-up: about you, band, your people. */
export function Steps({ at }: { at: 1 | 2 | 3 }) {
  return (
    <ol className={css.steps} aria-label={`Step ${at} of 3`}>
      {[1, 2, 3].map((n) => (
        <li key={n} className={n <= at ? css.stepOn : css.step} aria-current={n === at ? 'step' : undefined} />
      ))}
    </ol>
  )
}
