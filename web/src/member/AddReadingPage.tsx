import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Angry, Camera, Check, ChevronLeft, CircleCheck, Droplet, Frown, Gauge, Heart, Laugh, Meh, Minus, Moon, Phone, Plus, Smile,
  Thermometer, Wind } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../api/client'
import { addReading, attachPhoto, checkInSleep, shrinkPhoto, type MealTiming, type ReadingKind } from '../api/readings'
import { Bindu } from '../components/bindu/Bindu'
import { EMERGENCY_NUMBER, FROM_HOLD } from './emergency'
import { EyedBindu, Zz } from './AliveBindu'
import alive from './alive.module.css'
import { HoldButton } from './HoldButton'
import { useBinduState } from './useBinduState'
import { MOODS, TIMING_NAMES, verdict } from './readingVerdict'
import type { Saved } from './VitalsPage'
import css from './reading.module.css'

type Pick = ReadingKind | 'SLEEP'

const KINDS = [
  { id: 'BLOOD_SUGAR', key: 'sugar', tile: 'Sugar', label: 'Blood sugar', unit: 'mg/dL', icon: Droplet },
  { id: 'BLOOD_PRESSURE', key: 'bp', tile: 'Blood pressure', label: 'Blood pressure', unit: 'mmHg', icon: Gauge },
  { id: 'PULSE', key: 'pulse', tile: 'Heart', label: 'Pulse', unit: 'bpm', icon: Heart },
  { id: 'OXYGEN', key: 'oxygen', tile: 'Oxygen', label: 'Oxygen', unit: '%', icon: Wind },
  { id: 'TEMPERATURE', key: 'temp', tile: 'Temperature', label: 'Temperature', unit: '°C', icon: Thermometer },
  { id: 'SLEEP', key: 'sleep', tile: 'Sleep', label: 'Sleep', unit: 'hours', icon: Moon },
] as const
const FACES = [Angry, Frown, Meh, Smile, Laugh]

/** datetime-local wants the phone's own time without a zone */
const localStamp = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
const TIMINGS = Object.entries(TIMING_NAMES).map(([id, label]) => ({ id: id as MealTiming, label }))

const clamp = (v: number) => Math.max(-1, Math.min(1, v))

// "" and anything that is not a number is "not typed yet"
const num = (s: string) => (s.trim() === '' || isNaN(Number(s)) ? null : Number(s))

/**
 * Add a reading (design screen 7): pick what you measured, type the number from your meter (blood sugar also asks
 * when you took it), see at once what it means, and add a photo of the meter as proof. A dangerous value shows the
 * help button: a typed reading never sends help on its own. "Sleep" asks how you slept instead, for members without
 * a band. Opens on a kind with ?k=sugar|bp|pulse|oxygen|temp|sleep. Once saved it goes to that kind's history.
 */
