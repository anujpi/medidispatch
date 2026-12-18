import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../routes'
import { fakeFetch, sampleSnapshot } from '../test/fakes'
import { deviceStatus, spo2Line } from './crewDevice'

const open = () => render(<MemoryRouter initialEntries={['/crew/als-1']}><AppRoutes /></MemoryRouter>)

const snapshot = sampleSnapshot()
const READING = { patientId: 'p001', timeStamp: '2026-11-24T12:59:30Z', heartRate: 124, spo2: 88, systolicBp: 92,
  diastolicBp: 58, respRate: 28, temperature: 38.7, consciousness: 'ALERT' }
const RECORD = { bloodGroup: 'B+', spo2TargetLowered: true, allergies: [{ substance: 'Penicillin', reaction: null }],
  conditions: [{ name: 'COPD', sinceYear: 2016 }], medicines: [], reports: [] }
const call = (status: string, extra: Record<string, [number, unknown]> = {}) => fakeFetch({
  '/api/units/als-1': [200, snapshot.units[0]],
  '/api/units/als-1/trip': [200, { ...snapshot.activeTrips[0], status }],
  '/api/cases/c-critical': [200, snapshot.openCases[1]],
  '/api/patients/p001/vitals?hours=1': [200, [READING]],
  '/api/patients/p001/record': [200, RECORD],
  '/api/patients/p001/news2': [200, { score: 13, band: 'CRITICAL', factors: [], spo2Scale: 2, readingAt: READING.timeStamp }],
  ...extra,
})

describe('the oxygen line', () => {
  it('says a lowered target is normal for this patient, and below it is danger', () => {
    expect(spo2Line(88, true, 'FEMALE')).toEqual({ value: 'SpO2 88%', note: 'Normal for her (target 88 to 92)', bad: false })
    expect(spo2Line(84, true, 'MALE')).toEqual({ value: 'SpO2 84%', note: 'Below his target of 88 to 92', bad: true })
    expect(spo2Line(96, true, null)?.note).toBe('Above their target of 88 to 92')
  })
  it('has no note without a lowered target, and 91 is danger there', () => {
    expect(spo2Line(95, false, 'FEMALE')).toEqual({ value: 'SpO2 95%', note: null, bad: false })
    expect(spo2Line(91, false, 'FEMALE')?.bad).toBe(true)
    expect(spo2Line(null, true, 'FEMALE')).toBeNull()
  })
})

describe('the device line', () => {
  it('tells the truth about the screen lock', () => {
    expect(deviceStatus(true)).toMatch(/screen stays awake$/)
    expect(deviceStatus(false)).toMatch(/keep this screen open$/)
  })
})

describe('the crew phone, makeover 2', () => {
  it('puts the patient first on a new call: band, NEWS2, the lowered-target words, and how it will reach the phone', async () => {
    vi.stubGlobal('fetch', call('ASSIGNED'))
    open()

    expect(await screen.findByRole('heading', { level: 1, name: 'Asha Rao, 68 F' })).toBeInTheDocument()
    expect(await screen.findByText('NEWS2 13')).toBeInTheDocument()
    expect(await screen.findByText(/normal for her \(target 88 to 92\)/)).toBeInTheDocument()
    expect(screen.getByText(/screen (stays awake|open)|keep this screen open/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept the call' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Chat/ })).toBeNull()   // nothing to chat about before accepting
  })

  it('shows conditions and allergy above the controls, never "Loading", and Chat in the header', async () => {
    vi.stubGlobal('fetch', call('ARRIVED'))
    open()

    expect(await screen.findByText('Allergy: Penicillin')).toBeInTheDocument()
    expect(screen.getByText(/COPD\./)).toBeInTheDocument()
    expect(screen.queryByText(/Loading/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Chat' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Write handover note' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take to hospital' })).toBeInTheDocument()
  })

  it('does not call a missing record "Allergy: Loading": it says nothing until it knows', async () => {
    // no /record answer at all: the 404 is an error, so the crew is told to ask
    vi.stubGlobal('fetch', call('ARRIVED', { '/api/patients/p001/record': [500, { detail: 'boom' }] }))
    open()

    expect(await screen.findByText('Allergies not available. Ask.', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('the slide has a plain button for screen readers that works with a keyboard activation, not a tap', async () => {
    const fetchMock = call('EN_ROUTE', { '/api/trips/t-1/arrive': [200, {}] })
    vi.stubGlobal('fetch', fetchMock)
    open()

    const plain = await screen.findByRole('button', { name: 'Arrived at the patient' })
    fireEvent.click(plain, { detail: 1 })
    fireEvent.click(plain)
    await waitFor(() => {
      const posts = (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter((c) => c[1]?.method === 'POST')
      expect(posts.map((c) => c[0])).toEqual(['/api/trips/t-1/arrive'])
    })
  })

  it('free: shows the vehicle only when there is a number, and the base on its own row', async () => {
    const card = { ...snapshot.units[1], id: 'als-1', vehicleNumber: null, baseName: 'Koramangala General', staff: [], tripsToday: 2 }
    vi.stubGlobal('fetch', fakeFetch({
      '/api/units/als-1': [200, { ...snapshot.units[0], status: 'AVAILABLE' }],
      '/api/units/als-1/trip': [204, undefined],
      '/api/units/als-1/card': [200, card],
    }))
    open()

    expect(await screen.findByText('Based at')).toBeInTheDocument()
    expect(screen.getByText('Koramangala General')).toBeInTheDocument()
    expect(screen.queryByText('Vehicle')).toBeNull()
    expect(screen.getByRole('img', { name: 'Unit ALS-1' })).toBeInTheDocument()
  })
})
