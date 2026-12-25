import { Bindu } from '../components/bindu/Bindu'
import { useState } from 'react'
import { Phone } from 'lucide-react'
import { getJson, putJson } from '../api/client'
import type { FacilityInfo, InboundPatient, LiveSnapshot } from '../api/types'
import { usePolling } from '../api/usePolling'
import { HandoverView } from '../components/Handover'
import { NEED, UNIT_TYPE, ageSex, plate, telLink } from '../labels'
import { Plate } from '../components/Plate'
import { useControl } from './context'
import css from './control.module.css'
import { Tag } from './Mark'
import { PanelFrame } from './panels'
import { useCall } from './useCall'
import { Waiting } from './Waiting'

/**
 * Hospitals and clinics with their desk numbers and free units, the diversion switch, and who is on the way to the
 * picked hospital with the crew's handover. Putting a hospital on diversion asks first; taking it off does not.
 */
export function HospitalsPage() {
  const { snapshot, stale, failed, retry } = useControl()
  const [picked, setPicked] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const call = useCall(() => setConfirm(null))
  if (!snapshot) return <Waiting failed={failed} retry={retry} />

  const hospitals = snapshot.facilities.filter((f) => f.kind === 'HOSPITAL')
  const clinics = snapshot.facilities.filter((f) => f.kind === 'CLINIC')
  const inbound = (id: string) => snapshot.activeTrips.filter((t) => t.status === 'TRANSPORTING' && t.hospitalId === id).length
  const shown = hospitals.find((h) => h.id === picked) ?? hospitals.find((h) => inbound(h.id) > 0) ?? hospitals[0]
  const asked = hospitals.find((h) => h.id === confirm)
  const set = (f: FacilityInfo, accepting: boolean) =>
    call.run(() => putJson(`/api/facilities/${encodeURIComponent(f.id)}/accepting`, { accepting }))

  return (
    <div className={`${css.cols} ${css.fleet}`}>
      <div className={`${css.scroll} ${css.stack}`}>
        <section className={css.pane} aria-labelledby="eds-title">
          <h2 id="eds-title">Emergency departments</h2>
          {call.error && !asked && <p role="alert" className={css.error}>{call.error}</p>}
          <ul className={css.plainList}>
            {hospitals.map((f) => (
              <li key={f.id} className={`${css.hospital} ${f.id === shown?.id ? css.picked : ''}`}>
                <span className={css.grow}>
                  <button type="button" className={css.name} aria-pressed={f.id === shown?.id}
                          onClick={() => { setPicked(f.id); setConfirm(null) }}>{f.name}</button>
                  <small>{[f.capabilities.map((c) => NEED[c]).join(', '), f.phone].filter(Boolean).join(' | ')}</small>
                </span>
                <span><b>{inbound(f.id)}</b> coming in</span>
                <Free snapshot={snapshot} facility={f} />
                <button type="button" role="switch" aria-checked={f.accepting} aria-label={`${f.name} is taking patients`}
                        className={css.switch} disabled={stale || call.busy}
                        onClick={() => (f.accepting ? setConfirm(f.id) : set(f, true))}>
                  <i aria-hidden="true" />{f.accepting ? 'Accepting' : <span className={css.warn}>On diversion</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={css.pane} aria-labelledby="clinics-title">
          <h2 id="clinics-title">Clinics</h2>
          <p className={css.dim}>Nurses and doctors wait there; clinics take no patients.</p>
          <ul className={css.plainList}>
            {clinics.map((f) => (
              <li key={f.id} className={`${css.hospital} ${css.clinicRow}`}>
                <b className={css.grow}>{f.name}</b>
                <Free snapshot={snapshot} facility={f} />
                <span className={css.soft}>{f.phone}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {asked && asked.accepting
        ? (
          <PanelFrame title={`Put ${asked.name} on diversion?`} onClose={() => setConfirm(null)}>
            <div className={css.box}>
              <b>New patients are taken elsewhere</b>
              <p className={css.soft}>Unless no other hospital with the care they need is taking patients.</p>
            </div>
            {inbound(asked.id) > 0 && (
              <div className={`${css.box} ${css.boxWarn}`}>
                <b className={css.warn}>{inbound(asked.id)} already on the way still {inbound(asked.id) === 1 ? 'comes' : 'come'}</b>
                <p className={css.soft}>Diversion does not turn them round.</p>
              </div>
            )}
            <h3>Also with {asked.capabilities.map((c) => NEED[c]).join(' or ') || 'an emergency department'}</h3>
            <ul className={css.plainList}>
              {hospitals.filter((h) => h.id !== asked.id && h.capabilities.some((c) => asked.capabilities.includes(c))).map((h) => (
                <li key={h.id}>{h.name}, <span className={h.accepting ? css.ok : css.warn}>{h.accepting ? 'accepting' : 'on diversion'}</span></li>
              ))}
            </ul>
            {asked.phone && (
              <a className={css.btn} href={telLink(asked.phone)}>
                <Phone size={16} aria-hidden="true" />Call the emergency desk <span className={css.soft}>{asked.phone}</span>
              </a>
            )}
            {call.error && <p role="alert" className={css.error}>{call.error}</p>}
            <button type="button" className={`${css.btn} ${css.primary} ${css.big}`} onClick={() => setConfirm(null)}>Keep accepting</button>
            <button type="button" className={`${css.btn} ${css.danger} ${css.big}`} disabled={stale || call.busy}
                    onClick={() => set(asked, false)}>Put on diversion</button>
          </PanelFrame>
        )
        : shown
          ? <ComingIn key={shown.id} hospital={shown} />
          : <aside className={`${css.pane} ${css.right}`}><p className={css.soft}>No hospital is registered.</p></aside>}
    </div>
  )
}

function Free({ snapshot, facility }: { snapshot: LiveSnapshot; facility: FacilityInfo }) {
  const based = snapshot.units.filter((u) => u.baseId === facility.id)
  return <span><b>{based.filter((u) => u.status === 'AVAILABLE').length} of {based.length}</b> units free</span>
}

function ComingIn({ hospital }: { hospital: FacilityInfo }) {
  const inbound = usePolling(`inbound|${hospital.id}`,
    () => getJson<InboundPatient[]>(`/api/facilities/${encodeURIComponent(hospital.id)}/inbound`), 5_000)
  const list = inbound.data ?? []
  return (
    <aside className={`${css.pane} ${css.right}`} aria-labelledby="coming-title">
      <div className={css.titleRow}>
        <h2 id="coming-title">Coming in to {hospital.name}</h2>
        <span className={css.plain}>{list.length}</span>
      </div>
      <div className={`${css.scroll} ${css.stack}`}>
        {inbound.error && <p role="alert" className={css.error}>{inbound.error.message}</p>}
        {inbound.loading && !inbound.data && <p className={css.dim}>Loading</p>}
        {inbound.data && list.length === 0 && <p className={css.soft}><Bindu pose="glasses" size={48} place="control" />Nobody is on the way.</p>}
        {list.map((p) => (
          <div key={p.tripId} className={css.box}>
            <div className={css.line}>
              <Tag band={p.band} />
              <b>{p.patientName ?? p.patientId}</b>
              {p.age !== null && <span className={css.soft}>{ageSex(p.age, p.sex)}</span>}
              <span className={css.eta}><b>{p.etaMinutes}</b><small>min away</small></span>
            </div>
            <p className={css.soft}>
              <Plate id={p.unitId} size="sm" label={plate(p.unitId)} /> {UNIT_TYPE[p.unitType]}, {p.distanceKm.toFixed(1)} km
              {p.needs.length > 0 && <>. Needs {p.needs.map((n) => NEED[n]).join(', ')}</>}
            </p>
            {p.latestVitals && (
              <p className={css.line}>
                <span>Heart <b>{p.latestVitals.heartRate}</b></span>
                <span>Oxygen <b>{p.latestVitals.spo2}%</b></span>
                <span>BP <b>{p.latestVitals.systolicBp}/{p.latestVitals.diastolicBp}</b></span>
                <span>Breathing <b>{p.latestVitals.respRate}</b></span>
              </p>
            )}
            <HandoverView tripId={p.tripId} />
          </div>
        ))}
      </div>
    </aside>
  )
}
