import { Bindu } from '../components/bindu/Bindu'
import { useMemo, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { del, getJson, postJson } from '../api/client'
import type { Incident } from '../api/types'
import { usePolling } from '../api/usePolling'
import { LiveMap, type Area } from '../map/LiveMap'
import type { LatLon } from '../map/routes'
import { areasOf } from './areas'
import { CallUnit } from './caseParts'
import { useControl } from './context'
import css from './control.module.css'
import { unitsThrough } from './eta'
import { useCall } from './useCall'
import { plate } from '../labels'
import { Waiting } from './Waiting'

const SPEEDS = [{ factor: 0.3, label: '30% speed' }, { factor: 0.5, label: '50% speed' }]
const how = (i: Incident) => (i.speedFactor === 0 ? 'Closed' : `${Math.round(i.speedFactor * 100)}% of normal speed`)

/**
 * The road closures and jams that new routes go around: listed, removed (with undo) and added by clicking the map for
 * the centre. A unit already driving keeps its route.
 */
export function RoadsPage() {
  const { snapshot, stale, failed, retry } = useControl()
  // asked again right after a change, so the list does not wait for the next poll
  const [version, setVersion] = useState(0)
  const incidents = usePolling(`incidents|${version}`, () => getJson<Incident[]>('/api/incidents'), 5_000)
  const [removed, setRemoved] = useState<Incident | null>(null)
  const [name, setName] = useState('')
  const [radius, setRadius] = useState('300')
  const [factor, setFactor] = useState<number | null>(null)
  const [centre, setCentre] = useState<LatLon | null>(null)
  const changed = () => setVersion((v) => v + 1)
  const call = useCall(changed)
  const metres = Number(radius)
  const areas = useMemo<Area[]>(() => [
    ...areasOf(incidents.data),
    ...(centre && metres > 0 ? [{ id: '', at: centre, radius: metres, look: 'draft' as const, label: '' }] : []),
  ], [incidents.data, centre, metres])
  if (!snapshot) return <Waiting failed={failed} retry={retry} />

  const list = incidents.data ?? []
  // the name is also the id in the address when removing, so no slash
  const id = name.trim()
  const placed = id !== '' && !id.includes('/') && metres > 0 && centre !== null && !stale && !call.busy

  // two named actions: closing needs no speed, slowing needs one of the speeds picked
  const add = (speed: number | null) => {
    if (!placed || speed === null) return
    call.run(async () => {
      await postJson('/api/incidents',
        { id, position: { latitude: centre[0], longitude: centre[1] }, radiusMetres: metres, speedFactor: speed })
      setName('')
      setCentre(null)
      setFactor(null)
      setRemoved(null)
    })
  }

  return (
    <div className={`${css.cols} ${css.two}`}>
      <section className={css.pane} aria-labelledby="roads-title">
        <div className={css.titleRow}>
          <h2 id="roads-title">Closures and jams</h2>
          <span className={css.plain}>{list.length}</span>
        </div>
        <div className={`${css.scroll} ${css.stack}`}>
          {incidents.error && <p role="alert" className={css.error}>{incidents.error.message}</p>}
          {incidents.data && list.length === 0 && <p className={css.soft}><Bindu pose="glasses" size={48} place="control" />No closures or jams added.</p>}
          <ul className={css.plainList}>
            {list.map((i) => {
              const through = unitsThrough(snapshot, [i.centre.latitude, i.centre.longitude], i.radiusMetres)
              return (
              <li key={i.id} className={`${css.box} ${css.line}`}>
                <span className={css.grow}>
                  <b>{i.id}</b>
                  <small><b className={i.speedFactor === 0 ? css.hot : css.warn}>{how(i)}</b> within {i.radiusMetres} m</small>
                  <small>
                    {through.length === 0 ? 'No unit is routed through it'
                      : `${through.map(plate).join(', ')}${through.length === 1 ? "'s route goes" : ' routes go'} through it`}
                  </small>
                </span>
                {through.map((unit) => <CallUnit key={unit} unitId={unit} small />)}
                <button type="button" className={`${css.btn} ${css.sm}`} disabled={stale || call.busy} aria-label={`Remove ${i.id}`}
                        onClick={() => call.run(async () => {
                          await del(`/api/incidents/${encodeURIComponent(i.id)}`)
                          setRemoved(i)
                        })}>Remove</button>
              </li>
              )
            })}
          </ul>
          <p className={css.dim}>New routes go around these. A unit already driving keeps its route, so call it if it matters.</p>
          <form className={css.stack} aria-label="Add a closure or jam" onSubmit={(e: FormEvent) => e.preventDefault()}>
            <h3>Add one</h3>
            <label>Road or junction
              <input className={css.field} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            {id.includes('/') && <p className={css.error}>Leave out the "/".</p>}
            <p className={css.soft}>{centre ? 'Centre set on the map. Click the map to move it.' : 'Click the map to set the centre.'}</p>
            <label>Radius in metres
              <input className={css.field} type="number" min={20} max={5000} value={radius} onChange={(e) => setRadius(e.target.value)} />
            </label>
            <div className={css.chips} role="radiogroup" aria-label="Slow to">
              {SPEEDS.map((s) => (
                <button key={s.label} type="button" role="radio" aria-checked={factor === s.factor}
                        className={`${css.btn} ${css.sm}`} onClick={() => setFactor(s.factor)}>{s.label}</button>
              ))}
            </div>
            {call.error && <p role="alert" className={css.error}>{call.error}</p>}
            <div className={css.row}>
              <button type="button" className={`${css.btn} ${css.primary} ${css.grow}`} disabled={!placed} onClick={() => add(0)}>
                <Plus size={16} aria-hidden="true" />Close this area
              </button>
              <button type="button" className={`${css.btn} ${css.grow}`} disabled={!placed || factor === null} onClick={() => add(factor)}>
                Slow this area
              </button>
            </div>
          </form>
        </div>
      </section>
      <section className={css.mapPane} aria-label="City map">
        <LiveMap snapshot={snapshot} selectedCaseId={null} onSelectCase={() => {}} areas={areas} onPoint={setCentre} frozen={stale} />
        {removed && (
          <div className={css.toast} role="status">
            Removed {removed.id}
            <button type="button" className={`${css.btn} ${css.sm} ${css.primary}`} disabled={stale || call.busy}
                    onClick={() => call.run(async () => {
                      await postJson('/api/incidents', {
                        id: removed.id, position: removed.centre, radiusMetres: removed.radiusMetres, speedFactor: removed.speedFactor,
                      })
                      setRemoved(null)
                    })}>Undo</button>
          </div>
        )}
      </section>
    </div>
  )
}
