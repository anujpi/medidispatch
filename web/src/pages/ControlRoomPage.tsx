import { useEffect, useState } from 'react'
import { Bell, CircleCheck, List, Map as MapIcon, Radio, Truck } from 'lucide-react'
import type { CaseInfo, LiveSnapshot, RiskBand } from '../api/types'
import { useLiveSnapshot } from '../api/useLiveSnapshot'
import { AppShell } from '../components/AppShell'
import { ConnectionBadge } from '../components/ConnectionBadge'
import { TriageTag } from '../components/TriageTag'
import { CASE_STATUS, UNIT_TYPE, ageSex, minutesBetween, plate } from '../labels'
import { LiveMap } from '../map/LiveMap'
import { AlertsPanel } from '../control/AlertsPanel'
import { CaseDetail } from '../control/CaseDetail'
import { HoverCard } from '../control/HoverCard'
import { News2Chip } from '../control/News2Chip'
import { anchorOf, useHoverCard, type HoverTarget } from '../control/hoverState'
import { LATE_MINUTES, useAlerts } from '../control/alerts'
import styles from './pages.module.css'

// the dock's tiles in the theme's quiet ink: in the control room colour means attention, so only the alert badge has it
const CALM = 'var(--text-2)'

/** Does a search box's text match any of these words (a name, an id, a unit plate)? Empty matches everything. */
function matches(query: string, ...words: (string | null)[]): boolean {
  const q = query.trim().toLowerCase()
  return q === '' || words.some((w) => w !== null && w.toLowerCase().includes(q))
}

const URGENCY: Record<RiskBand, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }

// most urgent first; within a band, a case still waiting for a unit before one already served; then the longest waiting
function byUrgency(a: CaseInfo, b: CaseInfo): number {
  const waiting = (c: CaseInfo) => (c.status === 'ALERTED' ? 0 : 1)
  return URGENCY[a.band] - URGENCY[b.band] || waiting(a) - waiting(b) || a.openedAt.localeCompare(b.openedAt)
}

