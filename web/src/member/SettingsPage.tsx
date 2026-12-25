import { useEffect, useState } from 'react'
import { ChevronRight, FileText, Moon, Phone, Watch } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { getJson } from '../api/client'
import type { PersonRecord } from '../api/people'
import type { PatientInfo } from '../api/types'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { InstallRow } from '../pwa/InstallRow'
import { SignInSettings } from '../components/SignInSettings'
import { AppearancePicker } from '../components/AppearancePicker'
import { Bindu } from '../components/bindu/Bindu'
import { AliveBindu } from './AliveBindu'
import { BinduSpot } from './BinduSpot'
import spot from './binduSpot.module.css'
import { initials } from './initials'
import { MemberShell } from './MemberShell'
import { useBinduState } from './useBinduState'
import { SignOutConfirm } from './SignOutConfirm'
import shell from './member.module.css'
import css from './settings.module.css'

/**
 * Settings (board Settings): who you are, your band, your emergency contact, light or dark, and Sign out.
 * Changing the band or the contact reuses the sign-up screens, which come back here.
 */
export function SettingsPage() {
  const { patientId = '' } = useParams()
  const [leaving, setLeaving] = useState(false)
  const bindu = useBinduState(patientId)
  // Bindu on the Sign out button: crying while you are on it, cheering for a moment if you stay
  const [on, setOn] = useState<'no' | 'yay' | null>(null)
  useEffect(() => {
    if (on !== 'yay') return
    const timer = window.setTimeout(() => setOn(null), 2000)
    return () => window.clearTimeout(timer)
  }, [on])
  const notIt = () => setOn((o) => (o === 'no' ? null : o))
  const { data: me, error } = usePolling(patientId,
    () => getJson<PatientInfo>(`/api/patients/${encodeURIComponent(patientId)}`), 60_000)
  // only for the blood group line; without it the line is left out
  const { data: record } = usePolling(`${patientId}:record`,
    () => getJson<PersonRecord>(`/api/patients/${encodeURIComponent(patientId)}/record`), 60_000)

  return (
    <MemberShell patientId={patientId} bindu={bindu}>
      <div className={shell.top}>
        <h1 className={shell.title}>Settings</h1>
        {bindu === 'go' && <BinduSpot tab={3} className={on ? spot.away : ''}><AliveBindu rest="wrench" label="Play with Bindu" place="settings" /></BinduSpot>}
      </div>
      {error && <ErrorPanel error={error} home={`/patient/${encodeURIComponent(patientId)}`} />}
      <div className={css.me}>
        <span className={css.avatar} aria-hidden="true">{initials(me?.name ?? null)}</span>
        <div>
          <b>{me?.name ?? 'You'}</b>
          {me?.age != null && <span>{me.age} years</span>}
          {record?.bloodGroup && <span>Blood group {record.bloodGroup}</span>}
        </div>
        {/* reading the health details */}
        {bindu === 'go' && record && <Bindu pose="glasses" size={56} className={spot.reads} place="settings" />}
      </div>
      <nav className={css.list} aria-label="Health record, band and contact">
        <Link viewTransition to={`/patient/${encodeURIComponent(patientId)}/record`} className={css.row}>
          <FileText size={22} aria-hidden="true" />
          <span><b>What the crew sees</b><small>Your health record</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link viewTransition to="/welcome/band" state={{ back: `/patient/${encodeURIComponent(patientId)}/settings` }} className={css.row}>
          <Watch size={22} aria-hidden="true" />
          <span><b>Band</b><small>Pair or change your band</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link viewTransition to="/welcome/people" className={css.row}>
          <Phone size={22} aria-hidden="true" />
          <span><b>Emergency contact</b><small>{me?.emergencyContact?.name ?? 'Add one'}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </nav>
      <div className={`${css.list} ${css.look}`}>
        <b><Moon size={22} aria-hidden="true" />Appearance</b>
        <AppearancePicker />
      </div>
      <SignInSettings className={css.list} />
      <InstallRow />
      <div className={css.leave}>
        {on && (
          <span className={spot.perch} aria-hidden="true">
            {on === 'no' && <span className={spot.says}>Nooo!</span>}
            <Bindu passive pose={on === 'no' ? 'nooo' : 'love'} size={56} className={on === 'no' ? spot.cry : ''} />
          </span>
        )}
        <button type="button" className={css.signout} onClick={() => setLeaving(true)} onPointerEnter={() => setOn('no')}
                onPointerDown={() => setOn('no')} onPointerLeave={notIt} onFocus={() => setOn('no')} onBlur={notIt}>
          Sign out
        </button>
        <small>It asks first.</small>
      </div>
      {leaving && <SignOutConfirm onStay={() => { setLeaving(false); setOn('yay') }} />}
    </MemberShell>
  )
}
