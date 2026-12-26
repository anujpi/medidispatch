import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import type { BackupUnit, HelpInfo } from '../api/types'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'
import { COUNTDOWN_SECONDS } from './CountdownPage'
import { HOLD_MS } from './useHold'
import { FROM_HOLD } from './emergency'

const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const
const ME = { id: 'm-1', latitude: 12.93, longitude: 77.62, name: 'Asha Rao', age: 68, sex: 'FEMALE',
  emergencyContact: { name: 'Priya Rao', phone: '+91 98450 22222' } }
const COMING: HelpInfo = { caseId: 'c-1', status: 'RESPONDING', band: 'HIGH', askedForHelp: true,
  unitType: 'AMBULANCE_BLS', unitId: 'bls-3', tripStatus: 'EN_ROUTE', etaMinutes: 6, hospitalName: null, hospitalPhone: null, hospitalLatitude: null, hospitalLongitude: null,
  patientLatitude: 12.93, patientLongitude: 77.62, unitLatitude: 12.95, unitLongitude: 77.6, driverName: 'Suresh',
  connectLine: '+91 80 4700 2031', contactLost: null, backup: null, at: '2026-12-05T20:00:00Z' }

function openAt(path: string) {
  return render(<MemoryRouter initialEntries={[{ pathname: path, state: FROM_HOLD }]}><AppRoutes /></MemoryRouter>)
}

function noGps() {
  Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true })
}

