import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Check, ChevronLeft } from 'lucide-react'
import { currentSession, homeFor } from '../../api/auth'
import { bands, type BandModel } from '../../api/me'
import { Bindu } from '../../components/bindu/Bindu'
import css from './welcome.module.css'

const MEASURE: Record<string, string> = { HEART_RATE: 'Heart rate', SPO2: 'Oxygen', SLEEP: 'Sleep' }
/** How long pairing "looks" for the band. */
export const PAIRING_MS = 1600

type Pairing = 'idle' | 'looking' | 'paired'

/**
 * Your band (design board SignUpBand). Only bands we have tested against medical machines can be picked; the rest say
 * "Being tested". Pairing shows the steps; nothing is stored yet.
 */
// ponytail: pretend pairing, nothing saved; the seeded test model is renamed here until a migration does it. Real pairing (a device key bound to the band model) comes with the band app.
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

  // back to wherever it was opened from (Settings, or Home's "Get set up")
  const from = useLocation().state?.back as string | undefined
  const session = currentSession()
  const back = from ?? (session ? homeFor(session) : '/')
  const next = () => navigate(back, { replace: true, viewTransition: true })

  return (
    <main className={css.page}>
      <div className={css.bar}>
        <button type="button" className={css.back} onClick={next} aria-label="Back"><ChevronLeft size={20} aria-hidden="true" /></button>
      </div>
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
              <span className={css.bandText}>
                <b>{b.brand} {b.id === 'medidispatch-demo' ? 'band' : b.model}</b>
                <span className={css.small}>{b.measures.map((m) => MEASURE[m] ?? m).join(', ')}</span>
              </span>
              {b.approved
                ? picked === b.id && <span className={css.selected}>Selected</span>
                : <span className={css.badge}>Being tested</span>}
            </button>
          </li>
        ))}
      </ul>
      {pairing === 'idle' && list !== null && (
        <p className={css.tip}>
          <Bindu pose="glasses" size={72} place="settings" label="Play with Bindu" />
          <span>Switch your band on and hold it close to the phone.</span>
        </p>
      )}
      {pairing === 'looking' && (
        <p className={css.pairing} role="status"><span className={css.pulse} aria-hidden="true" />Looking for your band</p>
      )}
      {pairing === 'paired' && (
        <p className={css.found} role="status"><Check size={16} aria-hidden="true" /> Paired. Readings will show here once your band sends them.</p>
      )}
      <div className={css.footer}>
        {pairing === 'paired'
          ? <button type="button" className={`btn-primary ${css.full}`} onClick={next}>Done</button>
          : <button type="button" className={`btn-primary ${css.full}`} disabled={!picked || pairing === 'looking'}
                    onClick={() => setPairing('looking')}>Pair this band</button>}
      </div>
    </main>
  )
}
