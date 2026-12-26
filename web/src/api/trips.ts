import type { LiveSnapshot, TripInfo, TripRole } from './types'

const ORDER: Record<TripRole, number> = { PRIMARY: 0, BACKUP: 1, SUPPORT: 2 }

/**
 * A case's active trips, the main (PRIMARY) unit first, then the backup, then the support units in the
 * order they were sent.
 *
 * The order matters because screens show the first one as "the case's unit". Sorting by when they were sent alone
 * is wrong after an upgrade: the nurse sent first is demoted to support and the ambulance sent later is the main
 * unit.
 *
 * @return a new list; the snapshot is not changed
 */
export function tripsOf(snapshot: LiveSnapshot, caseId: string): TripInfo[] {
  const trips = snapshot.activeTrips.filter((t) => t.caseId === caseId)
  trips.sort((a, b) => {
    return ORDER[a.role] - ORDER[b.role] || a.assignedAt.localeCompare(b.assignedAt)
  })
  return trips
}
