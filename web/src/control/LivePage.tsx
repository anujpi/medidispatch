import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { useNavigate } from 'react-router'
import { getJson } from '../api/client'
import type { Incident, LiveSnapshot } from '../api/types'
import { usePolling } from '../api/usePolling'
import { tripsOf } from '../api/trips'
import { Bindu } from '../components/bindu/Bindu'
import { UNIT_TYPE, plate } from '../labels'
import { LiveMap } from '../map/LiveMap'
import { areasOf } from './areas'
import { CaseDetail } from './CaseDetail'
import { useControl } from './context'
import css from './control.module.css'
import { HoverCard } from './HoverCard'
import { anchorOf, useHoverCard } from './hoverState'
import { Queue } from './Queue'
import { candidates } from './recommend'
import { Waiting } from './Waiting'

/** The numbered pins on the map match the units the send step shows first. */
const PINS = 4

/**
 * The Live page, on one screen: the queue, the map, and the picked case. With none picked: what is ready, or, when the
 * case being read has just left the open list, that it closed.
 */
export function LivePage() {
  const { snapshot, stale, failed, retry, picked, pick, panel, open, preview, chat, setChat } = useControl()
  const { target: hover, show, hide, keep } = useHoverCard()
  const sending = panel?.kind === 'send' ? panel.caseId : null
  const sendCase = snapshot?.openCases.find((c) => c.id === sending)
  const offered = snapshot && sendCase ? candidates(snapshot, sendCase).slice(0, PINS).map((c) => c.unit.id).join(',') : ''
  const pins = useMemo(() => (offered ? offered.split(',') : undefined), [offered])

  const incidents = usePolling('incidents', () => getJson<Incident[]>('/api/incidents'), 5_000)
  const areas = useMemo(() => areasOf(incidents.data), [incidents.data])

  // the case last read here, kept so that its closing can be said
  const [last, setLast] = useState<Read | null>(null)
  const reading = snapshot?.openCases.find((c) => c.id === picked)
  if (snapshot && reading) {
    const units = tripsOf(snapshot, reading.id).map((t) => t.unitId)
    const read = { id: reading.id, name: reading.patientName ?? reading.patientId, units }
    if (JSON.stringify(read) !== JSON.stringify(last)) setLast(read)
  }

  if (!snapshot) return <Waiting failed={failed} retry={retry} />

  const selected = reading
  const closed = last && !snapshot.openCases.some((c) => c.id === last.id) ? last : null
  const quiet = snapshot.openCases.length === 0
  return (
    <div className={css.cols}>
      {quiet
        ? <Quiet />
        : <Queue snapshot={snapshot} stale={stale} picked={picked} onPick={pick} />}
      <section className={css.mapPane} aria-label="City map">
        <LiveMap snapshot={snapshot} selectedCaseId={picked} onSelectCase={pick} candidates={pins} chosen={preview}
                 frozen={stale} areas={areas}
                 onHover={(kind, id, element) => {
                   if (element) show({ kind, id, anchor: anchorOf(element) })
                   else hide(id)
                 }} />
        {hover && <HoverCard target={hover} snapshot={snapshot} onEnter={keep} onLeave={hide} />}
      </section>
      {selected
        ? <CaseDetail key={selected.id} snapshot={snapshot} openCase={selected} stale={stale} onClose={() => pick(null)} open={open}
                      onPick={pick} chatOnly={chat} setChat={setChat} />
        : closed ? <Closed snapshot={snapshot} closed={closed} /> : <Ready snapshot={snapshot} />}
    </div>
  )
}

interface Read {
  id: string
  name: string
  units: string[]
}

// the case being read has closed (or been cancelled): say so calmly, and what it freed
function Closed({ snapshot, closed }: { snapshot: LiveSnapshot; closed: Read }) {
  const free = closed.units.filter((id) => snapshot.units.some((u) => u.id === id && u.status === 'AVAILABLE')).map(plate)
  const waiting = snapshot.openCases.filter((c) => c.status === 'ALERTED').length
  const underWay = snapshot.openCases.filter((c) => c.status !== 'MONITORING').length - waiting
  return (
    <aside className={`${css.pane} ${css.right}`} aria-labelledby="closed-title">
      <p className={css.sent} role="status">
        <Check size={16} aria-hidden="true" />
        {closed.name}'s case is closed.{free.length > 0 && ` ${free.join(' and ')} ${free.length === 1 ? 'is' : 'are'} free.`}
      </p>
      <div className={`${css.quiet} ${waiting > 0 ? css.still : ''}`}>
        <Bindu pose="headsetCheer" size={144} />
        <h2 id="closed-title">{waiting > 0 ? `${waiting} waiting for a unit` : 'Everyone has a unit'}</h2>
        <p className={css.soft}>
          {underWay} {underWay === 1 ? 'case is' : 'cases are'} under way. The next critical case opens here by itself.
        </p>
      </div>
    </aside>
  )
}

// nothing open: asleep when nothing has happened yet, cheering when the last case has just closed
function Quiet() {
  const { alerts } = useControl()
  // ponytail: "a case has been here" is read from the alerts still unacknowledged; keep a flag in the shell if wanted
  const cleared = alerts.some((a) => a.caseId !== null)
  return (
    <section className={`${css.pane} ${css.queue}`} aria-labelledby="queue-title">
      <div className={css.titleRow}><h2 id="queue-title">Open cases</h2><span className={css.plain}>0</span></div>
      <div className={css.quiet} role="status">
        <Bindu pose={cleared ? 'headsetCheer' : 'headsetSleep'} size={144} />
        <h2>{cleared ? 'All clear' : 'All quiet'}</h2>
        <p className={css.soft}>
          {cleared
            ? 'The last open case has closed.'
            : "A case opens here when someone's readings cross a warning level, or they ask for help."}
        </p>
      </div>
    </section>
  )
}

// no case picked: what could be sent and where patients can go
function Ready({ snapshot }: { snapshot: LiveSnapshot }) {
  const navigate = useNavigate()
  const hospitals = snapshot.facilities.filter((f) => f.kind === 'HOSPITAL')
  const types = [...new Set(snapshot.units.map((u) => u.type))].sort()
  return (
    <aside className={`${css.pane} ${css.right}`} aria-labelledby="ready-title">
      <h2 id="ready-title">Ready right now</h2>
      <div className={css.scroll}>
        <h3>Units free</h3>
        <dl className={css.kv}>
          {types.map((type) => {
            const all = snapshot.units.filter((u) => u.type === type)
            return (
              <div key={type}>
                <dt>{UNIT_TYPE[type]}</dt>
                <dd>{all.filter((u) => u.status === 'AVAILABLE').length} of {all.length}</dd>
              </div>
            )
          })}
        </dl>
        <h3>Hospitals</h3>
        <dl className={css.kv}>
          {hospitals.map((h) => (
            <div key={h.id}>
              <dt>{h.name}</dt>
              <dd className={h.accepting ? css.ok : css.warn}>{h.accepting ? 'Accepting' : 'On diversion'}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className={`${css.btn} ${css.sm}`} onClick={() => navigate('/control/roads')}>
          Road closures and jams
        </button>
      </div>
    </aside>
  )
}
