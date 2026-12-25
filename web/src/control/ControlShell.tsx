import { useCallback, useEffect, useRef, useState } from 'react'
import { Ambulance, Bell, FileHeart, Hospital, LogOut, Map as MapIcon, TriangleAlert, Volume2, VolumeX } from 'lucide-react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { clearSession } from '../api/auth'
import { SignInSettings } from '../components/SignInSettings'
import type { LiveSnapshot } from '../api/types'
import { useLiveSnapshot } from '../api/useLiveSnapshot'
import { clearLegs } from '../map/routes'
import { AppearancePicker } from '../components/AppearancePicker'
import { Bindu } from '../components/bindu/Bindu'
import { Logo } from '../components/Logo'
import { ageSex, clockSeconds, clockTime, isAmbulance, waitText } from '../labels'
import { useAlerts, type Alert } from './alerts'
import { AlertsPanel } from './AlertsPanel'
import type { Control, Panel } from './context'
import css from './control.module.css'
import { inQueueOrder } from './order'
import { CancelPanel, SendPanel, ServicePanel } from './panels'
import { canCancel, canSend } from './recommend'
import { useAlarm } from './sound'

const PAGES = [
  { to: '/control', label: 'Live', Icon: MapIcon },
  { to: '/control/cases', label: 'Cases', Icon: FileHeart },
  { to: '/control/fleet', label: 'Fleet', Icon: Ambulance },
  { to: '/control/hospitals', label: 'Hospitals', Icon: Hospital },
  { to: '/control/roads', label: 'Roads', Icon: TriangleAlert },
]

/** The feed sends once a second: this long without a picture and it is stale. */
const STALE_SECONDS = 5
/** This long with no picture at all and the screen says so. */
const FAILED_SECONDS = 10

/**
 * The control room's frame: the rail, the header with the city in one line, the strip for the oldest thing that must
 * not be missed, the alarm, and the steps that lie over the right of the page (alerts, send, cancel, out of
 * service). The live feed is opened once, here, so every page sees the same picture and alerts survive moving
 * between them. A critical case waiting for a unit opens itself on the Live page, but only while nothing is being
 * read: no case picked and no step or list open. Keys: A acknowledges the strip, S and C open send and cancel for the picked case, Esc goes back.
 */
