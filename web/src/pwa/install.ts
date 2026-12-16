import { useSyncExternalStore } from 'react'

/** Chrome's "this app can be installed" event: kept, so that Settings can show the prompt when asked. */
export interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>
}

let offer: InstallPrompt | null = null
const listeners = new Set<() => void>()
function set(next: InstallPrompt | null) {
  offer = next
  listeners.forEach((l) => l())
}

// it fires once, soon after the page loads, long before anyone opens Settings: listen from the start
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  set(e as InstallPrompt)
})
window.addEventListener('appinstalled', () => set(null))

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useInstallOffer() {
  return useSyncExternalStore(subscribe, () => offer)
}

/** Shows the browser's prompt. An offer can be used only once. */
export function install() {
  void offer?.prompt()
  set(null)
}
