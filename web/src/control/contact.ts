import type { LiveSnapshot, TripInfo } from '../api/types'
import { clockTime, minutesBetween, plate } from '../labels'

/** The same 30 s the service uses (TripMonitor): heard more recently than this is not silent. */
const SILENT_MS = 30_000

/** What is wrong with a marked trip, in the words every control room screen uses. */
export interface ContactProblem {
  /** never: no position on this trip. still: it sends its position but does not move. silent: it stopped sending */
  kind: 'never' | 'still' | 'silent'
  title: string
  /** for tight places */
  short: 'no position' | 'not moving' | 'no contact'
  /** what is known (first), then what happens next */
  lines: string[]
}

/** @returns what is wrong with this trip, or null when it is not marked */
export function contactProblem(snapshot: LiveSnapshot, trip: TripInfo): ContactProblem | null {
  if (!trip.contactLostAt) return null
  const unit = plate(trip.unitId)
  const seen = snapshot.units.find((u) => u.id === trip.unitId)?.lastSeenAt
  // a SUPPORT unit's trip ends too, but no other unit is sent in its place
  const another = trip.role === 'PRIMARY'
  const then = another ? 'its trip ends and another unit is sent.' : 'its trip ends.'
  const onItsWay = 'It was on its way and may still arrive.'
  if (!seen || Date.parse(seen) <= Date.parse(trip.assignedAt)) {
    return {
      kind: 'never', title: `No position from ${unit}`, short: 'no position',
      lines: ['Its phone has not sent a position on this trip. Location may be turned off.',
        'This trip never ends by itself. Message the crew in the case chat'
          + (another ? ', or send a different unit.' : '.')],
    }
  }
  if (Date.parse(snapshot.at) - Date.parse(seen) < SILENT_MS) {
    return {
      kind: 'still', title: `${unit} has stopped moving`, short: 'not moving',
      lines: ['It still sends its position.', onItsWay, `If it does not move for 3 min 30 s, ${then}`],
    }
  }
  const minutes = minutesBetween(seen, snapshot.at)
  return {
    kind: 'silent', title: `No contact with ${unit}`, short: 'no contact',
    lines: [`Last heard ${clockTime(seen)}, ${minutes === 0 ? 'under 1' : minutes} min ago.`, onItsWay,
      `If it stays silent for 2 min, ${then}`],
  }
}

/** The same for a unit: what is wrong with the trip it is on, or null. */
export function unitProblem(snapshot: LiveSnapshot, unitId: string): ContactProblem | null {
  const trip = snapshot.activeTrips.find((t) => t.unitId === unitId)
  return trip ? contactProblem(snapshot, trip) : null
}
