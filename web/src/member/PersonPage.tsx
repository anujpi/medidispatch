import { useState } from 'react'
import { ChevronLeft, CircleAlert, CircleCheck, MessageCircle, Phone } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { person, removePerson, setSharing, type Sharing } from '../api/people'
import { usePolling } from '../api/usePolling'
import { Bindu } from '../components/bindu/Bindu'
import { ErrorPanel } from '../components/ErrorPanel'
import { clockTime } from '../labels'
import { outOfRange, VITAL_SIGNS } from '../vitals'
import { alarmTitle, attention } from './attention'
import { EMERGENCY_NUMBER } from './emergency'
import { initials } from './initials'
import member from './member.module.css'
import { Modal } from './Modal'
import { PeopleMap } from './PeopleMap'
import css from './people.module.css'
import { KIND_NAMES, UNITS } from './readingVerdict'
import { ShareChips } from './ShareChips'
import { changedWords, whoIsComing } from './coming'

const SHARE_WORDS: Record<keyof Sharing, string> = { location: 'Location', record: 'Medical record', insurance: 'Insurance' }
const KEYS = ['location', 'record', 'insurance'] as const
const TILES = ['hr', 'spo2', 'bp']
const TILE_WORD: Record<string, string> = { hr: 'Heart', spo2: 'Oxygen', bp: 'Blood pressure' }

/**
 * One person in your circle (design boards Person, PersonMahesh, PersonInTrouble, RemoveConfirm): how they are, or,
 * while they ask for help, where help was sent and ways to reach them and the crew; their latest readings, their
 * medical record and insurance if shared, what you share with them, and Remove. Refreshes every 10 seconds.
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
  const asking = p.alarm ? p.help : null
  const coming = asking && whoIsComing(asking)
  const changed = asking && changedWords(asking)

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

  const map = p.place && (
    <div className={css.mapCard}>
      <PeopleMap people={[p]} label={`Map: where ${first} is`} />
      <div className={css.placeLine}>
        <b>{p.place.help ? `Where help was sent${p.place.at ? ` at ${clockTime(p.place.at)}` : ''}` : 'Home'}</b>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.place.latitude},${p.place.longitude}`}
           target="_blank" rel="noreferrer">Directions</a>
      </div>
    </div>
  )

  return (
    <main className={css.page}>
      <div className={css.top}>
        <Link viewTransition to={back} className={css.back} aria-label="Back to my people"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <span className={member.avatar} aria-hidden="true">{initials(p.name)}</span>
        <div className={css.who}>
          <h1>{p.name}</h1>
          <span>{shared.length ? `Shares: ${shared.join(', ')}` : 'Shares vitals and calls for help'}</span>
        </div>
        {p.phone && !asking && <a className={css.callPill} href={`tel:${p.phone}`} aria-label={`Call ${first}`}>Call</a>}
      </div>
      <Bindu pose="idle" size={48} place="people" urgent={!!asking} className={css.bindu} />

      {asking ? (
        <>
          {map}
          <section role="alert" className={css.trouble}>
            <h2>{alarmTitle(p)}</h2>
            <p>{changed ?? (asking.etaMinutes != null ? `Arrives in ${asking.etaMinutes} min` : 'Help is being arranged')}
              {!asking.askedForHelp && '. Their band raised it'}
              {coming?.driverName ? `, ${coming.driverName} is driving` : ''}</p>
          </section>
          {p.phone && <a className={css.primary} href={`tel:${p.phone}`}><Phone size={18} aria-hidden="true" />Call {first}</a>}
          <div className={css.two}>
            {coming?.connectLine && <a className={css.secondary} href={`tel:${coming.connectLine}`}><Phone size={18} aria-hidden="true" />Call the crew</a>}
            <Link viewTransition className={css.secondary} to="chat"><MessageCircle size={18} aria-hidden="true" />Open the chat</Link>
          </div>
          <p className={css.center}>No text messages are sent yet. If someone else should know, please call them.</p>
          <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}><Phone size={16} aria-hidden="true" />Emergency: call {EMERGENCY_NUMBER}</a>
        </>
      ) : (
        <div role="status" className={css.state} data-level={a.level}>
          {a.level === 'normal' ? <CircleCheck size={28} aria-hidden="true" /> : <CircleAlert size={28} aria-hidden="true" />}
          <span className={css.who}>
            <b>{a.words}</b>
            <span>{a.level !== 'normal' ? `Worth a call to check on ${first}.`
              : p.band ? `Last reading at ${clockTime(p.band.timeStamp)}` : 'No band reading yet'}</span>
          </span>
        </div>
      )}

      {p.band && (
        <div className={css.tiles}>
          {VITAL_SIGNS.filter((s) => TILES.includes(s.key)).map((s) => (
            <div key={s.key} className={css.tile}>
              <span>{TILE_WORD[s.key]}</span>
              <p><b className="display">{s.text(p.band!)}</b>{s.key !== 'bp' && <span> {s.unit}</span>}</p>
              <span className={outOfRange(s, p.band!) ? css.off : css.fine}>{outOfRange(s, p.band!) ? 'Outside normal' : 'Normal'}</span>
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

      {!asking && map}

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

      <ShareChips locked title={`What ${first} can see of you`} value={you} onChange={(next) => void save(next)} />
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      {!p.theyShare.record && <p className={css.note}>{first} has not shared their medical record.</p>}
      <button type="button" className={css.remove} onClick={() => setLeaving(true)}>Remove {first}</button>

      {leaving && (
        <Modal label={`Remove ${first}?`} className={css.sheet} onClose={() => setLeaving(false)}>
          <div>
            <h2>Stop sharing with {first}?</h2>
            <p className={css.body}>You will no longer see each other's vitals or calls for help.</p>
            <button type="button" className={css.primary} onClick={() => setLeaving(false)}>Keep {first}</button>
            <button type="button" className={css.secondary} onClick={() => void leave()}>Yes, remove</button>
          </div>
        </Modal>
      )}
    </main>
  )
}