export function ControlShell() {
  const { snapshot, connected, retry } = useLiveSnapshot()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const alerts = useAlerts(snapshot)
  const alarm = useAlarm(alerts.alerts)
  const [picked, setPicked] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [chat, setChat] = useState(false)
  useEffect(() => clearLegs, [])          // routes are kept only while the control room is open
  const age = useAge(snapshot)
  const stale = snapshot !== null && (!connected || age >= STALE_SECONDS)
  const failed = snapshot === null && age >= FAILED_SECONDS

  const pick = useCallback((id: string | null) => {
    setPicked(id)
    setPanel(null)
    setChat(false)
  }, [])
  // on a patient file the address says who, and their open case is the picked one
  const file = pathname.match(/^\/control\/patients\/(.+)$/)?.[1]
  const selected = snapshot?.openCases.find((c) =>
    file ? c.patientId === decodeURIComponent(file) : c.id === picked) ?? null
  const title = pathname.startsWith('/control/patients') ? 'Cases' : PAGES.find((p) => p.to === pathname)?.label ?? 'Live'

  // Opening it only shows it: nothing is focused or sent. Each case opens itself once, and one already looked at never.
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())
  const due = !selected && !panel && !stale && title === 'Live'
    ? inQueueOrder(snapshot?.openCases ?? []).find((c) => c.status === 'ALERTED' && c.band === 'CRITICAL' && !seen.has(c.id))
    : undefined
  if (due) {
    setPicked(due.id)
    setChat(false)
  }
  const shownId = due?.id ?? selected?.id
  if (shownId && !seen.has(shownId)) setSeen(new Set(seen).add(shownId))

  // the strip: a case left waiting comes first, then the oldest critical alert
  const critical = [...alerts.alerts].reverse().filter((a) => a.level === 'critical')
  const top = critical.find((a) => a.id.startsWith('late:')) ?? critical[0]

  const openCase = (id: string) => {
    pick(id)
    if (pathname !== '/control') navigate('/control')
  }

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (e.key === 'Escape') {
        if (panel) setPanel(null)
        else setPicked(null)
        return
      }
      const t = e.target instanceof Element ? e.target : null
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || t?.closest('input, textarea, select, [contenteditable="true"]')) return
      const key = e.key.toLowerCase()
      if (key === 'a' && top) {
        alerts.acknowledge(top.id)
      } else if (selected && !stale && (title === 'Live' || title === 'Cases')) {
        // only where the case is on screen, never from a stale picture, and never straight to the service
        const kind = key === 's' && canSend(selected) ? 'send' : key === 'c' && canCancel(selected) ? 'cancel' : null
        if (kind) {
          e.preventDefault()
          setPanel({ kind, caseId: selected.id })
        }
      }
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const panelCase = panel && 'caseId' in panel ? snapshot?.openCases.find((c) => c.id === panel.caseId) : undefined
  const waiting = snapshot ? inQueueOrder(snapshot.openCases).filter((c) => c.status === 'ALERTED') : []
  // Bindu keeps still while anyone is waiting or a critical alert is unread, and is not there at all beside a
  // question that needs an answer
  const still = waiting.length > 0 || critical.length > 0

  const control: Control = {
    snapshot, stale, failed, retry, picked: selected?.id ?? null, pick, panel, open: setPanel,
    alerts: alerts.alerts, preview, chat, setChat,
  }

  return (
    <div className={css.shell}>
      <nav className={css.rail} aria-label="Main">
        <span className={css.logo} title="MediDispatch"><Logo size={30} /></span>
        {PAGES.map(({ to, label, Icon }) => (
          <Link key={to} to={to} className={`${css.navItem} ${title === label ? 'is-selected' : ''}`}
                aria-current={title === label ? 'page' : undefined}>
            <Icon size={22} aria-hidden="true" /><span>{label}</span>
          </Link>
        ))}
        {/* glasses on a working shift, the nightcap when the city is quiet; still while anyone is waiting */}
        <span className={`${css.mascot} ${still ? css.still : ''}`}>
          {!panel && snapshot && <Bindu pose={railPose(title, snapshot)} size={56} place="control" urgent={still} />}
        </span>
        <button type="button" className={css.me} popoverTarget="control-me" aria-label="Appearance and sign out">CR</button>
        <Me />
      </nav>
      <div className={css.main}>
        <header className={css.top}>
          <h1>{title}</h1>
          {waiting.length > 0 && !stale && (
            <button type="button" className={`${css.btn} ${css.alarm}`} onClick={() => openCase(waiting[0].id)}>
              {waiting.length} awaiting a unit
            </button>
          )}
          <Summary snapshot={snapshot} stale={stale} />
          <div className={css.end}>
            <button type="button" className={`${css.btn} ${css.alarmToggle}`} aria-pressed={!alarm.muted} onClick={alarm.toggle}
                    aria-label={alarm.muted ? 'Alarm sound off' : 'Alarm sound on'}
                    title="Alarm sound for new critical alerts">
              {alarm.muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
              <span className={css.wideOnly}>Alarm sound</span>
              <i aria-hidden="true" />
              <span className={css.wideOnly}>{alarm.muted ? 'Off' : 'On'}</span>
            </button>
            <button type="button" className={css.btn} aria-pressed={panel?.kind === 'alerts'}
                    onClick={() => setPanel(panel?.kind === 'alerts' ? null : { kind: 'alerts' })}>
              <Bell size={16} aria-hidden="true" />
              <span className={critical.length > 0 ? css.hot : ''}>
                {alerts.alerts.length === 0 ? 'Alerts' : `${alerts.alerts.length} ${alerts.alerts.length === 1 ? 'alert' : 'alerts'}`}
              </span>
            </button>
            <span className={css.live} role="status">
              <i data-state={stale || failed ? 'off' : connected ? 'on' : 'wait'} aria-hidden="true" />
              {stale ? 'Not live' : connected ? 'Live' : failed ? 'Not connected' : 'Connecting'}
              {snapshot && !stale && <span className={css.wideOnly}>{clockSeconds(snapshot.at)}</span>}
            </span>
          </div>
        </header>
        {stale && snapshot && (
          <div className={`${css.strip} ${css.staleStrip}`} role="alert">
            <b>No live data since {clockSeconds(snapshot.at)}</b>
            <span>{age} s old, trying again. Sending and cancelling are off. <a href="tel:108">Call 108</a> or use radio.</span>
            <span className={css.stripEnd}><button type="button" className={`${css.btn} ${css.sm}`} onClick={retry}>Try now</button></span>
          </div>
        )}
        {!stale && top && snapshot && (
          <Strip alert={top} snapshot={snapshot} more={critical.length - 1} onOpen={openCase}
                 onMore={() => setPanel({ kind: 'alerts' })} onAcknowledge={() => alerts.acknowledge(top.id)} />
        )}
        <div className={css.body}>
          <Outlet context={control} />
          {panel?.kind === 'alerts' && (
            <AlertsPanel alerts={alerts.alerts} onAcknowledge={alerts.acknowledge}
                         onAcknowledgeWarnings={alerts.acknowledgeWarnings} onSelectCase={openCase}
                         onChat={(id) => { openCase(id); setChat(true) }}
                         onSee={(to) => { setPanel(null); navigate(to) }} onClose={() => setPanel(null)} />
          )}
          {snapshot && panel?.kind === 'send' && panelCase && (
            <SendPanel key={panelCase.id} snapshot={snapshot} openCase={panelCase} stale={stale}
                       onClose={() => setPanel(null)} onPreview={setPreview} />
          )}
          {snapshot && panel?.kind === 'cancel' && panelCase && (
            <CancelPanel key={panelCase.id} snapshot={snapshot} openCase={panelCase} stale={stale} onClose={() => setPanel(null)} />
          )}
          {snapshot && panel?.kind === 'service' && (
            <ServicePanel key={panel.unitId} snapshot={snapshot} unitId={panel.unitId} stale={stale} onClose={() => setPanel(null)} />
          )}
        </div>
      </div>
    </div>
  )
}

