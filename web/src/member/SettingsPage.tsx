import { ChevronRight, LogOut } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { getJson } from '../api/client'
import { clearSession } from '../api/auth'
import type { PatientInfo } from '../api/types'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { ThemePicker } from '../components/ThemePicker'
import { initials } from './initials'
import { MemberShell } from './MemberShell'
import css from './member.module.css'

/**
 * Settings (design screen 10): who you are, your band, your emergency contact, the colour theme and Sign out.
 * Changing the band or the contact reuses the sign-up steps.
 */
export function SettingsPage() {
  const { patientId = '' } = useParams()
  const navigate = useNavigate()
  const { data: me, error } = usePolling(patientId,
    () => getJson<PatientInfo>(`/api/patients/${encodeURIComponent(patientId)}`), 60_000)

  const signOut = () => {
    clearSession()
    navigate('/login', { replace: true, viewTransition: true })
  }

  return (
    <MemberShell patientId={patientId}>
      <h1 className={css.title}>Settings</h1>
      {error && <ErrorPanel error={error} home={`/patient/${encodeURIComponent(patientId)}`} />}
      <div className={css.card}>
        <div className={css.me}>
          <span className={css.avatar} aria-hidden="true">{initials(me?.name ?? null)}</span>
          <span className={css.meText}>
            <b>{me?.name ?? 'You'}</b>
            {me?.age != null && <span>{me.age} years</span>}
          </span>
        </div>
      </div>
      <section className={css.group} aria-labelledby="s-health">
        <h2 id="s-health">Health</h2>
        <Link viewTransition to="/welcome/band" className={css.row}>Band <span>Change <ChevronRight size={16} aria-hidden="true" /></span></Link>
      </section>
      <section className={css.group} aria-labelledby="s-people">
        <h2 id="s-people">People and safety</h2>
        <Link viewTransition to="/welcome/people" className={css.row}>
          Emergency contact
          <span>{me?.emergencyContact?.name ?? 'Add one'} <ChevronRight size={16} aria-hidden="true" /></span>
        </Link>
      </section>
      <section className={css.group} aria-labelledby="s-app">
        <h2 id="s-app">App</h2>
        <div className={css.row}>Colours <ThemePicker /></div>
        <button type="button" className={`${css.row} ${css.danger}`} onClick={signOut}>
          <span className={css.inline}><LogOut size={16} aria-hidden="true" /> Sign out</span>
        </button>
      </section>
    </MemberShell>
  )
}
