import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Phone, X } from 'lucide-react'
import { getJson, postJson } from '../api/client'
import type { CaseInfo, LiveSnapshot, UnitCard } from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { usePolling } from '../api/usePolling'
import { tripsOf } from '../api/trips'
import { BAND, UNIT_TYPE, ageSex, plate, telLink, waitText } from '../labels'
import { Address, Calls } from './caseParts'
import { Plate } from '../components/Plate'
import { backupOf } from './contact'
import css from './control.module.css'
import { autoReason, candidates, primaryOf, type Candidate } from './recommend'
import { useCall } from './useCall'

/** The frame of a right-hand step: a title, a cross, and its contents. */
export function PanelFrame({ title, sub, onClose, children }: {
  title: string; sub?: string; onClose: () => void; children: ReactNode
}) {
  return (
    <aside className={`${css.pane} ${css.right} ${css.over}`} aria-labelledby="panel-title">
      <div className={css.titleRow}>
        <h2 id="panel-title">{title}</h2>
        <button type="button" className={css.icon} aria-label="Close" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </div>
      {sub && <p className={css.soft}>{sub}</p>}
      <div className={`${css.scroll} ${css.stack}`}>{children}</div>
    </aside>
  )
}

/** A reason to keep on the record: a chip or typed words. Never chosen beforehand. */
function Reason({ title, chips, value, onChange }: {
  title: string; chips: string[]; value: string; onChange: (value: string) => void
}) {
  return (
    <div className={css.reason}>
      <h3>{title}</h3>
      <div className={css.chips}>
        {chips.map((chip) => (
          <button key={chip} type="button" className={`${css.btn} ${css.sm}`} aria-pressed={value === chip}
                  onClick={() => onChange(chip)}>{chip}</button>
        ))}
      </div>
      <input className={css.field} maxLength={200} value={value} onChange={(e) => onChange(e.target.value)}
             aria-label="Reason" placeholder="Pick one above, or type a reason" />
    </div>
  )
}

const who = (c: CaseInfo) =>
  `${c.patientName ?? c.patientId}${c.age !== null ? ', ' + ageSex(c.age, c.sex) : ''}, ${BAND[c.band].toLowerCase()}`
const SHOWN = 4
/** what the service does with a unit whose marked trip is replaced or cancelled */
const offDuty = 'It is out of contact, so it goes off duty until someone presses back in service.'

/**
 * Send a unit: the free ones that can take this case, the recommended first and already picked. Keys 1 to 4 pick.
 * Another than the recommended one needs a reason before it can be sent.
 */