describe('asking for help', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
    noGps()
  })
  afterEach(() => vi.useRealTimers())

  it('holding the button starts the countdown; letting go early does nothing', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/vitals?hours=1': [200, []] }))
    openAt('/patient/m-1')
    await screen.findByRole('heading', { level: 1, name: /Asha/ })         // Home has loaded: its own hold button is there
    const [hold] = await screen.findAllByRole('button', { name: 'Hold for help' })     // Home's big one, then the dock's

    vi.useFakeTimers()
    fireEvent.pointerDown(hold)
    act(() => { vi.advanceTimersByTime(HOLD_MS - 200) })
    fireEvent.pointerUp(hold)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByText('Sending help in')).not.toBeInTheDocument()

    fireEvent.pointerDown(hold)
    act(() => { vi.advanceTimersByTime(HOLD_MS) })
    expect(screen.getByText('Sending help in')).toBeInTheDocument()
  })

  it('opening /sos without a hold (a typed address, a reload) goes home and sends nothing', async () => {
    const fetch = fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/vitals?hours=1': [200, []] })
    vi.stubGlobal('fetch', fetch)
    render(<MemoryRouter initialEntries={['/patient/m-1/sos']}><AppRoutes /></MemoryRouter>)
    expect((await screen.findAllByRole('button', { name: 'Hold for help' })).length).toBeGreaterThan(0)
    expect(screen.queryByText('Sending help in')).not.toBeInTheDocument()
    expect(fetch.mock.calls.some((c) => String(c[0]) === '/api/me/help')).toBe(false)
  })

  it('cancelling the countdown sends nothing', async () => {
    const fetch = fakeFetch({ '/api/patients/m-1': [200, ME] })
    vi.stubGlobal('fetch', fetch)
    vi.useFakeTimers()
    openAt('/patient/m-1/sos')

    act(() => { vi.advanceTimersByTime(3000) })
    fireEvent.click(screen.getByRole('button', { name: "I'm all right, cancel" }))
    act(() => { vi.advanceTimersByTime(COUNTDOWN_SECONDS * 1000) })

    expect(screen.getByRole('heading', { name: 'Okay, nothing was sent' })).toBeInTheDocument()
    expect(fetch.mock.calls.some((c) => String(c[0]) === '/api/me/help')).toBe(false)
  })

  it('at zero it asks for help, then shows who is coming', async () => {
    const fetch = fakeFetch({ '/api/patients/m-1': [200, ME], '/api/me/help': [201, COMING],
      '/api/patients/m-1/help': [200, COMING] })
    vi.stubGlobal('fetch', fetch)
    vi.useFakeTimers()
    openAt('/patient/m-1/sos')

    for (let i = 0; i < COUNTDOWN_SECONDS; i++) {
      act(() => { vi.advanceTimersByTime(1000) })
    }
    vi.useRealTimers()

    // no screen in between: straight to who is coming
    expect(await screen.findByRole('heading', { name: 'Ambulance in 6 min' })).toBeInTheDocument()
    const sent = fetch.mock.calls.find((c) => String(c[0]) === '/api/me/help')
    expect((sent?.[1] as RequestInit).method).toBe('POST')
  })

  it('says where help is going: home when location is off; sending now is the first, big choice', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME] }))
    openAt('/patient/m-1/sos')

    expect(screen.getByText(/Sending to your home address/)).toBeInTheDocument()
    const choices = screen.getAllByRole('button').map((b) => b.textContent)
    expect(choices.indexOf('Send help now')).toBeLessThan(choices.indexOf("I'm all right, cancel"))
  })

  it('says where help is going once the phone knows where it is', async () => {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: 12.9, longitude: 77.6 } } as GeolocationPosition) } })
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME] }))
    openAt('/patient/m-1/sos')

    expect(await screen.findByText(/Sending to where you are now/)).toBeInTheDocument()
  })

  it('says "Help has been sent" on the map while a unit is still being found', async () => {
    const finding = { ...COMING, unitType: null, unitId: null, tripStatus: null, etaMinutes: null }
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/me/help': [201, finding],
      '/api/patients/m-1/help': [200, finding] }))
    openAt('/patient/m-1/sos')

    fireEvent.click(screen.getByRole('button', { name: 'Send help now' }))
    expect(await screen.findByText('Help has been sent')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Finding the nearest ambulance' })).toBeInTheDocument()
  })

  it('shows the last message on the map, and other tabs keep a line back to it', async () => {
    const said = { seq: 2, at: '2026-12-06T02:05:00Z', kind: 'TEXT', name: 'Suresh, driver', role: 'CREW', mine: false,
      urgent: false, text: 'Unlock the door if you can.' }
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, COMING],
      '/api/cases/c-1/chat?after=0': [200, { open: true, messages: [said] }] }))
    openAt('/patient/m-1/help')
    expect(await screen.findByRole('link', { name: /Unlock the door if you can\..*Reply/ })).toHaveAttribute('href', '/patient/m-1/help/chat')
    cleanup()

    openAt('/patient/m-1/settings')
    expect(await screen.findByRole('link', { name: /Ambulance in 6 min.*Open map/ })).toHaveAttribute('href', '/patient/m-1/help')
  })

  it('the other member tabs have the round hold-for-help button too; Home has its own big one', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/me/settings': [200, {}] }))
    openAt('/patient/m-1/settings')
    const [hold] = await screen.findAllByRole('button', { name: 'Hold for help' })     // the bar's, then the dock's

    vi.useFakeTimers()
    fireEvent.click(hold)                                       // a tap is not enough
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByText('Sending help in')).not.toBeInTheDocument()
    fireEvent.keyDown(hold, { key: 'Enter' })
    act(() => { vi.advanceTimersByTime(HOLD_MS) })
    expect(screen.getByText('Sending help in')).toBeInTheDocument()
  })

  it('reads the count out at 10, 5, 3, 2 and 1, not every second', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME] }))
    vi.useFakeTimers()
    const { container } = openAt('/patient/m-1/sos')
    const said = () => container.querySelector('[aria-live="assertive"]')?.textContent

    expect(said()).toBe('10')
    act(() => { vi.advanceTimersByTime(1000) })
    expect(said()).toBe('')
    for (let i = 0; i < 4; i++) act(() => { vi.advanceTimersByTime(1000) })   // one tick per render
    expect(said()).toBe('5')
  })

  it('if the service cannot be reached, it offers 108', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/me/help': [503, {}] }))
    openAt('/patient/m-1/sos')

    fireEvent.click(screen.getByRole('button', { name: 'Send help now' }))

    expect(await screen.findByRole('heading', { name: "We couldn't reach the service" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
  })
})

