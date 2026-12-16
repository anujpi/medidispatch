import { useEffect, useRef } from 'react'

const SCRIPT = 'https://accounts.google.com/gsi/client'

// the little of Google Identity Services that is used
interface Gsi {
  initialize(options: { client_id: string; callback: (answer: { credential: string }) => void }): void
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void
}
declare global {
  interface Window { google?: { accounts: { id: Gsi } } }
}

/**
 * Google's own sign-in button. Its script is loaded only when this is shown, which is only when the service has a
 * client id. `onCredential` gets the ID token for the service to check.
 */
export function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (idToken: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  // Google keeps the first callback: it reads the latest one from here
  const latest = useRef(onCredential)
  useEffect(() => { latest.current = onCredential })

  useEffect(() => {
    const draw = () => {
      const gsi = window.google?.accounts.id
      if (!gsi || !box.current) return
      gsi.initialize({ client_id: clientId, callback: (answer) => latest.current(answer.credential) })
      box.current.replaceChildren()
      gsi.renderButton(box.current, {
        theme: document.documentElement.dataset.theme === 'day' ? 'outline' : 'filled_black',
        size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(box.current.clientWidth || 320, 400),
      })
    }
    if (window.google) {
      draw()
      return
    }
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`)
    if (!script) {
      script = document.createElement('script')
      script.src = SCRIPT
      script.async = true
      document.head.appendChild(script)
    }
    script.addEventListener('load', draw)
    return () => script.removeEventListener('load', draw)
  }, [clientId])

  // height held so the page does not jump when the button arrives
  return <div ref={box} style={{ minHeight: 44, display: 'flex', justifyContent: 'center' }} />
}
