import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Ambulance, ChevronLeft } from 'lucide-react'
import { Bindu } from '../../components/bindu/Bindu'
import { ApiError, getJson } from '../../api/client'
import type { PatientInfo } from '../../api/types'
import { usePolling } from '../../api/usePolling'
import { currentSession, homeFor } from '../../api/auth'
import { setEmergencyContact } from '../../api/me'
import { Steps } from './Steps'
import { SignInSettings } from '../../components/SignInSettings'
import css from './welcome.module.css'

/**
 * The emergency contact. As sign-up step 4 it also says what happens when readings turn dangerous, and ends on Home;
 * opened from Settings it starts with the contact on record and goes back there.
 */
export function PeoplePage() {
  const navigate = useNavigate()
  const signingUp = useLocation().state?.signingUp === true
  // null until typed: an edit starts from the contact on record
  const [typedName, setName] = useState<string | null>(null)
  const [typedPhone, setPhone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const session = currentSession()
  const home = session ? homeFor(session) : '/'
  const id = session?.patientId ?? ''
  const { data: me } = usePolling(`${id}:contact:${signingUp}`,
    async () => (signingUp ? null : getJson<PatientInfo>(`/api/patients/${encodeURIComponent(id)}`)), 600_000)
  const name = typedName ?? me?.emergencyContact?.name ?? ''
  const phone = typedPhone ?? me?.emergencyContact?.phone ?? ''
  const after = signingUp ? home : `${home}/settings`
  const done = () => navigate(after, { replace: true, viewTransition: true, state: { welcome: signingUp } })
  const ready = name.trim() !== '' && phone.replace(/\D/g, '').length >= 10

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    setBusy(true)
    setProblem(null)
    try {
      await setEmergencyContact(name.trim(), phone)
      done()
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 400
        ? 'Check the name and the number, then try again.'
        : "The contact wasn't saved. Try again.")
      setBusy(false)
    }
  }

  return (
    <main className={css.page}>
      {signingUp ? <Steps at={4} /> : (
        <div className={css.bar}>
          <button type="button" className={css.back} onClick={done} aria-label="Back"><ChevronLeft size={20} aria-hidden="true" /></button>
        </div>
      )}
      <div className={css.head}>
        <h1>Your emergency contact</h1>
        <p>Someone to call if you need help. The crew and the hospital see this.</p>
        <Bindu pose="hug" size={72} className={css.headBindu} place="settings" label="Play with Bindu" />
      </div>
      {signingUp && <SignInSettings label="Set a password (optional)" />}
      <form className={css.form} onSubmit={save} noValidate>
        <div className={css.field}>
          <label htmlFor="contact-name">Their name</label>
          <input id="contact-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={css.field}>
          <label htmlFor="contact-phone">Their phone number</label>
          <input id="contact-phone" type="tel" inputMode="tel" placeholder="+91 98450 22222" value={phone}
                 onChange={(e) => setPhone(e.target.value)} />
        </div>
        <p className={css.small}>We don't send them a message. Tell them yourself.</p>
        {signingUp && (
          <section className={css.card}>
            <span className={css.cardIcon}><Ambulance size={24} aria-hidden="true" /></span>
            <b>If your band's readings turn dangerous, help is sent without asking.</b>
            <span className={css.small}>You can cancel until the crew reaches you.</span>
          </section>
        )}
        <div className={css.footer}>
          {problem && <p role="alert" className={css.problem}>{problem}</p>}
          <button type="submit" className={`btn-primary ${css.full}`} disabled={!ready || busy}>{busy ? 'Saving' : signingUp ? 'Save and go to Home' : 'Save'}</button>
          {signingUp && <button type="button" className={css.link} onClick={done}>Skip the contact</button>}
        </div>
      </form>
    </main>
  )
}
