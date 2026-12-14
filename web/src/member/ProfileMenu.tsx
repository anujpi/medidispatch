import { useState } from 'react'
import { ChevronRight, Moon, Settings, X } from 'lucide-react'
import { Link } from 'react-router'
import { getJson } from '../api/client'
import type { PersonRecord } from '../api/people'
import type { PatientInfo } from '../api/types'
import { usePolling } from '../api/usePolling'
import { AppearancePicker } from '../components/AppearancePicker'
import love from '../components/bindu/bindu-bp-love.svg?raw'
import idle from '../components/bindu/bindu-idle.svg?raw'
import '../components/bindu/bindu.css'
import { initials } from './initials'
import { Modal } from './Modal'
import hands from './pm-hands.html?raw'
import poses from './pm-poses.html?raw'
import { SignOutConfirm } from './SignOutConfirm'
import './pm.css'
import './profile.css'

/**
 * The member's avatar and the menu it opens (design boards ProfileMenu and LaptopMenu): who you are, appearance,
 * Settings and Sign out. A bottom sheet on a phone, with Bindu perched on it (lower the sheet and she falls, raise it
 * and she climbs back); a panel under the header on a laptop.
 */
export function ProfileMenu({ patientId, name }: { patientId: string; name: string | null }) {
  const [view, setView] = useState<'closed' | 'menu' | 'confirm'>('closed')
  // she shows hearts when you chose to stay
  const [stayed, setStayed] = useState(false)
  return (
    <>
      <button type="button" className="pm-avatar" aria-label="Your profile menu" aria-haspopup="dialog"
              onClick={() => { setStayed(false); setView('menu') }}>
        {initials(name)}
      </button>
      {view === 'menu' && (
        <Sheet patientId={patientId} name={name} stayed={stayed} onClose={() => setView('closed')} onSignOut={() => setView('confirm')} />
      )}
      {view === 'confirm' && <SignOutConfirm onStay={() => { setStayed(true); setView('menu') }} />}
    </>
  )
}

function Sheet({ patientId, name, stayed, onClose, onSignOut }: {
  patientId: string; name: string | null; stayed: boolean; onClose: () => void; onSignOut: () => void
}) {
  const [lowered, setLowered] = useState(false)
  const id = encodeURIComponent(patientId)
  // only for the blood group line; without it the line is left out
  const { data: record } = usePolling(`${patientId}:menu`, () => getJson<PersonRecord>(`/api/patients/${id}/record`), 60_000)
  const { data: me } = usePolling(`${patientId}:me`, () => getJson<PatientInfo>(`/api/patients/${id}`), 60_000)
  const who = name ?? me?.name ?? 'You'

  return (
    <Modal label="Your profile menu" className="pm-dialog" onClose={onClose}>
      <div className={lowered ? 'pm-wrap pm-lowered' : 'pm-wrap'}>
        <div className="pm-bindu" aria-hidden="true">
          <div className="pm-spin">
            <div className="pm-sit" dangerouslySetInnerHTML={{ __html: stayed ? love : idle }} />
            <div className="pm-poses" dangerouslySetInnerHTML={{ __html: poses }} />
          </div>
        </div>
        <div className="pm-hold" aria-hidden="true" dangerouslySetInnerHTML={{ __html: hands }} />
        <section className="pm-sheet">
          <button type="button" className="pm-grab" aria-expanded={!lowered}
                  aria-label={lowered ? 'Raise the menu' : 'Lower the menu'} onClick={() => setLowered(!lowered)}>
            <span aria-hidden="true" />
          </button>
          <div className="pm-content" inert={lowered}>
            <div className="pm-head">
              <span className="pm-avatar pm-avatar-big" aria-hidden="true">{initials(who)}</span>
              <div>
                <h2>{who}</h2>
                {record?.bloodGroup && <p>Blood group {record.bloodGroup}</p>}
              </div>
              <button type="button" className="pm-close" aria-label="Close menu" onClick={onClose}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="pm-list pm-look">
              <b><Moon size={22} aria-hidden="true" /> Appearance</b>
              <AppearancePicker name="menu-appearance" />
            </div>
            <nav className="pm-list" aria-label="Help and settings">
              <Link viewTransition to={`/patient/${id}/settings`} onClick={onClose}>
                <Settings size={22} aria-hidden="true" /><b>Settings</b><ChevronRight size={18} aria-hidden="true" />
              </Link>
            </nav>
            <button type="button" className="pm-signout" onClick={onSignOut}>Sign out</button>
          </div>
        </section>
      </div>
    </Modal>
  )
}