export function SendPanel({ snapshot, openCase: c, stale, onClose, onPreview }: {
  snapshot: LiveSnapshot
  openCase: CaseInfo
  stale: boolean
  onClose: () => void
  /** the unit picked, for the map */
  onPreview: (unitId: string | null) => void
}) {
  const list = candidates(snapshot, c)
  const [chosen, setChosen] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [all, setAll] = useState(false)
  const [tried, setTried] = useState<string | null>(null)
  const call = useCall(onClose)
  const best = list[0]?.unit
  // the dispatcher's pick while it is still free, else whatever is recommended now
  const picked = list.find((one) => one.unit.id === chosen)?.unit ?? best
  const other = picked && best && picked.id !== best.id
  const current = primaryOf(snapshot, c.id)
  const shown = all ? list : list.slice(0, SHOWN)
  const pickedId = picked?.id ?? null

  useEffect(() => {
    onPreview(pickedId)
    return () => onPreview(null)
  }, [pickedId, onPreview])

  // digits pick units only while this step is open
  const keys = useRef<(key: string) => void>(() => {})
  useEffect(() => {
    keys.current = (key) => {
      const one = shown[Number(key) - 1]
      if (one) setChosen(one.unit.id)
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !t?.closest('input:not([type="radio"]), textarea')) keys.current(e.key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const send = () => {
    if (!picked) return
    setTried(picked.id)
    call.run(() => postJson(`/api/cases/${encodeURIComponent(c.id)}/send`,
      { unitId: picked.id, reason: other ? reason.trim() : autoReason(snapshot, c, picked) }))
  }

  return (
    <PanelFrame title="Send a unit" onClose={onClose}
                sub={`To ${who(c)}${c.status === 'ALERTED' ? `, waiting ${stale ? 'at least ' : ''}${waitText(c.openedAt, snapshot.at)}` : ''}`}>
      <Address openCase={c} />
      {current && (
        <p className={css.soft}>
          {current.contactLostAt
            ? `${plate(current.unitId)} is taken off this case. ${offDuty}`
            : `${plate(current.unitId)} is taken off this case and freed.`}
        </p>
      )}
      {call.error && tried && (
        <div role="alert" className={`${css.box} ${css.boxHelp}`}>
          <b className={css.hot}>{plate(tried)} was not sent</b>
          <p className={css.soft}>{call.error}</p>
        </div>
      )}
      {list.length === 0 && <p className={css.soft}>No unit that can take this case is free.</p>}
      <div role="radiogroup" aria-label="Free units, recommended first" className={css.picks}>
        {shown.map((one, i) => (
          <Pick key={one.unit.id} n={i + 1} one={one} openCase={c} snapshot={snapshot} on={one.unit.id === pickedId}
                onPick={() => setChosen(one.unit.id)} />
        ))}
      </div>
      {list.length > SHOWN && !all && (
        <button type="button" className={`${css.btn} ${css.sm}`} onClick={() => setAll(true)}>Show all {list.length}</button>
      )}
      {list.length > 1 && <p className={css.dim}><kbd>1</kbd> to <kbd>{Math.min(SHOWN, list.length)}</kbd> pick a unit.</p>}
      {c.band !== 'MEDIUM' && (
        <p className={css.dim}>
          {c.band === 'CRITICAL' && !list.some((one) => one.unit.type === 'AMBULANCE_ALS') && 'No ALS is free. '}
          Nurses and doctors can't be the main unit on a {BAND[c.band].toLowerCase()} case.
        </p>
      )}
      {other && <Reason title={`Why not ${plate(best.id)}, the recommended one?`}
                        chips={['Crew already briefed', 'Better equipped', 'Family asked']} value={reason} onChange={setReason} />}
      {picked && !other && <p className={css.soft}>Recorded as: <b>{autoReason(snapshot, c, picked)}</b></p>}
      {/* nothing focuses this: Enter does nothing until the dispatcher goes to it */}
      <button type="button" className={`${css.btn} ${css.primary} ${css.big}`}
              disabled={!picked || stale || call.busy || (!!other && !reason.trim())} onClick={send}
              // a key held down on the button sends once
              onKeyDown={(e) => { if (e.repeat) e.preventDefault() }}>
        {picked ? `Send ${plate(picked.id)}` : 'No unit free'}
      </button>
      <button type="button" className={css.btn} onClick={onClose}>Go back</button>
    </PanelFrame>
  )
}

function Pick({ n, one, openCase, snapshot, on, onPick }: {
  n: number; one: Candidate; openCase: CaseInfo; snapshot: LiveSnapshot; on: boolean; onPick: () => void
}) {
  const u = one.unit
  const minutes = useDriveMinutes(`send|${openCase.id}|${u.id}`, [u.latitude, u.longitude],
    [openCase.latitude, openCase.longitude])
  const base = snapshot.facilities.find((f) => f.id === u.baseId)
  return (
    <label className={`${css.pick} ${on ? css.picked : ''}`}>
      <input type="radio" name="unit" className={css.hidden} checked={on} onChange={onPick}
             aria-label={`${plate(u.id)}, ${UNIT_TYPE[u.type]}`} />
      <span className={css.pin} aria-hidden="true">{n}</span>
      <span>
        <Plate id={u.id} size="sm" /> <span className={css.soft}>{UNIT_TYPE[u.type]}</span>
        <small>{base ? `Based at ${base.name}` : u.driverName}</small>
      </span>
      <span className={css.far}><b>{minutes === null ? '…' : `${minutes} min`}</b><small>{one.km.toFixed(1)} km</small></span>
    </label>
  )
}

/** Cancel a case: ring someone first, see what it frees, and say why. Keeping it open is the easy button. */
export function CancelPanel({ snapshot, openCase: c, stale, onClose }: {
  snapshot: LiveSnapshot; openCase: CaseInfo; stale: boolean; onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const call = useCall(onClose)
  const trips = tripsOf(snapshot, c.id)
  return (
    <PanelFrame title="Cancel this case?" sub={who(c)} onClose={onClose}>
      <div className={`${css.box} ${c.band === 'CRITICAL' ? css.boxHelp : ''}`}>
        {c.band === 'CRITICAL' && <b className={css.hot}>Their latest readings are still critical</b>}
        <p className={css.soft}>If the readings stay bad, a new case opens.</p>
      </div>
      <h3>Speak to someone first</h3>
      <Calls openCase={c} />
      {trips.length > 0 && <h3>Cancelling frees these units</h3>}
      <ul className={css.plainList}>
        {trips.map((t) => (
          <li key={t.id} className={css.box}>
            <Plate id={t.unitId} size="sm" />
            {t.contactLostAt && <p className={css.soft}>{offDuty}</p>}
          </li>
        ))}
      </ul>
      <Reason title="Reason, needed to cancel" chips={['False alarm', 'Already in other care', 'Declined']}
              value={reason} onChange={setReason} />
      {call.error && <p role="alert" className={css.error}>{call.error}</p>}
      <button type="button" className={`${css.btn} ${css.primary} ${css.big}`} onClick={onClose}>Keep the case open</button>
      <button type="button" className={`${css.btn} ${css.danger} ${css.big}`} disabled={stale || call.busy || !reason.trim()}
              onClick={() => call.run(() => postJson(`/api/cases/${encodeURIComponent(c.id)}/cancel`, { reason: reason.trim() }))}>
        {trips.length === 0 ? 'Cancel case' : `Cancel case and free ${trips.length} ${trips.length === 1 ? 'unit' : 'units'}`}
      </button>
    </PanelFrame>
  )
}

/** Take a unit out of service: what happens to its patient, the crew's number, and why. */
export function ServicePanel({ snapshot, unitId, stale, onClose }: {
  snapshot: LiveSnapshot; unitId: string; stale: boolean; onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const call = useCall(onClose)
  const unit = snapshot.units.find((u) => u.id === unitId)
  const trip = snapshot.activeTrips.find((t) => t.unitId === unitId)
  const c = snapshot.openCases.find((one) => one.id === trip?.caseId)
  const backup = c && backupOf(snapshot, c.id)
  const card = usePolling(`card|${unitId}`,
    () => getJson<UnitCard>(`/api/units/${encodeURIComponent(unitId)}/card`), 60_000)
  const line = card.data?.connectLine
  const name = plate(unitId)
  return (
    <PanelFrame title={`Take ${name} out of service?`} onClose={onClose}
                sub={unit ? `${UNIT_TYPE[unit.type]}${unit.driverName ? `, ${unit.driverName}` : ''}` : undefined}>
      {c && (
        <div className={`${css.box} ${css.boxHelp}`}>
          <b className={css.hot}>It is on a trip for {c.patientName ?? c.patientId}</b>
          {trip?.role === 'PRIMARY' && (
            <p className={css.soft}>
              {backup ? `${plate(backup.unitId)}, the backup, takes over the case.` : 'Their case goes back to Needs a unit.'}
            </p>
          )}
        </div>
      )}
      <h3>Speak to the crew first</h3>
      {line
        ? <a className={css.btn} href={telLink(line)}><Phone size={16} aria-hidden="true" />Call {name} <span className={css.soft}>{line}</span></a>
        : <p className={css.dim}>No connecting line yet</p>}
      <p className={css.soft}>It stays offline until someone puts it back in service.</p>
      <Reason title="Reason, needed for this" chips={['Flat tyre', 'Breakdown', 'Crew unwell', 'No answer']}
              value={reason} onChange={setReason} />
      {call.error && <p role="alert" className={css.error}>{call.error}</p>}
      <button type="button" className={`${css.btn} ${css.primary} ${css.big}`} onClick={onClose}>
        {trip ? `Keep ${name} on the trip` : `Keep ${name} in service`}
      </button>
      <button type="button" className={`${css.btn} ${css.danger} ${css.big}`} disabled={stale || call.busy || !reason.trim()}
              onClick={() => call.run(() => postJson(`/api/units/${encodeURIComponent(unitId)}/out-of-service`, { reason: reason.trim() }))}>
        Take {name} out of service
      </button>
    </PanelFrame>
  )
}
