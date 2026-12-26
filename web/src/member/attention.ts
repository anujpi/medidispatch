import type { Person } from '../api/people'
import { outOfRange, VITAL_SIGNS } from '../vitals'
import { changedWords } from './coming'
import { KIND_NAMES, UNITS, verdict, type Level } from './readingVerdict'

// a member reads "Oxygen", not "SpO2"
const WORD: Record<string, string> = { hr: 'Heart', rr: 'Breathing', spo2: 'Oxygen', bp: 'Blood pressure', temp: 'Temperature' }

/** The headline for someone with `alarm` set: they pressed for help, or their band raised it. */
export function alarmTitle(p: Person): string {
  const first = p.name.split(' ')[0]
  if (p.help?.askedForHelp) return `${first} asked for help`
  return p.help?.unitId ? `An ambulance is going to ${first}` : `${first} needs an ambulance`
}

/** How much someone in your circle needs you now: words for their row, and a rank to sort by (0 first). */
export interface Attention { level: Level; words: string; rank: number }

/**
 * An alarm (a call for help, or their band needing an ambulance) first; then a band reading outside normal; then a typed reading that isn't normal; else all well.
 * Worked out here from raw values, like the Vitals tab, so the words match everywhere in the app.
 */
export function attention(p: Person): Attention {
  if (p.alarm) {
    const eta = p.help?.etaMinutes
    const changed = p.help ? changedWords(p.help) : null
    const asked = changed ? `Asked for help, ${changed[0].toLowerCase()}${changed.slice(1)}`
      : eta != null ? `Asked for help, ${eta} min away` : 'Asked for help'
    const words = p.help?.askedForHelp ? asked
      : changed ?? (eta != null ? `Ambulance on its way, ${eta} min` : 'Their band raised an alarm')
    return { level: 'danger', rank: 0, words }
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