describe('help is coming', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('shows the minutes, the stage, the unit, the driver and the emergency contact to call', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, COMING] }))
    openAt('/patient/m-1/help')

    expect(await screen.findByRole('heading', { name: 'Ambulance in 6 min' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Suresh, the driver' })).toHaveAttribute('href', 'tel:+91 80 4700 2031')
    expect(screen.getByRole('link', { name: /Call Priya Rao/ })).toHaveAttribute('href', 'tel:+91 98450 22222')
    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
    expect(screen.getByLabelText('Unit bls-3')).toHaveTextContent('BLS-3')
    expect(screen.getByRole('img', { name: 'Step 2 of 3: On its way' })).toBeInTheDocument()
  })

  it('with no driver yet, the hospital pill says just "Call hospital"; its label has the full name', async () => {
    const noDriver = { ...COMING, driverName: null, hospitalName: 'St. Martha\'s Hospital, Nrupathunga Road', hospitalPhone: '+91 80 2222 1111' }
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, noDriver] }))
    openAt('/patient/m-1/help')

    const call = await screen.findByRole('link', { name: "Call St. Martha's Hospital, Nrupathunga Road" })
    expect(call).toHaveTextContent(/^Call hospital$/)
  })

  it('the sheet pulls up and down; the handle does it too', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, COMING] }))
    openAt('/patient/m-1/help')

    const handle = await screen.findByRole('button', { name: 'Show more' })
    expect(handle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(handle)
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')

    const sheet = screen.getByRole('region', { name: 'Your help' })
    fireEvent.pointerDown(sheet, { pointerId: 1, clientY: 300, timeStamp: 0 })
    fireEvent.pointerMove(sheet, { pointerId: 1, clientY: 420, timeStamp: 100 })
    fireEvent.pointerUp(sheet, { pointerId: 1, clientY: 480, timeStamp: 120 })   // a quick flick down
    expect(screen.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('with no case, the help page offers the way to ask, and 108', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME] }))
    openAt('/patient/m-1/help')

    expect(await screen.findByRole('heading', { name: "You haven't asked for help" })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hold for help' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
  })

  it('cancelling asks first, then calls help off and goes home', async () => {
    const fetch = fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, COMING],
      '/api/me/help': [204, undefined], '/api/patients/m-1/vitals?hours=1': [200, []] })
    vi.stubGlobal('fetch', fetch)
    openAt('/patient/m-1/help')

    fireEvent.click(await screen.findByRole('button', { name: "I'm all right, cancel help" }))
    expect(screen.getByText(/Suresh is 6 minutes away. If you cancel, they turn back/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel help' }))

    await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]) === '/api/me/help'
      && (c[1] as RequestInit).method === 'DELETE')).toBe(true))
    expect(await screen.findByRole('heading', { name: 'Help is cancelled' })).toBeInTheDocument()
  })

  it('after two minutes with nobody sent, it says to call 108', async () => {
    const searching = { ...COMING, status: 'ALERTED', tripStatus: null, unitType: null, unitId: null, etaMinutes: null,
      driverName: null, connectLine: null, at: '2026-12-05T20:02:05Z' }
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, searching],
      '/api/cases/c-1': [200, { id: 'c-1', openedAt: '2026-12-05T20:00:00Z' }] }))
    openAt('/patient/m-1/help')

    expect(await screen.findByRole('heading', { name: 'No ambulance free yet. Call 108 now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 108 now' })).toHaveAttribute('href', 'tel:108')
  })

  it('no cancel once the crew is there', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME],
      '/api/patients/m-1/help': [200, { ...COMING, tripStatus: 'ARRIVED', driverName: null, connectLine: null }] }))
    openAt('/patient/m-1/help')

    expect(await screen.findByRole('heading', { name: 'The crew is with you' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "I'm all right, cancel help" })).not.toBeInTheDocument()
  })
})