// her costume follows the page: wheel on Cases, doctor on Hospitals, wrench on Fleet while a unit is offline
function railPose(title: string, s: LiveSnapshot) {
  if (title === 'Cases') return 'steer'
  if (title === 'Hospitals') return 'doctor'
  if (title === 'Fleet') return s.units.some((u) => u.status === 'OFFLINE') ? 'wrench' : 'driver'
  return s.openCases.length > 0 ? 'glasses' : 'night'
}

// whole seconds since the last picture arrived (or since the screen opened, before the first one)
function useAge(snapshot: LiveSnapshot | null): number {
  const [state, setState] = useState<{ seen: LiveSnapshot | null; age: number }>({ seen: null, age: 0 })
  if (snapshot !== state.seen) setState({ seen: snapshot, age: 0 })
  useEffect(() => {
    const timer = setInterval(() => setState((s) => ({ ...s, age: s.age + 1 })), 1_000)
    return () => clearInterval(timer)
  }, [])
  return state.age
}

// the city in one line
function Summary({ snapshot, stale }: { snapshot: LiveSnapshot | null; stale: boolean }) {
  if (!snapshot) return <p className={css.summary}>Waiting for the first picture of the city</p>
  const free = (units: LiveSnapshot['units']) => units.filter((u) => u.status === 'AVAILABLE').length
  const ambulances = snapshot.units.filter((u) => isAmbulance(u.type))
  const als = ambulances.filter((u) => u.type === 'AMBULANCE_ALS')
  const others = snapshot.units.filter((u) => !isAmbulance(u.type))
  const watched = snapshot.openCases.filter((c) => c.status === 'MONITORING').length
  return (
    <p className={css.summary} aria-label="City summary">
      {stale && `As of ${clockTime(snapshot.at)}: `}
      <b>{snapshot.openCases.length - watched}</b> need care, {watched > 0 && <><b>{watched}</b> being watched, </>}<b>{free(ambulances)}</b> of {ambulances.length} ambulances free (<b>{free(als)}</b> ALS)
      {others.length > 0 && <>, <b>{free(others)}</b> of {others.length} nurses and doctors free</>}
    </p>
  )
}

function Strip({ alert, snapshot, more, onOpen, onMore, onAcknowledge }: {
  alert: Alert; snapshot: LiveSnapshot; more: number
  onOpen: (caseId: string) => void; onMore: () => void; onAcknowledge: () => void
}) {
  const c = snapshot.openCases.find((one) => one.id === alert.caseId)
  const text = c && alert.id.startsWith('late:') && c.status === 'ALERTED'
    ? `${c.patientName ?? c.patientId}${c.age !== null ? ', ' + ageSex(c.age, c.sex) + ',' : ''} has waited ${waitText(c.openedAt, snapshot.at)} for a unit`
    : alert.text
  return (
    <div className={css.strip} role="alert">
      <b className={css.hot}>Critical, {clockTime(alert.at)}</b>
      <span>{text}</span>
      <span className={css.stripEnd}>
        {more > 0 && <button type="button" className={`${css.btn} ${css.sm}`} onClick={onMore}>+{more} more</button>}
        {c && <button type="button" className={`${css.btn} ${css.sm}`} onClick={() => onOpen(c.id)}>Open</button>}
        <button type="button" className={`${css.btn} ${css.sm}`} onClick={onAcknowledge}>Acknowledge<kbd aria-hidden="true">A</kbd></button>
      </span>
    </div>
  )
}

// behind the round button at the foot of the rail
function Me() {
  const navigate = useNavigate()
  // one stray tap must not end a shift: the first tap asks, the second signs out
  const [asked, setAsked] = useState(false)
  return (
    <div id="control-me" popover="auto" className={css.menu} onToggle={() => setAsked(false)}>
      <p>Control room</p>
      <AppearancePicker name="control-appearance" />
      <SignInSettings />
      <button type="button" className={css.btn} onClick={() => {
        if (!asked) return setAsked(true)
        clearSession()
        navigate('/login', { replace: true })
      }}>
        <LogOut size={14} aria-hidden="true" />{asked ? 'Tap again to sign out' : 'Sign out'}
      </button>
    </div>
  )
}
