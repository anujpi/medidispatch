import type { LiveSnapshot, TripInfo } from '../api/types'
import { ahead, minutesLeft, sharedLeg, type LatLon } from '../map/routes'

// the leg a unit is driving right now, or null when it is standing
function driving(s: LiveSnapshot, t: TripInfo) {
  if (t.status !== 'ASSIGNED' && t.status !== 'EN_ROUTE' && t.status !== 'TRANSPORTING') return null
  const toHospital = t.status === 'TRANSPORTING'
  const unit = s.units.find((u) => u.id === t.unitId)
  const target = toHospital ? s.facilities.find((f) => f.id === t.hospitalId) : s.openCases.find((c) => c.id === t.caseId)
  if (!unit || !target) return null
  const from: LatLon = [unit.latitude, unit.longitude]
  const to: LatLon = [target.latitude, target.longitude]
  return { from, to, leg: sharedLeg(t.id + (toHospital ? '|hospital' : '|patient'), from, to) }
}

/** Minutes until a driving unit gets there; null when it is standing, or until its road has been answered. */
export function tripEta(s: LiveSnapshot, t: TripInfo): number | null {
  const d = driving(s, t)
  return d ? minutesLeft(d.leg, d.from, d.to) : null
}

/**
 * The units whose road still ahead passes through this circle.
 *
 * ponytail: judged on the route this browser was given for the leg; after a reload that can differ from the crew's.
 * The exact answer needs the trip to store its route.
 */
export function unitsThrough(s: LiveSnapshot, centre: LatLon, radius: number): string[] {
  return s.activeTrips.filter((t) => {
    const d = driving(s, t)
    return d !== null && d.leg.points !== null && goesThrough(ahead(d.leg, d.from, d.to), centre, radius)
  }).map((t) => t.unitId)
}

/** @returns true when any stretch of the line comes within `radius` metres of the centre */
export function goesThrough(line: LatLon[], centre: LatLon, radius: number): boolean {
  // flat metres round the centre: exact enough across a city
  const east = 111_320 * Math.cos((centre[0] * Math.PI) / 180)
  const flat = ([lat, lon]: LatLon) => [(lon - centre[1]) * east, (lat - centre[0]) * 111_320]
  return line.some((point, i) => {
    const [ax, ay] = flat(point)
    const [bx, by] = flat(line[i + 1] ?? point)
    const dx = bx - ax
    const dy = by - ay
    // the closest point of the stretch: how far along it, clamped to its ends
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return Math.hypot(ax + t * dx, ay + t * dy) <= radius
  })
}
