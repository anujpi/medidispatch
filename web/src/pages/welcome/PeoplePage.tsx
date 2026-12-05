import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { PhoneCall, Users } from 'lucide-react'
import { ApiError } from '../../api/client'
import { currentSession, homeFor } from '../../api/auth'
import { setEmergencyContact } from '../../api/me'
import { Steps } from './Steps'
import css from './welcome.module.css'

/**
 * Sign-up step 3 (design screen 5): the emergency contact, called the moment help is asked for. Inviting family
 * and friends comes with My people (A2).
 */
export function PeoplePage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const session = currentSession()
  const home = session ? homeFor(session) : '/'
  const ready = name.trim() !== '' && phone.replace(/\D/g, '').length >= 10

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    setBusy(true)
    setProblem(null)
    try {
      await setEmergencyContact(name.trim(), phone)
      navigate(home, { replace: true, viewTransition: true })
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 400
        ? 'Check the name and the number, then try again.'
        : "The contact wasn't saved. Try again.")
      setBusy(false)
    }
  }

  return (
    <main className={css.page}>
      <Steps at={3} />
      <div className={css.head}>
        <h1>Your people</h1>
        <p>When you ask for help, we call your emergency contact straight away.</p>
      </div>
      <form className={css.form} onSubmit={save} noValidate>
        <section className={css.card} aria-labelledby="contact-title">
          <div className={css.cardTop}>
            <span className={css.cardIcon}><PhoneCall size={20} aria-hidden="true" /></span>
            <h2 id="contact-title">Emergency contact</h2>
          </div>
          <div className={css.field}>
            <label htmlFor="contact-name">Name</label>
            <input id="contact-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className={css.field}>
            <label htmlFor="contact-phone">Phone</label>
            <input id="contact-phone" type="tel" inputMode="tel" placeholder="+91 98450 22222" value={phone}
                   onChange={(e) => setPhone(e.target.value)} />
          </div>
        </section>
        <p className={css.soon}><Users size={18} aria-hidden="true" /> Inviting family and friends to see each other comes next.</p>
        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        <button type="submit" className={css.primary} disabled={!ready || busy}>{busy ? 'Saving' : 'Finish'}</button>
        <button type="button" className={css.link} onClick={() => navigate(home, { replace: true, viewTransition: true })}>Skip for now</button>
      </form>
    </main>
  )
}
