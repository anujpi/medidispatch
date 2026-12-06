import type { MealTiming, ReadingKind } from '../api/readings'

/** How a reading looks: normal, worth watching, high or low, or dangerous (get help now). */
export type Level = 'normal' | 'watch' | 'high' | 'low' | 'danger'

export interface Verdict {
  level: Level
  words: string
  /** dangerous: the page offers the help button */
  actNow: boolean
}

const v = (level: Level, words: string): Verdict => ({ level, words, actNow: level === 'danger' })

/**
 * What a reading the member typed means, in plain words. A general guide from common adult limits (ADA for blood
 * sugar, ACC/AHA for blood pressure), not medical advice; the page says so. Lives only in the app: the service just
 * checks the value is possible.
 *
 * @param second the lower blood pressure
 * @param timing when a blood sugar was taken; fasting and before a meal have the lower limits
 */
export function verdict(kind: ReadingKind, value: number, second?: number, timing?: MealTiming): Verdict {
  switch (kind) {
    case 'BLOOD_SUGAR': {
      if (value < 54) return v('danger', 'Very low. Eat or drink something sweet now')
      if (value < 70) return v('low', 'Low. Have something sweet, check again in 15 minutes')
      if (value >= 300) return v('danger', 'Very high. Get help if you feel unwell')
      const fasting = timing === 'FASTING' || timing === 'BEFORE_MEAL'
      const [ok, high] = fasting ? [100, 126] : [140, 200]
      if (value < ok) return v('normal', 'In the normal range')
      if (value < high) return v('watch', 'A little high, keep an eye on it')
      return v('high', 'High. Tell your doctor')
    }
    case 'BLOOD_PRESSURE': {
      const lower = second ?? 0
      if (value >= 180 || lower >= 120) return v('danger', 'Very high. Get help now')
      if (value < 90 || lower < 60) return v('low', 'Low. Sit or lie down, drink some water')
      if (value >= 140 || lower >= 90) return v('high', 'High. Tell your doctor')
      if (value >= 130 || lower >= 80) return v('watch', 'A little high, keep an eye on it')
      return v('normal', 'In the normal range')
    }
    case 'PULSE':
      if (value < 40 || value > 130) return v('danger', 'Far from normal. Get help if you feel unwell')
      if (value < 50) return v('watch', 'A little slow')
      if (value > 100) return v('high', 'Fast. Rest and check again')
      return v('normal', 'Normal')
    case 'OXYGEN':
      if (value <= 91) return v('danger', 'Low. Get help now')
      if (value <= 95) return v('watch', 'A little low, check again')
      return v('normal', 'Normal')
    case 'TEMPERATURE':
      if (value < 35) return v('danger', 'Very cold. Get warm and get help')
      if (value >= 40) return v('danger', 'Very high fever. Get help now')
      if (value >= 38) return v('high', 'Fever. Rest and drink water')
      return v('normal', 'Normal')
  }
}

/** The words the reading screens use for each kind, its unit, and when a sugar was taken. */
export const KIND_NAMES: Record<ReadingKind, string> = {
  BLOOD_SUGAR: 'Blood sugar', BLOOD_PRESSURE: 'Blood pressure', PULSE: 'Pulse', OXYGEN: 'Oxygen',
  TEMPERATURE: 'Temperature',
}
export const UNITS: Record<ReadingKind, string> = {
  BLOOD_SUGAR: 'mg/dL', BLOOD_PRESSURE: 'mmHg', PULSE: 'bpm', OXYGEN: '%', TEMPERATURE: '°C',
}
export const TIMING_NAMES: Record<MealTiming, string> = {
  FASTING: 'Fasting', BEFORE_MEAL: 'Before a meal', AFTER_MEAL: 'After a meal', ANY_TIME: 'Any time',
}
/** How someone slept, quality 1 to 5. */
export const MOODS = ['Badly', 'Poorly', 'Okay', 'Well', 'Great']
