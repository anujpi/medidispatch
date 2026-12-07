import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, LogOut, Menu, Palette } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { clearSession, currentSession, ROLE_NAME } from '../api/auth'
import { Clock } from './Clock'
import { Logo } from './Logo'
import { ThemePicker } from './ThemePicker'
import styles from './components.module.css'

/** One of the page's sections in the header: its name, a small icon, and a count of new things (alerts). */
export interface Section {
  label: string
  icon: ReactNode
  onClick: () => void
  /** the section last jumped to */
  on?: boolean
  badge?: number
}

/**
 * The frame around every page: a quiet sticky header (the MediDispatch mark, where you are, Bangalore time, an
 * optional status item, a Colours button that opens the theme picker, who is signed in and Sign out) and the page.
 *
 * @param app  where this page is ("Control room"), shown as a breadcrumb after the mark
 * @param up   the page this one sits under ("Control room" for a patient's file), a link in the breadcrumb before it
 * @param wide   use a wider column (the control room)
 * @param narrow use a phone-width column (the crew screen); colours, who and Sign out then sit behind one Menu
 *               button, so a phone in a moving ambulance has nothing to brush in its top corner
 * @param sections the page's sections, as quiet labelled links in the header that scroll to them (the control room)
 */
export function AppShell({ app, up, headerEnd, wide, narrow, sections, children }: {
  app?: string; up?: { to: string; label: string }; headerEnd?: ReactNode; wide?: boolean; narrow?: boolean
  sections?: Section[]; children: ReactNode
}) {
  const navigate = useNavigate()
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
        {sections && (
          <nav aria-label="Sections" className={styles.sections}>
            {sections.map((s) => (
              <button key={s.label} type="button" className={styles.section} onClick={s.onClick}
                      aria-current={s.on ? 'location' : undefined}>
                {s.icon}{s.label}
                {s.badge ? <span className={styles.sectionBadge} aria-label={`, ${s.badge} new`}>{s.badge}</span> : null}
              </button>
            ))}
          </nav>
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
                <ThemePicker />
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
                <ThemePicker />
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
