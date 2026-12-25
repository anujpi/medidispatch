import { useState } from 'react'
import { Phone, Search } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { getJson, postJson } from '../api/client'
import type { LiveSnapshot, ResourceType, UnitCard, UnitInfo, UnitStatus } from '../api/types'
import { usePolling } from '../api/usePolling'
import { STAFF_ROLE, TRIP_STATUS, UNIT_TYPE, clockTime, naturalCompare, plate, telLink } from '../labels'
import { Bindu } from '../components/bindu/Bindu'
import { Plate } from '../components/Plate'
import { unitProblem } from './contact'
import { ContactBox } from './ContactBox'
import { useControl } from './context'
import css from './control.module.css'
import { useCall } from './useCall'
import { Waiting } from './Waiting'

const GROUPS: [ResourceType, string, string][] = [
  ['AMBULANCE_ALS', 'ALS ambulances', 'ALS'],
  ['AMBULANCE_BLS', 'BLS ambulances', 'BLS'],
  ['NURSE', 'Nurses', 'Nurses'],
  ['COURIER', 'Couriers', 'Couriers'],
  ['DOCTOR', 'Doctors', 'Doctors'],
]
const STATUS: Record<UnitStatus, string> = { ASSIGNED: 'On a trip', AVAILABLE: 'Free', OFFLINE: 'Offline' }
/** trouble first */
const RANK: Record<UnitStatus, number> = { OFFLINE: 0, ASSIGNED: 1, AVAILABLE: 2 }

type Filter = UnitStatus | ResourceType | null

