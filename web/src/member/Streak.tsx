import type { CSSProperties } from 'react'
import type { ReadingInfo } from '../api/readings'
import { Bindu } from '../components/bindu/Bindu'
import { Confetti } from './AliveBindu'
import css from './alive.module.css'
import { verdict } from './readingVerdict'

const inRange = (r: ReadingInfo) => verdict(r.kind, r.value, r.second ?? undefined, r.timing ?? undefined).level === 'normal'

/**
 * The run of days, up to today, on which every typed reading was in range, over the last week; Bindu walks along it
 * and parties at seven. A day not typed yet today does not break it. Nothing for a run shorter than two days.
 */
export function Streak({ readings }: { readings: ReadingInfo[] }) {
  const days = [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const date = new Date()
    date.setDate(date.getDate() - back)
    const own = readings.filter((r) => new Date(r.takenAt).toDateString() === date.toDateString())
    return { letter: date.toLocaleDateString(undefined, { weekday: 'narrow' }), count: own.length,
      good: own.length > 0 && own.every(inRange) }
  })
  const end = days[6].count === 0 ? 5 : 6
  let run = 0
  while (run <= end && days[end - run].good) run++
  if (run < 2) return null

  const at = (i: number) => `${((i + 0.5) / 7) * 100}%`
  const style = { '--from': at(end - run + 1), '--to': at(end) } as CSSProperties
  return (
    <section className={css.streak} aria-labelledby="streak-title">
      <h2 id="streak-title">{run === 7 ? 'Seven days in range' : `${run} days in range`}</h2>
      <p>Your readings this week</p>
      <ol className={css.track} style={style}>
        {days.map((d, i) => (
          <li key={i} className={i > end - run && i <= end ? `${css.dot} ${css.dotOn}` : css.dot}>{d.letter}</li>
        ))}
        <li className={css.walker} aria-hidden="true">
          <Bindu pose={run === 7 ? 'party' : 'walk'} size={48} />
          {run === 7 && <Confetti />}
        </li>
      </ol>
    </section>
  )
}