/**
 * The control room: the dispatcher's overview. A strip of the numbers that matter, the live map, the open cases
 * most urgent first (its NEWS2, how long it has waited, which unit is on it), the alerts, and the fleet. A case
 * picked in the list, the map or an alert is marked on both and opens in a drawer along the map's right edge; Esc
 * closes it. The case list and the fleet each have a search box. Neutral by design: colour appears only where
 * something needs attention (urgency, a critical case left waiting, a new alert), the dock included.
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
  // the dock scrolls to a section and marks it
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
    <AppShell app="Control room" wide headerEnd={<ConnectionBadge connected={connected} />} dock={[
      { label: 'City map', icon: <MapIcon size={24} aria-hidden="true" />, onClick: () => jump('city-map'), on: at === 'city-map', tone: CALM },
      { label: 'Alerts', icon: <Bell size={24} aria-hidden="true" />, onClick: () => jump('alerts-title'), on: at === 'alerts-title', tone: CALM,
        badge: alerts.alerts.length },
      { label: 'Open cases', icon: <List size={24} aria-hidden="true" />, onClick: () => jump('queue-title'), on: at === 'queue-title', tone: CALM },
      { label: 'Fleet', icon: <Truck size={24} aria-hidden="true" />, onClick: () => jump('fleet-title'), on: at === 'fleet-title', tone: CALM },
    ]}>
      <div className={styles.pageHeader}>
        <h1>Control room</h1>
        <p className={styles.subtitle}>Every open case and unit in Bengaluru, updated every second.</p>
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
          <Metrics snapshot={snapshot} />
          <div className={styles.mapGrid}>
            <div className={styles.stack}>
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
              <Fleet snapshot={snapshot} onHover={(t) => (t ? card.show(t) : card.hide())} />
            </div>
            <div className={styles.stack}>
              <AlertsPanel alerts={alerts.alerts} onAcknowledge={alerts.acknowledge}
                           onAcknowledgeAll={alerts.acknowledgeAll} onSelectCase={setPicked} />
              <Queue snapshot={snapshot} selected={selected} onSelect={setPicked} />
            </div>
          </div>
          {selectedCase && (
            <CaseDetail snapshot={snapshot} openCase={selectedCase} onClose={() => setPicked(null)} />
          )}
          {card.target && (
            <HoverCard target={card.target} snapshot={snapshot} onEnter={card.keep} onLeave={() => card.hide()} />
          )}
        </>
      )}
    </AppShell>
  )
}

function Metrics({ snapshot }: { snapshot: LiveSnapshot }) {
  const count = <T,>(list: T[], test: (item: T) => boolean) => list.filter(test).length
  const critical = count(snapshot.openCases, (c) => c.band === 'CRITICAL')
  const awaiting = count(snapshot.openCases, (c) => c.status === 'ALERTED')
  return (
    <div className={styles.metrics} aria-label="City summary">
      <Metric label="Open cases" value={snapshot.openCases.length} />
      <Metric label="Critical" value={critical} alarm={critical > 0} />
      <Metric label="Awaiting a unit" value={awaiting} alarm={awaiting > 0} />
      <Metric label="Units free" value={count(snapshot.units, (u) => u.status === 'AVAILABLE')}
              of={snapshot.units.length} />
      <Metric label="To hospital" value={count(snapshot.activeTrips, (t) => t.status === 'TRANSPORTING')} />
    </div>
  )
}

function Metric({ label, value, of, alarm }: { label: string; value: number; of?: number; alarm?: boolean }) {
  return (
    <div className={`${styles.metric} ${alarm ? styles.metricAlarm : ''}`}>
      <span className={styles.metricLabel}>{label}</span>
      <span className={styles.metricValue}>
        {value}
        {of !== undefined && <span className={styles.metricOf}>of {of}</span>}
      </span>
    </div>
  )
}

function Queue({ snapshot, selected, onSelect }: {
  snapshot: LiveSnapshot
  selected: string | null
  onSelect: (caseId: string) => void
}) {
  const [query, setQuery] = useState('')
  // the case's own unit first, then the ones supporting it
  const unitsOf = (caseId: string) => snapshot.activeTrips.filter((t) => t.caseId === caseId)
    .sort((a, b) => (a.role === 'PRIMARY' ? 0 : 1) - (b.role === 'PRIMARY' ? 0 : 1))
    .map((t) => plate(t.unitId))
  const all = [...snapshot.openCases].sort(byUrgency)
  const cases = all.filter((c) => matches(query, c.patientName, c.patientId, ...unitsOf(c.id)))
  return (
    <section className={styles.panel} aria-labelledby="queue-title">
      <div className={styles.panelHead}>
        <h2 id="queue-title">Open cases</h2>
        <span className={styles.count}>{all.length}</span>
        <span className={styles.panelMeta}>Most urgent first</span>
        <input type="search" className={styles.search} value={query} onChange={(e) => setQuery(e.target.value)}
               placeholder="Patient or unit" aria-label="Search open cases" />
      </div>
      {all.length > 0 && cases.length === 0 && (
        <div className={styles.empty}><span>No open case matches "{query.trim()}".</span></div>
      )}
      {all.length === 0 && (
        <div className={styles.empty}>
          <CircleCheck size={22} className={styles.emptyIcon} aria-hidden="true" />
          <strong>No open cases</strong>
          <span>A case opens here the moment a patient's readings cross a warning level.</span>
        </div>
      )}
      {cases.length > 0 && (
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
                  <td className={styles.hideBelowWide}>{CASE_STATUS[c.status]}</td>
                  <td>
                    {units.length === 0 && <span className={styles.muted}>Awaiting unit</span>}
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
  return (
    <section className={styles.panel} aria-labelledby="fleet-title">
      <div className={styles.panelHead}>
        <h2 id="fleet-title">Fleet</h2>
        <span className={styles.count}>{snapshot.units.length}</span>
        <input type="search" className={styles.search} value={query} onChange={(e) => setQuery(e.target.value)}
               placeholder="Unit, type or driver" aria-label="Search the fleet" />
      </div>
      <table className={`${styles.table} ${styles.compact}`}>
        <thead>
          <tr>
            <th>Unit</th>
            <th>Type</th>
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
