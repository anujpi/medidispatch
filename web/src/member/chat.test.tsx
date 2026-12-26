import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import type { ChatMessage } from '../api/chat'
import type { Person } from '../api/people'
import type { HelpInfo } from '../api/types'
import { ChatPanel } from '../components/ChatPanel'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const
const HELP = { caseId: 'c-1', status: 'RESPONDING', band: 'HIGH', askedForHelp: true, unitType: 'AMBULANCE_ALS',
  unitId: 'als-3', tripStatus: 'EN_ROUTE', etaMinutes: 6, driverName: 'Suresh', connectLine: '+91 80 4700 2031',
  contactLost: null, backup: null, patientLatitude: 12.93, patientLongitude: 77.62, at: '2026-12-06T02:04:00Z' } as HelpInfo
const SENT: ChatMessage = { seq: 1, at: '2026-12-06T02:04:00Z', kind: 'EVENT', name: 'MediDispatch', role: 'SYSTEM',
  mine: false, urgent: false, text: 'ALS-3 has been sent' }
const SURESH: ChatMessage = { seq: 2, at: '2026-12-06T02:05:00Z', kind: 'TEXT', name: 'Suresh, driver', role: 'CREW',
  mine: false, urgent: false, text: 'Is the front door open?' }

function openAt(path: string, answers: Record<string, [number, unknown]>) {
  const fetch = fakeFetch(answers)
  vi.stubGlobal('fetch', fetch)
  render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
  return fetch
}

describe('the case chat', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('shows the thread, and a quick reply goes out at once and firms up when saved', async () => {
    const fetch = openAt('/patient/m-1/help/chat', {
      '/api/patients/m-1/help': [200, HELP],
      '/api/cases/c-1/chat?after=0': [200, { open: true, messages: [SENT, SURESH] }],
      '/api/cases/c-1/chat': [201, { ...SURESH, seq: 3, name: 'Asha', role: 'PATIENT', mine: true, text: 'Door is open' }],
    })
    expect(await screen.findByText('Is the front door open?')).toBeInTheDocument()
    expect(screen.getByText(/ALS-3 has been sent/)).toBeInTheDocument()
    expect(screen.getByText('Ambulance 6 min away')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Suresh, the driver' })).toHaveAttribute('href', 'tel:+91 80 4700 2031')

    fireEvent.click(screen.getByRole('button', { name: 'Door is open' }))
    expect(screen.getByText('Door is open', { selector: 'li' })).toHaveAttribute('data-pending', 'true')
    await waitFor(() => expect(screen.getByText('Door is open', { selector: 'li' })).not.toHaveAttribute('data-pending'))
    const post = fetch.mock.calls.find(([p, init]) => p === '/api/cases/c-1/chat' && init?.method === 'POST')![1]!
    expect(JSON.parse(String(post.body))).toEqual({ text: 'Door is open' })
  })

  it('the family reads one status line: of back-to-back app events only the newest', async () => {
    openAt('/patient/m-1/help/chat', {
      '/api/patients/m-1/help': [200, HELP],
      '/api/cases/c-1/chat?after=0': [200, { open: true, messages: [SENT,
        { ...SENT, seq: 2, text: 'ALS-3 is on its way' }, { ...SURESH, seq: 3 }] }],
    })
    expect(await screen.findByText(/ALS-3 is on its way/)).toBeInTheDocument()
    expect(screen.queryByText(/ALS-3 has been sent/)).not.toBeInTheDocument()
  })

  it('a staff quick reply only fills the box, to read before sending', async () => {
    const fetch = fakeFetch({ '/api/cases/c-1/chat?after=0': [200, { open: true, messages: [] }] })
    vi.stubGlobal('fetch', fetch)
    render(<MemoryRouter><ChatPanel caseId="c-1" as="CREW" /></MemoryRouter>)

    fireEvent.click(await screen.findByRole('button', { name: 'Please open the door' }))
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Please open the door')
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  })

  it('puts a message that could not be sent back in the box, with the reason', async () => {
    openAt('/patient/m-1/help/chat', {
      '/api/patients/m-1/help': [200, HELP],
      '/api/cases/c-1/chat?after=0': [200, { open: true, messages: [] }],
      '/api/cases/c-1/chat': [429, { status: 429, detail: "That's a lot of messages at once." }],
    })
    const box = await screen.findByRole('textbox', { name: 'Message' })
    fireEvent.change(box, { target: { value: 'hello?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That's a lot of messages at once.")
    expect(box).toHaveValue('hello?')
  })

  it('a closed case is read-only, and an urgent message is marked', async () => {
    openAt('/patient/m-1/help/chat', {
      '/api/patients/m-1/help': [200, HELP],
      '/api/cases/c-1/chat?after=0': [200, { open: false, messages: [
        { ...SURESH, seq: 5, name: 'Asha', role: 'PATIENT', urgent: true, text: 'I feel worse' }] }],
    })
    expect(await screen.findByText('This case is closed, so the chat is read-only.')).toBeInTheDocument()
    expect(screen.getByText('Asha, needs attention')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument()
  })

  it('someone in My people opens the chat from their person screen, with family replies', async () => {
    const appa = { patientId: 'm-3', name: 'Appa', phone: null, theyShare: { location: true, record: false, insurance: false },
      youShare: { location: true, record: false, insurance: false }, help: HELP, alarm: true, band: null, typed: null, place: null,
      record: null, insurance: null } as Person
    openAt('/patient/m-1/people/m-3', {
      '/api/me/people/m-3': [200, appa],
      '/api/cases/c-1/chat?after=0': [200, { open: true, messages: [SURESH] }],
    })
    fireEvent.click(await screen.findByRole('link', { name: 'Open the chat' }))
    expect(await screen.findByRole('heading', { name: "Appa's help team" })).toBeInTheDocument()
    const quick = screen.getByRole('button', { name: 'On my way' })
    expect(within(quick.parentElement!).queryByRole('button', { name: 'I feel worse' })).not.toBeInTheDocument()
  })

  it('Help is coming has a Message button that opens the chat', async () => {
    openAt('/patient/m-1/help', {
      '/api/patients/m-1/help': [200, HELP],
      '/api/patients/m-1': [200, { id: 'm-1', latitude: 12.93, longitude: 77.62, name: 'Asha Rao', age: 68, sex: 'FEMALE', emergencyContact: null }],
    })
    expect(await screen.findByRole('link', { name: 'Message' })).toHaveAttribute('href', '/patient/m-1/help/chat')
  })
})
