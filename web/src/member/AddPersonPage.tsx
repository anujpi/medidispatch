import { useState, type FormEvent } from 'react'
import { ChevronLeft, Phone } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { invite, invites, type Sharing } from '../api/people'
import { usePolling } from '../api/usePolling'
import { Bindu } from '../components/bindu/Bindu'
import { InviteCard } from './InviteCard'
import { ShareChips } from './ShareChips'
import { useBinduState } from './useBinduState'
import css from './people.module.css'

const START: Sharing = { location: true, record: false, insurance: false }

/**
 * Invite someone (design boards InviteForm and InviteSent): their phone number and what they can see of you
 * (location on, the rest off). The invite waits for them, even before they have an account. No text message is sent
 * yet, so the next view tells you to let them know. Invites waiting for you show above, to accept or decline.
 */
// ponytail: no SMS invite (real SMS is deferred) and no name for the person: the service takes a number only.
export function AddPersonPage() {
  const { patientId = '' } = useParams()
  const back = `/patient/${encodeURIComponent(patientId)}/people`
  const noHelp = useBinduState(patientId)
  const [phone, setPhone] = useState('')
  const [sharing, setSharingState] = useState<Sharing>(START)
  const [sent, setSent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const { data: waiting } = usePolling(`${patientId}:${refresh}`, invites, 30_000)

  const digits = phone.replace(/\D/g, '').slice(-10)
  const send = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    try {
      await invite(digits, sharing)
      setSent(digits)
    } catch (err) {
      setProblem(err instanceof ApiError && (err.status === 400 || err.status === 409)
        ? err.message : "That didn't go through. Try again.")
    }
    setBusy(false)
  }

  if (sent) {
    return (
      <main className={css.page}>
        <div className={css.empty} role="status">
          {noHelp === 'go' && <Bindu pose="party" size={112} place="people" />}
          <h1>Tell them to open the app with +91 {sent.replace(/(\d{5})(\d{5})/, '$1 $2')}</h1>
          <p>We don't send texts yet, so they won't know unless you tell them. The invite waits for 14 days.</p>
        </div>
        <a className={css.primary} href={`tel:+91${sent}`}><Phone size={18} aria-hidden="true" />Call them</a>
        <Link viewTransition className={css.secondary} to={back}>Done</Link>
        <button type="button" className={css.remove}
                onClick={() => { setSent(null); setPhone(''); setSharingState(START) }}>Invite another</button>
      </main>
    )
  }

  return (
    <main className={css.page}>
      <div className={css.top}>
        <Link viewTransition to={back} className={css.back} aria-label="Back to my people"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <h1 className={css.title}>Invite someone</h1>
      </div>

      {(waiting?.received ?? []).map((i) => <InviteCard key={i.id} invite={i} onDone={() => setRefresh(refresh + 1)} />)}

      <form className={css.form} onSubmit={(e) => void send(e)}>
        <div className={css.field}>
          <label htmlFor="their-phone">Their phone number</label>
          <div className={css.phone}>
            <span>+91</span>
            <input id="their-phone" type="tel" inputMode="tel" autoComplete="off" placeholder="98450 12345" value={phone}
                   onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>
        <ShareChips locked title="What they can see of you" value={sharing} onChange={setSharingState} />
        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        <button type="submit" className={css.primary} disabled={busy || digits.length !== 10}>
          {busy ? 'Inviting' : 'Invite'}
        </button>
      </form>
    </main>
  )
}
