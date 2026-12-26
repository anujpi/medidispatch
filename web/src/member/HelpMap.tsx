import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import { ahead, askRoute, type LatLon, type Leg } from '../map/routes'
import { labelsUrl, TILE_CREDIT, TILE_MAX_NATIVE_ZOOM, tileUrl } from '../map/tiles'
import css from './help.module.css'

const DOT = '<span></span>'
// seen from above, pointing east; turned to the way it drives
const UNIT = `<svg viewBox="0 0 40 22" width="40" height="22" aria-hidden="true">
  <rect x="1" y="1" width="38" height="20" rx="5" fill="#fff" stroke="#c9ced4"/>
  <rect x="29" y="3" width="8" height="16" rx="3" fill="#2f3a45"/>
  <rect x="3" y="9" width="24" height="4" fill="#d13438"/>
  <path d="M14 6v10M9 11h10" stroke="#d13438" stroke-width="3"/></svg>`
const HOSPITAL = '<span>H</span>'
const LAST = '<span></span>'
/** the bottom sheet (at its middle height) and the 108 chip over it cover this much of the map; the view is framed above */
const UNDER_SHEET = 500
/** the same while a second unit is coming: the sheet says more, and the label under the first crew's mark needs room */
const UNDER_TALL_SHEET = 610
/** on a short phone the view keeps at least this much height, or Leaflet has nothing to fit into */
const MIN_VIEW = 80
/** under this many degrees of latitude (about 2 m) a move is GPS noise: the ambulance keeps its heading */
const NOISE = 0.00002

const sheetFraming = { paddingTopLeft: L.point(40, 100), paddingBottomRight: L.point(40, UNDER_SHEET), maxZoom: 16 }
// the crew's small map has nothing over it
const openFraming = { paddingTopLeft: L.point(30, 50), paddingBottomRight: L.point(30, 50), maxZoom: 16 }

interface Parts {
  you: L.Marker
  unit: L.Marker | null
  unitId: string | null
  last: L.Marker | null
  hospital: L.Marker | null
  line: L.Polyline | null
  leg: Leg | null
  goal: string
  glide: number
}

const minutesBox = (minutes: number | null, fallback: string) =>
  minutes == null ? fallback : minutes < 1 ? '<b>Now</b>' : `<b>${minutes}</b>min`

/**
 * The patient's full-screen map (design screen 12), like a ride app's: the app's grey map (the control room's, plus
 * street names), the road still to drive in dark, and the ambulance seen from above, facing the way it drives.
 * Coming to you: your dot waits at home under a box with the minutes. Once you are picked up ({@code riding}), the
 * destination hospital shows with the minutes, the road goes there, and your dot rides along in the ambulance.
 * Each new position is glided to over {@code glideMs} (the time until the next one), so it never stands still or
 * jumps, and the view follows it. With reduced motion it jumps. With {@code crew} it is the crew's small map: the dot
 * is "Patient", and there is no sheet over it to frame around. {@code unitId} says which unit is moving, so a change
 * of unit starts a new marker instead of gliding the old one across. {@code lastSeen} is where a crew out of contact
 * was last heard from: a still, dashed mark.
 */
