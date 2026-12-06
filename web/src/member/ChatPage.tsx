import { ChevronLeft, Phone } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { helpOrNone } from '../api/me'
import { person } from '../api/people'
import { usePolling } from '../api/usePolling'
import { ChatPanel } from '../components/ChatPanel'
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
  const { data: help, loading } = usePolling(`chat|${personId ?? patientId}`,
    () => (personId ? person(personId).then((p) => p.help) : helpOrNone(patientId)), 5_000)

  if (!help) {
    return (
      <div className={css.chatPage}>
        <p className={css.chatNone}>
          {loading ? 'Loading' : 'No call for help is open, so there is no chat.'} <Link to={back}>Back</Link>
        </p>
      </div>
    )
  }
  const eta = help.etaMinutes != null && help.unitType
    ? ` · ${SHORT[help.unitType]} ${help.etaMinutes} min away` : ''
  return (
    <div className={css.chatPage}>
      <ChatPanel key={help.caseId} caseId={help.caseId} as={personId ? 'CIRCLE' : 'PATIENT'} header={
        <header className={css.chatHead}>
          <Link viewTransition to={back} aria-label="Back" className={css.chatBack}>
            <ChevronLeft size={20} aria-hidden="true" />
          </Link>
          <div>
            <b>{personId ? 'Their help, together' : 'Your help, together'}</b>
            <span>Crew, your people and the control room{eta}</span>
          </div>
          {help.driverPhone && (
            <a className={css.chatCall} href={`tel:${help.driverPhone}`}
               aria-label={`Call ${help.driverName ?? 'the driver'}, the driver`}>
              <Phone size={20} aria-hidden="true" />
            </a>
          )}
        </header>
      } />
    </div>
  )
}
