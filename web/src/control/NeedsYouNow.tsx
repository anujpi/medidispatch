import { TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router'
import type { LiveSnapshot } from '../api/types'
import { Bindu } from '../components/bindu/Bindu'
import { Plate } from '../components/Plate'
import { ageSex, minutesBetween, waitText } from '../labels'
import { contactProblem, onItsWayTo } from './contact'
import { useControl } from './context'
import css from './control.module.css'
import { Mark, Tag } from './Mark'
import { News2Chip } from './News2Chip'
import { inQueueOrder } from './order'
import { canSend } from './recommend'

/** Offline units listed before "and N more": the list is for what needs a person, not a roll call. */
const MOST_UNITS = 4

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

/**
 * Live's right column when no case is picked: only the exceptions. A critical case still waiting for a unit (or with an
 * urgent message), a crew out of contact, a unit that is offline, a hospital on diversion. Sending only opens the send step: nothing is
 * dispatched from here. Under it, who is free, and a way to all cases.
 */
export function NeedsYouNow({ snapshot }: { snapshot: LiveSnapshot }) {
  const { stale, pick, open } = useControl()
  const navigate = useNavigate()
  const cases = inQueueOrder(snapshot.openCases).filter((c) =>
    (c.band === 'CRITICAL' && c.status === 'ALERTED') || c.urgentMessage)
  const offline = snapshot.units.filter((u) => u.status === 'OFFLINE')
  const diverted = snapshot.facilities.filter((f) => f.kind === 'HOSPITAL' && !f.accepting)
  const lost = snapshot.activeTrips.flatMap((trip) => {
    const problem = contactProblem(snapshot, trip)
    return problem ? [{ trip, problem }] : []
  })
  const total = cases.length + lost.length + offline.length + diverted.length
  // a case listed above is not one of "the other" ones
  const others = snapshot.openCases.filter((c) => c.status !== 'MONITORING' && !cases.includes(c)
    && !lost.some((l) => l.trip.caseId === c.id)).length

  const free = (type: string) => {
    const all = snapshot.units.filter((u) => u.type === type)
    return { free: all.filter((u) => u.status === 'AVAILABLE').length, all: all.length }
  }
  const counts = [['ALS', 'AMBULANCE_ALS'], ['BLS', 'AMBULANCE_BLS'], ['Doctors', 'DOCTOR'], ['Nurses', 'NURSE']] as const

  return (
    <aside className={`${css.pane} ${css.right} ${css.needs}`} aria-labelledby="needs-title">
      <div className={css.titleRow}>
        <h2 id="needs-title">Needs you now</h2>
        <span className={css.soft}>{total} {total === 1 ? 'thing' : 'things'}</span>
      </div>
      <div className={css.scroll} aria-live="polite">
        {total === 0 && (
          <div className={css.quiet}>
            <Bindu pose="glasses" size={64} place="control" />
            <h3>Nothing needs you</h3>
            <p className={css.soft}>Every critical case has a unit, and every unit and hospital is in service.</p>
          </div>
        )}
        {cases.map((c, i) => (
          <div key={c.id} className={`${css.need} ${css.needCrit}`}>
            <div className={css.needMain}>
              <span className={css.needTitle}>
                <Mark band={c.band} size={16} />
                <button type="button" className={css.name} onClick={() => pick(c.id)}>{c.patientName ?? c.patientId}</button>
                {c.age !== null && <span className={css.soft}>{ageSex(c.age, c.sex)}</span>}
              </span>
              <span className={css.line}><Tag band={c.band} /><News2Chip patientId={c.patientId} /></span>
              <span className={css.soft}>
                {c.status === 'ALERTED'
                  ? `No unit yet, waiting ${minutesBetween(c.openedAt, snapshot.at)} min (${waitText(c.openedAt, snapshot.at)}).`
                  : 'Urgent message from the patient.'}
              </span>
            </div>
            {canSend(c) && (
              <button type="button" className={`${css.btn} ${i === 0 ? css.primary : ""}`} disabled={stale}
                      onClick={() => { pick(c.id); open({ kind: 'send', caseId: c.id }) }}>Send a unit</button>
            )}
          </div>
        ))}
        {lost.map(({ trip, problem }) => {
          const c = snapshot.openCases.find((one) => one.id === trip.caseId)
          return (
            <div key={trip.id} className={css.need}>
              <div className={css.needMain}>
                <span className={css.needTitle}>
                  <TriangleAlert size={16} className={css.lost} aria-hidden="true" />{problem.title}
                </span>
                <span className={css.soft}>
                  {problem.backup
                    ? capital(onItsWayTo(c, problem))
                    : `${problem.lines[0]}${c ? ` ${capital(onItsWayTo(c, problem))}.` : ''}`}
                </span>
              </div>
              <button type="button" className={css.btn} onClick={() => pick(trip.caseId)}>Open case</button>
            </div>
          )
        })}
        {offline.slice(0, MOST_UNITS).map((u) => (
          <div key={u.id} className={css.need}>
            <div className={css.needMain}>
              <span className={css.needTitle}><Plate id={u.id} size="sm" label={`Unit ${u.id.toUpperCase()}`} />Offline</span>
              <span className={css.soft}>{u.lastSeenAt ? 'No signal. ' : ''}Out of service, not sent to cases.</span>
            </div>
            <button type="button" className={css.btn} onClick={() => navigate(`/control/fleet?unit=${encodeURIComponent(u.id)}`)}>
              Open unit
            </button>
          </div>
        ))}
        {offline.length > MOST_UNITS && (
          <p className={css.soft}>and {offline.length - MOST_UNITS} more offline, in Fleet.</p>
        )}
        {diverted.map((f) => (
          <div key={f.id} className={css.need}>
            <div className={css.needMain}>
              <span className={css.needTitle}>{f.name} is on diversion</span>
              <span className={css.soft}>Not taking new patients.</span>
            </div>
            <button type="button" className={css.btn} onClick={() => navigate('/control/hospitals')}>Open</button>
          </div>
        ))}
        <h3 className={css.group}>Free now</h3>
        <dl className={css.free}>
          {counts.map(([label, type]) => {
            const f = free(type)
            return f.all === 0 ? null : (
              <div key={type}><dd>{f.free}<small> of {f.all}</small></dd><dt>{label}</dt></div>
            )
          })}
        </dl>
        <div className={css.need}>
          <span className={css.soft}>
            {others === 0 ? 'No other case is open.' : `The other ${others} ${others === 1 ? 'case has' : 'cases have'} a crew on the way or on scene.`}
          </span>
          <button type="button" className={css.btn} onClick={() => navigate('/control/cases')}>All cases</button>
        </div>
      </div>
    </aside>
  )
}
