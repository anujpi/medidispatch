import { useNavigate, useParams } from 'react-router'
import { CaseFile } from './CaseFile'
import { useControl } from './context'
import css from './control.module.css'
import { Queue } from './Queue'
import { Waiting } from './Waiting'

/** The queue beside the patient's file. The address carries whose file is open; the shell picks their case from it. */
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

  const openFile = (caseId: string) => {
    const c = snapshot.openCases.find((one) => one.id === caseId)
    if (c) navigate(`/control/patients/${encodeURIComponent(c.patientId)}`)
  }
  return (
    <div className={`${css.cols} ${css.two}`}>
      <Queue snapshot={snapshot} stale={stale} picked={picked} onPick={openFile} />
      <div className={`${css.pane} ${css.file}`}>
        {patientId
          ? <CaseFile key={patientId} patientId={patientId} snapshot={snapshot} stale={stale} open={open} />
          : <p className={css.soft}>Pick a case to read the patient's file.</p>}
      </div>
    </div>
  )
}
