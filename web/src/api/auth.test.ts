import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fakeFetch, FakeEventSource } from '../test/fakes'
import { canOpen, currentSession, homeFor, saveSession, SIGNED_OUT_EVENT, type Session } from './auth'
import { getJson, postJson } from './client'
import { parseEvents } from './liveFeed'
import { useLiveSnapshot } from './useLiveSnapshot'

const NURSE: Session = { token: 't', role: 'HOSPITAL', facilityId: 'blr-h-jayanagar', unitId: null,
  expiresAt: '2999-01-01T00:00:00Z' }

describe('the session', () => {
  it('counts an expired session as none, and forgets it', () => {
    saveSession({ ...NURSE, expiresAt: '2000-01-01T00:00:00Z' })

    expect(currentSession()).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('sends each role to its own screen', () => {
    expect(homeFor(NURSE)).toBe('/hospital/blr-h-jayanagar')
    expect(homeFor({ ...NURSE, role: 'CREW', facilityId: null, unitId: 'als-1' })).toBe('/crew/als-1')
    expect(homeFor({ ...NURSE, role: 'OPERATOR', facilityId: null })).toBe('/control')
    expect(homeFor({ ...NURSE, role: 'PATIENT', facilityId: null, patientId: 'p001' })).toBe('/patient/p001')
    expect(homeFor({ ...NURSE, role: 'NEWCOMER', facilityId: null })).toBe('/welcome/about')
  })

  it('lets a newcomer open only About you, and a new patient the steps after it', () => {
    const newcomer: Session = { ...NURSE, role: 'NEWCOMER', facilityId: null }
    const patient: Session = { ...NURSE, role: 'PATIENT', facilityId: null, patientId: 'm-1' }
    expect(canOpen(newcomer, '/welcome/about')).toBe(true)
    expect(canOpen(newcomer, '/welcome/band')).toBe(false)
    expect(canOpen(newcomer, '/control')).toBe(false)
    expect(canOpen(patient, '/welcome/band')).toBe(true)
    expect(canOpen(patient, '/welcome/people')).toBe(true)
    expect(canOpen(patient, '/welcome/about')).toBe(false)
  })
})

describe('the client and the token', () => {
  it('sends the token with every call', async () => {
    const fetch = fakeFetch({ '/api/facilities': [200, []] })
    vi.stubGlobal('fetch', fetch)

    await getJson('/api/facilities')

    const init = fetch.mock.calls[0][1] as RequestInit
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer test-token')
  })

  it('signs out when the service refuses the token', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/facilities': [401, { status: 401 }] }))
    const heard = vi.fn()
    window.addEventListener(SIGNED_OUT_EVENT, heard)

    await expect(getJson('/api/facilities')).rejects.toMatchObject({ status: 401 })

    expect(currentSession()).toBeNull()
    expect(heard).toHaveBeenCalledOnce()
    window.removeEventListener(SIGNED_OUT_EVENT, heard)
  })

  it('does not sign out on a wrong login code (that 401 is the login\'s own answer)', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/auth/token': [401, { status: 401, detail: 'Wrong or expired code' }] }))

    await expect(postJson('/api/auth/token', { phone: '+91 98450 12345', code: '000000' }))
      .rejects.toMatchObject({ status: 401 })

    expect(currentSession()).not.toBeNull()
  })

  it('opens the live feed with the token, and signs out when it is refused', () => {
    FakeEventSource.install()
    renderHook(() => useLiveSnapshot())
    expect(FakeEventSource.latest().token).toBe('test-token')

    act(() => FakeEventSource.latest().fail(401))

    expect(currentSession()).toBeNull()
  })
})

describe('parseEvents', () => {
  it('cuts whole events off the front and keeps the unfinished rest', () => {
    const { events, rest } = parseEvents(': keep-alive\n\nevent: snapshot\ndata: {"a":\ndata: 1}\n\nevent: snap')

    expect(events).toEqual([{ name: 'snapshot', data: '{"a":\n1}' }])
    expect(rest).toBe('event: snap')
  })

  it('reads Windows line ends and names a nameless event "message"', () => {
    expect(parseEvents('data: hi\r\n\r\n').events).toEqual([{ name: 'message', data: 'hi' }])
  })
})

describe('who opens which screen', () => {
  it('the control room opens everything; others only their own screen and below it', () => {
    const ops = { ...NURSE, role: 'OPERATOR' as const, facilityId: null }
    expect(canOpen(ops, '/hospital/blr-h-other')).toBe(true)

    expect(canOpen(NURSE, '/hospital/blr-h-jayanagar')).toBe(true)
    expect(canOpen(NURSE, '/hospital/blr-h-jayanagar/patients/p001')).toBe(true)
    expect(canOpen(NURSE, '/hospital/blr-h-jayanagar-2')).toBe(false)
    expect(canOpen(NURSE, '/control')).toBe(false)
    expect(canOpen(NURSE, '/')).toBe(false)
  })

  it('a refusal carries the service\'s words and reason', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p9': [403, { status: 403, title: 'Not allowed', detail: 'This patient isn\'t coming to you.',
        reason: 'NOT_YOUR_PATIENT' }],
    }))

    await expect(getJson('/api/patients/p9')).rejects.toMatchObject({
      status: 403, reason: 'NOT_YOUR_PATIENT', message: 'This patient isn\'t coming to you.',
    })
    expect(currentSession()).not.toBeNull()
  })

  it('opens no city feed for a hospital', () => {
    saveSession(NURSE)
    FakeEventSource.install()

    const { result } = renderHook(() => useLiveSnapshot())

    expect(FakeEventSource.instances).toHaveLength(0)
    expect(result.current.snapshot).toBeNull()
  })
})
