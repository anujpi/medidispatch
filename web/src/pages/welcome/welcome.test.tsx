import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, currentSession, saveSession } from '../../api/auth'
import { AppRoutes } from '../../routes'
import { FakeEventSource, fakeFetch } from '../../test/fakes'
import { PAIRING_MS } from './BandPage'

const NEWCOMER = { token: 'new', role: 'NEWCOMER', facilityId: null, unitId: null, patientId: null,
  expiresAt: '2999-01-01T00:00:00Z' } as const
const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const

function openAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

function gpsAnswers(found: boolean) {
  const getCurrentPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
    if (found) ok({ coords: { latitude: 12.93, longitude: 77.62 } } as GeolocationPosition)
    else fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError)
  })
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
}

describe('about you', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(NEWCOMER)
  })

  it('a newcomer is sent to About you from anywhere', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/')

    expect(screen.getByRole('heading', { name: 'About you' })).toBeInTheDocument()
  })

  it('continues only with a name, birthday, sex and home, then makes the account', async () => {
    gpsAnswers(true)
    const fetch = fakeFetch({ '/api/me': [201, PATIENT], '/api/bands': [200, []] })
    vi.stubGlobal('fetch', fetch)
    openAt('/welcome/about')
    const go = screen.getByRole('button', { name: 'Continue' })

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Asha Rao' } })
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1957-03-14' } })
    fireEvent.click(screen.getByRole('button', { name: 'Female' }))
    fireEvent.click(screen.getByRole('button', { name: 'B+' }))
    expect(go).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
    expect(screen.getByText('Home location saved')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Allergies/), { target: { value: 'Penicillin' } })
    fireEvent.keyDown(screen.getByLabelText(/Allergies/), { key: 'Enter' })
    fireEvent.click(go)

    expect(await screen.findByRole('heading', { name: 'Your band' })).toBeInTheDocument()
    expect(currentSession()?.patientId).toBe('m-1')
    const sent = JSON.parse(String((fetch.mock.calls[0][1] as RequestInit).body))
    expect(sent).toMatchObject({ name: 'Asha Rao', dateOfBirth: '1957-03-14', sex: 'FEMALE', bloodGroup: 'B+',
      home: { latitude: 12.93, longitude: 77.62 }, allergies: ['Penicillin'], insuranceValidUntil: null })
  })

  it('says how to turn location on when it is refused', () => {
    gpsAnswers(false)
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/welcome/about')

    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Turn it on in your browser settings')
  })
})

describe('band and people', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })
  afterEach(() => vi.useRealTimers())

  const BANDS = [
    { id: 'medidispatch-demo', brand: 'MediDispatch', model: 'Demo band', measures: ['HEART_RATE'], approved: true },
    { id: 'apple-watch', brand: 'Apple', model: 'Watch Series 9+', measures: ['SPO2'], approved: false },
  ]

  it('only tested bands can be picked, and the demo pairs', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/bands': [200, BANDS] }))
    openAt('/welcome/band')

    const apple = await screen.findByRole('button', { name: /Apple Watch/ })
    expect(apple).toBeDisabled()
    expect(apple).toHaveTextContent('Being tested')

    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: /Demo band/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Pair this band' }))
    expect(screen.getByRole('status')).toHaveTextContent('Looking for your band')
    act(() => { vi.advanceTimersByTime(PAIRING_MS) })
    expect(screen.getByRole('status')).toHaveTextContent('Paired')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('heading', { name: 'Your people' })).toBeInTheDocument()
  })

  it('no band is fine', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/bands': [200, BANDS] }))
    openAt('/welcome/band')

    fireEvent.click(await screen.findByRole('button', { name: /I don't have a band/ }))

    expect(screen.getByRole('heading', { name: 'Your people' })).toBeInTheDocument()
  })

  it('saves the emergency contact and goes home', async () => {
    const fetch = fakeFetch({ '/api/me/emergency-contact': [204, undefined] })
    vi.stubGlobal('fetch', fetch)
    openAt('/welcome/people')

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Priya Rao' } })
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+91 98450 22222' } })
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))

    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/me/emergency-contact', expect.anything()))
    expect(JSON.parse(String((fetch.mock.calls[0][1] as RequestInit).body)))
      .toEqual({ name: 'Priya Rao', phone: '+91 98450 22222' })
  })

  it('a newcomer cannot skip About you', () => {
    saveSession(NEWCOMER)
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/welcome/band')

    expect(screen.queryByRole('heading', { name: 'Your band' })).not.toBeInTheDocument()
  })
})
