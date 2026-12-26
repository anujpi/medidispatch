import { Phone } from 'lucide-react'
import { getJson } from '../api/client'
import type { CaseInfo, LiveSnapshot, News2Info, PatientInfo, VitalsReading } from '../api/types'
import { usePolling } from '../api/usePolling'
import { tripsOf } from '../api/trips'
import { ChatPanel } from '../components/ChatPanel'
import { ErrorPanel } from '../components/ErrorPanel'
import { PatientRecord } from '../components/PatientRecord'
import { clockTime, minutesBetween, plate, telLink } from '../labels'
import { CONSCIOUSNESS, VITAL_SIGNS, alertnessAbnormal, signPoints, type VitalSign } from '../vitals'
import { Address, Allergy, CallUnit, Calls } from './caseParts'
import type { Panel } from './context'
import css from './control.module.css'
import { contactProblem } from './contact'
import { tripEta } from './eta'
import { Tag } from './Mark'
import { canCancel, canSend, primaryOf } from './recommend'

/** How far back the charts go. */
const TREND_HOURS = 6
const SEX: Record<string, string> = { FEMALE: 'female', MALE: 'male', OTHER: 'other' }

/**
 * The patient file in the control room: who, where and how to ring them, the actions on the case, the vitals of the
 * last six hours as charts, what happened and the chat, and beside them the allergies, why the NEWS2 score is what it
 * is, and the medical record.
 *
 * @param snapshot the live city; null until it arrives, and the file is read without the case
 */
export function CaseFile({ patientId, snapshot, stale, open }: {
  patientId: string
  snapshot: LiveSnapshot | null
  stale: boolean
  open: (panel: Panel) => void
}) {
  const id = encodeURIComponent(patientId)
  const record = usePolling(`patient|${patientId}`, () => getJson<PatientInfo>(`/api/patients/${id}`), 60_000)
  const patient = record.data
  const c = snapshot?.openCases.find((one) => one.patientId === patientId)
  const primary = c && snapshot ? primaryOf(snapshot, c.id) : undefined
  const contact = patient?.emergencyContact

  if (record.error) return <ErrorPanel error={record.error} notFound={`No patient with the id "${patientId}"`} />
  if (!patient) return <p className={css.soft}>Loading</p>
  return (
    <>
      <section className={`${css.pane} ${css.banner}`} aria-label={c ? 'Open case' : 'Patient'}>
        <div className={css.line}>
          <h1>{patient.name ?? patient.id}</h1>
          <span className={css.soft}>{patient.age !== null ? `${patient.age}${patient.sex ? ', ' + SEX[patient.sex] : ''}` : 'Age not on record'}</span>
          {c && <Tag band={c.band} />}
          <span className={`${css.soft} ${css.statusLine}`}>
            {c && snapshot ? status(snapshot, c) : "No open case. The patient's readings are being watched."}
          </span>
        </div>
        {c && <Address openCase={c} />}
        <div className={css.actions}>
          {c
            ? <Calls openCase={c} />
            : contact && (
              <a className={css.btn} href={telLink(contact.phone)} title={contact.phone}>
                <Phone size={16} aria-hidden="true" />Call {contact.name.split(' ')[0]}
              </a>
            )}
          {primary && <CallUnit unitId={primary.unitId} />}
          {c && (
            <span className={css.stripEnd}>
              {canSend(c) && (
                <button type="button" className={`${css.btn} ${css.primary}`} disabled={stale} onClick={() => open({ kind: 'send', caseId: c.id })}>
                  {primary ? 'Send a different unit' : 'Send a unit'}<kbd aria-hidden="true">S</kbd>
                </button>
              )}
              {canCancel(c) && (
                <button type="button" className={`${css.btn} ${css.danger}`} disabled={stale}
                        onClick={() => open({ kind: 'cancel', caseId: c.id })}>Cancel case<kbd aria-hidden="true">C</kbd></button>
              )}
            </span>
          )}
        </div>
      </section>

      <div className={css.fileCols}>
        <div className={css.fileMain}>
          <Charts patientId={patient.id} now={snapshot?.at} />
          {c && (
            <section className={`${css.pane} ${css.happened}`} aria-labelledby="happened-title">
              <h3 id="happened-title">What happened, and the chat</h3>
              <div className={css.chat}>
                <ChatPanel key={c.id} caseId={c.id} as="CONTROL" off={stale ? 'Sending is off until the feed is back' : undefined} />
              </div>
            </section>
          )}
        </div>
        <aside className={`${css.pane} ${css.fileSide}`} aria-label="Record">
          <Allergy patientId={patient.id} />
          <Score patientId={patient.id} />
          <h3>Medical record</h3>
          <PatientRecord patientId={patient.id} reports noAllergies />
        </aside>
      </div>
    </>
  )
}

