import type { Incident } from '../api/types'
import type { Area } from '../map/LiveMap'

/** The closures and jams as circles for the map. */
export function areasOf(incidents: Incident[] | null | undefined): Area[] {
  return (incidents ?? []).map((i): Area => ({
    id: i.id, at: [i.centre.latitude, i.centre.longitude], radius: i.radiusMetres,
    look: i.speedFactor === 0 ? 'closed' : 'slow', label: i.id,
  }))
}
