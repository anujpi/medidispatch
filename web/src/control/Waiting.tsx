import css from './control.module.css'

/** Before the first picture: skeletons, and after ten seconds a plain statement with what to do. */
export function Waiting({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (failed) {
    return (
      <div className={`${css.pane} ${css.centred}`} role="alert">
        <h2>Can't reach the live feed</h2>
        <p className={css.soft}>Nothing has arrived for 10 seconds. Check your connection and that the service is running.</p>
        <p><b>For an emergency now, call 108 or use radio.</b></p>
        <div className={css.row}>
          <button type="button" className={`${css.btn} ${css.primary}`} onClick={retry}>Retry</button>
          <a className={css.btn} href="tel:108">Call 108</a>
        </div>
      </div>
    )
  }
  return (
    <div className={css.cols}>
      <Skeleton />
      <div className={`${css.pane} ${css.centred}`}>
        <p>Connecting to the live feed</p>
        <p className={css.soft}>The city appears within a second. If it takes longer, check your connection.</p>
      </div>
      <Skeleton />
    </div>
  )
}

function Skeleton() {
  return (
    <div className={`${css.pane} ${css.queue}`} aria-hidden="true">
      {[36, 90, 56, 56, 56].map((height, i) => <span key={i} className={css.skeleton} style={{ height }} />)}
    </div>
  )
}
