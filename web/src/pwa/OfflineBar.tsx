import { useSyncExternalStore } from 'react'
import { Bindu } from '../components/bindu/Bindu'
import { EMERGENCY_NUMBER } from '../member/emergency'
import css from './offline.module.css'

function subscribe(changed: () => void) {
  window.addEventListener('online', changed)
  window.addEventListener('offline', changed)
  return () => {
    window.removeEventListener('online', changed)
    window.removeEventListener('offline', changed)
  }
}

/** On every screen while the device has no network: nothing can be sent, so say who to ring. */
export function OfflineBar() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine)
  if (online) return null
  return (
    <div role="alert" className={css.bar}>
      <Bindu pose="idle" size={40} place="offline" className={`bindu-below ${css.bindu}`} />
      No connection. In an emergency <a href={`tel:${EMERGENCY_NUMBER}`}>call {EMERGENCY_NUMBER}</a>
    </div>
  )
}
