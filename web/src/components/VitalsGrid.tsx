import { getJson } from '../api/client'
import type { News2Info, VitalsReading } from '../api/types'
import { NOT_FOR_CHILDREN } from '../control/News2Chip'
import { usePolling } from '../api/usePolling'
import { CONSCIOUSNESS, VITAL_SIGNS, alertnessAbnormal, signPoints, trend } from '../vitals'
import css from './vitals.module.css'

/**
 * A patient's vital signs as large numbers, one cell each: heart rate, breathing, SpO2, blood pressure, temperature
 * and alertness. A value outside its normal range is coloured by the NEWS2 points it scores (1 amber, 2 orange,
 * 3 red) and says so in words too, so colour is never the only sign. With `history`, each
 * cell also draws the trend over that history, with the 0-point band shaded behind it and the lowest and highest
 * values in words.
 *
 * @param latest  the newest reading (null: nothing measured yet)
 * @param history readings oldest first, for the trend lines
 * @param size    "large" for the patient file, "small" for cards and phones
 * @param flags   say High, Low or Normal in words under each number (never for a child)
 * @param patientId whose readings these are: their NEWS2 SpO2 scale is looked up, so a COPD patient's 90% is not
 *                  marked as danger (without it, or if the lookup fails, scale 1)
 */
export function VitalsGrid({ latest, history, size = 'large', flags, patientId }: {
  latest: VitalsReading | null
  history?: VitalsReading[]
  size?: 'large' | 'small'
  /** on small cells, say High, Low or Normal under each number */
  flags?: boolean
  patientId?: string
}) {
  const news2 = usePolling(`news2|${patientId ?? ''}`, () => (patientId
    ? getJson<News2Info>(`/api/patients/${encodeURIComponent(patientId)}/news2`)
    : Promise.resolve(null)), 60_000)
  const scale = news2.data?.spo2Scale ?? 1
  // a child is not scored (NEWS2 is an adult score): no points, no warning colours from adult ranges
  const child = news2.data?.scored === false
  if (!latest) {
    return <p className={css.none}>No readings yet.</p>
  }
  return (
    <dl className={`${css.grid} ${size === 'small' ? css.small : ''}`}>
      {VITAL_SIGNS.map((sign) => {
        const points = child ? 0 : signPoints(sign, latest, scale)
        const off = points > 0
        const normalText = sign.key === 'spo2' && scale === 2 ? 'Their target 88–92 (lowered)' : sign.normalText
        const band: [number, number] = sign.key === 'spo2' && scale === 2 ? [88, 92] : [sign.low, sign.high]
        const line = history ? trend(history.map((r) => sign.number(r)), 160, 34, band) : null
        return (
          <div key={sign.key} className={css.cell}>
            <dt className={css.label}>{sign.label}</dt>
            <dd className={`${css.value} ${off ? css['p' + points] : ''}`}>
              {sign.text(latest)}<span className={css.unit}>{sign.unit}</span>
              {off && <span className={css.hidden}>, {points} NEWS2 {points === 1 ? 'point' : 'points'}</span>}
            </dd>
            {line && line.points && (
              <dd className={css.trend}>
                <svg viewBox="0 0 160 34" preserveAspectRatio="none" aria-hidden="true">
                  {line.band && <rect x="0" y={line.band[0]} width="160" height={line.band[1] - line.band[0]} className={css.band} />}
                  <path d={line.path} />
                </svg>
                <span className={css.trendScale}>Ranged {line.lowest} to {line.highest}</span>
              </dd>
            )}
            {/* a lowered target is always said, so "88, Normal" is never read against the usual 94 to 98 */}
            {flags && !child && sign.number(latest) !== null && (
              <dd className={`${css.note} ${off ? css['p' + points] : ''}`}>
                {!off ? 'Normal' : sign.number(latest)! > band[1] ? 'High' : 'Low'}
                {sign.key === 'spo2' && scale === 2 && ', target 88–92'}
              </dd>
            )}
            {size === 'large' && (
              <dd className={css.note}>
                {child ? `${normalText} for an adult.` : `NEWS2 ${points}. ${normalText}.`}
              </dd>
            )}
          </div>
        )
      })}
      <div className={css.cell}>
        <dt className={css.label}>Alertness</dt>
        <dd className={`${css.value} ${css.word} ${alertnessAbnormal(latest) && !child ? css.p3 : ''}`}>
          {latest.consciousness ? CONSCIOUSNESS[latest.consciousness] : '–'}
        </dd>
        {flags && size === 'small' && !child && (
          <dd className={`${css.note} ${alertnessAbnormal(latest) ? css.p3 : ''}`}>{alertnessAbnormal(latest) ? 'Not fully alert' : 'Alert'}</dd>
        )}
        {size === 'large' && <dd className={css.note}>{alertnessAbnormal(latest) ? (child ? 'Not fully alert' : 'Not fully alert. 3 NEWS2 points') : 'Fully alert'}</dd>}
      </div>
      {child && size === 'large' && <p className={css.childNote}>{NOT_FOR_CHILDREN} Readings are shown without warning colours.</p>}
    </dl>
  )
}
