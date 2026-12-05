import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Check, Watch } from 'lucide-react'
import { bands, type BandModel } from '../../api/me'
import { Steps } from './Steps'
import css from './welcome.module.css'

const MEASURE: Record<string, string> = { HEART_RATE: 'Heart rate', SPO2: 'Oxygen', SLEEP: 'Sleep' }
/** How long the demo pairing "looks" for the band. */
export const PAIRING_MS = 1600

type Pairing = 'idle' | 'looking' | 'paired'

/**
 * Sign-up step 2 (design screen 4): pick a band. Only bands we have tested against medical machines can be picked;
 * the rest say "Being tested". Pairing is a demo for now: it shows the steps but stores nothing.
 */
// ponytail: demo pairing, nothing saved. Real pairing (a device key bound to the band model) comes with the band app.
export function BandPage() {
  const navigate = useNavigate()
  const [list, setList] = useState<BandModel[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [pairing, setPairing] = useState<Pairing>('idle')

  useEffect(() => {
    bands().then(setList, () => setFailed(true))
  }, [])

  useEffect(() => {
    if (pairing !== 'looking') return
    const timer = setTimeout(() => setPairing('paired'), PAIRING_MS)
    return () => clearTimeout(timer)
  }, [pairing])

  const next = () => navigate('/welcome/people', { viewTransition: true })

  return (
    <main className={css.page}>
      <Steps at={2} />
      <div className={css.head}>
        <h1>Your band</h1>
        <p>A band sends your heart rate and oxygen by itself. We only allow bands we have tested for accuracy.</p>
      </div>
      {failed && <p role="alert" className={css.problem}>The band list didn't load. You can add a band later in Settings.</p>}
      {list === null && !failed && <div className={css.skeleton} aria-label="Loading bands" />}
      <ul className={css.bands}>
        {list?.map((b) => (
          <li key={b.id}>
            <button type="button" disabled={!b.approved || pairing !== 'idle'} aria-pressed={picked === b.id}
                    className={picked === b.id ? css.bandOn : css.band} onClick={() => setPicked(b.id)}>
              <span className={css.cardIcon}><Watch size={22} aria-hidden="true" /></span>
              <span className={css.bandText}>
                <b>{b.brand} {b.model}</b>
                <span className={css.small}>{b.measures.map((m) => MEASURE[m] ?? m).join(', ')}</span>
              </span>
              {b.approved
                ? picked === b.id && <Check size={20} className={css.tick} aria-hidden="true" />
                : <span className={css.badge}>Being tested</span>}
            </button>
          </li>
        ))}
      </ul>
      {pairing === 'looking' && (
        <p className={css.pairing} role="status"><span className={css.pulse} aria-hidden="true" />Looking for your band</p>
      )}
      {pairing === 'paired' && (
        <p className={css.found} role="status"><Check size={16} aria-hidden="true" /> Paired. This is a demo: no readings come in yet.</p>
      )}
      <div className={css.footer}>
        {pairing === 'paired'
          ? <button type="button" className={css.primary} onClick={next}>Continue</button>
          : <button type="button" className={css.primary} disabled={!picked || pairing === 'looking'}
                    onClick={() => setPairing('looking')}>Pair this band</button>}
        {pairing === 'idle' && (
          <button type="button" className={css.link} onClick={next}>I don't have a band. I'll type my readings.</button>
        )}
      </div>
    </main>
  )
}