// "Open since 20:08. ALS-3 coming, 6 min. NURSE-2 on scene."
function status(s: LiveSnapshot, c: CaseInfo): string {
  const units = tripsOf(s, c.id).map((t) => {
    const eta = tripEta(s, t)
    const hospital = s.facilities.find((f) => f.id === t.hospitalId)
    const doing = t.status === 'ARRIVED' ? 'on scene'
      : t.status === 'TRANSPORTING' ? `taking them to ${hospital?.name ?? 'hospital'}`
      : t.status === 'ASSIGNED' ? 'sent' : 'coming'
    const problem = contactProblem(s, t)
    const more = problem ? `, ${problem.short}` : eta === null ? '' : `, ${eta} min`
    return `${plate(t.unitId)} ${doing}${more}.`
  })
  return [`Open since ${clockTime(c.openedAt)}.`, ...(units.length ? units : ['No unit on this case.'])].join(' ')
}

function Charts({ patientId, now }: { patientId: string; now?: string }) {
  const id = encodeURIComponent(patientId)
  const vitals = usePolling(`vitals|${patientId}`,
    () => getJson<VitalsReading[]>(`/api/patients/${id}/vitals?hours=${TREND_HOURS}`), 15_000)
  const news2 = usePolling(`news2|${patientId}`, () => getJson<News2Info>(`/api/patients/${id}/news2`), 60_000)
  const history = vitals.data ?? []
  const latest = history.length > 0 ? history[history.length - 1] : null
  const scale2 = news2.data?.spo2Scale === 2
  const child = news2.data?.scored === false
  const lastAlert = [...history].reverse().find((r) => r.consciousness === 'ALERT')
  return (
    <section className={`${css.pane} ${css.charts}`} aria-labelledby="vitals-title">
      <div className={css.line}>
        <h3 id="vitals-title">Vitals, last {TREND_HOURS} hours</h3>
        {latest && (
          <span className={`${css.dim} ${css.statusLine}`}>
            Read {clockTime(latest.timeStamp)}{now && `, ${minutesBetween(latest.timeStamp, now)} min ago`}
          </span>
        )}
      </div>
      {vitals.error && <ErrorPanel error={vitals.error} />}
      {!latest ? <p className={css.dim}>No readings in the last {TREND_HOURS} hours.</p> : (
        <div className={css.chartGrid}>
          {VITAL_SIGNS.map((sign) => (
            <Chart key={sign.key} sign={sign} history={history} latest={latest} scale2={scale2} child={child} />
          ))}
          <div className={css.box}>
            <span className={css.dim}>Alertness</span>
            <b className={alertnessAbnormal(latest) && !child ? css.hot : ''}>
              {latest.consciousness ? CONSCIOUSNESS[latest.consciousness] : '–'}
            </b>
            {alertnessAbnormal(latest) && lastAlert && <p className={css.soft}>Alert until {clockTime(lastAlert.timeStamp)}.</p>}
          </div>
        </div>
      )}
      <p className={css.dim}>Shaded band: normal range. In blood pressure, the dashed line is the lower number.</p>
    </section>
  )
}

