import { getJson, postJson } from './client'
import type { TripStatus } from './types'

/**
 * The case chat (step 5): one thread per case for the patient, their people, the crew on the way and the control
 * room, plus lines the app writes itself. Phones poll it with the last seq they have.
 */

export type ChatRole = 'PATIENT' | 'CREW' | 'CIRCLE' | 'CONTROL' | 'SYSTEM'
/** who can write: everyone but the app itself */
export type Writer = Exclude<ChatRole, 'SYSTEM'>

/** One line of a thread, as GET /api/cases/{id}/chat lists them. */
export interface ChatMessage {
  /** its place in the thread, and the cursor for ?after= (negative while still being sent) */
  seq: number
  at: string
  /** TEXT from a person, EVENT from the app ("ALS-3 has arrived") */
  kind: 'TEXT' | 'EVENT'
  name: string
  role: ChatRole
  mine: boolean
  /** the patient said they feel worse: shown in red */
  urgent: boolean
  text: string
}

/** A thread, or the part after a cursor. Closed cases are read-only. */
export interface ChatThread { open: boolean; messages: ChatMessage[] }

const path = (caseId: string) => `/api/cases/${encodeURIComponent(caseId)}/chat`

export const thread = (caseId: string, after: number) => getJson<ChatThread>(`${path(caseId)}?after=${after}`)
export const sendChat = (caseId: string, text: string) => postJson<ChatMessage>(path(caseId), { text })

/** One-tap replies, by who is writing. "I feel worse" is the one the control room sees in red. */
export const QUICK: Record<Writer, string[]> = {
  PATIENT: ['Door is open', "I can't talk", 'I feel worse'],
  CREW: ['2 min away', 'Please open the door', "We're here"],
  CIRCLE: ['On my way', "I'm with them"],
  CONTROL: ['The crew can see your messages', 'Stay where you are'],
}

/** The crew's one-tap replies for where the trip is: "2 min away" means nothing once they are at the door. */
export function crewQuick(status: TripStatus): string[] {
  if (status === 'ARRIVED') return ['We are with them', 'Taking them to hospital', 'Please bring their medicines']
  if (status === 'TRANSPORTING') return ['On our way to hospital', 'They are stable', 'Meet us at the hospital']
  return QUICK.CREW
}
