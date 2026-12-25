import { Navigate, useNavigate, useParams } from 'react-router'
import { Bindu } from '../components/bindu/Bindu'
import { CaseFile } from './CaseFile'
import { useControl } from './context'
import css from './control.module.css'
import { worstCase } from './order'
import { Queue } from './Queue'
import { Waiting } from './Waiting'

/**
 * The queue beside the patient's file. The address carries whose file is open; the shell picks their case from it.
 * Opened with no one chosen, it opens the worst case itself (reading only: nothing is sent), and says so plainly when
 * there is no case to open.
 */
export function CasesPage() {
  const { patientId } = useParams()
  const { snapshot, stale, failed, retry, picked, open } = useControl()
  const navigate = useNavigate()
  // a file opened by its address is read without waiting for the live feed
  if (!snapshot) {
    return patientId
      ? <div className={`${css.pane} ${css.file}`}><CaseFile key={patientId} patientId={patientId} snapshot={null} stale={false} open={open} /></div>
      : <Waiting failed={failed} retry={retry} />
  }

  const worst = patientId ? undefined : worstCase(snapshot.openCases)
  if (worst) return <Navigate to={`/control/patients/${encodeURIComponent(worst.patientId)}`} replace />

  const openFile = (caseId: string) => {
    const c = snapshot.openCases.find((one) => one.id === caseId)
    if (c) navigate(`/control/patients/${encodeURIComponent(c.patientId)}`)
  }
  return (
    <div className={`${css.cols} ${css.two}`}>
      <Queue snapshot={snapshot} stale={stale} picked={picked} onPick={openFile} />
      <div className={`${css.pane} ${patientId ? css.file : css.emptyDetail}`}>
        {patientId
          ? <CaseFile key={patientId} patientId={patientId} snapshot={snapshot} stale={stale} open={open} />
          : (
            <div role="status">
              <Bindu pose="glasses" size={96} place="control" />
              <h2>Select a case to open its patient file</h2>
              <p>No case needs care right now. When one does, the worst opens here by itself.</p>
              <p className={css.hint}><kbd>J</kbd> <kbd>K</kbd> step through cases, <kbd>/</kbd> search</p>
            </div>
          )}
      </div>
    </div>
  )
}