/** The scale each chart starts from; it stretches when a reading falls outside. */
const SCALE: Record<string, [number, number]> = { hr: [40, 140], rr: [8, 32], spo2: [85, 100], bp: [40, 160], temp: [35, 40] }

// one measurement over time: shaded normal range, scale on the left, first and last time below
function Chart({ sign, history, latest, scale2, child }: {
  sign: VitalSign; history: VitalsReading[]; latest: VitalsReading; scale2: boolean; child: boolean
}) {
  const points = child ? 0 : signPoints(sign, latest, scale2 ? 2 : 1)
  const [low, high] = sign.key === 'spo2' && scale2 ? [88, 92] : [sign.low, sign.high]
  const series = [history.map(sign.number), ...(sign.key === 'bp' ? [history.map((r) => r.diastolicBp)] : [])]
  const known = series.flat().filter((v): v is number => v !== null)
  const min = Math.floor(Math.min(SCALE[sign.key][0], ...known))
  const max = Math.ceil(Math.max(SCALE[sign.key][1], ...known))
  const y = (v: number) => 62 - ((v - min) / (max - min)) * 56
  const x = (i: number) => 30 + (i * 164) / Math.max(1, history.length - 1)
  const value = sign.number(latest)
  const flag = points === 0 || value === null ? '' : `${points === 3 ? 'Very ' : ''}${value < low ? (points === 3 ? 'low' : 'Low') : (points === 3 ? 'high' : 'High')}`
  const tone = points === 3 ? css.hot : points > 0 ? css.warn : ''
  return (
    <div className={css.box}>
      <span className={css.dim}>{sign.label}, {sign.unit}</span>
      <div className={css.line}><b className={`${css.reading} ${tone}`}>{sign.text(latest)}</b><b className={tone}>{flag}</b></div>
      <svg viewBox="0 0 196 80" className={css.chart} aria-hidden="true">
        {!child && low < max && high > min && (
          <rect x="30" y={y(Math.min(high, max))} width="164" height={y(Math.max(low, min)) - y(Math.min(high, max))} className={css.normal} />
        )}
        <path d="M30 4V64H194" className={css.axis} />
        <text x="26" y="12" textAnchor="end">{max}</text>
        <text x="26" y="64" textAnchor="end">{min}</text>
        <text x="30" y="78">{clockTime(history[0].timeStamp)}</text>
        <text x="194" y="78" textAnchor="end">{clockTime(latest.timeStamp)}</text>
        {series.map((values, i) => (
          <polyline key={i} className={`${css.trace} ${i ? css.lower : ''}`}
                    points={values.flatMap((v, n) => (v === null ? [] : [`${x(n).toFixed(1)},${y(v).toFixed(1)}`])).join(' ')} />
        ))}
      </svg>
    </div>
  )
}

// what makes up the early warning score: "Breathing rate 26: 25 or more (+3)" as a name and its points
function Score({ patientId }: { patientId: string }) {
  const news2 = usePolling(`why|${patientId}`,
    () => getJson<News2Info>(`/api/patients/${encodeURIComponent(patientId)}/news2`), 15_000)
  const data = news2.data
  if (!data) return null
  if (data.scored === false || data.factors.length === 0) {
    return <p className={css.soft}>{data.scored === false ? data.factors[0] : `NEWS2 ${data.score}`}</p>
  }
  return (
    <div>
      <h3>NEWS2 {data.score}, why</h3>
      <table className={css.why}>
        <tbody>
          {data.factors.map((factor) => {
            const points = factor.match(/\(\+\d\)$/)?.[0]
            return (
              <tr key={factor}>
                <td>{points ? factor.slice(0, -points.length).split(':')[0] : factor}</td>
                <td>{points?.slice(1, -1)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
