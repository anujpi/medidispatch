import { useEffect, useState } from 'react'
import { ApiError, problemText } from './client'

/** What a polling screen gets. {@code data} keeps the last good answer while a later call fails. */
export interface PollState<T> {
  data: T | null
  error: ApiError | null
  loading: boolean
}

/**
 * Calls {@code load} now and then {@code everyMs} after each answer (never two calls at once), and stops when the component goes away or {@code key}
 * changes (for example another hospital id in the address). Answers that come back after that are ignored, so an old
 * hospital's list can never overwrite the new one's.
 *
 * @param key     what is being watched; a new key starts over
 * @param load    fetches the data (usually a getJson call)
 * @param everyMs how often to ask again
 */
export function usePolling<T>(key: string, load: () => Promise<T>, everyMs: number): PollState<T> {
  const [state, setState] = useState<PollState<T> & { key: string }>({ data: null, error: null, loading: true, key })

  // a new key starts from "loading", decided while rendering (React's way of resetting state when an input changes)
  if (state.key !== key) {
    setState({ data: null, error: null, loading: true, key })
  }

  useEffect(() => {
    let current = true
    let timer: ReturnType<typeof setTimeout> | undefined
    // self-scheduling: the next ask is planned only after this one has finished, so slow answers never pile up or
    // arrive out of order (one request in flight at a time)
    const tick = () => {
      load().then(
        (data) => { if (current) setState({ data, error: null, loading: false, key }) },
        (e: unknown) => {
          const error = e instanceof ApiError ? e : new ApiError(0, problemText(e))
          if (current) setState((before) => ({ ...before, error, loading: false }))
        },
      ).finally(() => { if (current) timer = setTimeout(tick, everyMs) })
    }
    tick()
    return () => {
      current = false
      clearTimeout(timer)
    }
    // `load` is a new function on every render; the key says when it really asks for something else
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, everyMs])

  return { data: state.data, error: state.error, loading: state.loading }
}
