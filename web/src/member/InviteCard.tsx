import { useState } from 'react'
import { accept, decline, type Invite, type Sharing } from '../api/people'
import { initials } from './initials'
import member from './member.module.css'
import { ShareChips } from './ShareChips'
import css from './people.module.css'

/**
 * Someone wants to add you (design board PeopleInvite): choose what they may see of you (location on, the rest off),
 * then Accept or Decline. {@code onDone} runs after either, so the list can refresh.
 */
export function InviteCard({ invite, onDone, onAccepted }: {
  invite: Invite; onDone: () => void; onAccepted?: () => void
}) {
  const [back, setBack] = useState<Sharing>({ location: true, record: false, insurance: false })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const first = invite.fromName.split(' ')[0]

  const answer = async (yes: boolean) => {
    setBusy(true)
    setProblem(null)
    try {
      await (yes ? accept(invite.id, back) : decline(invite.id))
      if (yes) onAccepted?.()
      onDone()
    } catch {
      setProblem("That didn't go through. Try again.")
      setBusy(false)
    }
  }

  return (
    <section className={css.card} aria-label={`Invite from ${invite.fromName}`}>
      <div className={css.cardHead}>
        <span className={member.avatar} aria-hidden="true">{initials(invite.fromName)}</span>
        <span className={css.who}><b>Invite from {invite.fromName}</b></span>
      </div>
      <p className={css.body}>You will both see each other's vitals and calls for help.</p>
      <ShareChips title={`What else ${first} can see of you`} value={back} onChange={setBack} />
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <button type="button" className={css.primary} disabled={busy} onClick={() => void answer(true)}>Accept</button>
      <button type="button" className={css.secondary} disabled={busy} onClick={() => void answer(false)}>Decline</button>
    </section>
  )
}
