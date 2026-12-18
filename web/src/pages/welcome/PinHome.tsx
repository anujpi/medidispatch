import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import { ChevronLeft, MapPin } from 'lucide-react'
import { labelsUrl, TILE_CREDIT, TILE_MAX_NATIVE_ZOOM, tileUrl } from '../../map/tiles'
import css from './welcome.module.css'

/**
 * Pin your home (design board PinHome), for when the phone will not say where it is: the pin stays in the middle,
 * the person drags or taps the map (or uses the arrow keys) until their home is under it.
 */
export function PinHome({ onPick, onBack }: {
  onPick: (spot: { latitude: number; longitude: number }) => void
  onBack: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)

  useEffect(() => {
    // ponytail: opens over central Bengaluru, the only city served; no address search
    const m = L.map(box.current!).setView([12.97, 77.59], 13)
    for (const url of [tileUrl(), labelsUrl()]) {
      L.tileLayer(url, { maxZoom: 19, maxNativeZoom: TILE_MAX_NATIVE_ZOOM, attribution: TILE_CREDIT }).addTo(m)
    }
    m.on('click', (e: L.LeafletMouseEvent) => m.panTo(e.latlng))
    map.current = m
    return () => {
      m.remove()
      map.current = null
    }
  }, [])

  const use = () => {
    const at = map.current!.getCenter()
    onPick({ latitude: at.lat, longitude: at.lng })
  }

  return (
    <main className={css.page}>
      <div className={css.bar}>
        <button type="button" className={css.back} onClick={onBack} aria-label="Back"><ChevronLeft size={20} aria-hidden="true" /></button>
        <h1>Pin your home</h1>
      </div>
      <div className={css.pinMap}>
        <div ref={box} className={css.pinCanvas} role="application" aria-label="Map: move it until the pin is on your home" />
        <MapPin size={40} className={css.pinMark} aria-hidden="true" />
      </div>
      <p className={css.small}>Tap or drag the map until the pin is on your home.</p>
      <button type="button" className={`btn-primary ${css.full}`} onClick={use}>Use this spot</button>
    </main>
  )
}
