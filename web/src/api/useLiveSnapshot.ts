import { useEffect, useState } from 'react'
import { currentSession, signedOut } from './auth'
import { openLive, type LiveConnection } from './liveFeed'
import type { LiveSnapshot } from './types'

/** What a live screen gets: the latest picture (null until the first arrives) and whether the stream is up. */
export interface LiveState {
  snapshot: LiveSnapshot | null
  connected: boolean
}

/** How long to wait before reconnecting after a drop. */
const RETRY_MS = 2_000

/**
 * Listens to the service's live feed (GET /api/live): a "snapshot" event with the whole picture once a second, sent
 * with the signed-in person's token. After a drop it reconnects every 2 seconds; meanwhile {@code connected} is false
 * and the last picture stays on screen. A 401 means the sign-in has ended: the app goes back to the sign-in page.
 * The stream is closed when the component using this goes away. The live city is the control room's: for anyone
 * else no stream is opened, and the state stays empty.
 *
 * <p>Every screen that calls this opens its own stream. ponytail: fine for one screen per tab; share one stream
 * through a React context if a page ever shows several live widgets.
 */
export function useLiveSnapshot(): LiveState & { retry: () => void } {
  const [state, setState] = useState<LiveState>({ snapshot: null, connected: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    let connection: LiveConnection | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    if (currentSession()?.role !== 'OPERATOR') return

    const connect = () => {
      connection = openLive('/api/live', currentSession()?.token ?? null, {
        event: (name, data) => {
          if (name !== 'snapshot') return
          try {
            setState({ snapshot: JSON.parse(data) as LiveSnapshot, connected: true })
          } catch {
            // a broken picture is skipped; the next one comes in a second
          }
        },
        error: (status) => {
          setState((before) => ({ ...before, connected: false }))
          if (stopped) return
          if (status === 401) {
            signedOut()
            return
          }
          retry = setTimeout(() => connect(), RETRY_MS)
        },
      })
    }
    connect()

    return () => {
      stopped = true
      clearTimeout(retry)
      connection?.close()
    }
  }, [attempt])

  // "Try now": drops the stream and opens it again without waiting for the next retry
  return { ...state, retry: () => setAttempt((n) => n + 1) }
}
