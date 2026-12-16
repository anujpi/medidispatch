import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, LogOut, Menu, Palette } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { clearSession, currentSession, ROLE_NAME } from '../api/auth'
import { isPatientSide } from './appearance'
import { AppearancePicker } from './AppearancePicker'
import { Clock } from './Clock'
import { Logo } from './Logo'
import { SignInSettings } from './SignInSettings'
import { ThemePicker } from './ThemePicker'
import styles from './components.module.css'

/**
 * The frame around every page: a quiet sticky header (the MediDispatch mark, where you are, Bangalore time, an
 * optional status item, a Colours button that opens the theme picker, who is signed in and Sign out) and the page.
 *
 * @param app  where this page is ("Control room"), shown as a breadcrumb after the mark
 * @param up   the page this one sits under ("Control room" for a patient's file), a link in the breadcrumb before it
 * @param wide   use a wider column (the control room)
 * @param narrow use a phone-width column (the crew screen); colours, who and Sign out then sit behind one Menu
 *               button, so a phone in a moving ambulance has nothing to brush in its top corner
 */
export function AppShell({ app, up, headerEnd, wide, narrow, children }: {
  app?: string; up?: { to: string; label: string }; headerEnd?: ReactNode; wide?: boolean; narrow?: boolean
  children: ReactNode
}) {
  const navigate = useNavigate()
  // the hospital pages wear the dusk and day looks, where the five staff themes do not apply
  const { pathname } = useLocation()
  const picker = isPatientSide(pathname, true) ? <AppearancePicker name="shell-appearance" /> : <ThemePicker />
  const session = currentSession()
  // two taps: a crew mid-call can't sign themselves out by brushing the corner; the second tap must come within 4 s
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const t = window.setTimeout(() => setSure(false), 4000)
    return () => window.clearTimeout(t)
  }, [sure])
  const signOut = () => {
    if (!sure) {
      setSure(true)
      return
    }
    clearSession()
    navigate('/login', { replace: true })
  }
  const signOutButton = (
    <button type="button" className={`${styles.signOut} ${sure ? styles.signOutSure : ''}`} onClick={signOut}
            onBlur={() => setSure(false)}>
      <LogOut size={14} aria-hidden="true" />
      {sure ? 'Tap again to sign out' : 'Sign out'}
    </button>
  )
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.brand}>
          <Logo size={22} />
          <span className={styles.brandText}>MediDispatch</span>
        </Link>
        {up && (
          <span className={styles.crumb}>
            <ChevronRight size={14} className={styles.crumbIcon} aria-hidden="true" />
            <Link to={up.to} className={styles.crumbLink}>{up.label}</Link>
          </span>
        )}
        {app && (
          <span className={`${styles.crumb} ${styles.crumbHere}`} aria-current="page">
            <ChevronRight size={14} className={styles.crumbIcon} aria-hidden="true" />
            {app}
          </span>
        )}
        <div className={styles.headerEnd}>
          <Clock />
          {headerEnd}
          {narrow ? (
            <>
              <button type="button" className={styles.colours} popoverTarget="shell-menu" aria-label="Menu" title="Menu">
                <Menu size={16} aria-hidden="true" />
              </button>
              <div id="shell-menu" popover="auto" className={`${styles.themeMenu} ${styles.shellMenu}`}>
                {picker}
                {session && <SignInSettings />}
                {session && <span className={styles.who}>{ROLE_NAME[session.role]}</span>}
                {session && signOutButton}
              </div>
            </>
          ) : (
            <>
              <button type="button" className={styles.colours} popoverTarget="theme-menu" aria-label="Colours" title="Colours">
                <Palette size={16} aria-hidden="true" />
              </button>
              <div id="theme-menu" popover="auto" className={styles.themeMenu}>
                {picker}
                {session && <SignInSettings />}
              </div>
              {session && (
                <>
                  <span className={styles.who}>{ROLE_NAME[session.role]}</span>
                  {signOutButton}
                </>
              )}
            </>
          )}
        </div>
      </header>
      <main className={`${styles.main} ${wide ? styles.wide : ''} ${narrow ? styles.narrowMain : ''}`}>{children}</main>
    </div>
  )
}
