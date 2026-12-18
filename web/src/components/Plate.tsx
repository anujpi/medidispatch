import styles from './Plate.module.css'

/** "als-3" becomes "ALS-3": a unit id as it is painted on the plate. */
function plateText(id: string): string {
  return id.toUpperCase()
}

/**
 * An Indian number plate: white, double edge, a small blue IND strip on the left. Every unit id is shown as one.
 * Barlow Condensed, no tabular figures (plates are not columns). Sits inline in text and tables.
 *
 * @param id the unit id ("als-3"); shown in capitals
 * @param size sm, md (default) or lg
 * @param label optional aria-label, for example "Unit ALS-3"
 */
export function Plate({ id, size = 'md', label }: { id: string; size?: 'sm' | 'md' | 'lg'; label?: string }) {
  return (
    <span className={`${styles.plate} ${styles[size]}`} role={label ? 'img' : undefined} aria-label={label}>
      <i aria-hidden="true">IND</i>
      <b>{plateText(id)}</b>
    </span>
  )
}
