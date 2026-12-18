import { useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { getJson, putJson, problemText } from '../api/client'
import { usePolling } from '../api/usePolling'
import { clockTime } from '../labels'
import css from './handover.module.css'

/** The crew's handover to the hospital, in SBAR order, as the service keeps it (PUT/GET /api/trips/{id}/handover). */
export interface Handover {
  tripId: string
  situation: string
  background: string
  assessment: string
  recommendation: string
  treatments: string
  writtenAt: string
}

type Fields = Pick<Handover, 'situation' | 'background' | 'assessment' | 'recommendation' | 'treatments'>

/** The five parts, in the order a hospital reads them, with a hint of what goes in each. */
const PARTS: { key: keyof Fields; label: string; hint: string; max: number }[] = [
  { key: 'situation', label: 'Situation', hint: 'What is happening now, e.g. 68 F, possible sepsis, NEWS2 13', max: 500 },
  { key: 'background', label: 'Background', hint: 'History that matters: conditions, medicines, allergies', max: 1000 },
  { key: 'assessment', label: 'Assessment', hint: 'What you found: airway, breathing, circulation, vitals', max: 1000 },
  { key: 'recommendation', label: 'Recommendation', hint: 'What the hospital should get ready', max: 1000 },
  { key: 'treatments', label: 'Given in the ambulance', hint: 'Drugs, fluids, oxygen, with doses and times', max: 1000 },
]

const EMPTY: Fields = { situation: '', background: '', assessment: '', recommendation: '', treatments: '' }

const load = (tripId: string) =>
  getJson<Handover | undefined>(`/api/trips/${encodeURIComponent(tripId)}/handover`).then((h) => h ?? null)

/**
 * The crew writes the handover on scene or on the way in; saving again replaces it, so it can be added to as the
 * ride goes on. Only the situation is required. The hospital sees it on its arrivals board.
 *
 * @param onEdit  the crew typed something that is not saved yet
 * @param onSaved the service kept it, at this time
 */
export function HandoverForm({ tripId, onEdit, onSaved }: {
  tripId: string; onEdit?: () => void; onSaved?: (writtenAt: string) => void
}) {
  // wrapped, so "nothing written yet" (an answer) is told apart from "never answered"
  const saved = usePolling(`handover|${tripId}`, () => load(tripId).then((h) => ({ h })), 60_000)
  const [draft, setDraft] = useState<Fields | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // what this phone saved last (the poll may not have caught up with it yet)
  const [mine, setMine] = useState<Handover | null>(null)
  const kept = mine ?? saved.data?.h
  // what is on screen: the crew's own edits, else what was saved before
  const fields: Fields = draft ?? (kept ? { ...kept } : EMPTY)

  // not shown until the saved one is in: typing into empty fields first would overwrite it on save
  // (nor after a failed ask: empty fields saved over an unseen handover would wipe it)
  if (!saved.data && !mine) {
    return saved.error ? <p className={css.none}>Can't load the handover yet. Trying again.</p> : null
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    putJson<Handover>(`/api/trips/${encodeURIComponent(tripId)}/handover`, fields).then(
      (h) => {
        setBusy(false)
        setMine(h)
        setDraft(null)
        onSaved?.(h.writtenAt)
      },
      (err: unknown) => {
        setBusy(false)
        setProblem(problemText(err))
      },
    )
  }

  return (
    <form className={css.form} onSubmit={submit} aria-labelledby="handover-title">
      <h2 id="handover-title">Handover</h2>
      <p className={css.note}>The hospital reads this before you arrive. Save as often as you like.</p>
      {PARTS.map((p) => (
        <label key={p.key} className={css.part}>
          <span>{p.label}{p.key === 'situation' && <em> (needed)</em>}</span>
          <textarea rows={p.key === 'situation' ? 2 : 3} maxLength={p.max} required={p.key === 'situation'}
                    placeholder={p.hint} value={fields[p.key]}
                    onChange={(e) => { setDraft({ ...fields, [p.key]: e.target.value }); onEdit?.() }} />
        </label>
      ))}
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
      <div className={css.row}>
        {kept && !draft && (
          <span className={css.saved} role="status">
            <Check size={16} aria-hidden="true" /> Saved at {clockTime(kept.writtenAt)}. The hospital sees it now.
          </span>
        )}
        {draft && <span className={css.savedAt}>Not saved yet</span>}
        <button type="submit" className={css.save} disabled={busy}>{busy ? 'Saving…' : kept && !draft ? 'Save again' : 'Save handover'}</button>
      </div>
    </form>
  )
}

/** The handover as the hospital reads it, asked for again every 10 seconds while the patient is on the way. */
export function HandoverView({ tripId }: { tripId: string }) {
  // when it was asked, so "5 min ago" counts from the answer and not from a clock read while drawing
  const handover = usePolling(`handover-view|${tripId}`, () => load(tripId).then((h) => ({ h, at: Date.now() })), 10_000)
  const h = handover.data?.h
  const ago = h && handover.data ? Math.max(0, Math.round((handover.data.at - new Date(h.writtenAt).getTime()) / 60_000)) : 0
  if (!h && handover.loading) return null
  if (!h) {
    return <p className={css.none}>The crew hasn't written a handover yet.</p>
  }
  return (
    <section className={css.view} aria-label="Handover from the crew">
      <h4>Handover from the crew <span>Written {clockTime(h.writtenAt)}, {ago} min ago</span></h4>
      <dl>
        {PARTS.filter((p) => h[p.key] !== '').map((p) => (
          <div key={p.key}>
            <dt>{p.label}</dt>
            <dd>{h[p.key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
