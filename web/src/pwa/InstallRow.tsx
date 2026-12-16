import { Download } from 'lucide-react'
import { useState } from 'react'
import css from '../member/settings.module.css'
import { install, useInstallOffer } from './install'

/** Settings: "Install app". Gone once the app is running installed. */
export function InstallRow() {
  const offer = useInstallOffer()
  const [open, setOpen] = useState(false)
  const installed = window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as { standalone?: boolean }).standalone === true
  if (installed) return null
  // iPhones and iPads never offer a prompt (an iPad says it is a Mac, but a Mac has no touch)
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  const steps = ios ? 'In Safari, tap Share, then Add to Home Screen.'
    : "Open your browser's menu and choose Install app or Add to Home screen."
  return (
    <div className={css.list}>
      <button type="button" className={`${css.row} ${css.install}`} aria-expanded={offer ? undefined : open}
              onClick={() => (offer ? install() : setOpen(!open))}>
        <Download size={22} aria-hidden="true" />
        <span><b>Install app</b><small>{open && !offer ? steps : 'Keep MediDispatch on your home screen'}</small></span>
      </button>
    </div>
  )
}
