import { useId, useState } from 'react'
import css from './doodle.module.css'

/**
 * The sign-in page's little hand-drawn street (inspired by 21st.dev's Doodle Crew and Along path): a patient waving
 * from their window with a heart beating above the roof, a smiling ambulance driving the dotted road again and again,
 * and a crew member waving at the hospital door; clouds drift and a heartbeat line draws itself across the sky.
 * Coloured from the theme's tokens (doodle.module.css), so it works in all three themes; every motion stops when the
 * device asks for reduced motion. Decorative: the label says the same thing in words.
 */
export function DoodleScene() {
  const route = useId().replace(/:/g, '') + '-route'
  const still = usePrefersReducedMotion()
  return (
    <svg className={css.scene} viewBox="0 0 640 420" role="img"
         aria-label="A hand-drawn street: a patient waves from their window, an ambulance drives along the road, and a crew member waves at the hospital door">
      <g className={css.ink}>
        <g className={css.cloud}>
          <path className={css.paper} d="M86 92c-14 0-22-9-18-19 4-9 15-11 22-6 3-11 17-16 27-9 9-7 25-2 26 11 11 0 16 12 9 19-3 3-7 4-11 4z" />
        </g>
        <g className={css.cloudSlow}>
          <path className={css.paper} d="M470 64c-11 0-17-7-14-15 3-7 12-9 17-5 3-9 14-12 21-7 7-5 19-1 20 8 9 0 13 9 7 15-2 2-5 3-8 3z" />
        </g>
        <path className={css.ecg} d="M180 120h70l12-26 16 52 14-38 10 12h60l10-20 14 40 12-32 8 10h70" />

        <path className={css.sparkle} d="M300 60v12M294 66h12M590 140v10M585 145h10M40 170v10M35 175h10" />

        <path d="M10 352c60-6 120 4 190-2s140-8 210-2 150 6 220 0" />
        <path className={css.faint} d="M30 372c40-3 70 1 110-1M260 376c50-3 90 2 140-1M470 370c40-2 80 1 120-1" />

        {/* the patient's house */}
        <path className={css.paper} d="M44 352V236l66-46 66 46v116" />
        <path className={css.roof} d="M34 242l76-58 76 58" />
        <rect className={css.window} x="62" y="262" width="56" height="44" rx="6" />
        <path className={css.faint} d="M90 262v44M62 284h56" />
        <rect className={css.door} x="132" y="300" width="28" height="52" rx="4" />
        <circle className={css.dot} cx="154" cy="328" r="2" />
        <circle className={css.skin} cx="80" cy="280" r="8" />
        <circle className={css.dot} cx="77.5" cy="279" r="0.9" />
        <circle className={css.dot} cx="82.5" cy="279" r="0.9" />
        <path className={css.thin} d="M77.5 283c1.5 1.4 3.5 1.4 5 0" />
        <path className={css.shirt} d="M72 304c1-7 5-11 8-11s7 4 8 11" />
        <path className={css.wave} d="M88 296l9-12" />
        <path className={css.heart} d="M110 168c-9-7-16-12-16-19 0-5 4-8 8-8 4 0 6 3 8 5 2-2 4-5 8-5 4 0 8 3 8 8 0 7-7 12-16 19z" />

        {/* trees */}
        <path className={css.trunk} d="M222 352v-30M420 352v-24" />
        <circle className={css.leaves} cx="222" cy="312" r="18" />
        <circle className={css.leaves} cx="420" cy="318" r="14" />

        <path id={route} className={css.road} d="M178 340c46-4 70-34 112-34s70 30 112 30 58-14 70-10" />

        {/* the hospital */}
        <rect className={css.paper} x="472" y="216" width="132" height="136" rx="8" />
        <rect className={css.paper} x="512" y="182" width="52" height="40" rx="6" />
        <path className={css.cross} d="M533 191h10v8h8v10h-8v8h-10v-8h-8v-10h8z" />
        <rect className={css.window} x="486" y="236" width="22" height="20" rx="4" />
        <rect className={css.window} x="568" y="236" width="22" height="20" rx="4" />
        <rect className={css.window} x="486" y="272" width="22" height="20" rx="4" />
        <rect className={css.window} x="568" y="272" width="22" height="20" rx="4" />
        <path className={css.door} d="M522 352v-40a16 16 0 0 1 32 0v40" />
        <g className={css.bob}>
          <circle className={css.skin} cx="590" cy="318" r="8" />
          <circle className={css.dot} cx="587.5" cy="317" r="0.9" />
          <circle className={css.dot} cx="592.5" cy="317" r="0.9" />
          <path className={css.thin} d="M587.5 321c1.5 1.4 3.5 1.4 5 0" />
          <path className={css.scrubs} d="M580 352v-14c0-6 4-10 10-10s10 4 10 10v14" />
          <path className={css.crossLine} d="M586 336h8M590 332v8" />
          <path className={css.wave} d="M600 334l9-12" />
        </g>

        {/* the smiling ambulance, driving the road again and again */}
        <g>
          <g transform="translate(-34,-30)">
            <rect className={css.paper} x="2" y="8" width="44" height="22" rx="5" />
            <path className={css.paper} d="M46 14h10l8 9v7H46z" />
            <path className={css.glass} d="M50 16h5l5 6h-10z" />
            <path className={css.cross} d="M18 13h6v4h4v6h-4v4h-6v-4h-4v-6h4z" />
            <rect className={css.siren} x="20" y="2" width="9" height="6" rx="2" />
            <circle className={css.dot} cx="57" cy="25" r="0.9" />
            <path className={css.thin} d="M58 28c1 .6 2 .6 3 0" />
            <circle className={css.tyre} cx="13" cy="32" r="5" />
            <circle className={css.tyre} cx="51" cy="32" r="5" />
            <circle className={css.hub} cx="13" cy="32" r="1.6" />
            <circle className={css.hub} cx="51" cy="32" r="1.6" />
            <path className={css.faint} d="M-6 16h-8M-4 22h-12" />
          </g>
          {/* a path animation ignores the CSS reduced-motion rule, so it is left out instead; the ambulance then
              stands still halfway along the road */}
          {!still && (
            <animateMotion dur="7s" repeatCount="indefinite" rotate="auto" keyPoints="0;1;1" keyTimes="0;0.85;1"
                           calcMode="linear">
              <mpath href={`#${route}`} />
            </animateMotion>
          )}
          {still && <animateMotion dur="1ms" fill="freeze" keyPoints="0.5;0.5" keyTimes="0;1" calcMode="linear"><mpath href={`#${route}`} /></animateMotion>}
        </g>
      </g>
    </svg>
  )
}

// read once: whether the device asks for less motion (matchMedia is missing in some test environments)
function usePrefersReducedMotion(): boolean {
  const [still] = useState(() => typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  return still
}
