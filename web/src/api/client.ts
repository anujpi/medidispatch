import { currentSession, signedOut } from './auth'
import type { ProblemDetail } from './types'

/**
 * A request that did not succeed. {@code status} is the HTTP status, or 0 when the service could not be reached at
 * all (it is down, or the network is), so screens can tell "not found" from "offline". {@code reason} is the
 * service's short code for a refusal (e.g. NOT_YOUR_PATIENT), and the message its words for it.
 */
export class ApiError extends Error {
  readonly status: number
  readonly reason: string | null

  constructor(status: number, message: string, reason: string | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.reason = reason
  }

  /** @returns true when no answer came back at all */
  get unreachable(): boolean {
    return this.status === 0
  }
}

/** What a person reads when no answer came back: no jargon, and what to do. */
export const UNREACHABLE = "Can't reach MediDispatch. Check your connection and try again."

/** A failed request in words a person can read: the service's own, or a plain line, never "TypeError: ...". */
export function problemText(e: unknown): string {
  return e instanceof ApiError ? e.message : "That didn't go through. Try again."
}

/**
 * Sends one request to the service and reads the JSON answer. Paths are relative ("/api/..."): the dev server's
 * proxy, or the same origin in production, takes them to the service. The signed-in person's token goes with every
 * request; a 401 outside the sign-in calls themselves means the sign-in has ended, so the app goes back to the
 * sign-in page.
 *
 * @throws ApiError for any answer that is not 2xx (with the ProblemDetail's "detail" as the message), or with status
 *         0 when the service cannot be reached
 */
/** No request waits longer than this: a hung connection becomes "unreachable" instead of a spinner for ever. */
export const REQUEST_TIMEOUT_MS = 20_000

async function request<T>(method: string, path: string, body?: unknown, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<T> {
  let response: Response
  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    // a Blob (a photo) goes as it is, with its own type; anything else as JSON
    const raw = body instanceof Blob
    if (body !== undefined) headers['Content-Type'] = raw ? body.type : 'application/json'
    const token = currentSession()?.token
    if (token) headers.Authorization = `Bearer ${token}`
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new ApiError(0, UNREACHABLE)
  }
  // a dev proxy whose target is down answers 502/503/504 itself: to the screen that is "unreachable" too
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new ApiError(0, UNREACHABLE)
  }
  if (response.status === 401 && !path.startsWith('/api/auth/')) {
    signedOut()
    throw new ApiError(401, 'Your sign-in has ended. Sign in again.')
  }
  const text = await response.text().catch(() => { throw new ApiError(0, UNREACHABLE) })
  if (!response.ok) {
    const problem = readProblem(text)
    throw new ApiError(response.status, problem.detail ?? problem.title ?? `The service answered ${response.status}`,
      problem.reason ?? null)
  }
  return (text === '' ? undefined : JSON.parse(text)) as T
}

// the ProblemDetail, if the body is one
function readProblem(text: string): ProblemDetail {
  try {
    const problem = JSON.parse(text) as ProblemDetail | null
    return problem && typeof problem === 'object' ? problem : {}
  } catch {
    return {}
  }
}

/** GET a JSON resource. */
export function getJson<T>(path: string): Promise<T> {
  return request<T>('GET', path)
}

/** POST a JSON body; resolves to the JSON answer, or undefined when there is none (201/204 with no body). */
export function postJson<T = void>(path: string, body?: unknown, timeoutMs?: number): Promise<T> {
  return request<T>('POST', path, body, timeoutMs)
}

/** PUT a JSON body. */
export function putJson<T = void>(path: string, body: unknown): Promise<T> {
  return request<T>('PUT', path, body)
}

/** PUT a file (a photo) as it is, with the Blob's own content type. */
export function putBlob(path: string, blob: Blob): Promise<void> {
  return request<void>('PUT', path, blob)
}

/** DELETE a resource. */
export function del(path: string): Promise<void> {
  return request<void>('DELETE', path)
}
