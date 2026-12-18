import { act, cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'
import { COUNTDOWN_SECONDS } from './CountdownPage'
import { FROM_HOLD } from './emergency'

const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const
const ME = { id: 'm-1', latitude: 12.93, longitude: 77.62, name: 'Meera Rao', age: 40, sex: 'FEMALE', emergencyContact: null }

/** a normal reading `minutesAgo` minutes ago, with breathing included (Home has no tile for it) */
const reading = (minutesAgo: number) => ({
  patientId: 'm-1', timeStamp: new Date(Date.now() - minutesAgo * 60_000).toISOString(), heartRate: 75, respRate: 16,
  spo2: 98, systolicBp: 120, diastolicBp: 80, temperature: 36.8, consciousness: 'ALERT',
})

function openHome(minutesAgo: number | null) {
  const hour = minutesAgo === null ? [] : [reading(minutesAgo)]
  vi.stubGlobal('fetch', fakeFetch({
    '/api/patients/m-1': [200, ME], '/api/patients/m-1/vitals?hours=1': [200, hour], '/api/patients/m-1/vitals?hours=6': [200, hour],
  }))
  render(<MemoryRouter initialEntries={['/patient/m-1']}><AppRoutes /></MemoryRouter>)
}

describe('Home states', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('the ring counts the four tiles it shows', async () => {
    openHome(2)
    expect(await screen.findByText('All 4 readings are normal.')).toBeInTheDocument()
    expect(screen.getByText('4/4')).toBeInTheDocument()
    expect(screen.getByText('98')).toBeInTheDocument()
    expect(screen.queryByText('98 %')).toBeNull()
  })

  it('a reading older than ten minutes turns Home grey and names its time', async () => {
    openHome(30)
    expect(await screen.findByRole('heading', { name: /hasn't checked in since/ })).toBeInTheDocument()
    expect(screen.queryByText(/readings are normal/)).toBeNull()
  })

  it('Hold for help and Call 108 are on Home even when the first load fails', async () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    render(<MemoryRouter initialEntries={['/patient/m-1']}><AppRoutes /></MemoryRouter>)
    const main = await screen.findByRole('main')
    expect(await within(main).findByRole('button', { name: 'Hold for help' })).toBeInTheDocument()
    expect(within(main).getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
  })

  it('Hold for help and Call 108 are on a calm Home too', async () => {
    openHome(2)
    const main = await screen.findByRole('main')
    expect(await within(main).findByRole('button', { name: 'Hold for help' })).toBeInTheDocument()
    expect(within(main).getByRole('link', { name: 'Call 108' })).toBeInTheDocument()
  })
})

describe('the countdown runs on a deadline', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
    Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows the time left by the clock, however the timer is delayed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME] }))
    render(<MemoryRouter initialEntries={[{ pathname: '/patient/m-1/sos', state: FROM_HOLD }]}><AppRoutes /></MemoryRouter>)
    await screen.findByText('Sending help in')
    // a long pause (a backgrounded phone) takes the clock past 6 s in one jump; one tick later the number agrees
    act(() => { vi.setSystemTime(Date.now() + 6_000); vi.advanceTimersByTime(250) })
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', `${COUNTDOWN_SECONDS - 6} seconds left`)
  })
})
