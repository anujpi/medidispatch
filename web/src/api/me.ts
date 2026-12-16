import { ApiError, del, getJson, postJson, putJson } from './client'
import type { Session } from './auth'
import type { HelpInfo } from './types'

/** The member's own account (A1): POST /api/me, PUT /api/me/emergency-contact, GET /api/bands; help (step 2). */

export type Sex = 'FEMALE' | 'MALE' | 'OTHER'

/** The "About you" answers, as POST /api/me takes them. */
export interface SignUp {
  name: string
  dateOfBirth: string
  sex: Sex
  bloodGroup: string | null
  home: { latitude: number; longitude: number }
  address: string
  allergies: string[]
  conditions: string[]
  insuranceProvider: string
  insurancePolicy: string
  insuranceValidUntil: string | null
}

/** A band someone can pick; only approved ones (tested for accuracy) can be paired. */
export interface BandModel {
  id: string
  brand: string
  model: string
  measures: string[]
  approved: boolean
}

/** @returns the new patient's session, which replaces the newcomer's */
export const signUp = (body: SignUp) => postJson<Session>('/api/me', body)

export const setEmergencyContact = (name: string, phone: string) =>
  putJson('/api/me/emergency-contact', { name, phone })

export const bands = () => getJson<BandModel[]>('/api/bands')

/** Asks for help (after the countdown); `where` is the phone's position, or null to send help home. */
export const askForHelp = (where: { latitude: number; longitude: number } | null) =>
  // gives up after 15 s so a weak signal ends on 'call 108', not on a spinner; asking again is harmless (one open case)
  postJson<HelpInfo>('/api/me/help', where ?? undefined, 15_000)

/** The member is okay: calls the help off (409 once the crew is with them). */
export const cancelHelp = () => del('/api/me/help')

/**
 * A patient's open call for help (GET /api/patients/{id}/help), or null when there is none: the service answers 404
 * then, which means "nothing going on", not an error.
 */
export async function helpOrNone(patientId: string): Promise<HelpInfo | null> {
  try {
    return await getJson<HelpInfo>(`/api/patients/${encodeURIComponent(patientId)}/help`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}
