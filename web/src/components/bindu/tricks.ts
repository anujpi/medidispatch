import type { BinduPose } from './Bindu'

/** Where she sits. A screen passes this so she only plays jokes that suit the place. */
export type Place = 'home' | 'vitals' | 'people' | 'settings' | 'sign-in' | 'landing' | 'crew' | 'hospital' | 'control' | 'chat' | 'offline'

/** One thing she can do: a pose, a CSS motion class on her drawing (bt-*), a short bubble, and how long it lasts. */
export interface Trick { id: string; pose: BinduPose; cls?: string; say?: string; fx?: 'hearts' | 'stars'; ms: number; places?: Place[] }

/** `places` left out = suits anywhere. The first one is the hello a first tap gets. */
export const TRICKS: Trick[] = [
  { id: 'wave', pose: 'wave', ms: 1500 },
  { id: 'cheer', pose: 'celebrate', ms: 1500 },
  { id: 'giggle', pose: 'giggle', ms: 1500 },
  { id: 'love', pose: 'love', fx: 'hearts', ms: 1500 },
  { id: 'trip', pose: 'dizzy', cls: 'bt-trip', say: 'My shoe! Who put a shoe there?', ms: 2200 },
  { id: 'sneeze', pose: 'scratch', cls: 'bt-sneeze', say: 'Ah... ah... choo!', ms: 1800 },
  { id: 'tail', pose: 'play', cls: 'bt-spin', say: 'Is that my tail? Got it... no.', ms: 2400 },
  { id: 'juggle', pose: 'play', cls: 'bt-juggle', say: 'Three dots... two dots. Oops.', ms: 2600, places: ['home', 'vitals'] },
  { id: 'glasses', pose: 'glasses', say: 'Let me read the chart.', ms: 2400, places: ['vitals', 'hospital', 'control', 'crew'] },
  { id: 'snore', pose: 'night', cls: 'bt-breathe', say: 'All well... zzz...', ms: 2800, places: ['home', 'vitals', 'settings', 'offline'] },
  { id: 'button', pose: 'grumble', cls: 'bt-tug', say: 'The 108 button is too heavy. I give up.', ms: 2800, places: ['home', 'offline', 'landing'] },
  { id: 'salute', pose: 'doctor', cls: 'bt-salute', say: 'Salute! Go, ambulance!', ms: 2000, places: ['home', 'crew', 'control', 'hospital', 'landing'] },
  { id: 'flag', pose: 'wave', cls: 'bt-flag', say: 'Help is coming! (tiny flag)', ms: 2200, places: ['home', 'landing', 'sign-in'] },
  { id: 'hide', pose: 'body', cls: 'bt-hide', say: 'Nurse is here. Shh.', ms: 2400, places: ['hospital', 'crew', 'control'] },
]

/** Idle jokes come every 20 to 40 seconds. */
export const IDLE_MIN_MS = 20_000
export const IDLE_MAX_MS = 40_000
export const idleDelay = (rand: () => number = Math.random) => IDLE_MIN_MS + Math.floor(rand() * (IDLE_MAX_MS - IDLE_MIN_MS))

/**
 * Picks a trick for a place. Urgent: none, ever (she is calm and quiet). Place-specific tricks only where they suit;
 * with no place only the any-place ones. The one just played (`last`) is skipped so repeats vary.
 */
export function pickTrick(place: Place | undefined, urgent: boolean, last?: string, rand: () => number = Math.random): Trick | null {
  if (urgent) return null
  const pool = TRICKS.filter((t) => (!t.places || (place !== undefined && t.places.includes(place))) && t.id !== last)
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))]
}

/** How far to slide a bubble sideways so it sits inside the screen with `margin` to spare (0 if it already does). */
export function clampShift(left: number, right: number, viewport: number, margin = 8) {
  if (left < margin) return margin - left
  if (right > viewport - margin) return viewport - margin - right
  return 0
}

/** An urgent screen gets her small: 40 px at most 48 px. */
export const calmSize = <S extends number>(size: S): S | 40 => (size > 48 ? 40 : size)
