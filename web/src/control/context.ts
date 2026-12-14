import { useOutletContext } from 'react-router'
import type { LiveSnapshot } from '../api/types'
import type { Alert } from './alerts'

/** What lies over the right of the control room: the alert list, or a step that changes something. */
export type Panel =
  | { kind: 'alerts' }
  | { kind: 'send'; caseId: string }
  | { kind: 'cancel'; caseId: string }
  | { kind: 'service'; unitId: string }

/** What the shell (rail, header, strip) hands to the page inside it. */
export interface Control {
  snapshot: LiveSnapshot | null
  /** the picture has stopped updating: nothing may be changed from it */
  stale: boolean
  /** ten seconds have passed and no picture has ever arrived */
  failed: boolean
  retry: () => void
  /** the picked case's id (null when none is, or it has closed) */
  picked: string | null
  pick: (caseId: string | null) => void
  panel: Panel | null
  open: (panel: Panel | null) => void
  alerts: Alert[]
  /** the picked case was opened for its chat */
  chat: boolean
  setChat: (chat: boolean) => void
  /** the unit picked in the send step, for the map */
  preview: string | null
}

export const useControl = () => useOutletContext<Control>()
