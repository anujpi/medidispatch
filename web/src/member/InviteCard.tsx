import { useState } from 'react'
import { accept, decline, type Invite, type Sharing } from '../api/people'
import { initials } from './initials'
import member from './member.module.css'
import { ShareChips } from './ShareChips'
import css from './people.module.css'

/**
 * Someone wants to add you (design board 8b): Accept first asks what they may see of you (location on, the rest
 * off), then connects you; Not now declines. {@code onDone} runs after either, so the list can refresh.
 */
export function InviteCard({ invite, onDone }: { invite: Invite; onDone: () => void }) {
  const [answering, setAnswering] = useState(false)
  const [back, setBack] = useState<Sharing>({ location: true, record: false, insurance: false })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const first = invite.fromName.split(' ')[0]

  const answer = async (yes: boolean) => {
    setBusy(true)
    setProblem(null)
    try {
      await (yes ? accept(invite.id, back) : decline(invite.id))
      onDone()
    } catch {
      setProblem("That didn't go through. Try again.")
      setBusy(false)
    }
  }

  return (
    <section className={css.invite} aria-label={`Invite from ${invite.fromName}`}>
      <div className={css.inviteHead}>
        <span className={member.avatar} aria-hidden="true">{initials(invite.fromName)}</span>
        <span className={css.who}>
          <b>{invite.fromName} wants to add you</b>
          <span>You'll see each other's vitals and calls for help</span>
        </span>
      </div>
      {answering && <ShareChips title={`What ${first} can see of you`} value={back} onChange={setBack} />}
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <div className={css.twoButtons}>
        <button type="button" className={css.yes} disabled={busy}
                onClick={() => (answering ? void answer(true) : setAnswering(true))}>
          {answering ? 'Accept' : 'Accept…'}
        </button>
        <button type="button" className={css.keep} disabled={busy} onClick={() => void answer(false)}>Not now</button>
      </div>
    </section>
  )
}
