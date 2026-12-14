import { postJson } from '../api/client'
import type { CaseInfo, LiveSnapshot, UnitInfo } from '../api/types'
import { useDriveMinutes } from '../api/useDriveMinutes'
import { plate } from '../labels'
import css from './control.module.css'
import { autoReason, candidates, primaryOf } from './recommend'
import { useCall } from './useCall'

/**
 * One click sends the recommended unit (the nearest free one of the type this urgency gets) with a factual reason
 * written for the record; "Other units" opens the list, where choosing another asks why.
 */
export function SendRecommended({ snapshot, openCase, stale, onOthers }: {
  snapshot: LiveSnapshot
  openCase: CaseInfo
  stale: boolean
  onOthers: () => void
}) {
  const call = useCall()
  const best = candidates(snapshot, openCase)[0]?.unit
  const current = primaryOf(snapshot, openCase.id)
  if (!best) {
    return <p className={css.dim}>No unit free. One is sent as soon as there is one.</p>
  }
  const reason = autoReason(snapshot, openCase, best)
  return (
    <div className={css.send}>
      <div className={css.row}>
        <SendButton openCase={openCase} unit={best} disabled={stale || call.busy}
                    onSend={() => call.run(() => postJson(`/api/cases/${encodeURIComponent(openCase.id)}/send`,
                      { unitId: best.id, reason }))} />
        {/* S opens the list, it never sends */}
        <button type="button" className={css.btn} disabled={stale} onClick={onOthers}>
          Other units<kbd aria-hidden="true">S</kbd>
        </button>
      </div>
      <p className={css.dim}>Recorded as: {reason}{current && `. ${plate(current.unitId)} is freed`}</p>
      {call.error && <p role="alert" className={css.error}>Not sent. {call.error}</p>}
    </div>
  )
}

function SendButton({ openCase, unit, disabled, onSend }: {
  openCase: CaseInfo; unit: UnitInfo; disabled: boolean; onSend: () => void
}) {
  const minutes = useDriveMinutes(`send|${openCase.id}|${unit.id}`, [unit.latitude, unit.longitude],
    [openCase.latitude, openCase.longitude])
  return (
    <button type="button" className={`${css.btn} ${css.primary} ${css.grow} ${css.big}`} disabled={disabled}
            onClick={onSend}>
      Send {plate(unit.id)}{minutes === null ? '' : `, ${minutes} min`}
    </button>
  )
}
