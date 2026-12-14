import { del, getJson, postJson, putJson } from './client'
import type { ReadingInfo } from './readings'
import type { HelpInfo, VitalsReading } from './types'

/** My people (step 4): invites, the people connected to you, and what you share with each. */

/** What one member lets another see, beyond vitals, help and their phone. */
export interface Sharing { location: boolean; record: boolean; insurance: boolean }

export interface Invite { id: string; fromId: string; fromName: string; phone: string; at: string }

/** Home, or where help was sent while a call for help is open. */
export interface Place { latitude: number; longitude: number; at: string | null; help: boolean }

export interface PersonRecord {
  bloodGroup: string | null
  allergies: { substance: string; reaction: string | null }[]
  conditions: { name: string; sinceYear: number | null }[]
  medicines: { name: string; dose: string | null; howOften: string | null }[]
}

/** One person, cut by the service to what they share with you. */
export interface Person {
  patientId: string
  name: string
  phone: string | null
  theyShare: Sharing
  youShare: Sharing
  help: HelpInfo | null
  /** tell the viewer loudly: they asked for help, or their readings need an ambulance (decided by the service) */
  alarm: boolean
  band: VitalsReading | null
  typed: ReadingInfo | null
  place: Place | null
  record: PersonRecord | null
  insurance: { provider: string; policyEnding: string | null; validUntil: string | null } | null
}

const one = (id: string) => encodeURIComponent(id)

export const people = () => getJson<Person[]>('/api/me/people')
export const person = (id: string) => getJson<Person>(`/api/me/people/${one(id)}`)
export const invites = () => getJson<{ sent: Invite[]; received: Invite[] }>('/api/me/invites')
export const invite = (phone: string, s: Sharing) => postJson<Invite>('/api/me/invites', { phone, ...s })
export const accept = (id: string, back: Sharing) => postJson(`/api/me/invites/${one(id)}/accept`, back)
export const decline = (id: string) => del(`/api/me/invites/${one(id)}`)
export const setSharing = (id: string, s: Sharing) => putJson(`/api/me/people/${one(id)}/sharing`, s)
export const removePerson = (id: string) => del(`/api/me/people/${one(id)}`)
