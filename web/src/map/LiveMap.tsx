import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Maximize } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { LiveSnapshot } from '../api/types'
import { contactProblem, unitProblem } from '../control/contact'
import { SHAPE } from '../control/shapes'
import { BAND, UNIT_TYPE, clockTime, plate } from '../labels'
import css from './map.module.css'
import { ahead, sharedLeg, type LatLon } from './routes'
import { TILE_CREDIT, TILE_MAX_NATIVE_ZOOM, tileUrl } from './tiles'

const BENGALURU: LatLon = [12.97, 77.59]
const CROSS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 1h5v4.5H15v5h-4.5V15h-5v-4.5H1v-5h4.5z"/></svg>'

/** One thing to show as a marker: where, how it looks (CSS classes), its size, and its hover text. */
interface Spot {
  id: string
  at: LatLon
  look: string
  size: number
  tip: string
  html?: string
  /** words beside the marker, set as text */
  label?: string
  /** the label is a unit id: drawn like its number plate */
  plate?: boolean
  z: number
}

/** A round area drawn on the map: a road closure, a jam, or the one being added. */
export interface Area {
  id: string
  at: LatLon
  radius: number
  look: 'closed' | 'slow' | 'draft'
  label: string
}

/** What a marker stands for, so the page knows which hover card to show. */
export type MarkerKind = 'unit' | 'facility' | 'case'

/** Called when the mouse goes over a marker (with its element) or leaves it (null). */
export type Hover = (kind: MarkerKind, id: string, element: HTMLElement | null) => void

interface Shown {
  marker: L.Marker
  look: string
}

/** Everything on the map, kept between snapshots so markers move instead of being redrawn. */
interface Drawn {
  map: L.Map
  facilities: Map<string, Shown>
  cases: Map<string, Shown>
  units: Map<string, Shown>
  lines: Map<string, L.Polyline>
  fitted: boolean
  panned: string | null
  areas: L.LayerGroup
  pins: L.LayerGroup
  /** everything there was at first sight, for the City button */
  bounds?: L.LatLngBounds
}


/**
 * The live city on a map: hospitals and clinics as crosses (faded on diversion), each open case as a dot in its
 * urgency's colour (pulsing while it waits for a unit), units away from base as small squares (filled while on a
 * trip; a free unit parked at its base is counted in the base's hover text instead), and each
 * trip's road still ahead. Clicking a case selects it; selecting one elsewhere brings it into view.
 */
