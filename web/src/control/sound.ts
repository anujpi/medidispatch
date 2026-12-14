import { useEffect, useRef, useState } from 'react'
import type { Alert } from './alerts'

const KEY = 'medidispatch.control.muted'

/**
 * The alarm: two short beeps for each new critical alert, unless muted (remembered in this browser). A browser keeps
 * audio silent until the page has been clicked or typed on, so the first such touch wakes it.
 */
export function useAlarm(alerts: Alert[]) {
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(KEY) === 'yes'
    } catch {
      return false
    }
  })
  const audio = useRef<AudioContext | null>(null)
  const heard = useRef(new Set<string>())

  useEffect(() => {
    const wake = () => {
      if (!window.AudioContext) return
      audio.current ??= new AudioContext()
      void audio.current.resume()
    }
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    return () => {
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
      void audio.current?.close()
      audio.current = null
    }
  }, [])

  useEffect(() => {
    const fresh = alerts.filter((a) => a.level === 'critical' && !heard.current.has(a.id))
    for (const a of fresh) heard.current.add(a.id)
    const ctx = audio.current
    if (fresh.length === 0 || muted || !ctx) return
    for (const at of [0, 0.25]) {
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      tone.frequency.value = 880
      gain.gain.value = 0.15
      tone.connect(gain).connect(ctx.destination)
      tone.start(ctx.currentTime + at)
      tone.stop(ctx.currentTime + at + 0.15)
    }
  }, [alerts, muted])

  const toggle = () => {
    setMuted(!muted)
    try {
      localStorage.setItem(KEY, muted ? 'no' : 'yes')
    } catch {
      // not remembered, that is all
    }
  }
  return { muted, toggle }
}
