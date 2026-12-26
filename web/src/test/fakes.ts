import { vi } from 'vitest'
import { setLiveOpener, type LiveConnection, type LiveHandlers } from '../api/liveFeed'
import type { LiveSnapshot } from '../api/types'

/**
 * A stand-in for the live feed's connection (jsdom cannot stream fetch bodies): tests push events with emit() and drop
 * the stream with fail(). Every connection opened is kept in {@link FakeEventSource.instances}.
 */
export class FakeEventSource implements LiveConnection {
  static instances: FakeEventSource[] = []

  readonly url: string
  readonly token: string | null
  closed = false
  private readonly handlers: LiveHandlers

  constructor(url: string, token: string | null, handlers: LiveHandlers) {
    this.url = url
    this.token = token
    this.handlers = handlers
    FakeEventSource.instances.push(this)
  }

  close() {
    this.closed = true
  }

  /** Delivers one event, as the service would. */
  emit(type: string, data: string) {
    this.handlers.event(type, data)
  }

  /** The connection drops (0), or the service refuses it (an HTTP status, e.g. 401). */
  fail(status = 0) {
    this.handlers.error(status)
  }

  /** Opens every live stream of the current test on this fake. */
  static install() {
    FakeEventSource.instances = []
    setLiveOpener((url, token, handlers) => new FakeEventSource(url, token, handlers))
  }

  /** @returns the stream most recently opened */
  static latest(): FakeEventSource {
    return FakeEventSource.instances[FakeEventSource.instances.length - 1]
  }
}

/** A small live picture: one free and one busy unit, two open cases, one trip. */
export function sampleSnapshot(): LiveSnapshot {
  return {
    at: '2026-11-24T13:00:00Z',
    units: [
      { id: 'als-1', type: 'AMBULANCE_ALS', status: 'ASSIGNED', latitude: 12.93, longitude: 77.62,
        lastSeenAt: null, baseId: 'blr-h-koramangala', driverName: 'Ravi Kumar' },
      { id: 'bls-1', type: 'AMBULANCE_BLS', status: 'AVAILABLE', latitude: 12.92, longitude: 77.59,
        lastSeenAt: null, baseId: 'blr-h-jayanagar', driverName: null },
    ],
    openCases: [
      { id: 'c-medium', patientId: 'p002', status: 'ALERTED', band: 'MEDIUM', openedAt: '2026-11-24T12:50:00Z',
        latitude: 12.95, longitude: 77.6, patientName: 'Meena Iyer', address: null, phone: null, askedForHelp: false, urgentMessage: false, age: 41, sex: 'FEMALE' },
      { id: 'c-critical', patientId: 'p001', status: 'RESPONDING', band: 'CRITICAL', openedAt: '2026-11-24T12:55:00Z',
        latitude: 12.94, longitude: 77.61, patientName: 'Asha Rao', address: null, phone: null, askedForHelp: false, urgentMessage: false, age: 68, sex: 'FEMALE' },
    ],
    activeTrips: [
      { id: 't-1', caseId: 'c-critical', unitId: 'als-1', role: 'PRIMARY', status: 'EN_ROUTE',
        assignedAt: '2026-11-24T12:56:00Z', hospitalId: null, needs: [],
        statusSince: '2026-11-24T12:56:00Z', contactLostAt: null },
    ],
    facilities: [],
  }
}

/** A fetch() stand-in answering from a table of path -> [status, body]; anything else is a 404. */
export function fakeFetch(answers: Record<string, [number, unknown]>) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    void init                                           // typed so tests can read what was sent
    const path = String(input)
    const answer = answers[path]
    if (!answer) {
      return new Response(JSON.stringify({ status: 404, detail: `No ${path}` }), { status: 404 })
    }
    // no body at all (null, not ''): a 204 answer may not have one
    return new Response(answer[1] === undefined ? null : JSON.stringify(answer[1]), { status: answer[0] })
  })
}