/** Every unit, grouped by kind with offline ones first; picking one shows who is on it and what can be done. */
export function FleetPage() {
  const { snapshot, stale, failed, retry, open, panel } = useControl()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>(null)
  // the picked unit is in the address, so an alert can lead straight to it
  const [params, setParams] = useSearchParams()
  const picked = params.get('unit')
  const setPicked = (unit: string) => setParams({ unit }, { replace: true })
  if (!snapshot) return <Waiting failed={failed} retry={retry} />

  const q = query.trim().toLowerCase()
  const shown = snapshot.units.filter((u) => (filter === null || u.status === filter || u.type === filter)
    && (q === '' || [u.id, u.driverName, patientOf(snapshot, u.id)].some((w) => w?.toLowerCase().includes(q))))
  const count = (status: UnitStatus, list = snapshot.units) => list.filter((u) => u.status === status).length
  const unit = snapshot.units.find((u) => u.id === picked)
  const chip = (value: Filter, label: string) => (
    <button key={label} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
  )

  return (
    <div className={`${css.cols} ${css.fleet}`}>
      <section className={css.pane} aria-labelledby="fleet-title">
        <div className={css.titleRow}>
          <h2 id="fleet-title">Units and crews</h2>
          <span className={css.plain}>{snapshot.units.length}</span>
          <label className={css.search}>
            <Search size={14} aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                   placeholder="Unit, driver or patient" aria-label="Search the fleet" />
          </label>
        </div>
        <div className={css.seg} role="group" aria-label="Show only">
          {chip(null, `All ${snapshot.units.length}`)}
          {chip('ASSIGNED', `On a trip ${count('ASSIGNED')}`)}
          {chip('AVAILABLE', `Free ${count('AVAILABLE')}`)}
          {chip('OFFLINE', `Offline ${count('OFFLINE')}`)}
          {GROUPS.filter(([type]) => snapshot.units.some((u) => u.type === type)).map(([type, , short]) => chip(type, short))}
        </div>
        {shown.length === 0 && <p className={css.dim}>{q ? `No unit matches "${query.trim()}".` : 'No units like that.'}</p>}
        <div className={css.scroll}>
          <table className={css.table}>
            <thead>
              <tr><th scope="col">Unit</th><th scope="col">Driver or clinician</th><th scope="col">Status</th>
                <th scope="col">On now, or waiting at</th></tr>
            </thead>
            {GROUPS.map(([type, title]) => {
              const rows = shown.filter((u) => u.type === type).sort((a, b) => RANK[a.status] - RANK[b.status] || naturalCompare(a.id, b.id))
              if (rows.length === 0) return null
              const all = snapshot.units.filter((u) => u.type === type)
              return (
                <tbody key={type}>
                  <tr className={css.groupRow}>
                    <th colSpan={4} scope="rowgroup">
                      {title}: {all.length}, {count('AVAILABLE', all)} free, {count('ASSIGNED', all)} on a trip
                      {count('OFFLINE', all) > 0 && `, ${count('OFFLINE', all)} offline`}
                    </th>
                  </tr>
                  {rows.map((u) => (
                    <tr key={u.id} className={u.id === picked ? css.pickedRow : ''} onClick={() => setPicked(u.id)}>
                      <td><button type="button" className={css.name} aria-pressed={u.id === picked} aria-label={plate(u.id)}><Plate id={u.id} size="sm" /></button></td>
                      <td>{u.driverName}</td>
                      <td className={css.status}><i className={css.dot} data-status={u.status} aria-hidden="true" />{STATUS[u.status]}</td>
                      <td>
                        {onNow(snapshot, u)}
                        {unitProblem(snapshot, u.id) && <span className={css.lost}>, {unitProblem(snapshot, u.id)!.short}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )
            })}
          </table>
        </div>
      </section>
      {unit && !panel
        ? <UnitPane key={unit.id} unit={unit} snapshot={snapshot} stale={stale}
                    onService={() => open({ kind: 'service', unitId: unit.id })} />
        : <aside className={`${css.pane} ${css.right} ${css.emptyDetail}`} aria-label="Unit">
            <div>
              <Bindu pose="driver" size={96} place="control" />
              <h2>Pick a unit</h2>
              <p>Pick a unit to see its crew, vehicle and number, and the trip it is on.</p>
              <p className={css.hint}>Tap Bindu: she honks the horn.</p>
            </div>
          </aside>}
    </div>
  )
}

function patientOf(s: LiveSnapshot, unitId: string): string | null | undefined {
  const trip = s.activeTrips.find((t) => t.unitId === unitId)
  return s.openCases.find((c) => c.id === trip?.caseId)?.patientName
}

// the patient it is out for, or the base it waits at
function onNow(s: LiveSnapshot, u: UnitInfo): string {
  const trip = s.activeTrips.find((t) => t.unitId === u.id)
  if (trip) return patientOf(s, u.id) ?? 'On a trip'
  return s.facilities.find((f) => f.id === u.baseId)?.name ?? ''
}

function UnitPane({ unit, snapshot, stale, onService }: {
  unit: UnitInfo; snapshot: LiveSnapshot; stale: boolean; onService: () => void
}) {
  const id = encodeURIComponent(unit.id)
  const card = usePolling(`card|${unit.id}`, () => getJson<UnitCard>(`/api/units/${id}/card`), 15_000)
  const call = useCall()
  const data = card.data
  const trip = snapshot.activeTrips.find((t) => t.unitId === unit.id)
  const problem = unitProblem(snapshot, unit.id)
  return (
    <aside className={`${css.pane} ${css.right}`} aria-labelledby="unit-title">
      <div className={css.titleRow}>
        <h2 id="unit-title"><Plate id={unit.id} size="lg" label={plate(unit.id)} /></h2>
        <span className={css.plain}>{STATUS[unit.status]}</span>
        <span className={css.soft}>{UNIT_TYPE[unit.type]}</span>
      </div>
      <div className={`${css.scroll} ${css.stack}`}>
        {unit.status === 'OFFLINE' && data?.lastProblem && (
          <div className={`${css.box} ${css.boxWarn}`}><b className={css.warn}>Why it is offline</b><p className={css.soft}>The trip started at {clockTime(data.lastProblem.startedAt)} {TRIP_STATUS[data.lastProblem.status].toLowerCase()}.</p></div>
        )}
        {trip && <p>Out for {patientOf(snapshot, unit.id) ?? 'a patient'}</p>}
        {problem && <ContactBox problem={problem} />}
        {data?.connectLine && (
          <a className={css.btn} href={telLink(data.connectLine)}>
            <Phone size={16} aria-hidden="true" />Call {plate(unit.id)} <span className={css.soft}>{data.connectLine}</span>
          </a>
        )}
        {data && (
          <>
            <dl className={css.kv}>
              <div><dt>Vehicle</dt><dd>{data.vehicleNumber ?? 'Not on record'}</dd></div>
              <div><dt>Based at</dt><dd>{data.baseName ?? 'Not on record'}</dd></div>
              <div><dt>Last seen</dt><dd>{unit.lastSeenAt ? clockTime(unit.lastSeenAt) : 'Never'}</dd></div>
              {data.driverPhone && <div><dt>Crew sign-in</dt><dd>{data.driverPhone}</dd></div>}
              <div><dt>Trips today</dt><dd>{data.tripsToday}</dd></div>
            </dl>
            <h3>On board</h3>
            <ul className={css.plainList}>
              {data.staff.map((p) => <li key={p.name}>{p.name}, {STAFF_ROLE[p.role].toLowerCase()}</li>)}
            </ul>
            <h3>Equipment</h3>
            <div className={css.chips}>{data.equipment.map((e) => <span key={e} className={css.plain}>{e}</span>)}</div>
          </>
        )}
        {card.loading && !data && <p className={css.dim}>Loading</p>}
        {call.error && <p role="alert" className={css.error}>{call.error}</p>}
        {unit.status === 'OFFLINE'
          ? <button type="button" className={`${css.btn} ${css.primary} ${css.big}`} disabled={stale || call.busy}
                    onClick={() => call.run(() => postJson(`/api/units/${id}/back-in-service`, {}))}>Put back in service</button>
          : trip?.status !== 'TRANSPORTING' && (
              <button type="button" className={`${css.btn} ${css.danger}`} disabled={stale} onClick={onService}>
                Take out of service
              </button>
            )}
      </div>
    </aside>
  )
}
