import { CircleAlert } from 'lucide-react'
import { Link } from 'react-router'
import type { ApiError } from '../api/client'
import styles from './components.module.css'

/**
 * An API failure in words. "Can't reach MediDispatch" (the service is down, or the network is) is a different
 * problem from "not found" (a wrong id), and whoever looks at the screen should know which. A 403 shows the
 * service's own words for why ("This patient isn't coming to ..."), or plain ones when it gave none.
 *
 * @param notFound what to say for a 404, for example 'No hospital with the id "blr-h-x"'
 * @param home on a member screen, their Home: a 404 then reads in plain words with a way back, not about ids
 */
export function ErrorPanel({ error, notFound, home }: { error: ApiError; notFound?: string; home?: string }) {
  let title: string
  let detail: string
  if (error.unreachable) {
    title = "Can't reach MediDispatch"
    detail = 'Trying again by itself. Check your connection.'
  } else if (error.status === 403) {
    title = 'This is closed to you'
    // the service's reason when it gave one; Spring's bare "Access Denied" says nothing
    detail = /^(access denied|forbidden)?\.?$/i.test(error.message.trim())
      ? "Your sign-in can't open this page. Sign in with the account it belongs to." : error.message
  } else if (error.status === 404 && home) {
    title = "We couldn't find this"
    detail = 'It may have been removed, or the link is old.'
  } else if (error.status === 404) {
    title = notFound ?? 'Not found'
    detail = 'Check the id in the address.'
  } else {
    title = "That didn't work"
    detail = error.message
  }
  return (
    <div className={styles.error} role="alert">
      <CircleAlert size={18} className={styles.errorIcon} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{detail}</p>
        {home && error.status === 404 && <Link to={home} className={styles.errorHome}>Go to Home</Link>}
      </div>
    </div>
  )
}
