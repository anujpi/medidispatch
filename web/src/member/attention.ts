import type { Person } from '../api/people'
import { outOfRange, VITAL_SIGNS } from '../vitals'
import { KIND_NAMES, UNITS, verdict, type Level } from './readingVerdict'

// a member reads "Oxygen", not "SpO2"
const WORD: Record<string, string> = { hr: 'Heart', rr: 'Breathing', spo2: 'Oxygen', bp: 'Blood pressure', temp: 'Temperature' }

/** How much someone in your circle needs you now: words for their row, and a rank to sort by (0 first). */
export interface Attention { level: Level; words: string; rank: number }

/**
 * A call for help first; then a band reading outside normal; then a typed reading that isn't normal; else all well.
 * Worked out here from raw values, like the Vitals tab, so the words match everywhere in the app.
 */
export function attention(p: Person): Attention {
  if (p.help?.askedForHelp) {
    const eta = p.help.etaMinutes
    return { level: 'danger', rank: 0, words: eta != null ? `Asked for help · ${eta} min away` : 'Asked for help' }
  }
  if (p.band) {
    for (const sign of VITAL_SIGNS) {
      if (outOfRange(sign, p.band)) {
        return { level: 'watch', rank: 1, words: `${WORD[sign.key] ?? sign.label} ${sign.text(p.band)}${sign.unit === '%' ? '%' : ` ${sign.unit}`}` }
      }
    }
  }
  if (p.typed) {
    const said = verdict(p.typed.kind, p.typed.value, p.typed.second ?? undefined, p.typed.timing ?? undefined)
    if (said.level !== 'normal') {
      const value = p.typed.second != null ? `${p.typed.value}/${p.typed.second}` : p.typed.value
      return { level: said.level, rank: said.actNow ? 0 : 1, words: `${KIND_NAMES[p.typed.kind]} ${value} ${UNITS[p.typed.kind]}` }
    }
  }
  return { level: 'normal', rank: 2, words: 'All well' }
}
