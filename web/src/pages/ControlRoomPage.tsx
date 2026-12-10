import { useEffect, useRef, useState } from 'react'
import { Bell, CircleCheck, List, Map as MapIcon, Radio, Truck } from 'lucide-react'
import type { CaseInfo, LiveSnapshot, RiskBand } from '../api/types'
import { useLiveSnapshot } from '../api/useLiveSnapshot'
import { AppShell } from '../components/AppShell'
import { ConnectionBadge } from '../components/ConnectionBadge'
import { TriageTag } from '../components/TriageTag'
import { BAND, CASE_STATUS, NEWS2_BANDS, UNIT_TYPE, caseStatus, ageSex, isAmbulance, minutesBetween, plate } from '../labels'
import { LiveMap } from '../map/LiveMap'
import { AlertsPanel } from '../control/AlertsPanel'
import { CaseDetail } from '../control/CaseDetail'
import { HoverCard } from '../control/HoverCard'
import { News2Chip } from '../control/News2Chip'
import { anchorOf, useHoverCard, type HoverTarget } from '../control/hoverState'
import { LATE_MINUTES, useAlerts } from '../control/alerts'
import styles from './pages.module.css'

/** Does a search box's text match any of these words (a name, an id, a unit plate)? Empty matches everything. */
function matches(query: string, ...words: (string | null)[]): boolean {
  const q = query.trim().toLowerCase()
  return q === '' || words.some((w) => w !== null && w.toLowerCase().includes(q))
}

const URGENCY: Record<RiskBand, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }

// every case still waiting for a unit first, since those are the dispatcher's to act on; then most urgent; then
// the longest waiting
function byUrgency(a: CaseInfo, b: CaseInfo): number {
  const waiting = (c: CaseInfo) => (c.status === 'ALERTED' ? 0 : 1)
  return waiting(a) - waiting(b) || URGENCY[a.band] - URGENCY[b.band] || a.openedAt.localeCompare(b.openedAt)
}

/**
 * The control room: the dispatcher's overview. A strip of the numbers that matter, the live map, the open cases
 * most urgent first (its NEWS2, how long it has waited, which unit is on it), the alerts, and the fleet. A case
 * picked in the list, the map or an alert is marked on both and opens in a drawer along the map's right edge; Esc
 * closes it. The case list and the fleet each have a search box. Neutral by design: colour appears only where
 * something needs attention (urgency, a critical case left waiting, a new alert).
 * The header names the sections and jumps to them.
 */
