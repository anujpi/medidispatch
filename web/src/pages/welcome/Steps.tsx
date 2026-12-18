import css from './welcome.module.css'

/** The four bars at the top of sign-up (about you, where home is, for the crew, emergency contact), with the step in words. */
export function Steps({ at }: { at: 1 | 2 | 3 | 4 }) {
  return (
    <div className={css.stepsWrap}>
      <ol className={css.steps} aria-label={`Step ${at} of 4`}>
        {[1, 2, 3, 4].map((n) => (
          <li key={n} className={n <= at ? css.stepOn : css.step} aria-current={n === at ? 'step' : undefined} />
        ))}
      </ol>
      <small aria-hidden="true">Step {at} of 4</small>
    </div>
  )
}
