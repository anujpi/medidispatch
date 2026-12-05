import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Check, MapPin } from 'lucide-react'
import { ApiError } from '../../api/client'
import { saveSession } from '../../api/auth'
import { signUp, type Sex } from '../../api/me'
import { Steps } from './Steps'
import { TagInput } from './TagInput'
import css from './welcome.module.css'

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const SEXES: { value: Sex; label: string }[] = [
  { value: 'FEMALE', label: 'Female' }, { value: 'MALE', label: 'Male' }, { value: 'OTHER', label: 'Other' },
]

type Spot = { latitude: number; longitude: number }
type Gps = { state: 'idle' } | { state: 'finding' } | { state: 'found'; spot: Spot } | { state: 'failed'; why: string }

/**
 * Sign-up step 1 (design screen 3): who you are, where you live (from the phone's GPS: the ambulance goes there),
 * allergies, conditions and, if they want, insurance. Saving makes the account: the newcomer's session becomes the
 * new patient's.
 */
export function AboutPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [dob, setDob] = useState('')
  const [sex, setSex] = useState<Sex | null>(null)
  const [blood, setBlood] = useState<string | null>(null)
  const [gps, setGps] = useState<Gps>({ state: 'idle' })
  const [address, setAddress] = useState('')
  const [allergies, setAllergies] = useState<string[]>([])
  const [conditions, setConditions] = useState<string[]>([])
  const [insurer, setInsurer] = useState('')
  const [policy, setPolicy] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const today = new Date().toISOString().slice(0, 10)
  const ready = name.trim() !== '' && dob !== '' && sex !== null && gps.state === 'found'

  const findMe = () => {
    if (!('geolocation' in navigator)) {
      setGps({ state: 'failed', why: "This browser can't share your location." })
      return
    }
    setGps({ state: 'finding' })
    navigator.geolocation.getCurrentPosition(
      (p) => setGps({ state: 'found', spot: { latitude: p.coords.latitude, longitude: p.coords.longitude } }),
      (e) => setGps({
        state: 'failed',
        why: e.code === e.PERMISSION_DENIED
          ? 'Location is off for this site. Turn it on in your browser settings, then try again.'
          : "We couldn't find you. Step near a window and try again.",
      }),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || gps.state !== 'found' || sex === null) return
    setBusy(true)
    setProblem(null)
    try {
      const session = await signUp({
        name: name.trim(), dateOfBirth: dob, sex, bloodGroup: blood, home: gps.spot, address, allergies,
        conditions, insuranceProvider: insurer, insurancePolicy: policy, insuranceValidUntil: validUntil || null,
      })
      saveSession(session)
      navigate('/welcome/band', { replace: true, viewTransition: true })
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Your details were not saved. Try again.')
      setBusy(false)
    }
  }

  return (
    <main className={css.page}>
      <Steps at={1} />
      <div className={css.head}>
        <h1>About you</h1>
        <p>The crew and the hospital see this when you need help.</p>
      </div>
      <form className={css.form} onSubmit={save} noValidate>
        <div className={css.field}>
          <label htmlFor="name">Full name</label>
          <input id="name" value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={css.field}>
          <label htmlFor="dob">Date of birth</label>
          <input id="dob" type="date" value={dob} max={today} onChange={(e) => setDob(e.target.value)} />
        </div>
        <fieldset className={css.chips}>
          <legend>Sex</legend>
          {SEXES.map((o) => (
            <button type="button" key={o.value} aria-pressed={sex === o.value}
                    className={sex === o.value ? css.chipOn : css.chip} onClick={() => setSex(o.value)}>
              {o.label}
            </button>
          ))}
        </fieldset>
        <fieldset className={css.chips}>
          <legend>Blood group <span className={css.optional}>if you know it</span></legend>
          {BLOOD.map((b) => (
            <button type="button" key={b} aria-pressed={blood === b}
                    className={blood === b ? css.chipOn : css.chip} onClick={() => setBlood(blood === b ? null : b)}>
              {b}
            </button>
          ))}
        </fieldset>

        <section className={css.card} aria-labelledby="home-title">
          <div className={css.cardTop}>
            <span className={css.cardIcon}><MapPin size={20} aria-hidden="true" /></span>
            <div>
              <h2 id="home-title">Your home</h2>
              <p className={css.small}>Where the ambulance comes. Press this while you are at home.</p>
            </div>
          </div>
          {gps.state === 'found'
            ? <p className={css.found}><Check size={16} aria-hidden="true" /> Home location saved</p>
            : <button type="button" className={css.secondary} onClick={findMe} disabled={gps.state === 'finding'}>
                {gps.state === 'finding' ? 'Finding you' : 'Use my location'}
              </button>}
          {gps.state === 'failed' && <p role="alert" className={css.problem}>{gps.why}</p>}
          <div className={css.field}>
            <label htmlFor="address">Address <span className={css.optional}>helps the crew find the door</span></label>
            <input id="address" value={address} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} />
          </div>
        </section>

        <TagInput id="allergies" label="Allergies" placeholder="Penicillin" values={allergies} onChange={setAllergies} />
        <TagInput id="conditions" label="Long-term conditions" placeholder="Type 2 diabetes" values={conditions}
                  onChange={setConditions} />

        <details className={css.more}>
          <summary>Health insurance <span className={css.optional}>optional</span></summary>
          <div className={css.field}>
            <label htmlFor="insurer">Insurer</label>
            <input id="insurer" value={insurer} onChange={(e) => setInsurer(e.target.value)} />
          </div>
          <div className={css.field}>
            <label htmlFor="policy">Policy number</label>
            <input id="policy" value={policy} onChange={(e) => setPolicy(e.target.value)} />
          </div>
          <div className={css.field}>
            <label htmlFor="valid">Valid until</label>
            <input id="valid" type="date" min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          </div>
        </details>

        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        <button type="submit" className={css.primary} disabled={!ready || busy}>{busy ? 'Saving' : 'Continue'}</button>
      </form>
    </main>
  )
}
