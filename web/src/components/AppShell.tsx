import type { ReactNode } from 'react'
import { ChevronRight, LogOut, Palette } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { clearSession, currentSession, ROLE_NAME } from '../api/auth'
import { Clock } from './Clock'
import { Dock, type DockItem } from './Dock'
import { Logo } from './Logo'
import { ThemePicker } from './ThemePicker'
import styles from './components.module.css'

/**
 * The frame around every page: a quiet sticky header (the MediDispatch mark, where you are, Bangalore time, an
 * optional status item, a Colours button that opens the theme picker, who is signed in and Sign out) and the page.
 *
 * @param app  where this page is ("Control room"), shown as a breadcrumb after the mark
 * @param up   the page this one sits under ("Control room" for a patient's file), a link in the breadcrumb before it
 * @param wide   use a wider column (the control room)
 * @param narrow use a phone-width column (the crew and patient screens)
 * @param dock   section shortcuts for a laptop's dock (design board D2); the colours and Sign out stay in the header
 */
export function AppShell({ app, up, headerEnd, wide, narrow, dock, children }: {
  app?: string; up?: { to: string; label: string }; headerEnd?: ReactNode; wide?: boolean; narrow?: boolean
  dock?: DockItem[]; children: ReactNode
}) {
  const navigate = useNavigate()
  const session = currentSession()
  const signOut = () => {
    clearSession()
    navigate('/login', { replace: true })
  }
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
          <button type="button" className={styles.colours} popoverTarget="theme-menu" aria-label="Colours" title="Colours">
            <Palette size={16} aria-hidden="true" />
          </button>
          <div id="theme-menu" popover="auto" className={styles.themeMenu}>
            <ThemePicker />
          </div>
          {session && (
            <>
              <span className={styles.who}>{ROLE_NAME[session.role]}</span>
              <button type="button" className={styles.signOut} onClick={signOut}>
                <LogOut size={14} aria-hidden="true" />
                Sign out
              </button>
            </>
          )}
        </div>
      </header>
      <main className={`${styles.main} ${wide ? styles.wide : ''} ${narrow ? styles.narrowMain : ''} ${dock ? styles.docked : ''}`}>{children}</main>
      {dock && <Dock label="Sections" items={dock} />}
    </div>
  )
}