describe('contact with the crew is lost', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  const second: BackupUnit = { unitId: 'als-7', unitType: 'AMBULANCE_ALS', tripStatus: 'EN_ROUTE', etaMinutes: 7,
    unitLatitude: 12.91, unitLongitude: 77.63, driverName: 'Suresh', connectLine: '+91 80 4700 7007', contactLost: false }
  const lost = (kind: 'SILENT' | 'NEVER' | 'STILL', noneFree = false, backup: BackupUnit | null = null): HelpInfo => ({
    ...COMING, unitType: 'AMBULANCE_ALS', unitId: 'als-3', etaMinutes: null, driverName: 'Ravi', backup,
    contactLost: { kind, since: '2026-12-05T07:51:00Z', noneFree } })
  const show = (help: HelpInfo) => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1': [200, ME], '/api/patients/m-1/help': [200, help] }))
    openAt('/patient/m-1/help')
  }
  const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
  const one108 = (name: 'Call 108' | 'Call 108 now') => {
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', 'tel:108')
    expect(screen.queryByRole('link', { name: name === 'Call 108' ? 'Call 108 now' : 'Call 108' })).toBeNull()
  }

  it('case 1: the second ambulance, with its driver and plate, and a row for the first', async () => {
    show(lost('SILENT', false, second))
    expect(await heading('Second ambulance in 7 min')).toBeInTheDocument()
    expect(screen.getByText('We lost contact with the first crew. They may still arrive. Whoever reaches you first will look after you.'))
      .toBeInTheDocument()
    expect(screen.getByText('First ambulance, ALS-3: no contact since 13:21')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Suresh, the driver' })).toHaveAttribute('href', 'tel:+91 80 4700 7007')
    expect(screen.getByLabelText('Unit als-7')).toHaveTextContent('ALS-7')
    expect(screen.queryByLabelText('Unit als-3')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(/^Second ambulance on the way\. We lost contact/)
    expect(screen.getByRole('img', { name: 'Map: your help is on its way to you, and where the crew was last seen' }))
      .toBeInTheDocument()
    expect(screen.getByText('First crew, last seen')).toBeInTheDocument()
    one108('Call 108')
    fireEvent.click(screen.getByRole('button', { name: "I'm all right, cancel help" }))
    expect(screen.getByText('If you cancel, both ambulances turn back.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cancel both ambulances?' })).toBeInTheDocument()
  })

  it.each([
    ['NEVER', "We can't see where the first crew is.", 'First ambulance, ALS-3: no position from it'],
    ['STILL', 'The first crew has stopped on the way.', 'First ambulance, ALS-3: stopped, since 13:21'],
  ] as const)('case 1, %s', async (kind, first, row) => {
    show(lost(kind, false, { ...second, etaMinutes: null }))
    expect(await heading('Second ambulance on the way')).toBeInTheDocument()
    expect(screen.getByText(`${first} They may still arrive. Whoever reaches you first will look after you.`)).toBeInTheDocument()
    expect(screen.getByText(row)).toBeInTheDocument()
  })

  it('case 2: both out of contact: 108 now, a row each, and no driver to call', async () => {
    show(lost('SILENT', false, { ...second, contactLost: true, etaMinutes: null }))
    expect(await heading('We lost contact with both ambulances')).toBeInTheDocument()
    expect(screen.getByText('They may still arrive. The control room knows.')).toBeInTheDocument()
    expect(screen.getByText('Call 108 now. Do not wait for us.')).toBeInTheDocument()
    expect(screen.getByText('ALS-3: no contact since 13:21')).toBeInTheDocument()
    expect(screen.getByText('ALS-7: no contact')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /the driver/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Message the control room' })).toHaveAttribute('href', '/patient/m-1/help/chat')
    one108('Call 108 now')
  })

  it.each([
    ['SILENT', 'We lost contact with your ambulance', 'ALS-3: no contact since 13:21'],
    ['NEVER', "We can't see your ambulance", 'ALS-3: no position from it'],
    ['STILL', 'Your ambulance has stopped on the way', 'ALS-3: stopped, since 13:21'],
  ] as const)('case 3, %s: no second one free, so 108 now', async (kind, title, row) => {
    show(lost(kind, true))
    expect(await heading(title)).toBeInTheDocument()
    expect(screen.getByText('No second ambulance is free yet. We keep looking. The first crew may still arrive.')).toBeInTheDocument()
    expect(screen.getByText('Call 108 now. Do not wait for us.')).toBeInTheDocument()
    expect(screen.getByText(row)).toBeInTheDocument()
    expect(screen.queryByLabelText('Unit als-3')).toBeNull()
    one108('Call 108 now')
  })

  it.each([
    ['SILENT', 'We have not heard from the crew since 13:21.'],
    ['NEVER', "We can't see where the crew is yet."],
    ['STILL', 'The crew has stopped on the way.'],
  ] as const)('case 4, %s: the first minute stays calm', async (kind, said) => {
    show(lost(kind))
    expect(await heading('Ambulance on the way')).toBeInTheDocument()
    expect(screen.getByText(`${said} If that goes on, we send a second ambulance.`)).toBeInTheDocument()
    expect(screen.queryByText(/Do not wait for us/)).toBeNull()
    one108('Call 108')
  })

  it('case 5: the first crew is back, and the second is said to be coming too', async () => {
    show({ ...COMING, backup: second })
    expect(await heading('Ambulance in 6 min')).toBeInTheDocument()
    expect(screen.getByText('A second ambulance, ALS-7, is also on its way, 7 min')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Suresh, the driver' })).toHaveAttribute('href', 'tel:+91 80 4700 2031')
    one108('Call 108')
  })

  it('the live bar and the chat say the same', async () => {
    show(lost('SILENT', false, second))
    await heading('Second ambulance in 7 min')
    cleanup()
    openAt('/patient/m-1/settings')
    expect(await screen.findByRole('link', { name: /Second ambulance in 7 min.*Open map/ })).toBeInTheDocument()
    cleanup()
    openAt('/patient/m-1/help/chat')
    expect(await screen.findByText('Second ambulance 7 min away')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Suresh, the driver' })).toHaveAttribute('href', 'tel:+91 80 4700 7007')
    cleanup()
    show(lost('SILENT', true))
    cleanup()
    openAt('/patient/m-1/settings')
    expect(await screen.findByRole('link', { name: /No contact with the ambulance.*Open map/ })).toBeInTheDocument()
  })
})

describe('hold for help, without a pointer', () => {
  it('a screen reader activation opens an in-page confirm, never window.confirm; only Yes counts as held', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const { useHold } = await import('./useHold')
    const held = vi.fn()
    const asked = vi.spyOn(window, 'confirm')
    const { result } = renderHook(() => useHold(held))
    act(() => result.current.handlers.onClick({ detail: 0 } as never))
    expect(result.current.confirming).toBe(true)
    expect(held).not.toHaveBeenCalled()
    act(() => result.current.dismiss())
    expect(result.current.confirming).toBe(false)
    act(() => result.current.handlers.onClick({ detail: 0 } as never))
    act(() => result.current.confirm())
    expect(held).toHaveBeenCalledTimes(1)
    act(() => result.current.handlers.onClick({ detail: 1 } as never))     // a plain tap never counts
    expect(result.current.confirming).toBe(false)
    expect(held).toHaveBeenCalledTimes(1)
    expect(asked).not.toHaveBeenCalled()
  })
})
