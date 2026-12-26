import type { CaseInfo, LiveSnapshot, TripInfo } from '../api/types'
import { clockTime, minutesBetween, plate, years } from '../labels'

/** The same 30 s the service uses (TripMonitor): heard more recently than this is not silent. */
const SILENT_MS = 30_000
/** The service's BACKUP_AFTER: a mark this old gets a backup unit sent beside the crew. */
export const BACKUP_AFTER_MS = 60_000
/** The service's CONTACT_FAIL_AFTER: a mark this old can end the trip. */
export const CONTACT_FAIL_AFTER_MS = 10 * 60_000
/** time for the service to act and its next picture to come, before the screen says that no backup is free */
const BACKUP_GRACE_MS = 10_000

const FAIL_AFTER_MIN = CONTACT_FAIL_AFTER_MS / 60_000

/** What is wrong with a marked trip, in the words every control room screen uses. */
export interface ContactProblem {
  /** never: no position on this trip. still: it sends its position but does not move. silent: it stopped sending */
  kind: 'never' | 'still' | 'silent'
  title: string
  /** for tight places */
  short: 'no position' | 'not moving' | 'no contact'
  /** what is known (first), then what happens next */
  lines: string[]
  /** the backup sent beside this main unit, as its plate reads; missing when there is none */
  backup?: string
}

/** @returns the case's backup trip, if one is on its way */
export function backupOf(snapshot: LiveSnapshot, caseId: string): TripInfo | undefined {
  return snapshot.activeTrips.find((t) => t.caseId === caseId && t.role === 'BACKUP')
}

/** @returns "on its way to <patient>", and who was sent as backup, for the alert and "Needs you now" */
export function onItsWayTo(c: CaseInfo | undefined, problem: ContactProblem): string {
  const name = c?.patientName ?? c?.patientId ?? 'a patient'
  if (!problem.backup) return `on its way to ${name}`
  const age = c && c.age !== null ? `, ${years(c.age)}` : ''
  return `on its way to ${name}${age}. ${problem.backup} sent as backup.`
}

/** @returns what is wrong with this trip, or null when it is not marked */
export function contactProblem(snapshot: LiveSnapshot, trip: TripInfo): ContactProblem | null {
  if (!trip.contactLostAt) return null
  const unit = plate(trip.unitId)
  const seen = snapshot.units.find((u) => u.id === trip.unitId)?.lastSeenAt
  // only a main unit gets a backup beside it; a support or backup trip just ends
  const main = trip.role === 'PRIMARY'
  const backup = main ? backupOf(snapshot, trip.caseId) : undefined
  const sent = backup && plate(backup.unitId)
  const markedAt = Date.parse(trip.contactLostAt)
  const due = Date.parse(snapshot.at) - markedAt >= BACKUP_AFTER_MS + BACKUP_GRACE_MS
  const beside = !main ? []
    : backup ? [`Backup ${sent} is on its way. Sent ${clockTime(backup.assignedAt)} by itself.`,
        'Whichever arrives first takes the case. The other is stood down.']
    : due ? ['No backup is free yet. We keep looking.', 'You can send a different unit or call the patient.']
    : [`If it is still out of contact at ${clockTime(new Date(markedAt + BACKUP_AFTER_MS))}, a backup is sent by itself.`]
  // with a backup on the way the box says who takes the case, and nothing more
  const kept = !main || backup ? []
    : [`The trip is kept. It ends by itself only after ${FAIL_AFTER_MIN} min of no contact, `
        + 'and only when a backup in contact is on its way.']
  const onItsWay = 'It was on its way and may still arrive.'
  const found = (kind: ContactProblem['kind'], title: string, short: ContactProblem['short'],
                 lines: string[]): ContactProblem => ({ kind, title, short, lines, ...(sent && { backup: sent }) })
  if (!seen || Date.parse(seen) <= Date.parse(trip.assignedAt)) {
    return found('never', `No position from ${unit}`, 'no position',
      ['Its phone has not sent a position on this trip. Location may be turned off.', ...beside,
        'This trip never ends by itself. Message the crew in the case chat'
          + (main && !backup && !due ? ', or send a different unit.' : '.')])
  }
  if (Date.parse(snapshot.at) - Date.parse(seen) < SILENT_MS) {
    const then = main ? kept : [`If it does not move for ${FAIL_AFTER_MIN} min more, its trip ends.`]
    return found('still', `${unit} has stopped moving`, 'not moving',
      ['It still sends its position.', onItsWay, ...beside, ...then])
  }
  const minutes = minutesBetween(seen, snapshot.at)
  const then = main ? kept : [`If it stays silent for ${FAIL_AFTER_MIN} min, its trip ends.`]
  return found('silent', `No contact with ${unit}`, 'no contact',
    [`Last heard ${clockTime(seen)}, ${minutes === 0 ? 'under 1' : minutes} min ago.`, onItsWay, ...beside, ...then])
}

/** The same for a unit: what is wrong with the trip it is on, or null. */
export function unitProblem(snapshot: LiveSnapshot, unitId: string): ContactProblem | null {
  const trip = snapshot.activeTrips.find((t) => t.unitId === unitId)
  return trip ? contactProblem(snapshot, trip) : null
}
