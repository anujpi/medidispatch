import css from './doodle.module.css'

/**
 * A small hand-drawn picture for "this screen isn't yours" (same style as the sign-in street): a smiling ambulance
 * stopped at a signpost whose sign points the other way. The sign wiggles once when the page opens and the siren
 * blinks softly; both stop under reduced motion. Decorative.
 */
export function WrongWayDoodle() {
  return (
    <svg className={css.small} viewBox="0 0 220 130" aria-hidden="true">
      <g className={css.ink}>
        <path d="M8 112c40-3 80 2 120-1s60-2 84 0" />
        <path className={css.road} d="M20 120h180" />

        <path className={css.trunk} d="M160 112V44" />
        <g className={css.signpost}>
          <path className={css.sign} d="M128 34h52l12 10-12 10h-52z" />
          <path className={css.thin} d="M138 44h34M164 39l6 5-6 5" />
        </g>

        <g transform="translate(26,68)">
          <rect className={css.paper} x="2" y="8" width="56" height="28" rx="6" />
          <path className={css.paper} d="M58 15h13l10 11v10H58z" />
          <path className={css.glass} d="M62 18h7l6 7H62z" />
          <path className={css.cross} d="M22 14h8v5h5v8h-5v5h-8v-5h-5v-8h5z" />
          <rect className={css.siren} x="25" y="1" width="11" height="7" rx="2" />
          <circle className={css.dot} cx="72" cy="30" r="1" />
          <path className={css.thin} d="M73 33c1.2.7 2.4.7 3.6 0" />
          <circle className={css.tyre} cx="17" cy="39" r="6" />
          <circle className={css.tyre} cx="64" cy="39" r="6" />
          <circle className={css.hub} cx="17" cy="39" r="2" />
          <circle className={css.hub} cx="64" cy="39" r="2" />
        </g>
        <path className={css.sparkle} d="M100 22v8M96 26h8M30 30v6M27 33h6" />
      </g>
    </svg>
  )
}
