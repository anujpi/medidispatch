import { Check } from 'lucide-react'
import { clockTime } from '../labels'
import type { Alert } from './alerts'
import css from './control.module.css'
import { PanelFrame } from './panels'

/**
 * Every unacknowledged alert, newest first. An alert about a case opens that case. Critical ones are acknowledged one
 * at a time; only warnings can be cleared together.
 */
export function AlertsPanel({ alerts, onAcknowledge, onAcknowledgeWarnings, onSelectCase, onChat, onSee, onClose }: {
  alerts: Alert[]
  onAcknowledge: (id: string) => void
  onAcknowledgeWarnings: () => void
  onSelectCase: (caseId: string) => void
  onChat: (caseId: string) => void
  /** a warning about a unit or a hospital: go to the page that shows it */
  onSee: (to: string) => void
  onClose: () => void
}) {
  return (
    <PanelFrame title="Alerts" onClose={onClose}>
      {alerts.some((a) => a.level === 'warning') && (
        <button type="button" className={`${css.btn} ${css.sm}`} onClick={onAcknowledgeWarnings}>Acknowledge warnings</button>
      )}
      {alerts.length === 0 && <p className={css.dim}>No alerts. New ones appear here.</p>}
      <ul className={css.plainList}>
        {alerts.map((a) => (
          <li key={a.id} className={`${css.box} ${a.level === 'critical' ? css.boxHelp : ''}`}>
            <div className={css.line}>
              <b className={a.level === 'critical' ? css.hot : css.warn}>{a.level === 'critical' ? 'Critical' : 'Warning'}</b>
              <span className={css.dim}>{clockTime(a.at)}</span>
            </div>
            <p>{a.text}</p>
            <div className={css.row}>
              {a.caseId && a.id.startsWith('urgent:')
                ? <button type="button" className={`${css.btn} ${css.sm}`} onClick={() => onChat(a.caseId!)}>Open the chat</button>
                : a.caseId
                ? <button type="button" className={`${css.btn} ${css.sm}`} onClick={() => onSelectCase(a.caseId!)}>Open the case</button>
                : <button type="button" className={`${css.btn} ${css.sm}`}
                          onClick={() => onSee(a.id.startsWith('diversion:') ? '/control/hospitals'
                            : `/control/fleet?unit=${encodeURIComponent(a.id.slice('offline:'.length))}`)}>
                    {a.id.startsWith('diversion:') ? 'See hospitals' : 'See the unit'}
                  </button>}
              <button type="button" className={`${css.btn} ${css.sm}`} aria-label={`Acknowledge: ${a.text}`}
                      onClick={() => onAcknowledge(a.id)}><Check size={14} aria-hidden="true" />Acknowledge</button>
            </div>
          </li>
        ))}
      </ul>
      <p className={css.dim}>Critical alerts are acknowledged one at a time. An alert stays until then, even if its cause has passed.</p>
    </PanelFrame>
  )
}
