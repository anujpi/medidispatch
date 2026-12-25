import { useLayoutEffect, useRef, type HTMLAttributes, type PointerEvent } from 'react'
import body from './bindu-bp-body.svg?raw'
import dangle from './bindu-bp-dangle.svg?raw'
import dizzy from './bindu-bp-dizzy.svg?raw'
import grumble from './bindu-bp-grumble.svg?raw'
import scratch from './bindu-bp-scratch.svg?raw'
import steer from './bindu-bp-steer.svg?raw'
import thermo from './bindu-bp-thermo.svg?raw'
import yawn from './bindu-bp-yawn.svg?raw'
import doctor from './bindu-bp-doctor.svg?raw'
import driver from './bindu-bp-driver.svg?raw'
import glasses from './bindu-bp-glasses.svg?raw'
import night from './bindu-bp-night.svg?raw'
import nurse from './bindu-bp-nurse.svg?raw'
import party from './bindu-bp-party.svg?raw'
import giggle from './bindu-bp-giggle.svg?raw'
import hug from './bindu-bp-hug.svg?raw'
import love from './bindu-bp-love.svg?raw'
import nooo from './bindu-bp-nooo.svg?raw'
import wrench from './bindu-bp-wrench.svg?raw'
import celebrate from './bindu-celebrate.svg?raw'
import curious from './bindu-curious.svg?raw'
import hop from './bindu-hop.svg?raw'
import idle from './bindu-idle.svg?raw'
import play from './bindu-play.svg?raw'
import saved from './bindu-saved.svg?raw'
import sleep from './bindu-sleep.svg?raw'
import walk from './bindu-walk.svg?raw'
import wave from './bindu-wave.svg?raw'
import worried from './bindu-worried.svg?raw'
import headset from './bindu-hs-idle.svg?raw'
import headsetCheer from './bindu-hs-cheer.svg?raw'
import headsetSleep from './bindu-hs-sleep.svg?raw'
import './bindu.css'
import './bindu-hs.css'
import { useTricks } from './useTricks'
import { calmSize, clampShift, type Place } from './tricks'

export type { Place } from './tricks'

const POSES = { body, dangle, dizzy, grumble, scratch, steer, thermo, yawn, idle, wave, sleep, saved, curious, worried, celebrate, play, hop, walk, doctor, giggle, hug, love, nooo, wrench, driver, glasses, night, nurse, party, headset, headsetCheer, headsetSleep }

export type BinduPose = keyof typeof POSES
export type BinduSize = 40 | 48 | 56 | 64 | 72 | 80 | 96 | 112 | 144 | 160 | 176

interface Props {
  pose?: BinduPose
  size?: BinduSize
  className?: string
  /** where her eyes point, in whole pixels of her 16 by 16 grid (for the eyeless 'body' pose) */
  eyes?: { x: number; y: number }
  /** only draw her: inside something that answers the touch itself, or while she is on the move */
  passive?: boolean
  /** which screen she is on: only jokes that suit it, and she does one by herself now and then */
  place?: Place
  /** an urgent screen: she is small and calm, tells no jokes, answers no tap and does nothing by herself */
  urgent?: boolean
  /** makes her a real button (keyboard and screen reader) with this name; leave out where she is decoration */
  label?: string
}

/**
 * Bindu, the pixel mascot, for calm and empty screens: never on help, ambulance or alert screens. She answers a touch
 * wherever she is (tap, hold, four taps), by pointer only: she is hidden from screen readers and out of the tab order,
 * and a click still reaches whatever she sits in. The pictures are our own files, so inlining their markup is safe;
 * inline is what lets the CSS frame loops run. Reduced motion shows the first frame.
 */
export function Bindu({ passive = false, ...props }: Props) {
  return passive ? <Drawing {...props} /> : <Touchable {...props} />
}

function Drawing({ pose = 'idle', size = 80, className = '', eyes, say, ...touch }: Omit<Props, 'place' | 'urgent' | 'label' | 'passive'> & HTMLAttributes<HTMLSpanElement> & { say?: string }) {
  return (
    <span aria-hidden="true" className={`bindu ${className}`} style={{ width: size, height: size }} {...touch}>
      <span className="bindu-art" dangerouslySetInnerHTML={{ __html: POSES[pose] }} />
      {eyes && (
        <svg className="bindu-eyes" viewBox="0 -1 16 16" shapeRendering="crispEdges">
          <g transform={`translate(${eyes.x} ${eyes.y})`}><path className="bindu-lid" d="M5 7h1v2h-1zM10 7h1v2h-1z" /></g>
        </svg>
      )}
      {say && <Bubble text={say} />}
    </span>
  )
}

/** Her speech bubble, centred over her and nudged sideways until it is fully on screen. */
function Bubble({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--say-dx', '0px')
    const r = el.getBoundingClientRect()
    el.style.setProperty('--say-dx', `${clampShift(r.left, r.right, document.documentElement.clientWidth)}px`)
  }, [text])
  return <span ref={ref} className="bindu-say">{text}</span>
}

function Touchable({ pose = 'idle', className = '', eyes, place, urgent = false, label, size = 80, ...props }: Props) {
  const { act, trick, tap, press, letGo } = useTricks(pose, { place, calm: urgent, idle: place !== undefined })
  const shown = urgent ? calmSize(size) : size
  const touch = { onClick: tap, onPointerDown: press, onPointerUp: letGo, onPointerCancel: letGo, onPointerLeave: letGo, onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault() }
  const drawing = (extra: object) => (
    <Drawing {...props} size={shown} pose={act?.pose ?? pose} eyes={act ? undefined : eyes} say={act?.say}
             className={`${label ? '' : 'bindu-live '}${act?.cls ?? ''} ${className}`} {...extra} />
  )
  // a named Bindu is a real button, so a keyboard and a screen reader reach her; her jokes are never announced
  if (label) return <button type="button" className="bindu-btn" aria-label={label} aria-live="off" {...touch}>{drawing({})}</button>
  return drawing({
    ...touch,
    // inside a link or a button a press moves on at once, so a mouse gets its trick on the way in
    onPointerEnter: (e: PointerEvent<HTMLSpanElement>) => { if (e.pointerType === 'mouse' && e.currentTarget.closest('a, button')) trick() },
  })
}
