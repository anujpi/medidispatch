import { useEffect, useState } from 'react'
import { putJson } from '../api/client'

/** How often the phone's position goes to the service while a call is on (the service times out silent units). */
export const POSITION_EVERY_MS = 5_000

/** A short two-tone chime, so a call is noticed with the phone in a pocket or a cradle. Silent if audio is blocked. */
export function chime(): void {
  try {
    const Context = window.AudioContext
    if (!Context) return
    const audio = new Context()
    const beep = (at: number, hz: number) => {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.25, audio.currentTime + at)
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.25)
      osc.connect(gain).connect(audio.destination)
      osc.start(audio.currentTime + at)
      osc.stop(audio.currentTime + at + 0.3)
    }
    beep(0, 880)
    beep(0.3, 660)
    window.setTimeout(() => void audio.close(), 1000)
  } catch {
    // a browser that wants a tap first, or has no audio: the vibration and the screen still tell the crew
  }
}

/** A new call: chime and buzz (both optional on the device). */
export function alertNewCall(): void {
  chime()
  navigator.vibrate?.([300, 120, 300, 120, 300])
}

/**
 * Keeps the screen on while `active` (a call is on, or the crew is waiting), and takes the lock again when the tab
 * comes back.
 *
 * @returns whether the phone really granted the lock, so the screen can say so instead of promising it
 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!active || !navigator.wakeLock) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const take = () => {
      navigator.wakeLock.request('screen').then(
        (l) => { if (gone) void l.release(); else { lock = l; setHeld(true) } },
        () => setHeld(false),    // refused (low battery, not allowed): the call still works
      )
    }
    const back = () => { if (document.visibilityState === 'visible') take() }
    take()
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', back)
      void lock?.release()
      setHeld(false)
    }
  }, [active])
  return active && held
}

/**
 * One honest line about how a new call will reach the crew on THIS phone: sound, vibration and the awake screen.
 * Never promises what the phone cannot do (an iPhone has no vibration for web pages; a refused wake lock lets it lock).
 *
 * @param awake whether the wake lock is really held (from {@link useWakeLock})
 */
export function deviceStatus(awake: boolean): string {
  const sound = typeof window !== 'undefined' && !!window.AudioContext
  const buzz = typeof navigator !== 'undefined' && !!navigator.vibrate
  const alerts = sound && buzz ? 'Sound and vibration on'
    : sound ? 'Sound on, this phone cannot vibrate'
      : buzz ? 'Vibration on, this phone cannot play sound'
        : 'No sound or vibration on this phone'
  return `${alerts}, ${awake ? 'screen stays awake' : 'keep this screen open'}`
}

/**
 * The oxygen reading as the crew must read it. A patient with a lowered target (88 to 92 on a doctor's order) at 88 is
 * fine and must not look like danger; at 84 is below THEIR target; 96 is above it. Without a lowered target, under
 * 92 is danger (NEWS2 gives points from 93 down).
 *
 * @param sex FEMALE, MALE or anything else: picks "her", "his" or "their"
 * @returns null if there is no reading; `value` is "SpO2 88%", `note` the plain words under it (null when the
 *          number speaks for itself), `bad` colours both red
 */
export function spo2Line(spo2: number | null, lowered: boolean, sex: string | null): { value: string; note: string | null; bad: boolean } | null {
  if (spo2 === null) return null
  const value = `SpO2 ${spo2}%`
  if (!lowered) return { value, note: null, bad: spo2 < 92 }
  const own = sex === 'FEMALE' ? 'her' : sex === 'MALE' ? 'his' : 'their'
  const them = sex === 'FEMALE' ? 'her' : sex === 'MALE' ? 'him' : 'them'
  if (spo2 < 88) return { value, note: `Below ${own} target of 88 to 92`, bad: true }
  if (spo2 > 92) return { value, note: `Above ${own} target of 88 to 92`, bad: false }
  return { value, note: `Normal for ${them} (target 88 to 92)`, bad: false }
}

/**
 * While `active`, watches the phone's position and sends the latest one every {@link POSITION_EVERY_MS}.
 * Stops when idle.
 *
 * @returns a sentence for the crew when the position cannot be shared (denied or unsupported), else null
 */
export function useCrewPosition(unitId: string, active: boolean): string | null {
  const [hint, setHint] = useState<string | null>(null)
  useEffect(() => {
    if (!active) return
    if (!navigator.geolocation) return
    let latest: { latitude: number; longitude: number } | null = null
    const watch = navigator.geolocation.watchPosition(
      (p) => { latest = { latitude: p.coords.latitude, longitude: p.coords.longitude }; setHint(null) },
      (e) => setHint(e.code === 1
        ? 'Location is off for this app, so the control room cannot see where you are. Turn it on in the phone settings.'
        : "Can't find your position right now."),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 },
    )
    const timer = window.setInterval(() => {
      if (latest) putJson(`/api/units/${encodeURIComponent(unitId)}/position`, latest).catch(() => {})
    }, POSITION_EVERY_MS)
    return () => {
      navigator.geolocation.clearWatch(watch)
      window.clearInterval(timer)
    }
  }, [unitId, active])
  if (active && !navigator.geolocation) return "This phone can't share its position. Tell the control room where you are."
  return active ? hint : null
}