export function HelpMap({ home, unit, unitId = null, lastSeen = null, hospital, riding, minutes, glideMs, crew }: {
  home: LatLon; unit: LatLon | null; unitId?: string | null; lastSeen?: { at: LatLon; label: string } | null
  hospital: LatLon | null; riding: boolean; minutes: number | null; glideMs: number; crew?: boolean
}) {
  const who = crew ? 'Patient' : 'You'
  const framing = crew ? openFraming : sheetFraming
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const parts = useRef<Parts>(null)

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: true })
    m.fitBounds(L.latLngBounds([home, home]), framing)
    L.tileLayer(tileUrl(), { maxZoom: 19, maxNativeZoom: TILE_MAX_NATIVE_ZOOM, attribution: TILE_CREDIT }).addTo(m)
    L.tileLayer(labelsUrl(), { maxZoom: 19, maxNativeZoom: TILE_MAX_NATIVE_ZOOM }).addTo(m)
    const you = L.marker(home, { icon: L.divIcon({ className: css.mapHome, html: DOT, iconSize: [18, 18] }),
      keyboard: false, title: who, zIndexOffset: 1000 }).addTo(m)
    you.bindTooltip('', { permanent: true, direction: 'top', offset: [0, -14], className: css.mapLabel, opacity: 1 })
    map.current = m
    // the page around the map changes size (rotating the phone, the keyboard): Leaflet must measure again
    const resized = new ResizeObserver(() => m.invalidateSize())
    resized.observe(box.current!)
    parts.current = { you, unit: null, unitId: null, last: null, hospital: null, line: null, leg: null, goal: '', glide: 0 }
    return () => {
      cancelAnimationFrame(parts.current?.glide ?? 0)
      resized.disconnect()
      m.remove()
      map.current = null
    }
    // the map is made once; positions are updated below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // the minutes sit over where the ambulance is going: you, or the hospital once you are in it
  useEffect(() => {
    const p = parts.current
    if (!p) return
    p.you.setTooltipContent(riding ? who : minutesBox(minutes, who))
    p.hospital?.setTooltipContent(riding ? minutesBox(minutes, 'Hospital') : 'Hospital')
  }, [minutes, riding, who])

  useEffect(() => {
    const m = map.current
    const p = parts.current
    if (!m || !p) return
    cancelAnimationFrame(p.glide)

    if (hospital && !p.hospital) {
      p.hospital = L.marker(hospital, { icon: L.divIcon({ className: css.mapHospital, html: HOSPITAL, iconSize: [26, 26] }),
        keyboard: false, title: 'Hospital' }).addTo(m)
      p.hospital.bindTooltip(riding ? minutesBox(minutes, 'Hospital') : 'Hospital',
        { permanent: true, direction: 'top', offset: [0, -16], className: css.mapLabel, opacity: 1 })
    } else if (hospital && p.hospital) {
      p.hospital.setLatLng(hospital)
    } else if (!hospital && p.hospital) {
      p.hospital.remove()
      p.hospital = null
    }

    p.last?.remove()
    p.last = null
    if (lastSeen) {
      p.last = L.marker(lastSeen.at, { icon: L.divIcon({ className: css.mapLast, html: LAST, iconSize: [20, 20] }),
        keyboard: false, title: lastSeen.label }).addTo(m)
      p.last.bindTooltip(lastSeen.label,
        { permanent: true, direction: 'bottom', offset: [0, 30], className: css.mapLastLabel, opacity: 1 })
    }
    const seen = lastSeen ? [lastSeen.at] : []

    const goal: LatLon = riding && hospital ? hospital : home
    if (!riding) p.you.setLatLng(home)
    // another unit than before: its marker and road start afresh
    if (p.unit && p.unitId !== unitId) {
      p.unit.remove()
      p.line?.remove()
      p.unit = null
      p.line = null
      p.leg = null
      p.goal = ''
    }
    p.unitId = unitId
    if (!unit) {
      p.unit?.remove()
      p.line?.remove()
      p.unit = null
      p.line = null
      p.leg = null
      p.goal = ''
      m.fitBounds(L.latLngBounds([home, home, ...seen]), framing)
      return
    }

    const goalKey = goal.join(',')
    if (!p.unit) {
      p.unit = L.marker(unit, { icon: L.divIcon({ className: css.mapUnit, html: UNIT, iconSize: [40, 22] }),
        keyboard: false, title: crew ? 'You' : 'Your help' }).addTo(m)
    }
    if (!p.line) p.line = L.polyline([unit, goal], { className: css.mapLine }).addTo(m)
    const marker = p.unit
    const line = p.line
    const from = marker.getLatLng()
    if (p.goal !== goalKey) {                                   // a new destination: a new road to it
      p.leg = askRoute([from.lat, from.lng], goal)
      p.goal = goalKey
    }
    const leg = p.leg ?? undefined
    const dLat = unit[0] - from.lat
    const dLng = unit[1] - from.lng
    if (Math.abs(dLat) > NOISE || Math.abs(dLng) > NOISE) {
      const east = dLng * Math.cos((from.lat * Math.PI) / 180)
      const svg = marker.getElement()?.querySelector('svg')
      if (svg) svg.style.transform = `rotate(${(-Math.atan2(dLat, east) * 180) / Math.PI}deg)`
    }
    const above = lastSeen && !crew
      ? { ...framing, paddingBottomRight: L.point(40, Math.min(UNDER_TALL_SHEET, m.getSize().y - 100 - MIN_VIEW)) } : framing
    m.fitBounds(L.latLngBounds([unit, goal, ...seen]), { ...above, animate: true, duration: glideMs / 1000, easeLinearity: 1 })
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const step = (now: number) => {
      const t = still ? 1 : Math.min(1, (now - start) / glideMs)
      const at: LatLon = [from.lat + dLat * t, from.lng + dLng * t]
      marker.setLatLng(at)
      if (riding) p.you.setLatLng(at)                           // you are in the ambulance
      line.setLatLngs(ahead(leg, at, goal))
      if (t < 1) p.glide = requestAnimationFrame(step)
    }
    p.glide = requestAnimationFrame(step)
    // positions by value: a new array for the same place must not restart the glide
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home[0], home[1], unit?.[0], unit?.[1], unitId, lastSeen?.at[0], lastSeen?.at[1], lastSeen?.label, hospital?.[0], hospital?.[1], riding])

  const label = crew
    ? riding ? 'Map: the road to the hospital' : 'Map: the road to the patient'
    : riding ? 'Map: you are in the ambulance, on the way to hospital'
      : unit ? 'Map: your help is on its way to you' : 'Map: where help will come'
  return <div ref={box} className={css.map} role="img"
              aria-label={lastSeen ? `${label}, and where the crew was last seen` : label} />
}
