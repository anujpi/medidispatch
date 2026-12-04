/**
 * The signed-in person, as the service's login answer describes them (POST /api/auth/token). Kept in the tab's
 * sessionStorage: it survives a reload and is gone when the tab closes. A session past its expiry counts as none.
 */

export type Role = 'OPERATOR' | 'HOSPITAL' | 'CREW'

export interface Session {
  token: string
  role: Role
  facilityId: string | null
  unitId: string | null
  expiresAt: string
}

const KEY = 'medidispatch.session'

/** Fired on window when the service ends the sign-in (a 401): the app goes back to the sign-in page. */
export const SIGNED_OUT_EVENT = 'medidispatch:signed-out'

/** @returns the current session, or null if there is none or it has expired (storage can be blocked: guarded) */
export function currentSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as Session
    if (!session.token || Date.parse(session.expiresAt) <= Date.now()) {
      sessionStorage.removeItem(KEY)
      return null
    }
    return session
  } catch {
    return null
  }
}

/** Keeps the session for this tab. */
export function saveSession(session: Session) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session))
  } catch {
    // not kept: the person signs in again after a reload, that is all
  }
}

/** Forgets the session (signing out). */
export function clearSession() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // nothing kept, nothing to forget
  }
}

/** The service said the token is no longer good: forget it and tell the app to show the sign-in page. */
export function signedOut() {
  clearSession()
  window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
}

/** @returns where this person works: the control room, their hospital's arrivals, or their unit's call */
export function homeFor(session: Session): string {
  if (session.role === 'HOSPITAL' && session.facilityId) return `/hospital/${encodeURIComponent(session.facilityId)}`
  if (session.role === 'CREW' && session.unitId) return `/crew/${encodeURIComponent(session.unitId)}`
  return '/control'
}

/** The words for a role, in the header. */
export const ROLE_NAME: Record<Role, string> = {
  OPERATOR: 'Control room',
  HOSPITAL: 'Hospital',
  CREW: 'Crew',
}
