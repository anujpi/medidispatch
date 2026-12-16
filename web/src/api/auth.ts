/**
 * The signed-in person, as the service's login answer describes them (POST /api/auth/...). Kept in the tab's
 * sessionStorage: it survives a reload and is gone when the tab closes. A member who ticked "Keep me signed in" (a
 * 30-day token) is kept in localStorage instead. A session past its expiry counts as none.
 */

/** NEWCOMER: proved a phone that has no account yet; may only fill in "About you" (A1). */
export type Role = 'OPERATOR' | 'HOSPITAL' | 'CREW' | 'PATIENT' | 'NEWCOMER'

export interface Session {
  token: string
  role: Role
  facilityId: string | null
  unitId: string | null
  /** set for a patient signed in with their own phone (SEC2b); absent in sessions kept before it */
  patientId?: string | null
  expiresAt: string
  /** a member's 30-day "keep me signed in": kept after the tab closes */
  remember?: boolean
}

const KEY = 'medidispatch.session'
const EXPIRED = 'medidispatch.expired'

/** @returns true if a member's sign-in ran out (not a chosen sign-out), so the sign-in page can say so first */
export function sessionExpired(): boolean {
  try {
    return sessionStorage.getItem(EXPIRED) !== null
  } catch {
    return false
  }
}

/** The member has read "You're signed out". */
export function forgetExpired() {
  try {
    sessionStorage.removeItem(EXPIRED)
  } catch {
    // nothing kept
  }
}

function markExpired(role: Role | undefined) {
  try {
    if (role === 'PATIENT') sessionStorage.setItem(EXPIRED, '1')
  } catch {
    // only the wording of the sign-in page depends on it
  }
}

/** Fired on window when the service ends the sign-in (a 401): the app goes back to the sign-in page. */
export const SIGNED_OUT_EVENT = 'medidispatch:signed-out'

/** @returns the current session, or null if there is none or it has expired (storage can be blocked: guarded) */
export function currentSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as Session
    if (!session.token || Date.parse(session.expiresAt) <= Date.now()) {
      clearSession()
      markExpired(session.role)
      return null
    }
    return session
  } catch {
    return null
  }
}

/** Keeps the session: for this tab, or for good on this browser when it says to remember. */
export function saveSession(session: Session) {
  clearSession()
  try {
    const store = session.remember && session.role === 'PATIENT' ? localStorage : sessionStorage
    store.setItem(KEY, JSON.stringify(session))
    sessionStorage.removeItem(EXPIRED)
  } catch {
    // not kept: the person signs in again after a reload, that is all
  }
}

/** Forgets the session (signing out). */
export function clearSession() {
  try {
    sessionStorage.removeItem(KEY)
    localStorage.removeItem(KEY)
  } catch {
    // nothing kept, nothing to forget
  }
}

/** The service said the token is no longer good: forget it and tell the app to show the sign-in page. */
export function signedOut() {
  const role = currentSession()?.role
  clearSession()
  markExpired(role)
  window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
}

/** @returns where this person works: the control room, their hospital's arrivals, their unit's call, or (a patient) their own screen; a newcomer goes to sign-up */
export function homeFor(session: Session): string {
  if (session.role === 'NEWCOMER') return '/welcome/about'
  if (session.role === 'HOSPITAL' && session.facilityId) return `/hospital/${encodeURIComponent(session.facilityId)}`
  if (session.role === 'CREW' && session.unitId) return `/crew/${encodeURIComponent(session.unitId)}`
  if (session.role === 'PATIENT' && session.patientId) return `/patient/${encodeURIComponent(session.patientId)}`
  return '/control'
}

/**
 * May this person open this screen? The control room opens everything; a hospital, a crew and a patient only their own screen
 * and what lies under it (a hospital's /hospital/{id}/patients/{patientId}). The service checks every call as well;
 * this only keeps people from landing on a screen full of refusals.
 */
export function canOpen(session: Session, path: string): boolean {
  if (session.role === 'OPERATOR') return true
  // sign-up: "About you" makes the account, so the band and people steps after it are a patient's
  if (path === '/welcome/band' || path === '/welcome/people') return session.role === 'PATIENT'
  const home = homeFor(session)
  return path === home || path.startsWith(home + '/')
}

/** The words for a role, in the header. */
export const ROLE_NAME: Record<Role, string> = {
  OPERATOR: 'Dispatcher',
  HOSPITAL: 'Hospital',
  CREW: 'Crew',
  PATIENT: 'Patient',
  NEWCOMER: 'New member',
}
