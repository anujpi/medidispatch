import { useState } from 'react'
import { Loader, Plus, Search } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { invites, people, type Place } from '../api/people'
import { usePolling } from '../api/usePolling'
import { ErrorPanel } from '../components/ErrorPanel'
import { attention } from './attention'
import { InviteCard } from './InviteCard'
import { initials } from './initials'
import { MemberShell } from './MemberShell'
import member from './member.module.css'
import { PeopleMap } from './PeopleMap'
import css from './people.module.css'
import { clockTime } from '../labels'

/**
 * My people (design screen 8): the people connected to you on a map (those who share where they are) and as a
 * list, whoever needs you most on top: a call for help, then a reading outside normal, then everyone else. Search
 * by name. Invites waiting for you sit above, to accept (choosing what they see of you) or decline. Refreshes every 10 seconds, so a call for help shows quickly.
 */
// ponytail: refreshes by polling while the app is open; real push notifications come with the installable app.
export function PeopleTab() {
  const { patientId = '' } = useParams()
  const base = `/patient/${encodeURIComponent(patientId)}/people`
  const [search, setSearch] = useState('')
  const [refresh, setRefresh] = useState(0)
  const { data, error } = usePolling(`${patientId}:${refresh}`, () => Promise.all([people(), invites()]), 10_000)
  const [list, waiting] = data ?? [[], { sent: [], received: [] }]
  const rows = list
    .map((p) => ({ p, a: attention(p) }))
    .filter(({ p }) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((x, y) => x.a.rank - y.a.rank || x.p.name.localeCompare(y.p.name))

  return (
    <MemberShell patientId={patientId}>
      <div className={css.head}>
        <h1 className={member.title}>My people</h1>
        {!error && <Link viewTransition to={`${base}/add`} className={css.add}><Plus size={16} aria-hidden="true" />Add</Link>}
      </div>
      {error && <ErrorPanel error={error} home={`/patient/${encodeURIComponent(patientId)}`} />}
      {!data && !error && <p className={css.note}><Loader size={14} aria-hidden="true" /> Loading</p>}

      {waiting.received.map((i) => <InviteCard key={i.id} invite={i} onDone={() => setRefresh(refresh + 1)} />)}

      {list.length > 1 && (
        <label className={css.search}>
          <Search size={18} aria-hidden="true" />
          <input aria-label="Search your people" placeholder="Search your people" value={search}
                 onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}

      {list.some((p) => p.place) && <PeopleMap people={list} />}

      {data && list.length === 0 && (
        <div className={css.empty}>
          <b>Add the people who look out for you</b>
          <span>They see your vitals and when you ask for help. You choose what else they see.</span>
        </div>
      )}

      <ul className={css.list}>
        {rows.map(({ p, a }) => (
          <li key={p.patientId}>
            <Link viewTransition to={`${base}/${encodeURIComponent(p.patientId)}`} className={css.row}>
              <span className={member.avatar} aria-hidden="true">{initials(p.name)}</span>
              <span className={css.who}>
                <b>{p.name}</b>
                <span>{placeWords(p.place)}</span>
              </span>
              <span className={css.word} data-level={a.level}>{a.words}</span>
            </Link>
          </li>
        ))}
      </ul>

      {waiting.sent.length > 0 && (
        <p className={css.note}>Waiting for {waiting.sent.map((i) => i.phone).join(', ')} to accept.</p>
      )}
    </MemberShell>
  )
}

function placeWords(p: Place | null): string {
  if (!p) return 'Location not shared'
  if (p.help) return `Where help was sent${p.at ? ` at ${clockTime(p.at)}` : ''}`
  return 'Home'
}
