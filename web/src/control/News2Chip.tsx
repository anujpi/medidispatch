import { getJson } from '../api/client'
import type { News2Info } from '../api/types'
import { usePolling } from '../api/usePolling'
import { NEWS2_BANDS } from '../labels'
import styles from '../pages/pages.module.css'

/**
 * "NEWS2 9": the patient's early-warning score on their newest reading, next to the triage tag wherever a case is
 * shown, so the dispatcher sees the number the band came from without hovering. Nothing while it loads or when
 * there is no reading.
 */
// ponytail: one request per shown case every 15 s; put the score into CaseInfo in the live feed if cases grow
/** NEWS2 is an adult score; the service does not score a child, and no screen shows a number for one. */
export const NOT_FOR_CHILDREN = 'NEWS2 is not used under 16: it is an adult score.'

export function News2Chip({ patientId }: { patientId: string }) {
  const news2 = usePolling(`news2|${patientId}`,
    () => getJson<News2Info>(`/api/patients/${encodeURIComponent(patientId)}/news2`), 15_000)
  if (!news2.data) return null
  if (news2.data.scored === false) {
    return <span className={`${styles.chip} ${styles.news2}`} title={NOT_FOR_CHILDREN}>No NEWS2</span>
  }
  return (
    <span className={`${styles.chip} ${styles.news2}`} title={`NEWS2, the early warning score, on the newest reading: 0 to 20 from six vital signs. ${NEWS2_BANDS}`}>
      NEWS2 <b>{news2.data.score}</b>
    </span>
  )
}
