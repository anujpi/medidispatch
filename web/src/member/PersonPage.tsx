import { useState } from 'react'
import { ChevronLeft, MessageCircle, Phone } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { person, removePerson, setSharing, type Sharing } from '../api/people'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { VITAL_SIGNS } from '../vitals'
import { attention } from './attention'
import { initials } from './initials'
import member from './member.module.css'
import { PeopleMap } from './PeopleMap'
import css from './people.module.css'
import { ShareChips } from './ShareChips'
import { KIND_NAMES, UNITS } from './readingVerdict'
import { clockTime } from '../labels'

const SHARE_WORDS: Record<keyof Sharing, string> = { location: 'Location', record: 'Medical record', insurance: 'Insurance' }
const KEYS = ['location', 'record', 'insurance'] as const
const TILES = ['hr', 'spo2', 'bp']
const TILE_WORD: Record<string, string> = { hr: 'Heart', spo2: 'Oxygen', bp: 'BP' }

/**
 * One person in your circle (design screen 9): what is going on with them, their latest readings, where they are,
 * their medical record and insurance if they share them, a button to call them, and what you share with them (with
 * Remove at the bottom). Refreshes every 10 seconds.
 */
export function PersonPage() {
  const { patientId = '', personId = '' } = useParams()
  const navigate = useNavigate()
  const back = `/patient/${encodeURIComponent(patientId)}/people`
  const { data: p, error } = usePolling(personId, () => person(personId), 10_000)
  const [mine, setMine] = useState<Sharing | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  if (!p) {
    return <main className={css.page}>{error ? <ErrorPanel error={error} home={`/patient/${encodeURIComponent(patientId)}`} /> : <p className={css.note}>Loading</p>}</main>
  }
  const a = attention(p)
  const you = mine ?? p.youShare
  const first = p.name.split(' ')[0]
  const shared = KEYS.filter((k) => p.theyShare[k]).map((k) => SHARE_WORDS[k].toLowerCase())

  const save = async (next: Sharing) => {
    setMine(next)
    setProblem(null)
    try {
      await setSharing(personId, next)
    } catch {
      setMine(you)
      setProblem("That didn't save. Try again.")
    }
  }
  const leave = async () => {
    try {
      await removePerson(personId)
      navigate(back, { replace: true, viewTransition: true })
    } catch {
      setProblem("That didn't go through. Try again.")
      setLeaving(false)
    }
  }

  return (
    <main className={css.page}>
      <div className={css.top}>
        <Link viewTransition to={back} className={css.back} aria-label="Back to my people"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <span className={member.avatar} aria-hidden="true">{initials(p.name)}</span>
        <div className={css.who}>
          <h1>{p.name}</h1>
          <span>{shared.length ? `Shares: ${shared.join(', ')}` : 'Shares vitals and calls for help'}</span>
        </div>
      </div>

      {a.level !== 'normal' && (
        <div role="status" className={css.alert} data-level={a.level}>
          <b>{a.words}</b>
          <span>{p.help?.askedForHelp
            ? `Help is on its way${p.help.driverName ? `, ${p.help.driverName} is driving` : ''}. You'll see it here as it moves.`
            : `Worth a call to check on ${first}.`}</span>
          {p.help?.askedForHelp && (
            <Link viewTransition className={css.chatLink} to="chat">
              <MessageCircle size={16} aria-hidden="true" /> Open the chat
            </Link>
          )}
        </div>
      )}

      {p.band && (
        <div className={css.tiles}>
          {VITAL_SIGNS.filter((s) => TILES.includes(s.key)).map((s) => (
            <div key={s.key} className={css.tile}>
              <span>{TILE_WORD[s.key]}</span>
              <b>{s.text(p.band!)}</b>{s.key !== 'bp' && <span> {s.unit}</span>}
            </div>
          ))}
        </div>
      )}
      {p.typed && (
        <p className={css.typed}>
          {KIND_NAMES[p.typed.kind]} <b>{p.typed.second != null ? `${p.typed.value}/${p.typed.second}` : p.typed.value}</b> {UNITS[p.typed.kind]}
          {', '}{new Date(p.typed.takenAt).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' })} {clockTime(p.typed.takenAt)}
        </p>
      )}

      {p.place && (
        <div className={css.card}>
          <PeopleMap people={[p]} label={`Map: where ${first} is`} />
          <div className={css.placeLine}>
            <span><b>{p.place.help ? 'Where help was sent' : 'Home'}</b></span>
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.place.latitude},${p.place.longitude}`}
               target="_blank" rel="noreferrer">Directions</a>
          </div>
        </div>
      )}

      {p.record && (
        <section className={css.card} aria-labelledby="rec">
          <h2 id="rec">Medical record</h2>
          <div className={css.tags}>
            {p.record.allergies.map((x) => <span key={x.substance} className={css.allergy}>Allergy: {x.substance}</span>)}
            {p.record.bloodGroup && <span>{p.record.bloodGroup}</span>}
            {p.record.conditions.map((x) => <span key={x.name}>{x.name}</span>)}
            {p.record.medicines.map((x) => <span key={x.name}>{x.name}</span>)}
          </div>
        </section>
      )}

      {p.insurance && (
        <section className={css.card} aria-labelledby="ins">
          <h2 id="ins">Insurance</h2>
          <span>{p.insurance.provider}{p.insurance.policyEnding && `, policy ending ${p.insurance.policyEnding}`}</span>
        </section>
      )}

      {p.phone && (
        <a className={css.call} href={`tel:${p.phone}`}><Phone size={18} aria-hidden="true" />Call {first}</a>
      )}

      <section className={css.card} aria-labelledby="you">
        <h2 id="you">What you share with {first}</h2>
        <ShareChips title={`What ${first} can see of you`} value={you} onChange={(next) => void save(next)} />
        <span className={css.note}>Your vitals, your phone number and any call for help are always shared.</span>
        {problem && <p role="alert" className={css.problem}>{problem}</p>}
        {!leaving ? (
          <button type="button" className={css.remove} onClick={() => setLeaving(true)}>Remove {first}</button>
        ) : (
          <div className={css.confirm} role="group" aria-label={`Remove ${first}?`}>
            <p>You'll stop seeing each other's health.</p>
            <button type="button" className={css.removeYes} onClick={() => void leave()}>Yes, remove</button>
            <button type="button" className={css.keep} onClick={() => setLeaving(false)}>Keep {first}</button>
          </div>
        )}
      </section>
    </main>
  )
}
