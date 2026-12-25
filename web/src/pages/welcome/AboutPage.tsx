import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ChevronLeft, CircleCheck, Map, MapPin } from 'lucide-react'
import { ApiError } from '../../api/client'
import { saveSession } from '../../api/auth'
import { signUp, type Sex } from '../../api/me'
import { Bindu } from '../../components/bindu/Bindu'
import { PinHome } from './PinHome'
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
 * Sign-up steps 1 to 3: who you are; where home is (from the phone's GPS, or pinned on a map: the ambulance goes
 * there); then what the crew should know, all of it optional. The service takes it at once, so the account is made at
 * the end of step 3 and the newcomer's session becomes the new patient's. Step 4 is the emergency contact.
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
  const [step, setStep] = useState<'about' | 'where' | 'health'>('about')
  const [pinning, setPinning] = useState(false)

  const today = new Date().toISOString().slice(0, 10)
  const aboutReady = name.trim() !== '' && dob !== '' && sex !== null
  const ready = aboutReady && gps.state === 'found'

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

  const save = async () => {
    if (!ready || gps.state !== 'found' || sex === null) return
    setBusy(true)
    setProblem(null)
    try {
      const session = await signUp({
        name: name.trim(), dateOfBirth: dob, sex, bloodGroup: blood, home: gps.spot, address,
        allergies, conditions, insuranceProvider: insurer, insurancePolicy: policy,
        insuranceValidUntil: validUntil || null,
      })
      saveSession(session)
      navigate('/welcome/people', { replace: true, viewTransition: true, state: { signingUp: true } })
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Your details were not saved. Try again.')
      setBusy(false)
    }
  }

  if (pinning) {
    return <PinHome onBack={() => setPinning(false)}
                    onPick={(spot) => { setGps({ state: 'found', spot }); setPinning(false) }} />
  }

  const back = (to: 'about' | 'where', at: 2 | 3) => (
    <div className={css.bar}>
      <button type="button" className={css.back} onClick={() => setStep(to)} aria-label="Back"><ChevronLeft size={20} aria-hidden="true" /></button>
      <Steps at={at} />
    </div>
  )

  if (step === 'where') {
    return (
      <main className={css.page}>
        {back('about', 2)}
        <div className={css.head}>
          <h1>Where should help come?</h1>
          <p>Stand at home and press the button.</p>
        </div>
        <form className={css.form} onSubmit={(e) => { e.preventDefault(); if (ready) setStep('health') }} noValidate>
        <div className={css.field}>
          <button type="button" className={`btn-secondary ${css.full}`} onClick={findMe} disabled={gps.state === 'finding'}>
            <MapPin size={18} aria-hidden="true" />{gps.state === 'finding' ? 'Finding you' : 'Use my location'}
          </button>
          {gps.state === 'found' && (
            <>
              <p className={css.found}><CircleCheck size={16} aria-hidden="true" /> Home location saved</p>
              <button type="button" className={css.link} onClick={() => setPinning(true)}>Move the pin</button>
            </>
          )}
          {gps.state === 'failed' && (
            <>
              <p role="alert" className={css.problem}>{gps.why}</p>
              <button type="button" className={`btn-secondary ${css.full}`} onClick={() => setPinning(true)}>
                <Map size={18} aria-hidden="true" />Pin my home on a map
              </button>
            </>
          )}
        </div>
        <div className={css.field}>
          <label htmlFor="address">Address <span className={css.optional}>helps the crew find the door</span></label>
          <input id="address" value={address} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} />
        </div>

          <div className={css.footer}>
            <button type="submit" className={`btn-primary ${css.full}`} disabled={!ready}>Continue</button>
          </div>
        </form>
      </main>
    )
  }

  if (step === 'health') {
    return (
      <main className={css.page}>
        {back('where', 3)}
        <div className={css.head}>
          <h1>For the crew</h1>
          <p>Add it now. The app can't change these later yet.</p>
          <Bindu pose="glasses" size={72} className={css.headBindu} place="settings" label="Play with Bindu" />
        </div>
        <form className={css.form} onSubmit={(e) => { e.preventDefault(); void save() }} noValidate>
        <fieldset className={css.chips}>
          <legend>Blood group</legend>
          {BLOOD.map((b) => (
            <button type="button" key={b} aria-pressed={blood === b}
                    className={blood === b ? css.chipOn : css.chip} onClick={() => setBlood(b)}>
              {b}
            </button>
          ))}
          <button type="button" aria-pressed={blood === null} className={blood === null ? css.chipOn : css.chip}
                  onClick={() => setBlood(null)}>Not sure</button>
        </fieldset>

          <TagInput id="allergies" label="Allergies" placeholder="Add an allergy" values={allergies} onChange={setAllergies} />
          <TagInput id="conditions" label="Health conditions" placeholder="Add a condition" values={conditions}
                    onChange={setConditions} />
          <details>
            <summary>Add insurance</summary>
            <div className={css.field}>
              <label htmlFor="insurer">Company</label>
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
          <div className={css.footer}>
            {problem && <p role="alert" className={css.problem}>{problem}</p>}
            <button type="submit" className={`btn-primary ${css.full}`} disabled={busy}>{busy ? 'Saving' : 'Create my account'}</button>
          </div>
        </form>
      </main>
    )
  }

  return (
    <main className={css.page}>
      <Steps at={1} />
      <div className={css.head}>
        <h1>About you</h1>
        <p>The crew and the hospital see this when you need help.</p>
        <Bindu pose="idle" size={72} className={css.headBindu} place="settings" label="Play with Bindu" />
      </div>
      <form className={css.form} onSubmit={(e) => { e.preventDefault(); if (aboutReady) setStep('where') }} noValidate>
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
        <div className={css.footer}>
          <button type="submit" className={`btn-primary ${css.full}`} disabled={!aboutReady}>Continue</button>
        </div>
      </form>
    </main>
  )
}