// ponytail: the photo is stored and shown as "Photo attached"; reading the number from it comes later (BACKLOG).
export function AddReadingPage() {
  const { patientId = '' } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const home = `/patient/${encodeURIComponent(patientId)}`
  const [pick, setPick] = useState<Pick>(KINDS.find((k) => k.key === search.get('k'))?.id ?? 'BLOOD_SUGAR')
  const [value, setValue] = useState('')
  const [lower, setLower] = useState('')
  const [timing, setTiming] = useState<MealTiming | null>(null)
  const [mood, setMood] = useState<number | null>(null)
  const [hours, setHours] = useState(7)
  // null = taken now
  const [when, setWhen] = useState<string | null>(null)
  // when "Change time" was pressed: the picker's latest, and 7 days before it the earliest
  const [opened, setOpened] = useState(0)
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // a reading already saved whose photo didn't go through: trying again only sends the photo
  const saved = useRef<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const noHelp = useBinduState(patientId)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const kind = KINDS.find((k) => k.id === pick)!
  const sleep = pick === 'SLEEP'
  const bp = pick === 'BLOOD_PRESSURE'
  const sugar = pick === 'BLOOD_SUGAR'
  const a = num(value)
  const b = num(lower)
  const typed = a != null && (!bp || b != null) && (!sugar || timing != null)
  const said = !sleep && typed ? verdict(pick, a, b ?? undefined, timing ?? undefined) : null
  const ready = sleep ? mood != null : typed
  const missing = sleep ? 'Pick how you slept to save'
    : a == null || (bp && b == null) ? (bp ? 'Type both numbers to save' : 'Type a number to save')
    : 'Pick when you took it'

  const choose = (p: Pick) => {
    setPick(p)
    setValue('')
    setLower('')
    setProblem(null)
    saved.current = null
  }
  const takePhoto = (f: File | undefined) => {
    if (!f) return
    setPhoto(f)
    setPreview(URL.createObjectURL(f))
  }

  // saved: straight to that kind's history, which shows it with a line saying so
  const toHistory = (note: Saved) =>
    navigate(`${home}/vitals?k=${pick}`, { replace: true, viewTransition: true, state: { saved: note } })

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || saving) return
    setSaving(true)
    setProblem(null)
    try {
      if (sleep) {
        await checkInSleep(mood! + 1, hours)
        toHistory({ title: 'Sleep saved', line: `${hours} hours, you felt ${MOODS[mood!].toLowerCase()}.`, said: null })
      } else {
        saved.current ??= (await addReading({ kind: pick, value: a!, second: bp ? b! : undefined,
          timing: sugar ? timing! : undefined,
          takenAt: when ? new Date(when).toISOString() : undefined })).id
        if (photo) await attachPhoto(saved.current, await shrinkPhoto(photo))
        toHistory({ title: 'Reading saved', said,
          line: `${kind.label} ${bp ? `${a}/${b}` : a} ${kind.unit}${timing ? `, ${TIMING_NAMES[timing].toLowerCase()}` : ''}.` })
      }
    } catch (err) {
      setProblem(saved.current
        ? "Your reading is saved, but the photo didn't go through. Try again, or remove the photo."
        : err instanceof ApiError && err.status === 400 ? err.message : "That didn't go through. Try again.")
      setSaving(false)
    }
  }

  return (
    <main className={css.page}>
      <div className={css.head}>
        <Link viewTransition to={home} className={css.back} aria-label="Back home"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <h1>Add a reading</h1>
        {sleep && noHelp === 'go' && <span className={`${alive.watch} ${alive.party}`}><Bindu pose="night" size={56} place="vitals" /><Zz /></span>}
        {/* she watches the digits go in and nods at a normal one; an off number sends her away */}
        {!sleep && noHelp === 'go' && (!said || said.level === 'normal' || said.level === 'watch') && (
          <span key={value} className={said?.level === 'normal' ? `${alive.watch} ${alive.nod}` : alive.watch} aria-hidden="true">
            <EyedBindu size={56} x={value ? clamp(value.length - 2) : 0} y={value ? 1 : 0} />
          </span>
        )}
      </div>

      <div className={css.kinds} role="group" aria-label="What did you measure">
        {KINDS.map((k) => (
          <button key={k.id} type="button" className={css.tile} data-kind={k.id} aria-pressed={k.id === pick}
                  onClick={() => choose(k.id)}>
            <k.icon size={28} aria-hidden="true" />{k.tile}
            {k.id === pick && <span className={css.picked} aria-hidden="true"><Check size={16} strokeWidth={3} /></span>}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void save(e)} className={css.form}>
        {!sleep && (
          <>
            <div className={css.card}>
              {bp ? (
                <>
                  <b className={css.title}>Blood pressure, mmHg</b>
                  <div className={css.pair}>
                    <Field id="upper" label="Top number" value={value} onChange={setValue} />
                    <Field id="lower" label="Bottom number" value={lower} onChange={setLower} />
                  </div>
                  <p className={css.note}>The top number is the bigger one, like 120 over 80.</p>
                </>
              ) : (
                <Field id="value" label={`${kind.label}, ${kind.unit}`} value={value} onChange={setValue} />
              )}
              {sugar && (
                <fieldset className={css.choice}>
                  <legend>When did you take it?</legend>
                  {TIMINGS.map((t) => (
                    <label key={t.id}>
                      <input type="radio" name="timing" checked={timing === t.id} onChange={() => setTiming(t.id)} />
                      <span>{t.label}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              <p role="status" className={css.verdict} data-level={said?.level}>{said?.words ?? ''}</p>
            </div>

            <div className={css.when}>
              {when === null ? <span>Taken now</span> : (
                <input type="datetime-local" aria-label="When it was taken" value={when}
                       min={localStamp(new Date(opened - 7 * 86_400_000))} max={localStamp(new Date(opened))}
                       onChange={(e) => setWhen(e.target.value)} />
              )}
              <button type="button" className={css.link}
                      onClick={() => {
                const now = new Date()
                setOpened(now.getTime())
                setWhen(when === null ? localStamp(now) : null)
              }}>
                {when === null ? 'Change time' : 'Use now'}
              </button>
            </div>

            <input ref={camera} type="file" accept="image/*" capture="environment" hidden
                   aria-label="Photo of the meter" onChange={(e) => takePhoto(e.target.files?.[0])} />
            {preview ? (
              <div className={css.photo}>
                <img src={preview} alt="Your photo of the meter" />
                <span><b>Photo attached</b> Doctors see it next to the number.</span>
                <CircleCheck size={24} aria-hidden="true" className={css.tick} />
                <button type="button" className={css.link} onClick={() => camera.current?.click()}>Retake</button>
              </div>
            ) : (
              <button type="button" className={css.camera} onClick={() => camera.current?.click()}>
                <Camera size={24} aria-hidden="true" />
                <span><b>Add a photo of the meter</b><span>Optional</span></span>
              </button>
            )}

            {said?.actNow && (
              <div className={css.danger}>
                <p>Check the number first. If you feel unwell, get help now.</p>
                <b>Saving this does not call anyone.</b>
                <HoldButton onHeld={() => navigate(`${home}/sos`, { viewTransition: true, state: FROM_HOLD })} />
                <a className={css.call108} href={`tel:${EMERGENCY_NUMBER}`}>
                  <Phone size={18} aria-hidden="true" />Call {EMERGENCY_NUMBER}
                </a>
              </div>
            )}
          </>
        )}

        {sleep && (
          <>
            <div className={css.card}>
              <fieldset className={css.moods}>
                <legend>How did you sleep?</legend>
                {MOODS.map((m, i) => {
                  const Face = FACES[i]
                  return (
                    <label key={m}>
                      <input type="radio" name="mood" checked={mood === i} onChange={() => setMood(i)} />
                      <span><Face size={28} aria-hidden="true" />{m}</span>
                    </label>
                  )
                })}
              </fieldset>
            </div>
            <div className={css.card}>
              <b className={css.title}>Hours of sleep</b>
              <div className={css.stepper}>
                <button type="button" aria-label="Less sleep" disabled={hours <= 0}
                        onClick={() => setHours(hours - 0.5)}><Minus size={24} aria-hidden="true" /></button>
                <output aria-live="polite"><b className="display">{hours}</b> hours</output>
                <button type="button" aria-label="More sleep" disabled={hours >= 24}
                        onClick={() => setHours(hours + 0.5)}><Plus size={24} aria-hidden="true" /></button>
              </div>
            </div>
          </>
        )}

        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        <button type="submit" className={said?.actNow ? css.secondary : css.save} disabled={!ready || saving}>
          {saving ? 'Saving' : said?.actNow ? 'Save anyway' : 'Save reading'}
        </button>
        {!ready && <p className={css.note}>{missing}</p>}
        {!sleep && <p className={css.note}>A general guide, not medical advice.</p>}
      </form>
    </main>
  )
}

function Field({ id, label, value, onChange }:
                 { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} inputMode="decimal" autoComplete="off" placeholder="Tap to type" value={value}
             onChange={(e) => onChange(e.target.value.replace(',', '.'))} />
    </div>
  )
}
