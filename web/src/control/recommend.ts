import type { CaseInfo, LiveSnapshot, ResourceType, RiskBand, UnitInfo } from '../api/types'
import { plate } from '../labels'

/** The unit types that can be the main unit for each urgency, the one to send first (the service's response ladder). */
const SEND_ORDER: Record<RiskBand, ResourceType[]> = {
  CRITICAL: ['AMBULANCE_ALS', 'AMBULANCE_BLS'],
  HIGH: ['AMBULANCE_BLS', 'AMBULANCE_ALS'],
  MEDIUM: ['NURSE', 'AMBULANCE_BLS', 'AMBULANCE_ALS'],
  LOW: ['AMBULANCE_BLS', 'AMBULANCE_ALS'],
}

const SHORT: Partial<Record<ResourceType, string>> = { AMBULANCE_ALS: 'ALS', AMBULANCE_BLS: 'BLS', NURSE: 'nurse' }

export interface Candidate {
  unit: UnitInfo
  /** straight line to the patient */
  km: number
}

/** The free units that could be this case's main unit: the preferred type first, then nearest. The first is the one recommended. */
export function candidates(s: LiveSnapshot, c: CaseInfo): Candidate[] {
  const order = SEND_ORDER[c.band]
  return s.units
    .filter((u) => u.status === 'AVAILABLE' && order.includes(u.type))
    .map((unit) => ({ unit, km: kmBetween(unit.latitude, unit.longitude, c.latitude, c.longitude) }))
    .sort((a, b) => order.indexOf(a.unit.type) - order.indexOf(b.unit.type) || a.km - b.km)
}

/** The reason recorded when the recommended unit is sent: only what is true of it. */
export function autoReason(s: LiveSnapshot, c: CaseInfo, unit: UnitInfo): string {
  const first = SEND_ORDER[c.band][0]
  const current = primaryOf(s, c.id)
  return `Nearest free ${SHORT[unit.type]}`
    + (unit.type === first ? '' : `, no ${SHORT[first]} free`)
    + (current ? `, replaces ${plate(current.unitId)}` : '')
}

export function primaryOf(s: LiveSnapshot, caseId: string) {
  return s.activeTrips.find((t) => t.caseId === caseId && t.role === 'PRIMARY')
}

export const canSend = (c: CaseInfo) => c.status === 'ALERTED' || c.status === 'RESPONDING'
export const canCancel = (c: CaseInfo) => canSend(c) || c.status === 'MONITORING'

// straight-line km, good enough to order a short list (a degree of longitude shrinks away from the equator)
function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111.32
  const dLon = (lon2 - lon1) * 111.32 * Math.cos((lat1 * Math.PI) / 180)
  return Math.sqrt(dLat * dLat + dLon * dLon)
}
