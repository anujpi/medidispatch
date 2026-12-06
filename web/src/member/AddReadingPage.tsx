import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera, ChevronLeft, CircleCheck } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../api/client'
import { addReading, attachPhoto, checkInSleep, shrinkPhoto, type MealTiming, type ReadingKind } from '../api/readings'
import { HoldButton } from './HoldButton'
import { verdict } from './readingVerdict'
import css from './reading.module.css'

type Pick = ReadingKind | 'SLEEP'

const KINDS: { id: Pick; key: string; label: string; unit?: string }[] = [
  { id: 'BLOOD_SUGAR', key: 'sugar', label: 'Blood sugar', unit: 'mg/dL' },
  { id: 'BLOOD_PRESSURE', key: 'bp', label: 'Blood pressure', unit: 'mmHg' },
  { id: 'PULSE', key: 'pulse', label: 'Pulse', unit: 'bpm' },
  { id: 'OXYGEN', key: 'oxygen', label: 'Oxygen', unit: '%' },
  { id: 'TEMPERATURE', key: 'temp', label: 'Temperature', unit: '°C' },
  { id: 'SLEEP', key: 'sleep', label: 'Sleep' },
]
const TIMINGS: { id: MealTiming; label: string }[] = [
  { id: 'FASTING', label: 'Fasting' },
  { id: 'BEFORE_MEAL', label: 'Before a meal' },
  { id: 'AFTER_MEAL', label: 'After a meal' },
  { id: 'ANY_TIME', label: 'Any time' },
]
const MOODS = ['Badly', 'Poorly', 'Okay', 'Well', 'Great']

// "" and anything that is not a number is "not typed yet"
const num = (s: string) => (s.trim() === '' || isNaN(Number(s)) ? null : Number(s))

/**
 * Add a reading (design screen 7): pick what you measured, type the number from your meter (blood sugar also asks
 * when you took it), see at once what it means, and add a photo of the meter as proof. A dangerous value shows the
 * help button: a typed reading never sends help on its own. "Sleep" asks how you slept instead, for members without
 * a band. Opens on a kind with ?k=sugar|bp|pulse|oxygen|temp|sleep. Saving goes back home.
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
  const [hours, setHours] = useState('7')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // a reading already saved whose photo didn't go through: trying again only sends the photo
  const saved = useRef<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const kind = KINDS.find((k) => k.id === pick)!
  const sleep = pick === 'SLEEP'
  const bp = pick === 'BLOOD_PRESSURE'
  const sugar = pick === 'BLOOD_SUGAR'
  const a = num(value)
  const b = num(lower)
  const typed = a != null && (!bp || b != null) && (!sugar || timing != null)
  const said = !sleep && typed ? verdict(pick, a, b ?? undefined, timing ?? undefined) : null
  const hrs = num(hours)
  const ready = sleep ? mood != null && hrs != null && hrs >= 0 && hrs <= 24 : typed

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

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || saving) return
    setSaving(true)
    setProblem(null)
    try {
      if (sleep) {
        await checkInSleep(mood! + 1, hrs!)
      } else {
        saved.current ??= (await addReading({ kind: pick, value: a!, second: bp ? b! : undefined,
          timing: sugar ? timing! : undefined })).id
        if (photo) await attachPhoto(saved.current, await shrinkPhoto(photo))
      }
      navigate(home, { viewTransition: true })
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
      </div>

      <div className={css.chips} role="group" aria-label="What did you measure">
        {KINDS.map((k) => (
          <button key={k.id} type="button" className={css.chip} aria-pressed={k.id === pick}
                  onClick={() => choose(k.id)}>{k.label}</button>
        ))}
      </div>

      <form onSubmit={(e) => void save(e)} className={css.form}>
        {!sleep && (
          <>
            <div className={css.card}>
              {bp ? (
                <div className={css.pair}>
                  <Field id="upper" label="Upper" unit="" value={value} onChange={setValue} />
                  <span className={css.slash} aria-hidden="true">/</span>
                  <Field id="lower" label="Lower" unit={kind.unit!} value={lower} onChange={setLower} />
                </div>
              ) : (
                <Field id="value" label={kind.label} unit={kind.unit!} value={value} onChange={setValue} />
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

            {said?.actNow && (
              <div className={css.danger}>
                <p>If you feel unwell, get help now.</p>
                <HoldButton onHeld={() => navigate(`${home}/sos`, { viewTransition: true })} />
              </div>
            )}

            <section className={css.card} aria-labelledby="proof">
              <div className={css.proofHead}>
                <h2 id="proof">Proof</h2>
                <span className={photo ? css.badgeOk : css.badge}>{photo ? 'Photo attached' : 'Typed by you'}</span>
              </div>
              <input ref={camera} type="file" accept="image/*" capture="environment" hidden
                     aria-label="Photo of the meter" onChange={(e) => takePhoto(e.target.files?.[0])} />
              {preview ? (
                <div className={css.photo}>
                  <img src={preview} alt="Your photo of the meter" />
                  <span><b>Photo attached.</b> Doctors see it next to the number.</span>
                  <CircleCheck size={24} aria-hidden="true" className={css.tick} />
                  <button type="button" className={css.link} onClick={() => camera.current?.click()}>Retake</button>
                </div>
              ) : (
                <button type="button" className={css.camera} onClick={() => camera.current?.click()}>
                  <Camera size={24} aria-hidden="true" />
                  <span><b>Take a photo of the meter screen</b><span>Doctors see it next to the number.</span></span>
                </button>
              )}
            </section>
          </>
        )}

        {sleep && (
          <div className={css.card}>
            <fieldset className={css.moods}>
              <legend>How did you sleep?</legend>
              {MOODS.map((m, i) => (
                <label key={m}>
                  <input type="radio" name="mood" checked={mood === i} onChange={() => setMood(i)} />
                  <span>{m}</span>
                </label>
              ))}
            </fieldset>
            <Field id="hours" label="About how long?" unit="hours" value={hours} onChange={setHours} />
            <p className={css.note}>You see this because you have no band. With a band, sleep is measured for you.</p>
          </div>
        )}

        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        <button type="submit" className={css.save} disabled={!ready || saving}>{saving ? 'Saving' : 'Save'}</button>
        {!sleep && <p className={css.note}>A general guide, not medical advice.</p>}
      </form>
    </main>
  )
}

function Field({ id, label, unit, value, onChange }:
                 { id: string; label: string; unit: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      <div className={css.input}>
        <input id={id} inputMode="decimal" autoComplete="off" value={value}
               onChange={(e) => onChange(e.target.value.replace(',', '.'))} />
        {unit && <span>{unit}</span>}
      </div>
    </div>
  )
}