export function LiveMap({ snapshot, selectedCaseId, onSelectCase, onHover, candidates, chosen, areas, onPoint, frozen }: {
  snapshot: LiveSnapshot
  selectedCaseId: string | null
  onSelectCase: (caseId: string) => void
  /** the mouse is over a marker (its element), or has left it (null); without it, markers show a plain tooltip */
  onHover?: Hover
  /** while sending: the units on offer, numbered in this order and joined to the selected patient */
  candidates?: string[]
  chosen?: string | null
  areas?: Area[]
  /** a click on the map itself, for placing something */
  onPoint?: (at: LatLon) => void
  /** the picture has stopped updating: drawn grey */
  frozen?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const drawn = useRef<Drawn | null>(null)
  const select = useRef(onSelectCase)
  const hover = useRef(onHover)
  const point = useRef(onPoint)

  useEffect(() => {
    select.current = onSelectCase
    hover.current = onHover
    point.current = onPoint
  })

  // the map itself: made once, its base map following the theme
  useEffect(() => {
    const map = L.map(box.current!, { zoomSnap: 0.5 }).setView(BENGALURU, 12)
    const tiles = L.tileLayer(tileUrl(), { maxZoom: 19, maxNativeZoom: TILE_MAX_NATIVE_ZOOM, attribution: TILE_CREDIT }).addTo(map)
    const themeWatch = new MutationObserver(() => {
      tiles.setUrl(tileUrl())
    })
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    map.on('click', (e) => point.current?.([e.latlng.lat, e.latlng.lng]))
    // a strip appearing above changes the map's height without the window changing
    const sizeWatch = window.ResizeObserver ? new ResizeObserver(() => map.invalidateSize()) : null
    sizeWatch?.observe(box.current!)
    drawn.current = {
      map, facilities: new Map(), cases: new Map(), units: new Map(), lines: new Map(),
      fitted: false, panned: null, areas: L.layerGroup().addTo(map), pins: L.layerGroup().addTo(map),
    }
    return () => {
      themeWatch.disconnect()
      sizeWatch?.disconnect()
      map.remove()
      drawn.current = null
    }
  }, [])

  // every snapshot: move, add and remove what changed
  useEffect(() => {
    if (drawn.current) {
      const hovering = hover.current
        ? (kind: MarkerKind, id: string, element: HTMLElement | null) => hover.current?.(kind, id, element)
        : undefined
      draw(drawn.current, snapshot, selectedCaseId, (id) => select.current(id), hovering, candidates)
      drawPins(drawn.current, snapshot, selectedCaseId, candidates ?? [], chosen ?? null)
    }
  }, [snapshot, selectedCaseId, candidates, chosen])

  useEffect(() => {
    if (drawn.current) drawAreas(drawn.current.areas, areas ?? [])
  }, [areas])

  return (
    <div className={`${css.wrap} ${frozen ? css.frozen : ''}`}>
      <div ref={box} className={css.map} />
      <button type="button" className={css.city} onClick={() => drawn.current && fitAll(drawn.current)}>
        <Maximize size={14} aria-hidden="true" />City
      </button>
      <details className={css.key} open={window.matchMedia?.('(min-width: 1100px)').matches || undefined}>
        <summary>Key</summary>
        <ul>
          <li><span className={`${css.facility} ${css.keyCross}`}><svg viewBox="0 0 16 16"><path d="M5.5 1h5v4.5H15v5h-4.5V15h-5v-4.5H1v-5h4.5z" /></svg></span>Hospital</li>
          <li><span className={`${css.unit} ${css.keyUnit}`} />Free unit</li>
          <li><span className={`${css.unit} ${css.busy} ${css.keyUnit}`} />Unit on a trip</li>
          <li><span className={`${css.unit} ${css.offline} ${css.keyUnit}`} />Offline</li>
          <li><span className={`${css.unit} ${css.lost} ${css.keyUnit} ${css.keyLost}`} />Out of contact</li>
          <li><span className={`${css.case} ${css.CRITICAL} ${css.keyDot}`}><Shape band="CRITICAL" /></span>Critical patient</li>
          <li><span className={`${css.case} ${css.HIGH} ${css.keyDot}`}><Shape band="HIGH" /></span>High</li>
          <li><span className={`${css.case} ${css.MEDIUM} ${css.keyDot}`}><Shape band="MEDIUM" /></span>Medium</li>
          <li><span className={`${css.case} ${css.LOW} ${css.keyDot}`}><Shape band="LOW" /></span>Low</li>
          <li><b className={`${css.label} ${css.plateLabel} ${css.keyPlate}`}>ALS 4</b>Ambulance or crew</li>
          <li><span className={`${css.case} ${css.HIGH} ${css.keyDot} ${css.keyRing}`} />Ring: waiting for a unit</li>
          <li><span className={`${css.keyDot} ${css.keyClosed}`} />Road closed</li>
          <li><span className={`${css.keyDot} ${css.keySlow}`} />Traffic jam</li>
        </ul>
      </details>
    </div>
  )
}

function Shape({ band }: { band: keyof typeof SHAPE }) {
  return <svg viewBox="-12 -12 24 24" aria-hidden="true"><path d={SHAPE[band]} /></svg>
}

// the whole city in view: hospitals, units and patients
function fitAll(d: Drawn) {
  if (d.bounds) d.map.fitBounds(d.bounds, { padding: [32, 32], maxZoom: 13 })
}

function draw(d: Drawn, s: LiveSnapshot, selectedCaseId: string | null, onSelect: (id: string) => void,
              onHover?: Hover, candidates?: string[]) {
  // free units parked at their own base are not drawn (they would sit on its cross); the base says how many
  const facilityById = new Map(s.facilities.map((f) => [f.id, f]))
  const parked = new Map<string, number>()
  const parkedUnits = new Set<string>()
  for (const u of s.units) {
    const base = facilityById.get(u.baseId ?? '')
    if (u.status === 'AVAILABLE' && !candidates?.includes(u.id) && base && near(u.latitude, u.longitude, base.latitude, base.longitude)) {
      parkedUnits.add(u.id)
      parked.set(base.id, (parked.get(base.id) ?? 0) + 1)
    }
  }

  const facilitySpots: Spot[] = []
  for (const f of s.facilities) {
    const free = parked.get(f.id) ?? 0
    const hospital = f.kind === 'HOSPITAL'
    facilitySpots.push({
      id: f.id, at: [f.latitude, f.longitude], size: hospital ? 18 : 12, html: CROSS, z: 0,
      look: `${css.facility} ${f.accepting ? '' : css.diverted}`,
      tip: f.name + (f.accepting ? '' : ' (on diversion)')
        + (free === 0 ? '' : free === 1 ? ', 1 unit free here' : `, ${free} units free here`),
    })
  }
  place(d.map, d.facilities, facilitySpots, undefined, onHover && { kind: 'facility', fire: onHover })

  const caseSpots: Spot[] = []
  for (const c of s.openCases) {
    const selected = c.id === selectedCaseId
    caseSpots.push({
      id: c.id, at: [c.latitude, c.longitude], size: selected ? 24 : 18,
      html: `<svg viewBox="-12 -12 24 24"><path d="${SHAPE[c.band]}"/></svg>`,
      label: selected || c.status === 'ALERTED' ? `${c.patientName ?? c.patientId}, ${BAND[c.band]}` : undefined,
      z: (selected ? 2000 : 1000) + (c.band === 'CRITICAL' ? 100 : 0),
      look: `${css.case} ${css[c.band]} ${c.status === 'ALERTED' ? css.waiting : ''} ${selected ? css.selected : ''}`,
      tip: `${c.patientName ?? c.patientId}, ${BAND[c.band]}`,
    })
  }
  place(d.map, d.cases, caseSpots, onSelect, onHover && { kind: 'case', fire: onHover })

  const unitSpots: Spot[] = []
  for (const u of s.units) {
    if (parkedUnits.has(u.id)) {
      continue
    }
    const state = u.status === 'ASSIGNED' ? css.busy : u.status === 'OFFLINE' ? css.offline : ''
    // a crew out of contact is ringed, and its label says in words what is wrong
    const problem = unitProblem(s, u.id)
    const lost = !problem ? null
      : problem.kind === 'silent' ? `${plate(u.id)} last heard here, ${clockTime(u.lastSeenAt!)}`
      : `${plate(u.id)}, ${problem.short}`
    unitSpots.push({
      id: u.id, at: [u.latitude, u.longitude], size: 12, z: lost ? 600 : 500,
      look: `${css.unit} ${state} ${lost ? css.lost : ''}`,
      label: lost ?? (u.status === 'AVAILABLE' ? undefined : plate(u.id)), plate: !lost,
      tip: lost ?? `${plate(u.id)}, ${UNIT_TYPE[u.type]}`,
    })
  }
  place(d.map, d.units, unitSpots, undefined, onHover && { kind: 'unit', fire: onHover })

  drawTrips(d, s)

  // zoom once to everything there is: hospitals, units and patients
  if (!d.fitted && s.facilities.length > 0) {
    const everything: LatLon[] = []
    for (const one of [...s.facilities, ...s.units, ...s.openCases]) {
      everything.push([one.latitude, one.longitude])
    }
    d.bounds = L.latLngBounds(everything)
    d.map.invalidateSize()
    fitAll(d)
    d.fitted = true
  }

  // a case selected (in the list or here) is brought into view, once
  if (selectedCaseId !== d.panned) {
    d.panned = selectedCaseId
    const c = s.openCases.find((one) => one.id === selectedCaseId)
    if (c) {
      d.map.panInside([c.latitude, c.longitude], { padding: [60, 60] })
    }
  }
}

// one line per trip leg: the road still ahead of the unit, to the patient or (while transporting) to the hospital
function drawTrips(d: Drawn, s: LiveSnapshot) {
  const units = new Map(s.units.map((u) => [u.id, u]))
  const cases = new Map(s.openCases.map((c) => [c.id, c]))
  const facilities = new Map(s.facilities.map((f) => [f.id, f]))
  const seen = new Set<string>()

  for (const t of s.activeTrips) {
    const toHospital = t.status === 'TRANSPORTING'
    const unit = units.get(t.unitId)
    const target = toHospital ? facilities.get(t.hospitalId ?? '') : cases.get(t.caseId)
    if (!unit || !target) {
      continue
    }
    // the role is part of the key: a backup that takes over is drawn as the main unit
    const key = t.id + '|' + t.role + (toHospital ? '|hospital' : '|patient')
    seen.add(key)
    const from: LatLon = [unit.latitude, unit.longitude]
    const to: LatLon = [target.latitude, target.longitude]
    const points = ahead(sharedLeg(key, from, to), from, to)
    let line = d.lines.get(key)
    if (line) {
      line.setLatLngs(points)
    } else {
      const look = `${css.trip} ${toHospital ? css.toHospital : ''} ${t.role === 'SUPPORT' ? css.support : t.role === 'BACKUP' ? css.backup : ''}`
      line = L.polyline(points, { className: look, interactive: false }).addTo(d.map)
      d.lines.set(key, line)
    }
    // Leaflet keeps a path's class from when it was made, so the mark is put on and taken off the element itself
    line.getElement()?.classList.toggle(css.lostLine, contactProblem(s, t) !== null)
  }

  for (const [key, line] of d.lines) {
    if (!seen.has(key)) {          // the leg is over
      line.remove()
      d.lines.delete(key)
    }
  }
}

// the numbered pins of the units on offer, each joined to the patient; redrawn whole, there are only a few
function drawPins(d: Drawn, s: LiveSnapshot, caseId: string | null, candidates: string[], chosen: string | null) {
  d.pins.clearLayers()
  const c = s.openCases.find((one) => one.id === caseId)
  if (!c) return
  candidates.forEach((id, i) => {
    const u = s.units.find((one) => one.id === id)
    if (!u) return
    const on = id === chosen
    L.polyline([[u.latitude, u.longitude], [c.latitude, c.longitude]],
      { className: `${css.offer} ${on ? css.offerOn : ''}`, interactive: false }).addTo(d.pins)
    L.marker([u.latitude, u.longitude], {
      keyboard: false, zIndexOffset: 3000,
      icon: L.divIcon({ className: `${css.pin} ${on ? css.pinOn : ''}`, iconSize: [24, 24], html: String(i + 1) }),
    }).addTo(d.pins)
  })
}

function drawAreas(layer: L.LayerGroup, areas: Area[]) {
  layer.clearLayers()
  for (const a of areas) {
    L.circle(a.at, { radius: a.radius, className: css[a.look], interactive: false })
      .bindTooltip(text(a.label), { permanent: a.label !== '', direction: 'bottom' }).addTo(layer)
  }
}

// adds, moves, restyles and removes markers so the map shows exactly these spots
function place(map: L.Map, shown: Map<string, Shown>, spots: Spot[], onClick?: (id: string) => void,
               hover?: { kind: MarkerKind; fire: Hover }) {
  const seen = new Set<string>()
  for (const spot of spots) {
    seen.add(spot.id)
    const existing = shown.get(spot.id)
    if (!existing) {
      const marker = L.marker(spot.at, { icon: icon(spot), keyboard: false, zIndexOffset: spot.z }).addTo(map)
      if (hover) {
        // the page shows a hover card instead of a tooltip
        marker.on('mouseover', () => hover.fire(hover.kind, spot.id, marker.getElement() ?? null))
        marker.on('mouseout', () => hover.fire(hover.kind, spot.id, null))
      } else {
        marker.bindTooltip(text(spot.tip), { direction: 'top', offset: [0, -spot.size / 2] })
      }
      if (onClick) {
        marker.on('click', () => {
          hover?.fire(hover.kind, spot.id, null)
          onClick(spot.id)
        })
      }
      shown.set(spot.id, { marker, look: looks(spot) })
      continue
    }
    existing.marker.setLatLng(spot.at)
    if (!hover) {
      existing.marker.setTooltipContent(text(spot.tip))
    }
    if (existing.look !== looks(spot)) {      // only rebuild the icon when it changes, so hovering is not lost
      existing.marker.setIcon(icon(spot))
      existing.marker.setZIndexOffset(spot.z)
      existing.look = looks(spot)
    }
  }
  for (const [id, one] of shown) {
    if (!seen.has(id)) {
      // gone while the mouse may be on it (no "mouse left" will come): close its card
      hover?.fire(hover.kind, id, null)
      one.marker.remove()
      shown.delete(id)
    }
  }
}

// within about 100 m: a unit this close to its base is parked there
function near(lat1: number, lon1: number, lat2: number, lon2: number): boolean {
  return Math.abs(lat1 - lat2) < 0.001 && Math.abs(lon1 - lon2) < 0.001
}

const looks = (spot: Spot) => spot.look + '|' + (spot.label ?? '')

function icon(spot: Spot): L.DivIcon {
  const inside = document.createElement('span')
  inside.innerHTML = spot.html ?? ''          // our own shapes only
  if (spot.label) {
    const label = document.createElement('b')
    label.className = spot.plate ? `${css.label} ${css.plateLabel}` : css.label
    label.textContent = spot.label
    inside.append(label)
  }
  return L.divIcon({ className: spot.look, iconSize: [spot.size, spot.size], html: inside })
}

// names come from the API: shown as text, never read as HTML (Leaflet would insert a string as markup)
function text(value: string): HTMLElement {
  const span = document.createElement('span')
  span.textContent = value
  return span
}
