import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

vi.mock('../api/readings', async (real) => ({
  ...(await real<typeof import('../api/readings')>()),
  shrinkPhoto: async () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
}))

const PATIENT = { token: 'pat', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
  expiresAt: '2999-01-01T00:00:00Z' } as const
const SAVED = { id: 'r-1', kind: 'BLOOD_SUGAR', value: 118, second: null, timing: 'FASTING',
  takenAt: '2026-12-05T07:30:00Z', hasPhoto: false }

function openAt(path: string, answers: Record<string, [number, unknown]> = {}) {
  const fetch = fakeFetch({ '/api/me/readings': [201, SAVED], '/api/me/readings/r-1/photo': [204, undefined],
    '/api/me/sleep': [204, undefined], ...answers })
  vi.stubGlobal('fetch', fetch)
  render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
  return fetch
}

const sent = (fetch: ReturnType<typeof fakeFetch>, path: string) =>
  fetch.mock.calls.find(([p]) => String(p) === path)?.[1]

describe('adding a reading', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
    saveSession(PATIENT)
  })

  it('asks when a blood sugar was taken, says what it means, and saves it', async () => {
    const fetch = openAt('/patient/m-1/vitals/add')
    fireEvent.change(screen.getByLabelText('Blood sugar, mg/dL'), { target: { value: '118' } })
    expect(screen.getByRole('button', { name: 'Save reading' })).toBeDisabled()

    fireEvent.click(screen.getByLabelText('Fasting'))
    expect(screen.getByRole('status')).toHaveTextContent('A little high, keep an eye on it')
    fireEvent.click(screen.getByRole('button', { name: 'Save reading' }))

    await waitFor(() => expect(sent(fetch, '/api/me/readings')).toBeDefined())
    expect(JSON.parse(String(sent(fetch, '/api/me/readings')!.body)))
      .toEqual({ kind: 'BLOOD_SUGAR', value: 118, timing: 'FASTING' })
    expect(await screen.findByRole('heading', { name: 'Reading saved' })).toBeInTheDocument()
  })

  it('offers the help button for a dangerous value but sends nothing by itself', () => {
    const fetch = openAt('/patient/m-1/vitals/add?k=oxygen')
    fireEvent.change(screen.getByLabelText('Oxygen, %'), { target: { value: '89' } })
    expect(screen.getByRole('status')).toHaveTextContent('Low. Get help now')
    expect(screen.getByRole('button', { name: 'Hold for help' })).toBeInTheDocument()
    // only looked (for an open case), nothing sent
    expect(fetch.mock.calls.filter(([, init]) => init?.method !== 'GET')).toEqual([])
  })

  it('takes both blood pressure numbers and sends the photo after the reading', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
    const fetch = openAt('/patient/m-1/vitals/add?k=bp')
    fireEvent.change(screen.getByLabelText('Top number'), { target: { value: '128' } })
    fireEvent.change(screen.getByLabelText('Bottom number'), { target: { value: '82' } })
    fireEvent.change(screen.getByLabelText('Photo of the meter'),
      { target: { files: [new File(['x'], 'meter.jpg', { type: 'image/jpeg' })] } })
    expect(screen.getByText('Photo attached')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save reading' }))

    await waitFor(() => expect(sent(fetch, '/api/me/readings/r-1/photo')).toBeDefined())
    expect(JSON.parse(String(sent(fetch, '/api/me/readings')!.body)))
      .toEqual({ kind: 'BLOOD_PRESSURE', value: 128, second: 82 })
    const photo = sent(fetch, '/api/me/readings/r-1/photo')!
    expect(photo.method).toBe('PUT')
    expect((photo.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg')
  })

  it('asks how you slept when you have no band', async () => {
    const fetch = openAt('/patient/m-1/vitals/add?k=sleep')
    fireEvent.click(screen.getByLabelText('Well'))
    fireEvent.click(screen.getByRole('button', { name: 'Save reading' }))

    await waitFor(() => expect(sent(fetch, '/api/me/sleep')).toBeDefined())
    const body = JSON.parse(String(sent(fetch, '/api/me/sleep')!.body))
    expect(body).toMatchObject({ quality: 4, hours: 7 })
    expect(body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
