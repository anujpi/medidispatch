import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import type { Person } from '../api/people'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'
import { HOLD_MS } from './useHold'

const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const
const NONE = { location: false, record: false, insurance: false }
const RAVI: Person = { patientId: 'm-2', name: 'Ravi Kumar', phone: '9845022222', theyShare: { ...NONE, location: true },
  youShare: NONE, help: null, alarm: false, band: null, typed: null, place: { latitude: 12.93, longitude: 77.58, at: null, help: false },
  record: null, insurance: null }
const APPA = { ...RAVI, patientId: 'm-3', name: 'Appa', place: { latitude: 12.94, longitude: 77.57, at: '2026-12-06T08:00:00Z', help: true },
  alarm: true, help: { askedForHelp: true, etaMinutes: 6 } } as Person

function openAt(path: string, answers: Record<string, [number, unknown]>) {
  const fetch = fakeFetch(answers)
  vi.stubGlobal('fetch', fetch)
  render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
  return fetch
}

describe('my people', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('lists whoever needs you first, and says who wants to add you', async () => {
    openAt('/patient/m-1/people', { '/api/me/people': [200, [RAVI, APPA]],
      '/api/me/invites': [200, { sent: [], received: [{ id: 'i-1', fromId: 'm-9', fromName: 'Priya Rao', phone: '', at: '' }] }] })
    expect(await screen.findByRole('link', { name: /Appa asked for help/ })).toHaveTextContent('Ambulance 6 min away')
    const rows = within(screen.getByRole('list')).getAllByRole('link')
    expect(rows[0]).toHaveTextContent('Asked for help, 6 min away')
    expect(rows[1]).toHaveTextContent('All well')
    expect(screen.getByRole('region', { name: 'Invite from Priya Rao' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Map of the people who share their location' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search your people'), { target: { value: 'rav' } })
    expect(screen.queryByText('Appa')).not.toBeInTheDocument()
  })

  it('shows one person cut to what they share, and changes what you share with them', async () => {
    const fetch = openAt('/patient/m-1/people/m-2', { '/api/me/people/m-2': [200, RAVI],
      '/api/me/people/m-2/sharing': [204, undefined] })
    expect(await screen.findByRole('heading', { name: 'Ravi Kumar' })).toBeInTheDocument()
    expect(screen.getByText('Shares: location')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Medical record' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Ravi' })).toHaveAttribute('href', 'tel:9845022222')

    fireEvent.click(screen.getByRole('switch', { name: 'Medical record' }))
    expect(screen.getByRole('switch', { name: 'Medical record' })).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/me/people/m-2/sharing', expect.anything()))
    const put = fetch.mock.calls.find(([p]) => p === '/api/me/people/m-2/sharing')![1]!
    expect(JSON.parse(String(put.body))).toEqual({ location: false, record: true, insurance: false })
  })

  it('removes someone only after you confirm', async () => {
    const fetch = openAt('/patient/m-1/people/m-2', { '/api/me/people/m-2': [200, RAVI], '/api/me/people': [200, []],
      '/api/me/invites': [200, { sent: [], received: [] }] })
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Ravi' }))
    const confirm = screen.getByRole('dialog', { name: 'Remove Ravi?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Yes, remove' }))
    await waitFor(() => expect(fetch.mock.calls.some(([p, init]) => p === '/api/me/people/m-2' && init?.method === 'DELETE')).toBe(true))
    expect(await screen.findByRole('heading', { name: 'My people' })).toBeInTheDocument()
  })

  it('tells you on Home when someone in your circle asks for help', async () => {
    openAt('/patient/m-1', { '/api/patients/m-1': [200, { id: 'm-1', latitude: 12.93, longitude: 77.62, name: 'Asha Rao',
      age: 68, sex: 'FEMALE', emergencyContact: null }], '/api/patients/m-1/vitals?hours=1': [200, []],
      '/api/me/people': [200, [APPA, RAVI]] })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Appa asked for help, 6 min away')
    expect(alert).toHaveAttribute('href', '/patient/m-1/people/m-3')
  })
})

