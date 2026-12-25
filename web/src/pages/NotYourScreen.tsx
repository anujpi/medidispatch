import { Link, useNavigate } from 'react-router'
import { clearSession, homeFor, ROLE_NAME, type Session } from '../api/auth'
import { WrongWayDoodle } from '../components/WrongWayDoodle'
import { Bindu } from '../components/bindu/Bindu'
import css from './notYours.module.css'

/**
 * Shown when a signed-in person opens a screen that belongs to someone else (a hospital on the control room, a crew
 * on another unit). Layout from 21st.dev's "Access Denied Error Page" (picture, heading, plain words, a main and a
 * second button) with the gently moving picture of its "Not Found Page", drawn in our doodle style. The way out is
 * one tap: their own screen, or signing in as someone else.
 */
export function NotYourScreen({ session }: { session: Session }) {
  const navigate = useNavigate()
  const switchUser = () => {
    clearSession()
    navigate('/login', { replace: true })
  }
  return (
    <main className={css.page}>
      <div className={css.card}>
        <WrongWayDoodle />
        <h1>This screen isn't yours</h1>
        <p>
          You're signed in as {ROLE_NAME[session.role].toLowerCase()}, and this page belongs to someone else.
          Your own screen is one tap away.
        </p>
        <div className={css.actions}>
          <Link to={homeFor(session)} className="btn-primary">Go to my screen</Link>
          <button type="button" className="btn-secondary" onClick={switchUser}>Sign in as someone else</button>
          <Bindu pose="idle" size={40} place="sign-in" urgent />
        </div>
      </div>
    </main>
  )
}