export function ControlRoomPage() {
  const { snapshot, connected } = useLiveSnapshot()
  const [picked, setPicked] = useState<string | null>(null)
  // a picked case that has since closed is simply no longer picked
  const selectedCase = snapshot?.openCases.find((c) => c.id === picked) ?? null
  const selected = selectedCase ? selectedCase.id : null
  const alerts = useAlerts(snapshot)
  // the card for the marker or fleet row under the mouse
  const card = useHoverCard()
  // the header's section links scroll to a section and mark it
  const [at, setAt] = useState<string | null>(null)
  // Esc closes the case drawer
  useEffect(() => {
    if (!picked) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picked])
  const jump = (id: string) => {
    setAt(id)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById(id)?.closest('section')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <AppShell app="Control room" wide headerEnd={<ConnectionBadge connected={connected} />} sections={[
      { label: 'Map', icon: <MapIcon size={14} aria-hidden="true" />, onClick: () => jump('city-map'), on: at === 'city-map' },
      { label: 'Alerts', icon: <Bell size={14} aria-hidden="true" />, onClick: () => jump('alerts-title'), on: at === 'alerts-title',
        badge: alerts.alerts.length },
      { label: 'Cases', icon: <List size={14} aria-hidden="true" />, onClick: () => jump('queue-title'), on: at === 'queue-title' },
      { label: 'Fleet', icon: <Truck size={14} aria-hidden="true" />, onClick: () => jump('fleet-title'), on: at === 'fleet-title' },
    ]}>
      <div className={styles.pageHeader}>
        <h1>Control room</h1>
        {snapshot
          ? <Summary snapshot={snapshot} />
          : <p className={styles.subtitle}>Every open case and unit in Bengaluru, updated every second.</p>}
      </div>
      {!snapshot && (
        <section className={styles.panel}>
          <div className={styles.empty}>
            <Radio size={22} className={styles.emptyIcon} aria-hidden="true" />
            <strong>Connecting to the live feed</strong>
            <span>The picture appears within a second of connecting.</span>
          </div>
        </section>
      )}
      {snapshot && (
        <>
          <div className={styles.mapGrid}>
            <div className={`${styles.stack} ${styles.mapSide}`}>
              <section id="city-map" className={`${styles.panel} ${styles.mapPanel}`} aria-label="City map">
                <LiveMap snapshot={snapshot} selectedCaseId={selected} onSelectCase={setPicked}
                         onHover={(kind, id, element) => {
                           if (element) {
                             card.show({ kind, id, anchor: anchorOf(element) })
                           } else {
                             card.hide(id)          // only this marker's card: it may have been removed meanwhile
                           }
                         }} />
              </section>
              {/* here so that on a wide screen it can lie over the map, not the queue */}
              {selectedCase && (
                <CaseDetail snapshot={snapshot} openCase={selectedCase} onClose={() => setPicked(null)} />
              )}
            </div>
            <div className={styles.stack}>
              <AlertsPanel alerts={alerts.alerts} onAcknowledge={alerts.acknowledge}
                           onAcknowledgeAll={alerts.acknowledgeAll} onSelectCase={setPicked} />
              <Queue snapshot={snapshot} selected={selected} onSelect={setPicked} />
              <Fleet snapshot={snapshot} onHover={(t) => (t ? card.show(t) : card.hide())} />
            </div>
          </div>
          {card.target && (
            <HoverCard target={card.target} snapshot={snapshot} onEnter={card.keep} onLeave={() => card.hide()} />
          )}
        </>
      )}
    </AppShell>
  )
}

// the city in one line, what needs a dispatcher first; a number that needs attention is in the alarm colour
function Summary({ snapshot }: { snapshot: LiveSnapshot }) {
  const count = <T,>(list: T[], test: (item: T) => boolean) => list.filter(test).length
  const critical = count(snapshot.openCases, (c) => c.band === 'CRITICAL')
  const awaiting = count(snapshot.openCases, (c) => c.status === 'ALERTED')
  const ambulances = snapshot.units.filter((u) => isAmbulance(u.type))
  const others = snapshot.units.filter((u) => !isAmbulance(u.type))
  const free = (units: typeof snapshot.units) => count(units, (u) => u.status === 'AVAILABLE')
  const riding = count(snapshot.activeTrips, (t) => t.status === 'TRANSPORTING')
  return (
    <p className={styles.summary} aria-label="City summary">
      <span data-alarm={critical > 0 || undefined}>{critical} critical</span>,{' '}
      <span data-alarm={awaiting > 0 || undefined}>{awaiting} awaiting a unit</span>,{' '}
      {snapshot.openCases.length} open cases, {free(ambulances)} of {ambulances.length} ambulances free,{' '}
      {others.length > 0 && `${free(others)} of ${others.length} nurses and doctors free, `}{riding} to hospital.
    </p>
  )
}

const count = (cases: CaseInfo[], band: RiskBand) => cases.filter((c) => c.band === band).length

