import { useState } from 'react'
import { ChevronRight, Loader, MapPinOff, Phone, Plus, Search } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { decline, invites, people, type Person } from '../api/people'
import { usePolling } from '../api/usePolling'
import { Bindu } from '../components/bindu/Bindu'
import { ErrorPanel } from '../components/ErrorPanel'
import { alarmTitle, attention } from './attention'
import { EMERGENCY_NUMBER } from './emergency'
import { InviteCard } from './InviteCard'
import { AliveBindu } from './AliveBindu'
import { BinduSpot } from './BinduSpot'
import { initials } from './initials'
import { MemberShell } from './MemberShell'
import { useBinduState } from './useBinduState'
import member from './member.module.css'
import { PeopleMap } from './PeopleMap'
import css from './people.module.css'
import { changedWords, unitWord } from './coming'

/**
 * My people (design boards People, PeopleEmpty, PeopleWaiting): anyone asking for help in red on top, the people who
 * share where they are on a map, then everyone as a list, whoever needs you most first. Search by name. Invites to
 * you sit above, invites you sent wait below and can be cancelled. Refreshes every 10 seconds, so a call for help
 * shows quickly.
 */
// ponytail: refreshes by polling while the app is open; real push notifications come with the installable app.
export function PeopleTab() {
  const { patientId = '' } = useParams()
  const base = `/patient/${encodeURIComponent(patientId)}/people`
  const [search, setSearch] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [hugging, setHugging] = useState(false)
  const [party, setParty] = useState(false)
  const noHelp = useBinduState(patientId)
  const { data, error } = usePolling(`${patientId}:${refresh}`, () => Promise.all([people(), invites()]), 10_000)
  const [list, waiting] = data ?? [[], { sent: [], received: [] }]
  const rows = list
    .map((p) => ({ p, a: attention(p) }))
    .filter(({ p }) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((x, y) => x.a.rank - y.a.rank || x.p.name.localeCompare(y.p.name))
  const asking = list.filter((p) => p.alarm)
  // Bindu keeps away while someone, or you, is waiting for help
  const bindu = !data ? 'wait' : asking.length > 0 ? 'off' : noHelp

  const empty = data && !list.length && !waiting.sent.length && !waiting.received.length

  const cancel = async (id: string) => {
    setProblem(null)
    try {
      await decline(id)
      setRefresh(refresh + 1)
    } catch {
      setProblem("That didn't go through. Try again.")
    }
  }

  return (
    <MemberShell patientId={patientId} bindu={bindu}>
      <div className={css.head}>
        <h1 className={css.heading}>My people</h1>
        {bindu === 'go' && !empty && (
          <BinduSpot tab={2}>
            <AliveBindu rest={hugging ? 'hug' : party ? 'party' : 'wave'} label="Play with Bindu" place="people" />
          </BinduSpot>
        )}
        {!error && !empty && <Link viewTransition to={`${base}/add`} className={css.invite}><Plus size={18} aria-hidden="true" />Invite</Link>}
      </div>
      {error && <ErrorPanel error={error} home={`/patient/${encodeURIComponent(patientId)}`} />}
      {!data && !error && <p className={css.note}><Loader size={14} aria-hidden="true" /> Loading</p>}

      {asking.map((p) => (
        <Link viewTransition key={p.patientId} to={`${base}/${encodeURIComponent(p.patientId)}`} className={css.helpCard}>
          <span className={member.avatar} aria-hidden="true">{initials(p.name)}</span>
          <span className={css.who}><b>{alarmTitle(p)}</b><span>{comingWords(p)}</span></span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
      ))}
      {asking.length > 0 && (
        <a href={`tel:${EMERGENCY_NUMBER}`} className={css.sos}><Phone size={16} aria-hidden="true" />Emergency: call {EMERGENCY_NUMBER}</a>
      )}

      {waiting.received.map((i) => <InviteCard key={i.id} invite={i} onDone={() => setRefresh(refresh + 1)}
                                               onAccepted={() => setParty(true)} />)}

      {list.length > 1 && (
        <label className={css.search}>
          <Search size={18} aria-hidden="true" />
          <input aria-label="Search your people" placeholder="Search your people" value={search}
                 onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}

      {list.some((p) => p.place) && (
        <div className={css.mapCard}>
          <PeopleMap people={list} />
          <span>Only people who share where they are</span>
        </div>
      )}

      {empty && (
        <div className={css.empty}>
          {bindu === 'go' && <Bindu pose="wave" size={112} place="people" />}
          <h2>Invite someone you trust</h2>
          <p>If you ask for help, they see it here in the app. You choose what else they see.</p>
          <Link viewTransition to={`${base}/add`} className={css.primary}><Plus size={18} aria-hidden="true" />Invite someone</Link>
        </div>
      )}

      {rows.length > 0 && (
        <ul className={css.list}>
          {rows.map(({ p, a }) => (
            <li key={p.patientId}>
              <Link viewTransition to={`${base}/${encodeURIComponent(p.patientId)}`} className={css.row}>
                {/* a hover or press on a face gets a hug from her; the press still opens the person */}
                <span className={member.avatar} aria-hidden="true" onPointerEnter={() => setHugging(true)}
                      onPointerDown={() => setHugging(true)} onPointerLeave={() => setHugging(false)}>{initials(p.name)}</span>
                <span className={css.who}>
                  <b>{p.name}</b>
                  <span className={css.status} data-level={a.level}>{a.words}</span>
                  {!p.place && <span className={css.faint}><MapPinOff size={13} aria-hidden="true" /> Location not shared</span>}
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {waiting.sent.map((i) => (
        <section key={i.id} className={css.card} aria-label={`Invite to ${i.phone}`}>
          <span className={css.who}><b>Waiting for +91 {i.phone} to accept</b></span>
          <p className={css.body}>We don't send texts yet. Tell them to open the app.</p>
          <button type="button" className={css.secondary} onClick={() => void cancel(i.id)}>Cancel invite</button>
        </section>
      ))}
      {problem && <p role="alert" className={css.problem}>{problem}</p>}
    </MemberShell>
  )
}

function comingWords(p: Person): string {
  if (!p.help) return 'Help is being arranged'
  const changed = changedWords(p.help)
  if (changed) return changed
  const eta = p.help.etaMinutes
  if (eta == null) return 'Help is being arranged'
  return `${unitWord(p.help.unitType)} ${eta} min away`
}
