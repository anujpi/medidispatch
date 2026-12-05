import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { currentSession, saveSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

function openAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

const JAYANAGAR = {
  id: 'blr-h-jayanagar', name: 'Jayanagar Heart & Stroke Centre', kind: 'HOSPITAL', latitude: 12.925,
  longitude: 77.5938, capabilities: [], accepting: true, phone: '+91 80 4100 1002',
}

describe('a hospital signed in', () => {
  beforeEach(() => {
    saveSession({ token: 'h', role: 'HOSPITAL', facilityId: 'blr-h-jayanagar', unitId: null,
      expiresAt: '2999-01-01T00:00:00Z' })
    FakeEventSource.install()
    vi.stubGlobal('fetch', fakeFetch({
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/facilities/blr-h-jayanagar/inbound': [200, []],
    }))
  })

  it('is taken from Home to its own screen', async () => {
    openAt('/')

    expect(await screen.findByRole('heading', { name: 'Jayanagar Heart & Stroke Centre' })).toBeInTheDocument()
  })

  it('sees "This screen isn\'t yours" on the control room, with a way back', async () => {
    openAt('/control')

    expect(screen.getByRole('heading', { name: 'This screen isn\'t yours' })).toBeInTheDocument()
    expect(screen.getByText(/signed in as hospital/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Go to my screen' }))
    expect(await screen.findByRole('heading', { name: 'Jayanagar Heart & Stroke Centre' })).toBeInTheDocument()
    expect(FakeEventSource.instances).toHaveLength(0)
  })

  it('can sign in as someone else from there', () => {
    openAt('/crew/als-1')

    fireEvent.click(screen.getByRole('button', { name: 'Sign in as someone else' }))

    expect(currentSession()).toBeNull()
    expect(screen.getByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })

  it('reads a refused patient file in the service\'s words', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p042': [403, { status: 403, title: 'Not allowed', reason: 'NOT_YOUR_PATIENT',
        detail: 'This patient isn\'t coming to Jayanagar Heart & Stroke Centre and wasn\'t brought there in the last 30 days, so their file is closed to you.' }],
      '/api/patients/p042/vitals?hours=6': [403, { status: 403, detail: 'closed', reason: 'NOT_YOUR_PATIENT' }],
    }))

    openAt('/hospital/blr-h-jayanagar/patients/p042')

    expect(await screen.findByText('This is closed to you')).toBeInTheDocument()
    expect(screen.getByText(/isn't coming to Jayanagar Heart & Stroke Centre/)).toBeInTheDocument()
  })
})

describe('a patient signed in', () => {
  beforeEach(() => {
    saveSession({ token: 'p', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'p001',
      expiresAt: '2999-01-01T00:00:00Z' })
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, { id: 'p001', name: 'Asha Rao' }],
      '/api/patients/p001/vitals?hours=1': [200, []],
    }))
  })

  it('is taken from Home to their own screen', async () => {
    openAt('/')

    expect(await screen.findByRole('heading', { name: /, Asha$/ })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })

  it("is told another patient's screen is not theirs", () => {
    openAt('/patient/p002')

    expect(screen.getByRole('heading', { name: "This screen isn't yours" })).toBeInTheDocument()
  })
})
