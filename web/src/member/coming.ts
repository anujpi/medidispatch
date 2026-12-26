import type { HelpInfo, ResourceType, TripStatus } from '../api/types'
import { clockTime, plate } from '../labels'

/**
 * Who is coming to the patient, and the words for it when contact with a crew is lost. Every screen that shows the
 * minutes or the driver asks here, so they all agree.
 */

/** "Ambulance", "Nurse" or "Doctor"; before anyone is sent, "Ambulance". */
export function unitWord(type: ResourceType | null): string {
  if (type === 'NURSE') return 'Nurse'
  if (type === 'DOCTOR') return 'Doctor'
  return 'Ambulance'
}

/**
 * usual: the main unit, as always. second: it is out of contact and a second unit is coming. bothLost: both are.
 * noneFree: out of contact and nothing to send. quiet: out of contact for less than the wait before sending.
 */
export type Case = 'usual' | 'second' | 'bothLost' | 'noneFree' | 'quiet'

/** The unit to show: its minutes, driver and place on the map (each null when it should not be shown). */
export interface Coming {
  state: Case
  unitType: ResourceType | null
  unitId: string | null
  tripStatus: TripStatus | null
  etaMinutes: number | null
  driverName: string | null
  connectLine: string | null
  unitLatitude: number | null
  unitLongitude: number | null
}

/** Picks the unit the patient is waiting for. A crew out of contact has no minutes and no vehicle on the map. */
export function whoIsComing(help: HelpInfo): Coming {
  const { contactLost: lost, backup } = help
  const main = {
    unitType: help.unitType, unitId: help.unitId, tripStatus: help.tripStatus, etaMinutes: help.etaMinutes,
    driverName: help.driverName, connectLine: help.connectLine,
    unitLatitude: help.unitLatitude, unitLongitude: help.unitLongitude,
  }
  if (!lost) return { ...main, state: 'usual' }
  if (backup && !backup.contactLost) return { ...backup, state: 'second' }
  const noPlace = { ...main, etaMinutes: null, unitLatitude: null, unitLongitude: null }
  if (!backup && !lost.noneFree) return { ...noPlace, state: 'quiet' }
  return { ...noPlace, driverName: null, connectLine: null, state: backup ? 'bothLost' : 'noneFree' }
}

/** Where the main crew was last heard from, for a still mark on the map; null while in contact or never heard. */
export function crewLastSeen(help: HelpInfo): { at: [number, number]; label: string } | null {
  if (!help.contactLost || help.contactLost.kind === 'NEVER') return null
  if (help.unitLatitude == null || help.unitLongitude == null) return null
  return { at: [help.unitLatitude, help.unitLongitude], label: help.backup ? 'First crew, last seen' : 'Crew, last seen' }
}

/** What the Help screen says while the main crew is out of contact. */
export interface CaseWords {
  title: string
  /** when set, the screen reads "{title} in {minutes} min" */
  minutes: number | null
  line: string
  /** tell them to call 108 now, with the red button */
  callNow: boolean
  /** one line per unit that cannot be reached */
  rows: string[]
  /** title and line without the minutes, for a screen reader */
  spoken: string
}

/** The words for a lost crew, or null when there is nothing unusual to say. */
export function caseWords(help: HelpInfo): CaseWords | null {
  const lost = help.contactLost
  const { state, etaMinutes: eta, unitType } = whoIsComing(help)
  if (!lost || state === 'usual') return null
  const w = unitWord(help.unitType).toLowerCase()
  const since = clockTime(lost.since)
  const unit = help.unitId ? plate(help.unitId) : unitWord(help.unitType)
  const row = lost.kind === 'SILENT' ? `${unit}: no contact since ${since}`
    : lost.kind === 'NEVER' ? `${unit}: no position from it` : `${unit}: stopped, since ${since}`
  const say = (title: string, line: string, more: Partial<CaseWords> = {}, spokenTitle = title): CaseWords =>
    ({ title, minutes: null, line, callNow: false, rows: [], spoken: `${spokenTitle}. ${line}`, ...more })

  if (state === 'second') {
    const second = `Second ${unitWord(unitType).toLowerCase()}`
    const first = lost.kind === 'SILENT' ? 'We lost contact with the first crew.'
      : lost.kind === 'NEVER' ? "We can't see where the first crew is." : 'The first crew has stopped on the way.'
    const line = `${first} They may still arrive. Whoever reaches you first will look after you.`
    const rows = [`First ${w}, ${row}`]
    if (eta == null) return say(`${second} on the way`, line, { rows })
    if (eta < 1) return say(`${second} arriving now`, line, { rows })
    return say(second, line, { rows, minutes: eta }, `${second} on the way`)
  }
  if (state === 'bothLost') {
    const other = help.backup ? [`${plate(help.backup.unitId)}: no contact`] : []
    return say(`We lost contact with both ${w}s`, 'They may still arrive. The control room knows.',
      { callNow: true, rows: [row, ...other] })
  }
  if (state === 'noneFree') {
    const title = lost.kind === 'SILENT' ? `We lost contact with your ${w}`
      : lost.kind === 'NEVER' ? `We can't see your ${w}` : `Your ${w} has stopped on the way`
    return say(title, `No second ${w} is free yet. We keep looking. The first crew may still arrive.`,
      { callNow: true, rows: [row] })
  }
  const heard = lost.kind === 'SILENT' ? `We have not heard from the crew since ${since}.`
    : lost.kind === 'NEVER' ? "We can't see where the crew is yet." : 'The crew has stopped on the way.'
  return say(`${unitWord(help.unitType)} on the way`, `${heard} If that goes on, we send a second ${w}.`)
}

/** The main crew is in contact again, or never lost, and a second unit is still coming: one row saying so. */
export function alsoComing(help: HelpInfo): { row: string; spoken: string } | null {
  const b = help.backup
  if (help.contactLost || !b) return null
  const spoken = `A second ${unitWord(b.unitType).toLowerCase()}, ${plate(b.unitId)}, is also on its way`
  return { row: b.etaMinutes == null ? spoken : `${spoken}, ${b.etaMinutes} min`, spoken }
}

/**
 * What the family's places say instead of their usual line: "Second ambulance 7 min away" or "No contact with the
 * ambulance". Null when nothing is unusual.
 */
export function changedWords(help: HelpInfo): string | null {
  const { state, unitType, etaMinutes: eta } = whoIsComing(help)
  const w = unitWord(unitType).toLowerCase()
  if (state === 'usual') return null
  if (state === 'second') {
    return eta == null ? `Second ${w} on the way` : eta < 1 ? `Second ${w} arriving now` : `Second ${w} ${eta} min away`
  }
  if (state === 'bothLost') return `No contact with either ${w}`
  return help.contactLost?.kind === 'STILL' ? `The ${w} has stopped on the way` : `No contact with the ${w}`
}

/** The same for the patient's own Home and live bar, which count "in N min". */
export function ownWords(help: HelpInfo): string | null {
  const { state, unitType, etaMinutes: eta } = whoIsComing(help)
  if (state === 'second' && eta != null && eta >= 1) return `Second ${unitWord(unitType).toLowerCase()} in ${eta} min`
  return changedWords(help)
}
