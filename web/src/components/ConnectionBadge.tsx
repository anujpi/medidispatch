import styles from './components.module.css'

/** "Live" while the live feed streams; "Not live" while it does not (or the data is old). */
export function ConnectionBadge({ connected }: { connected: boolean }) {
  return (
    <span className={`${styles.connection} ${connected ? styles.live : ''}`} role="status">
      {connected ? 'Live' : 'Not live'}
    </span>
  )
}
