import { ChevronLeft, Phone } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { helpOrNone } from '../api/me'
import { person } from '../api/people'
import { usePolling } from '../api/usePolling'
import { ChatPanel } from '../components/ChatPanel'
import { Emergency108 } from './Emergency108'
import { changedWords, whoIsComing } from './coming'
import css from './help.module.css'

const SHORT: Record<string, string> = {
  AMBULANCE_ALS: 'ambulance', AMBULANCE_BLS: 'ambulance', NURSE: 'nurse', DOCTOR: 'doctor', COURIER: 'help',
}

/**
 * The case chat on a member's phone, full screen like Help is coming. At /patient/:id/help/chat it is your own call
 * for help; at /patient/:id/people/:personId/chat it is the call of someone in My people. The header says who is in
 * it and how far away help is, with a button to call the driver.
 */
export function ChatPage() {
  const { patientId = '', personId } = useParams()
  const id = encodeURIComponent(patientId)
  const back = personId ? `/patient/${id}/people/${encodeURIComponent(personId)}` : `/patient/${id}/help`
  const { data, loading } = usePolling(`chat|${personId ?? patientId}`,
    async () => {
      if (!personId) return { help: await helpOrNone(patientId), name: null }
      const p = await person(personId)
      return { help: p.help, name: p.name.split(' ')[0] }
    }, 5_000)
  const help = data?.help

  if (!help) {
    return (
      <div className={css.chatPage}>
        <Emergency108 />
        <p className={css.chatNone}>
          {loading ? 'Loading' : 'No call for help is open, so there is no chat.'} <Link to={back}>Back</Link>
        </p>
      </div>
    )
  }
  const nurse = help.unitType === 'NURSE' || help.unitType === 'DOCTOR'
  const coming = whoIsComing(help)
  const word = coming.unitType ? SHORT[coming.unitType] : null
  const away = changedWords(help) ?? (coming.etaMinutes != null && word
    ? `${word[0].toUpperCase()}${word.slice(1)} ${coming.etaMinutes} min away` : 'Crew, your people and the control room')
  return (
    <div className={css.chatPage}>
      <Emergency108 />
      <ChatPanel key={help.caseId} caseId={help.caseId} as={personId ? 'CIRCLE' : 'PATIENT'} note={!personId && nurse && (
        <p className={css.chatNote}>A message does not send an ambulance. If it gets worse, call 108.</p>
      )} header={
        <header className={css.chatHead}>
          <Link viewTransition to={back} aria-label="Back" className={css.chatBack}>
            <ChevronLeft size={20} aria-hidden="true" />
          </Link>
          <div>
            <h1>{personId ? `${data?.name}'s help team` : 'Your help team'}</h1>
            <span>{away}</span>
          </div>
          {coming.connectLine && (
            <a className={css.chatCall} href={`tel:${coming.connectLine}`}
               aria-label={`Call ${coming.driverName ?? 'the driver'}, the driver`}>
              <Phone size={20} aria-hidden="true" />Call {coming.driverName ?? 'the driver'}
            </a>
          )}
        </header>
      } />
    </div>
  )
}
