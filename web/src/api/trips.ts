import type { LiveSnapshot, TripInfo } from './types'

/**
 * A case's active trips, the main (PRIMARY) unit first, then the support units in the order they were sent.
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
    if (a.role !== b.role) {
      return a.role === 'PRIMARY' ? -1 : 1
    }
    return a.assignedAt.localeCompare(b.assignedAt)
  })
  return trips
}
