import { useState } from 'react'
import { problemText } from '../api/client'

/** One request at a time: busy while it runs, the service's message if it refuses, `done` when it succeeds. */
export function useCall(done?: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return {
    busy,
    error,
    run: (request: () => Promise<unknown>) => {
      setBusy(true)
      setError(null)
      request().then(
        () => {
          setBusy(false)
          done?.()
        },
        (e: unknown) => {
          setBusy(false)
          setError(problemText(e))
        },
      )
    },
  }
}
