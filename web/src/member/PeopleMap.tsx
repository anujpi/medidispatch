import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import type { Person } from '../api/people'
import { TILE_CREDIT, TILE_MAX_NATIVE_ZOOM, tileUrl } from '../map/tiles'
import { initials } from './initials'
import css from './people.module.css'

/**
 * The people who share where they are, on the app's grey map: a round initials pin each, red for someone who has
 * asked for help (placed where help was sent). The view fits them all.
 */
export function PeopleMap({ people, label = 'Map of the people who share their location' }:
                            { people: Person[]; label?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const pins = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, attributionControl: true })
    m.setView([12.97, 77.59], 12)
    L.tileLayer(tileUrl(), { maxZoom: 19, maxNativeZoom: TILE_MAX_NATIVE_ZOOM, attribution: TILE_CREDIT }).addTo(m)
    pins.current = L.layerGroup().addTo(m)
    map.current = m
    return () => {
      m.remove()
      map.current = null
    }
  }, [])

  // redrawn only when someone moves, appears or asks for help, not on every poll
  const key = people.map((p) => `${p.patientId}:${p.place?.latitude},${p.place?.longitude},${p.place?.help}`).join('|')
  useEffect(() => {
    const m = map.current
    const g = pins.current
    if (!m || !g) return
    g.clearLayers()
    const where: L.LatLngTuple[] = []
    for (const p of people) {
      if (!p.place) continue
      const at: L.LatLngTuple = [p.place.latitude, p.place.longitude]
      where.push(at)
      L.marker(at, { keyboard: false, title: p.name, zIndexOffset: p.place.help ? 1000 : 0, icon: L.divIcon({
        className: p.place.help ? `${css.pin} ${css.pinHelp}` : css.pin,
        html: `<span>${initials(p.name)}</span>`, iconSize: [32, 32] }) }).addTo(g)
    }
    if (where.length) m.fitBounds(L.latLngBounds(where), { padding: [40, 40], maxZoom: 14 })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={css.map} role="img" aria-label={label} />
}
