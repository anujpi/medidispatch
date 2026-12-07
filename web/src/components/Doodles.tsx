import type { CSSProperties } from 'react'

/*
  Small hand-drawn pictures that make the screens feel human: five step icons for the journey strip. Plain inline SVG (no image files, no library), coloured with the theme's
  own variables so they follow the light and dark themes. All are decorative (aria-hidden): the words next to them
  say the same thing.
*/

const line: CSSProperties = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }

/** Step 1: a heart with a jumpy pulse line, the wearable noticing something is wrong. */
export function HeartIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path style={line} d="M12 20s-7-4.4-8.6-9.1C2.3 7.6 4.4 4.5 7.6 4.5c2 0 3.4 1.2 4.4 2.6 1-1.4 2.4-2.6 4.4-2.6 3.2 0 5.3 3.1 4.2 6.4C19 15.6 12 20 12 20z" />
      <path style={line} d="M6.5 11.5h3l1.2-2.2 1.8 4.2 1.3-2h3.7" />
    </svg>
  )
}

/** Step 2: help is coming, a small siren light with rays. */
export function SirenIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path style={line} d="M7 18v-5a5 5 0 0 1 10 0v5" />
      <path style={line} d="M5 18h14v2.5H5z" />
      <path style={line} d="M12 3v2M4.5 6.5 6 8M19.5 6.5 18 8M2.5 13h2M19.5 13h2" />
    </svg>
  )
}

/** Step 3: the crew is there, two people side by side. */
export function CrewIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle style={line} cx="8.5" cy="8" r="3" />
      <circle style={line} cx="16" cy="9" r="2.5" />
      <path style={line} d="M3 19.5c.6-3.3 2.8-5.2 5.5-5.2s4.9 1.9 5.5 5.2" />
      <path style={line} d="M14.5 14.4c.5-.1 1-.2 1.5-.2 2.3 0 4.2 1.6 4.8 4.4" />
    </svg>
  )
}

/** Step 4: on the way to hospital, an ambulance. */
export function AmbulanceIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path style={line} d="M2.5 16.5V8.5a1.5 1.5 0 0 1 1.5-1.5h9.5v9.5" />
      <path style={line} d="M13.5 10h3.8l3.2 3.5v3h-1.5" />
      <path style={line} d="M2.5 16.5h2M9.5 16.5h5" />
      <circle style={line} cx="7" cy="17" r="1.8" />
      <circle style={line} cx="17" cy="17" r="1.8" />
      <path style={line} d="M8 9.5v4M6 11.5h4" />
    </svg>
  )
}

/** Step 5: safe and cared for, a hospital with a heart over the door. */
export function SafeIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path style={line} d="M4 20.5V9l8-5 8 5v11.5" />
      <path style={line} d="M2.5 20.5h19" />
      <path style={line} d="M10 20.5v-4h4v4" />
      <path style={line} d="M12 13s-2.6-1.6-2.6-3.3c0-.9.7-1.6 1.5-1.6.5 0 .9.3 1.1.6.2-.3.6-.6 1.1-.6.8 0 1.5.7 1.5 1.6C14.6 11.4 12 13 12 13z" />
    </svg>
  )
}
