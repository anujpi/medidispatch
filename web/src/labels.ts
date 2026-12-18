import type { Capability, CaseStatus, FacilityInfo, ResourceType, RiskBand, StaffRole, TripRole, TripStatus } from './api/types'

/**
 * The service's enum values in the words a dispatcher or a nurse uses. The screens never show raw enum names
 * ("EN_ROUTE"); they show these.
 */

export const BAND: Record<RiskBand, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
}

export const CASE_STATUS: Record<CaseStatus, string> = {
  MONITORING: 'Monitoring',
  ALERTED: 'Awaiting a unit',
  RESPONDING: 'Unit on the way',
  TRANSPORTING: 'To hospital',
  STABILISED: 'Stabilised',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
}

// while a unit responds, where the case's own unit is
const RESPONDING_AS: Partial<Record<TripStatus, string>> = {
  ASSIGNED: 'Unit assigned',
  EN_ROUTE: 'Unit on the way',
  ARRIVED: 'Unit on scene',
  TRANSPORTING: 'To hospital',
}

/**
 * A case's status in words. "Responding" says where the case's own unit is (on the way, on scene), so it never
 * contradicts the unit's line next to it; {@code trips} are the case's active trips, in any order.
 */
export function caseStatus(c: { id: string; status: CaseStatus }, trips: { caseId: string; role: TripRole; status: TripStatus }[]): string {
  if (c.status !== 'RESPONDING') return CASE_STATUS[c.status]
  const own = trips.filter((t) => t.caseId === c.id)
  const primary = own.find((t) => t.role === 'PRIMARY') ?? own[0]
  return (primary && RESPONDING_AS[primary.status]) ?? CASE_STATUS.RESPONDING
}

export const TRIP_STATUS: Record<TripStatus, string> = {
  ASSIGNED: 'Assigned',
  EN_ROUTE: 'En route',
  ARRIVED: 'On scene',
  TRANSPORTING: 'To hospital',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
  TIMED_OUT: 'No answer',
  FAILED: 'Failed',
}

export const UNIT_TYPE: Record<ResourceType, string> = {
  AMBULANCE_ALS: 'ALS ambulance',
  AMBULANCE_BLS: 'BLS ambulance',
  NURSE: 'Nurse',
  DOCTOR: 'Doctor',
  COURIER: 'Courier',
}

/** An ambulance, as against a nurse or a doctor: "free units" must say which are free. */
export function isAmbulance(type: ResourceType): boolean {
  return type === 'AMBULANCE_ALS' || type === 'AMBULANCE_BLS'
}

/** How a NEWS2 score maps to the urgency words on the triage tags (News2Scorer), said the same way everywhere. */
export const NEWS2_BANDS = 'NEWS2 5 or 6 is High, 7 or more is Critical.'

export const STAFF_ROLE: Record<StaffRole, string> = {
  DRIVER: 'driver',
  EMT: 'EMT',
  PARAMEDIC: 'paramedic',
  NURSE: 'nurse',
  DOCTOR: 'doctor',
}

export const NEED: Record<Capability, string> = {
  CARDIAC: 'Cardiac',
  STROKE: 'Stroke',
  TRAUMA: 'Trauma',
  PAEDIATRIC: 'Paediatric',
}

const CLOCK = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })

/** "13:05": a time of day in Bengaluru, wherever the browser is. Every time on every screen goes through here. */
export function clockTime(at: string | Date): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '' : CLOCK.format(d)   // a missing time shows nothing, never "Invalid Date"
}

const CLOCK_SECONDS = new Intl.DateTimeFormat('en-IN',
  { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

/** "13:05:09", for saying exactly when the picture was taken. */
export function clockSeconds(at: string | Date): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '' : CLOCK_SECONDS.format(d)
}

/** "3:12": how long since one ISO time, for a case that is still waiting. */
export function waitText(fromIso: string, toIso: string): string {
  const s = Math.max(0, Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A tel: link from a number written with spaces. */
export function telLink(phone: string): string {
  return `tel:${phone.replace(/[\s-]/g, '')}`
}

/** A unit as its plate reads, the same everywhere (the chat's lines too): "als-3" becomes "ALS-3". */
export function plate(unitId: string): string {
  return unitId.toUpperCase()
}

/** An age in years; a baby under one is "<1", never "0". */
export function years(age: number): string {
  return age < 1 ? '<1' : String(age)
}

/** "68 F", "<1 M" or "41": age and F or M, short, for lists and cards. "Other" shows the age alone, never "36 O". */
export function ageSex(age: number, sex: string | null): string {
  return `${years(age)}${sex === 'FEMALE' || sex === 'MALE' ? ' ' + sex.charAt(0) : ''}`
}

/** "Asha Rao, 68 F" (or the id for an anonymous patient). */
export function personLine(name: string | null, fallbackId: string, age: number | null, sex: string | null): string {
  const who = name ?? fallbackId
  if (age === null) return who
  return `${who}, ${ageSex(age, sex)}`
}

/** Whole minutes from one ISO time to another, never negative. */
export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.max(0, Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 60_000))
}

/** Turn-by-turn in the phone's own maps app (Google Maps opens the app on a phone). */
export function directions(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`
}

/**
 * Why the service chose this hospital, in the order it tries (DestinationChooser): the nearest one with everything
 * the patient needs and taking patients; then one with it even on diversion; then the nearest emergency department.
 */
export function whyHospital(needs: Capability[], hospital: FacilityInfo): string {
  const care = needs.map((n) => NEED[n].toLowerCase()).join(' and ')
  const hasAll = needs.every((n) => hospital.capabilities.includes(n))
  if (needs.length === 0) return hospital.accepting ? 'Nearest hospital taking patients' : 'Nearest hospital'
  if (hasAll && hospital.accepting) return `Nearest with ${care} care, taking patients`
  if (hasAll) return `Nearest with ${care} care. On diversion, but has what they need`
  return `No hospital near has ${care} care. Nearest emergency department`
}

/** The one line for "the record lists no allergies" (never read as "has none": the record may simply be empty). */
export const NO_ALLERGIES = 'No allergies recorded'

/** Orders ids the way a person counts: als-2 before als-10. */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true })
}
