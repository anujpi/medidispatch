import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { canOpen, currentSession, homeFor, SIGNED_OUT_EVENT } from '../api/auth'
import { LandingPage } from '../pages/LandingPage'
import { NotYourScreen } from '../pages/NotYourScreen'

/**
 * Wraps every screen but the sign-in page: with no valid session it sends the person to /login, remembering where
 * they were going (?next=...). If the service ends the sign-in while they are on a screen (a 401), the app follows
 * the same way. Signed in, / sends them to their own screen; on someone else's screen (SEC2a) they see
 * {@link NotYourScreen}.
 */
export function RequireLogin() {
  const location = useLocation()
  const [, setSignedOutAt] = useState(0)

  // a 401 anywhere clears the session and fires this event: re-render, and the check below sends them to sign in
  useEffect(() => {
    const onSignedOut = () => setSignedOutAt((n) => n + 1)
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut)
  }, [])

  const session = currentSession()
  if (!session) {
    // the front door: someone not signed in at / sees the landing page, not a sign-in form
    if (location.pathname === '/') return <LandingPage />
    const next = location.pathname + location.search
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }
  // signed in, / is their own screen: the control room, their hospital, their unit, or their own help
  if (location.pathname === '/') return <Navigate to={homeFor(session)} replace />
  if (!canOpen(session, location.pathname)) return <NotYourScreen session={session} />
  return <Outlet />
}