describe('adding a person', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('invites a number with what they can see, and says to tell them', async () => {
    const fetch = openAt('/patient/m-1/people/add', { '/api/me/invites': [201, { id: 'i-1', fromId: 'm-1', fromName: 'Asha',
      phone: '9845022222', at: '' }] })
    const invite = screen.getByRole('button', { name: 'Invite' })
    expect(invite).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Their phone number'), { target: { value: '98450 22222' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Medical record' }))
    fireEvent.click(invite)

    expect(await screen.findByRole('status')).toHaveTextContent('open the app with +91 98450 22222')
    const post = fetch.mock.calls.find(([p, init]) => p === '/api/me/invites' && init?.method === 'POST')![1]!
    expect(JSON.parse(String(post.body))).toEqual({ phone: '9845022222', location: true, record: true, insurance: false })
    expect(screen.getByRole('button', { name: 'Invite another' })).toBeInTheDocument()
  })

  it('shows why an invite was refused', async () => {
    openAt('/patient/m-1/people/add', { '/api/me/invites': [409, { status: 409, detail: "You're already connected" }] })
    fireEvent.change(screen.getByLabelText('Their phone number'), { target: { value: '9845022222' } })
    fireEvent.click(screen.getByRole('button', { name: 'Invite' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("You're already connected")
  })

  it('accepts an invite after choosing what they can see of you', async () => {
    const fetch = openAt('/patient/m-1/people', { '/api/me/people': [200, []],
      '/api/me/invites': [200, { sent: [], received: [{ id: 'i-7', fromId: 'm-9', fromName: 'Priya Rao', phone: '', at: '' }] }],
      '/api/me/invites/i-7/accept': [204, undefined] })
    const card = await screen.findByRole('region', { name: 'Invite from Priya Rao' })
    fireEvent.click(within(card).getByRole('switch', { name: 'Insurance' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(fetch.mock.calls.some(([p]) => p === '/api/me/invites/i-7/accept')).toBe(true))
    const body = fetch.mock.calls.find(([p]) => p === '/api/me/invites/i-7/accept')![1]!.body
    expect(JSON.parse(String(body))).toEqual({ location: true, record: false, insurance: true })
  })
})

describe('the dock on a laptop', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('has the tabs, Add a reading and Get help, and marks where you are', async () => {
    openAt('/patient/m-1/people', { '/api/me/people': [200, []], '/api/me/invites': [200, { sent: [], received: [] }] })
    const dock = await screen.findByRole('navigation', { name: 'Dock' })
    expect(within(dock).getByRole('link', { name: 'My people' })).toHaveAttribute('aria-current', 'page')
    expect(within(dock).getByRole('link', { name: 'Add a reading' })).toHaveAttribute('href', '/patient/m-1/vitals/add')
    const help = within(dock).getByRole('button', { name: 'Hold for help' })          // held, like every help button

    vi.useFakeTimers()
    fireEvent.click(help)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByText('Sending help in')).not.toBeInTheDocument()
    fireEvent.pointerDown(help)
    act(() => { vi.advanceTimersByTime(HOLD_MS) })
    expect(screen.getByText('Sending help in')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('family places say when contact is lost and a second ambulance is coming', async () => {
    const help = { caseId: 'c-9', askedForHelp: true, unitType: 'AMBULANCE_ALS', unitId: 'als-3', tripStatus: 'EN_ROUTE',
      etaMinutes: null, driverName: 'Ravi', connectLine: '+91 1', contactLost: { kind: 'SILENT', since: '', noneFree: false },
      backup: { unitId: 'als-7', unitType: 'AMBULANCE_ALS', tripStatus: 'EN_ROUTE', etaMinutes: 7, driverName: 'Suresh',
        connectLine: '+91 7', contactLost: false } }
    const appa = { ...APPA, help } as unknown as Person
    openAt('/patient/m-1/people', { '/api/me/people': [200, [appa]], '/api/me/invites': [200, { sent: [], received: [] }] })
    expect(await screen.findByRole('link', { name: /Appa asked for help/ })).toHaveTextContent('Second ambulance 7 min away')
    expect(screen.getByRole('list')).toHaveTextContent('Asked for help, second ambulance 7 min away')
    cleanup()

    openAt('/patient/m-1/people/m-3', { '/api/me/people/m-3': [200, appa] })
    expect(await screen.findByText('Second ambulance 7 min away, Suresh is driving')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call the crew' })).toHaveAttribute('href', 'tel:+91 7')
    cleanup()

    const none = { ...appa, help: { ...help, backup: null, contactLost: { kind: 'SILENT', since: '', noneFree: true } } }
    openAt('/patient/m-1', { '/api/patients/m-1': [200, { id: 'm-1', latitude: 12.93, longitude: 77.62, name: 'Asha Rao',
      age: 68, sex: 'FEMALE', emergencyContact: null }], '/api/patients/m-1/vitals?hours=1': [200, []],
      '/api/me/people': [200, [none]] })
    expect(await screen.findByRole('alert')).toHaveTextContent('Appa asked for help, no contact with the ambulance')
  })
})
