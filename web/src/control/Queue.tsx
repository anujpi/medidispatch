import { useEffect, useRef, useState } from 'react'
import { MessageSquare, Search } from 'lucide-react'
import type { CaseInfo, LiveSnapshot, RiskBand } from '../api/types'
import { tripsOf } from '../api/trips'
import { BAND, ageSex, caseStatus, minutesBetween, plate, waitText } from '../labels'
import { Plate } from '../components/Plate'
import { LATE_MINUTES } from './alerts'
import { contactProblem } from './contact'
import css from './control.module.css'
import { Mark } from './Mark'
import { News2Chip } from './News2Chip'
import { tripEta } from './eta'
import { URGENCY, inQueueOrder, openFor, watchingOrder } from './order'
import { primaryOf } from './recommend'

interface Held {
  ids: string[]
  waiting: Set<string>
}

/**
 * The open cases. Those that need a unit are pinned in their own block; the rest follow. Cases only being watched
 * are folded into one line at the foot, which opens them grouped by age (a search finds them either way). While the pointer or focus is on the list its rows keep their places, so a click lands on what was
 * aimed at; a case that came in meanwhile waits behind a line above. J and K step through the rows, / goes to search.
 */
export function Queue({ snapshot, stale, picked, onPick }: {
  snapshot: LiveSnapshot
  stale: boolean
  picked: string | null
  onPick: (caseId: string) => void
}) {
  const [watching, setWatching] = useState(false)
  const [query, setQuery] = useState('')
  const [band, setBand] = useState<RiskBand | null>(null)
  const [held, setHeld] = useState<Held | null>(null)
  const search = useRef<HTMLInputElement>(null)

  const all = inQueueOrder(snapshot.openCases.filter((c) => c.status !== 'MONITORING'))
  const watched = watchingOrder(snapshot.openCases)
  const live = new Map(all.map((c) => [c.id, c]))
  const ordered = held ? held.ids.flatMap((id) => live.get(id) ?? []) : all
  const fresh = held ? all.filter((c) => !held.ids.includes(c.id)) : []
  const holdNow = (): Held => ({
    ids: all.map((c) => c.id), waiting: new Set(all.filter((c) => c.status === 'ALERTED').map((c) => c.id)),
  })
  const hold = () => setHeld((h) => h ?? holdNow())

  // the case's own unit first, then its backup, then the ones supporting it
  const units = (caseId: string) => tripsOf(snapshot, caseId)
  const q = query.trim().toLowerCase()
  const matches = (c: CaseInfo) => [c.patientName, c.patientId, ...units(c.id).map((t) => plate(t.unitId))]
    .some((w) => w?.toLowerCase().includes(q))
  const shown = (q === '' ? ordered : [...ordered, ...watched])
    .filter((c) => (band === null || c.band === band) && (q === '' || matches(c)))
  const isWaiting = (c: CaseInfo) => (held ? held.waiting.has(c.id) : c.status === 'ALERTED')
  const waiting = shown.filter(isWaiting)
  const others = shown.filter((c) => !isWaiting(c))
  const rows = watching ? watched : [...waiting, ...others]
  const bands = (Object.keys(URGENCY) as RiskBand[]).filter((b) => all.some((c) => c.band === b))
  const count = (b: RiskBand) => all.filter((c) => c.band === b).length

  const step = useRef<(key: string) => boolean>(() => false)
  useEffect(() => {
    step.current = (key) => {
      if (key === '/') {
        search.current?.focus()
        return true
      }
      if ((key !== 'j' && key !== 'k') || rows.length === 0) return false
      const at = rows.findIndex((c) => c.id === picked)
      const next = at === -1 ? 0 : Math.min(rows.length - 1, Math.max(0, at + (key === 'j' ? 1 : -1)))
      onPick(rows[next].id)
      return true
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (step.current(e.key)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const row = (c: CaseInfo, first: boolean) => {
    const own = units(c.id)
    const needs = isWaiting(c)
    const mins = minutesBetween(c.openedAt, snapshot.at)
    const primary = primaryOf(snapshot, c.id) ?? own[0]
    const late = c.band === 'CRITICAL' && c.status === 'ALERTED' && mins >= LATE_MINUTES
    const eta = primary ? tripEta(snapshot, primary) : null
    const problem = primary ? contactProblem(snapshot, primary) : null
    const doing = eta !== null ? `${primary.status === 'TRANSPORTING' ? 'hospital ' : ''}${eta} min`
      : primary?.status === 'ARRIVED' ? 'on scene' : caseStatus(c, snapshot.activeTrips).toLowerCase()
    const least = stale ? 'at least ' : ''
    const backup = own.slice(1).filter((t) => t.role === 'BACKUP').map((t) => plate(t.unitId)).join(', ')
    const support = own.slice(1).filter((t) => t.role !== 'BACKUP').map((t) => plate(t.unitId)).join(', ')
    const moreTitle = [backup && `Backup ${backup}`, support && `Supported by ${support}`].filter((x) => x).join('. ')
    const moreLabel = 'and ' + [backup && `${backup} as backup`, support && `${support} supporting`].filter((x) => x).join(', ')
    return (
      <li key={c.id} className={`${css.qrow} ${needs ? css.needRow : ''} ${c.id === picked ? css.picked : ''}`}
          onClick={() => onPick(c.id)}>
        <div className={css.line}>
          <Mark band={c.band} />
          <button type="button" className={css.name} aria-pressed={c.id === picked}>{c.patientName ?? c.patientId}</button>
          {c.age !== null && <span className={css.soft}>{ageSex(c.age, c.sex)}</span>}
          {c.urgentMessage && <span className={css.urgent}><MessageSquare size={12} aria-hidden="true" />Urgent</span>}
          {!c.urgentMessage && c.askedForHelp && <span className={css.plain}>Asked for help</span>}
          {needs && first
            ? <span className={css.waitBig} title="Waiting since the case opened">{stale && <small>at least </small>}{waitText(c.openedAt, snapshot.at)}</span>
            : <span className={`${css.since} ${late ? css.hot : ''}`} title="Since the case opened">
                {needs ? 'waiting' : 'open'} {least}<b>{mins}</b> min
              </span>}
        </div>
        <div className={css.line}>
          <b className={`${css.bandWord} ${css[c.band]}`}>{BAND[c.band]}</b>
          <News2Chip patientId={c.patientId} />
          <span className={css.unitsSide}>
            {!primary && (c.status === 'ALERTED'
              ? <span className={css.hot}>Needs a unit</span>
              : <span>{caseStatus(c, snapshot.activeTrips)}</span>)}
            {primary && <><Plate id={primary.unitId} size="sm" /> {problem ? <span className={css.lost}>{problem.short}</span> : <span>{doing}</span>}</>}
            {own.length > 1 && (
              <span title={moreTitle} aria-label={moreLabel}> +{own.length - 1}</span>
            )}
          </span>
        </div>
        {needs && first && c.status === 'ALERTED' && (
          <p className={css.where}>{c.address ?? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}`}</p>
        )}
      </li>
    )
  }

  const day = 24 * 60
  const old = (c: CaseInfo) => minutesBetween(c.openedAt, snapshot.at) >= day
  const watchedRow = (c: CaseInfo) => (
    <li key={c.id} className={`${css.qrow} ${c.id === picked ? css.picked : ''}`} onClick={() => onPick(c.id)}>
      <div className={css.line}>
        <button type="button" className={css.name} aria-pressed={c.id === picked}>{c.patientName ?? c.patientId}</button>
        {c.age !== null && <span className={css.soft}>{ageSex(c.age, c.sex)}</span>}
        <span className={css.since}>open <b>{openFor(minutesBetween(c.openedAt, snapshot.at))}</b></span>
      </div>
      <div className={css.line}><span className={css.soft}>{BAND[c.band]}, watching. No unit</span></div>
    </li>
  )

  if (watching) {
    const groups = [
      { title: 'Open over a day', cases: watched.filter(old) },
      { title: 'Opened in the last day', cases: watched.filter((c) => !old(c)) },
    ].filter((g) => g.cases.length > 0)
    return (
      <section className={`${css.pane} ${css.queue}`} aria-labelledby="queue-title">
        <div className={css.titleRow}>
          <h2 id="queue-title">Watching</h2>
          <span className={css.plain}>{watched.length}</span>
          <button type="button" className={`${css.btn} ${css.sm} ${css.end}`} onClick={() => setWatching(false)}>
            Back to open cases
          </button>
        </div>
        <p className={css.dim}>No unit is needed. A worse reading moves a case back to the open list by itself.</p>
        <div className={css.scroll}>
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className={css.group}>{g.title} ({g.cases.length})</h3>
              <ul className={css.plainList}>{g.cases.map(watchedRow)}</ul>
            </div>
          ))}
        </div>
        <p className={css.keys}><kbd>J</kbd> <kbd>K</kbd> step through cases</p>
      </section>
    )
  }

  return (
    <section className={`${css.pane} ${css.queue}`} aria-labelledby="queue-title">
      <div className={css.titleRow}>
        <h2 id="queue-title">Open cases</h2>
        <span className={css.plain}>{all.length}</span>
      </div>
      <div className={css.filters}>
        <label className={css.search}>
          <Search size={14} aria-hidden="true" />
          <input ref={search} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Patient or unit" aria-label="Search open cases" />
        </label>
        {bands.length > 1 && (
          <div role="group" aria-label="Show only" className={css.seg}>
            <button type="button" aria-pressed={band === null} onClick={() => setBand(null)}>All</button>
            {bands.map((b) => (
              <button key={b} type="button" aria-pressed={band === b} aria-label={`${BAND[b]} ${count(b)}`}
                      title={`${BAND[b]} only`} onClick={() => setBand(band === b ? null : b)}>
                <Mark band={b} size={11} />{count(b)}
              </button>
            ))}
          </div>
        )}
      </div>
      {all.length === 0 && q === '' && <p className={css.dim}>No case needs care right now.</p>}
      {(all.length > 0 || q !== '') && shown.length === 0 && (
        <p className={css.dim}>{q ? `No open case matches "${query.trim()}".` : 'No open case at this urgency.'}</p>
      )}
      <div className={css.scroll} onPointerEnter={hold} onPointerLeave={() => setHeld(null)} onFocus={hold}
           onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(null) }}>
        {fresh.length > 0 && (
          <button type="button" className={css.fresh} data-critical={fresh.some((c) => c.band === 'CRITICAL') || undefined}
                  onClick={() => setHeld(holdNow())}>
            {fresh.length === 1 ? '1 new case, show it' : `${fresh.length} new cases, show them`}
          </button>
        )}
        {waiting.length > 0 && <h3 className={`${css.group} ${css.hot}`}>Needs a unit ({waiting.length})</h3>}
        {waiting.length > 0 && <ul className={css.plainList}>{waiting.map((c, i) => row(c, i === 0))}</ul>}
        {others.length > 0 && (
          <h3 className={css.group}>{others.every((c) => units(c.id).length > 0) ? 'On a unit' : 'Other open cases'} ({others.length})</h3>
        )}
        {others.length > 0 && <ul className={css.plainList}>{others.map((c) => row(c, false))}</ul>}
      </div>
      {watched.length > 0 && (
        <button type="button" className={css.watching} onClick={() => setWatching(true)}>
          <b>Watching, no unit needed: {watched.length}</b><span>Show</span>
        </button>
      )}
      <p className={css.keys}><kbd>J</kbd> <kbd>K</kbd> step through cases <kbd>/</kbd> search</p>
    </section>
  )
}
