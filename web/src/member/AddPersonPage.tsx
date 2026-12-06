import { useState, type FormEvent } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { invite, invites, type Sharing } from '../api/people'
import { usePolling } from '../api/usePolling'
import { InviteCard } from './InviteCard'
import { ShareChips } from './ShareChips'
import css from './people.module.css'

const START: Sharing = { location: true, record: false, insurance: false }

/**
 * Add a person (design board 8b): their phone number and what they can see of you (location on, the rest off).
 * The invite waits for them, even before they have an account. No text message is sent yet, so the page tells you
 * to let them know. Invites waiting for you show above, to accept or decline.
 */
// ponytail: no SMS invite (real SMS is deferred); the member tells the person themselves.
export function AddPersonPage() {
  const { patientId = '' } = useParams()
  const back = `/patient/${encodeURIComponent(patientId)}/people`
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
    if (sent) {
      setSent(null)
      setPhone('')
      setSharingState(START)
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      await invite(digits, sharing)
      setSent(digits.replace(/(\d{5})(\d{5})/, '$1 $2'))
    } catch (err) {
      setProblem(err instanceof ApiError && (err.status === 400 || err.status === 409)
        ? err.message : "That didn't go through. Try again.")
    }
    setBusy(false)
  }

  return (
    <main className={css.page}>
      <div className={css.top}>
        <Link viewTransition to={back} className={css.back} aria-label="Back to my people"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <h1 className={css.title}>Add a person</h1>
      </div>

      {(waiting?.received ?? []).map((i) => <InviteCard key={i.id} invite={i} onDone={() => setRefresh(refresh + 1)} />)}

      <form className={css.form} onSubmit={(e) => void send(e)}>
        <section className={css.card} aria-labelledby="new">
          <h2 id="new">Invite someone</h2>
          <label htmlFor="their-phone" className={css.label}>Their phone number</label>
          <div className={css.phone}>
            <span>+91</span>
            <input id="their-phone" inputMode="tel" autoComplete="off" value={phone} disabled={sent != null}
                   onChange={(e) => setPhone(e.target.value)} />
          </div>
          <ShareChips title="What they can see of you" value={sharing} onChange={setSharingState} />
          <p className={css.note}>Your vitals, your phone number and any call for help are always shared. You can change the rest any time.</p>
        </section>

        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        {sent && (
          <p role="status" className={css.sent}>
            <b>Invite saved.</b> We don't send texts yet, so tell them to get MediDispatch and sign in with {sent}. They'll see your invite there.
          </p>
        )}
        <button type="submit" className={css.yesBig} disabled={busy || (!sent && digits.length !== 10)}>
          {sent ? 'Invite another' : busy ? 'Inviting' : 'Invite'}
        </button>
      </form>
    </main>
  )
}
