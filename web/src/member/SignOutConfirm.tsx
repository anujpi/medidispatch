import { useNavigate } from 'react-router'
import { clearSession } from '../api/auth'
import { Bindu } from '../components/bindu/Bindu'
import { Modal } from './Modal'
import './profile.css'

/** "Sign out?" over the whole screen: signing out takes the help button away, so it is never one tap. */
export function SignOutConfirm({ onStay }: { onStay: () => void }) {
  const navigate = useNavigate()
  return (
    <Modal label="Sign out?" className="signout" onClose={onStay}>
      <div className="signout-words">
        <Bindu pose="nooo" size={96} className="signout-bindu" />
        <h2>Sign out?</h2>
        <p>You will not be able to hold for help until you sign in again.</p>
      </div>
      <div className="signout-buttons">
        <button type="button" className="signout-stay" autoFocus onClick={onStay}>Stay signed in</button>
        <button type="button" className="signout-go" onClick={() => {
          clearSession()
          navigate('/login', { replace: true, viewTransition: true })
        }}>Sign out</button>
      </div>
    </Modal>
  )
}
