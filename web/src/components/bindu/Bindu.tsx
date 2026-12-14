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

const POSES = { body, dangle, dizzy, grumble, scratch, steer, thermo, yawn, idle, wave, sleep, saved, curious, worried, celebrate, play, hop, walk, doctor, giggle, hug, love, nooo, wrench, driver, glasses, night, nurse, party, headset, headsetCheer, headsetSleep }

export type BinduPose = keyof typeof POSES
export type BinduSize = 48 | 56 | 64 | 72 | 80 | 96 | 112 | 144 | 160 | 176

/**
 * Bindu, the pixel mascot. Decoration only (hidden from screen readers), for calm and empty screens: never on help,
 * ambulance, chat or alert screens. The pictures are our own files, so inlining their markup is safe; inline is what
 * lets the CSS frame loops run. Reduced motion shows the first frame.
 */
export function Bindu({ pose = 'idle', size = 80, className = '' }: { pose?: BinduPose; size?: BinduSize; className?: string }) {
  return (
    <span aria-hidden="true" className={`bindu ${className}`} style={{ width: size, height: size }}
          dangerouslySetInnerHTML={{ __html: POSES[pose] }} />
  )
}
