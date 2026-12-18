import type { Consciousness, VitalsReading } from './api/types'

/**
 * The vital signs the screens show, how to read each from a reading, and its normal adult range (the ranges where
 * NEWS2 gives 0 points). A value outside its range is drawn in the warning colour; this is a display aid, not the
 * engine's scoring.
 */
export interface VitalSign {
  key: string
  label: string
  unit: string
  /** the number to compare and to draw the trend line with; null when not measured */
  number: (r: VitalsReading) => number | null
  /** the value as written on screen (blood pressure is "systolic/diastolic") */
  text: (r: VitalsReading) => string
  /** the range that scores no NEWS2 points, inclusive (not a clinical normal: a systolic of 210 scores 0); "Normal" on screen means this */
  low: number
  high: number
  normalText: string
  /** NEWS2 bands for this sign: [highest value in the band, its points], lowest band first; above the last: its points */
  bands: [number, number][]
  above: number
}

const whole = (n: number | null) => (n === null ? '–' : String(n))

export const VITAL_SIGNS: VitalSign[] = [
  { key: 'hr', label: 'Heart rate', unit: 'bpm', number: (r) => r.heartRate, text: (r) => whole(r.heartRate),
    low: 51, high: 90, normalText: 'Normal 51–90', bands: [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2]], above: 3 },
  { key: 'rr', label: 'Breathing rate', unit: '/min', number: (r) => r.respRate, text: (r) => whole(r.respRate),
    low: 12, high: 20, normalText: 'Normal 12–20', bands: [[8, 3], [11, 1], [20, 0], [24, 2]], above: 3 },
  { key: 'spo2', label: 'SpO2', unit: '%', number: (r) => r.spo2, text: (r) => whole(r.spo2),
    low: 96, high: 100, normalText: 'Normal 96 or more', bands: [[91, 3], [93, 2], [95, 1]], above: 0 },
  { key: 'bp', label: 'Blood pressure', unit: 'mmHg', number: (r) => r.systolicBp,
    text: (r) => (r.systolicBp === null ? '–' : `${r.systolicBp}/${r.diastolicBp ?? '–'}`),
    low: 111, high: 219, normalText: 'Normal systolic 111–219', bands: [[90, 3], [100, 2], [110, 1], [219, 0]], above: 3 },
  { key: 'temp', label: 'Temperature', unit: '°C', number: (r) => r.temperature,
    text: (r) => (r.temperature === null ? '–' : r.temperature.toFixed(1)),
    low: 36.1, high: 38.0, normalText: 'Normal 36.1–38.0', bands: [[35.0, 3], [36.0, 1], [38.0, 0], [39.0, 1]], above: 2 },
]

export const CONSCIOUSNESS: Record<Consciousness, string> = {
  ALERT: 'Alert',
  CONFUSED: 'New confusion',
  VOICE: 'Responds to voice',
  PAIN: 'Responds to pain',
  UNRESPONSIVE: 'Unresponsive',
}

/** @returns true when the value is measured and outside the normal range */
export function outOfRange(sign: VitalSign, r: VitalsReading): boolean {
  const n = sign.number(r)
  return n !== null && (n < sign.low || n > sign.high)
}

/**
 * How many NEWS2 points this reading scores for the sign, so a screen can show how far off it is, not just that it
 * is off. SpO2 uses scale 2 for a patient with a lowered oxygen target (COPD: 88–92 is their normal). 0 when not measured. A display aid; the engine does the real scoring.
 */
export function signPoints(sign: VitalSign, r: VitalsReading, spo2Scale = 1): number {
  const n = sign.number(r)
  if (n === null) return 0
  if (sign.key === 'spo2' && spo2Scale === 2) return scale2(n, r.onOxygen === true)
  for (const [upTo, points] of sign.bands) {
    if (n <= upTo) return points
  }
  return sign.above
}

// NEWS2 SpO2 scale 2: 88-92 scores 0; above that scores only on oxygen (too much oxygen is a risk for them)
function scale2(n: number, onOxygen: boolean): number {
  if (n <= 83) return 3
  if (n <= 85) return 2
  if (n <= 87) return 1
  if (n <= 92 || !onOxygen) return 0
  if (n <= 94) return 1
  if (n <= 96) return 2
  return 3
}

/** @returns true unless the patient is fully alert (or it was not measured) */
export function alertnessAbnormal(r: VitalsReading): boolean {
  return r.consciousness !== null && r.consciousness !== 'ALERT'
}

/**
 * The points of a small trend line: x spread evenly across the width, y scaled between the series' own minimum and
 * maximum (a flat series sits in the middle). Unmeasured readings are skipped.
 *
 * @returns an SVG polyline "points" string, empty when there are fewer than two values
 */
export function trendPoints(values: (number | null)[], width: number, height: number): string {
  return trend(values, width, height).points
}

/** A trend line drawn to scale, with where its reference band sits and the lowest and highest values it shows. */
export interface Trend {
  points: string
  /** the same points as a smooth SVG path (each corner rounded through its midpoints), so a jump does not read as a glitch */
  path: string
  /** the band's top and bottom in drawing units, or null with no band or none of it in view */
  band: [number, number] | null
  lowest: number
  highest: number
}

/**
 * The trend as {@link trendPoints} draws it, plus a reference band (NEWS2's 0-point range) shaded behind it. When the
 * readings are all above or all below the band, the scale reaches to the band's near edge, so it is always in view;
 * it never stretches to the far edge (a systolic band up to 219 would flatten a line around 120).
 */
export function trend(values: (number | null)[], width: number, height: number, band?: [number, number]): Trend {
  const known: number[] = []
  for (const v of values) {
    if (v !== null) known.push(v)
  }
  if (known.length < 2) return { points: '', path: '', band: null, lowest: 0, highest: 0 }
  const lowest = Math.min(...known)
  const highest = Math.max(...known)
  let min = lowest
  let max = highest
  if (band && min > band[1]) min = band[1]
  if (band && max < band[0]) max = band[0]
  if (min === max) {
    min -= 1
    max += 1
  }
  const pad = 2
  const y = (v: number) => height - pad - ((v - min) * (height - 2 * pad)) / (max - min)
  const points: string[] = []
  for (let i = 0; i < known.length; i++) {
    const x = pad + (i * (width - 2 * pad)) / (known.length - 1)
    points.push(`${x.toFixed(1)},${y(known[i]).toFixed(1)}`)
  }
  let shaded: [number, number] | null = null
  if (band) {
    const top = y(Math.min(band[1], max))
    const bottom = y(Math.max(band[0], min))
    if (bottom > top) shaded = [top, bottom]
  }
  return { points: points.join(' '), path: smooth(points), band: shaded, lowest, highest }
}

// "x,y" points as a path through the midpoints between them, each real point a control point: a gentle curve
function smooth(points: string[]): string {
  const p = points.map((xy) => xy.split(',').map(Number))
  let d = `M${p[0][0]},${p[0][1]}`
  for (let i = 1; i < p.length - 1; i++) {
    const mx = ((p[i][0] + p[i + 1][0]) / 2).toFixed(1)
    const my = ((p[i][1] + p[i + 1][1]) / 2).toFixed(1)
    d += ` Q${p[i][0]},${p[i][1]} ${mx},${my}`
  }
  const last = p[p.length - 1]
  return `${d} L${last[0]},${last[1]}`
}