function Queue({ snapshot, selected, onSelect }: {
  snapshot: LiveSnapshot
  selected: string | null
  onSelect: (caseId: string) => void
}) {
  const [query, setQuery] = useState('')
  const [band, setBand] = useState<RiskBand | null>(null)
  const search = useRef<HTMLInputElement>(null)
  // the case's own unit first, then the ones supporting it
  const unitsOf = (caseId: string) => snapshot.activeTrips.filter((t) => t.caseId === caseId)
    .sort((a, b) => (a.role === 'PRIMARY' ? 0 : 1) - (b.role === 'PRIMARY' ? 0 : 1))
    .map((t) => plate(t.unitId))
  const all = [...snapshot.openCases].sort(byUrgency)
  // while the pointer or focus is on the table its rows keep their places, so a click lands on the case that was
  // aimed at; a case that came in meanwhile waits behind a line above the rows, and the order catches up on leaving
  const [held, setHeld] = useState<string[] | null>(null)
  const live = new Map(all.map((c) => [c.id, c]))
  const ordered = held ? held.flatMap((id) => live.get(id) ?? []) : all
  const fresh = held ? all.filter((c) => !held.includes(c.id)) : []
  const hold = () => setHeld((h) => h ?? all.map((c) => c.id))
  const cases = ordered.filter((c) => (band === null || c.band === band) && matches(query, c.patientName, c.patientId, ...unitsOf(c.id)))
  const bands = (Object.keys(URGENCY) as RiskBand[]).filter((b) => all.some((c) => c.band === b))

  // the keyboard: j and k step through the cases as listed (opening each), / goes to the search box
  const step = useRef<(key: string) => boolean>(() => false)
  useEffect(() => {
    step.current = (key) => {
      if (key === '/') {
        search.current?.focus()
        return true
      }
      if ((key !== 'j' && key !== 'k') || cases.length === 0) return false
      const at = cases.findIndex((c) => c.id === selected)
      const next = at === -1 ? 0 : Math.min(cases.length - 1, Math.max(0, at + (key === 'j' ? 1 : -1)))
      onSelect(cases[next].id)
      return true
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (step.current(e.key)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <section className={styles.panel} aria-labelledby="queue-title">
      <div className={styles.panelHead}>
        <h2 id="queue-title">Open cases</h2>
        <span className={styles.count}>{all.length}</span>
        <span className={styles.panelMeta}>Needing a unit first, then most urgent. {NEWS2_BANDS} <kbd>j</kbd> <kbd>k</kbd> to step, <kbd>/</kbd> to search</span>
        <input ref={search} type="search" className={styles.search} value={query} onChange={(e) => setQuery(e.target.value)}
               placeholder="Patient or unit" aria-label="Search open cases" />
      </div>
      {bands.length > 1 && (
        <div className={styles.filters} role="group" aria-label="Show only">
          <button type="button" aria-pressed={band === null} onClick={() => setBand(null)}>All {all.length}</button>
          {bands.map((b) => (
            <button key={b} type="button" aria-pressed={band === b} data-band={b} onClick={() => setBand(band === b ? null : b)}>
              {BAND[b]} {count(all, b)}
            </button>
          ))}
        </div>
      )}
      {all.length > 0 && cases.length === 0 && (
        <div className={styles.empty}><span>{query.trim() ? `No open case matches "${query.trim()}".` : 'No open case at this urgency.'}</span></div>
      )}
      {all.length === 0 && (
        <div className={styles.empty}>
          <CircleCheck size={22} className={styles.emptyIcon} aria-hidden="true" />
          <strong>No open cases</strong>
          <span>A case opens here the moment a patient's readings cross a warning level.</span>
        </div>
      )}
      {cases.length > 0 && (
        <div onPointerEnter={hold} onPointerLeave={() => setHeld(null)} onFocus={hold}
             onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(null) }}>
        {fresh.length > 0 && (
          <button type="button" className={styles.freshCases} data-critical={fresh.some((c) => c.band === 'CRITICAL') || undefined}
                  onClick={() => setHeld(all.map((c) => c.id))}>
            {fresh.length === 1 ? '1 new case, show it' : `${fresh.length} new cases, show them`}
          </button>
        )}
        <table className={`${styles.table} ${styles.tight}`}>
          <thead>
            <tr>
              <th>Priority</th>
              <th>Patient</th>
              <th className={styles.hideBelowWide}>Status</th>
              <th>Unit</th>
              <th className={styles.right}>Waiting</th>
            </tr>
          </thead>
          <tbody>
            {cases.map((c) => {
              const units = unitsOf(c.id)
              const waited = minutesBetween(c.openedAt, snapshot.at)
              const late = c.band === 'CRITICAL' && c.status === 'ALERTED' && waited >= LATE_MINUTES
              return (
                <tr key={c.id} onClick={() => onSelect(c.id)}
                    className={`${styles.clickable} ${c.band === 'CRITICAL' ? styles.critical : ''} ${
                      c.id === selected ? styles.selectedRow : ''}`}>
                  <td>
                    <span className={styles.priority}>
                      <TriageTag band={c.band} waiting={c.status === 'ALERTED'} />
                      <News2Chip patientId={c.patientId} />
                    </span>
                  </td>
                  <td>
                    <button type="button" className={`${styles.rowButton} ${styles.strong}`}
                            aria-pressed={c.id === selected}>
                      {c.patientName ?? c.patientId}
                    </button>
                    {c.age !== null && <span className={styles.detail}>{ageSex(c.age, c.sex)}</span>}
                  </td>
                  <td className={styles.hideBelowWide}>{caseStatus(c, snapshot.activeTrips)}</td>
                  <td>
                    {units.length === 0 && (c.status === 'ALERTED'
                      ? <span className={styles.needsUnit}>Needs a unit</span>
                      : <span className={styles.muted}>{CASE_STATUS[c.status]}</span>)}
                    {units.length > 0 && <span className={styles.strong}>{units[0]}</span>}
                    {units.length > 1 && (
                      <span className={styles.detail} title={`Supported by ${units.slice(1).join(', ')}`}
                            aria-label={`and ${units.slice(1).join(', ')} supporting`}>+{units.length - 1}</span>
                    )}
                  </td>
                  <td className={styles.right} title="Waiting since the case opened">
                    <span className={`${styles.time} ${late ? styles.late : ''}`}>
                      {waited}<span className={styles.timeUnit}>min</span>
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        </div>
      )}
    </section>
  )
}

// hovering or focusing a row shows that unit's card next to it
function Fleet({ snapshot, onHover }: { snapshot: LiveSnapshot; onHover: (target: HoverTarget | null) => void }) {
  const order = { ASSIGNED: 0, AVAILABLE: 1, OFFLINE: 2 }
  const [query, setQuery] = useState('')
  const units = [...snapshot.units]
    .sort((a, b) => order[a.status] - order[b.status] || a.id.localeCompare(b.id))
    .filter((u) => matches(query, plate(u.id), UNIT_TYPE[u.type], u.driverName))
  const tally = (status: keyof typeof order) => snapshot.units.filter((u) => u.status === status).length
  const freeAmbulances = snapshot.units.filter((u) => u.status === 'AVAILABLE' && isAmbulance(u.type)).length
  return (
    <section className={styles.panel} aria-labelledby="fleet-title">
      <div className={styles.panelHead}>
        <h2 id="fleet-title">Fleet</h2>
        <span className={styles.count}>{snapshot.units.length}</span>
        <span className={styles.panelMeta}>{tally('ASSIGNED')} on a trip, {tally('AVAILABLE')} free ({freeAmbulances} ambulance{freeAmbulances === 1 ? '' : 's'}), {tally('OFFLINE')} offline</span>
        <input type="search" className={styles.search} value={query} onChange={(e) => setQuery(e.target.value)}
               placeholder="Unit, type or driver" aria-label="Search the fleet" />
      </div>
      <table className={`${styles.table} ${styles.compact}`}>
        <thead>
          <tr>
            <th>Unit</th>
            <th>Type</th>
            <th>Driver</th>
            <th className={styles.right}>Status</th>
          </tr>
        </thead>
        <tbody>
          {units.map((u) => (
            <tr key={u.id} tabIndex={0} className={styles.hoverable}
                onMouseEnter={(e) => onHover({ kind: 'unit', id: u.id, anchor: anchorOf(e.currentTarget) })}
                onMouseLeave={() => onHover(null)}
                onFocus={(e) => onHover({ kind: 'unit', id: u.id, anchor: anchorOf(e.currentTarget) })}
                onBlur={() => onHover(null)}>
              <td className={styles.strong}>{plate(u.id)}</td>
              <td>{UNIT_TYPE[u.type]}</td>
              <td>{u.driverName ?? <span className={styles.muted}>None</span>}</td>
              <td className={styles.right}>
                <span className={styles.dotCell}>
                  <span className={`${styles.dot} ${u.status === 'ASSIGNED' ? styles.dotBusy
                    : u.status === 'OFFLINE' ? styles.dotOff : ''}`} aria-hidden="true" />
                  {u.status === 'ASSIGNED' ? 'On a trip' : u.status === 'AVAILABLE' ? 'Free' : 'Offline'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
