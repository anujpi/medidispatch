import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const
const HOUR = 3_600_000
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString()
const today = new Date().toLocaleDateString('en-CA')

const READINGS = [
  { id: 'r-1', kind: 'BLOOD_SUGAR', value: 118, second: null, timing: 'FASTING', takenAt: ago(0.1), hasPhoto: true },
  { id: 'r-2', kind: 'BLOOD_PRESSURE', value: 128, second: 82, timing: null, takenAt: ago(0.2), hasPhoto: false },
  { id: 'r-3', kind: 'BLOOD_SUGAR', value: 96, second: null, timing: 'FASTING', takenAt: ago(50), hasPhoto: false },
]

function openVitals(readings: unknown[] = READINGS, sleep: unknown[] = [{ day: today, quality: 4, hours: 7 }]) {
  vi.stubGlobal('fetch', fakeFetch({ '/api/patients/m-1/readings?days=30': [200, readings],
    '/api/patients/m-1/sleep?days=14': [200, sleep] }))
  render(<MemoryRouter initialEntries={['/patient/m-1/vitals']}><AppRoutes /></MemoryRouter>)
}

describe('the Vitals tab', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('lists readings and sleep by day, with what they mean and how they were checked', async () => {
    openVitals()
    const todays = within(await screen.findByRole('region', { name: 'Today' }))
    expect(todays.getByText('Blood sugar, fasting: A little high, keep an eye on it')).toBeInTheDocument()
    expect(todays.getByText('128/82')).toBeInTheDocument()
    expect(todays.getByText('Photo')).toBeInTheDocument()
    expect(todays.getByText('Typed')).toBeInTheDocument()
    expect(todays.getByText('Well')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Blood sugar, fasting this week: 96, 118' })).toBeInTheDocument()
  })

  it('shows one kind when its chip is picked', async () => {
    openVitals()
    await screen.findByRole('region', { name: 'Today' })
    fireEvent.click(screen.getByRole('button', { name: 'Blood pressure' }))
    expect(screen.queryByText('Well')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Today' })).getByText('128/82')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Blood pressure, upper number' })).toBeInTheDocument()
  })

  it('invites a first reading when there are none', async () => {
    openVitals([], [])
    expect(await screen.findByText('No readings you typed yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add' })).toHaveAttribute('href', '/patient/m-1/vitals/add')
  })
})
