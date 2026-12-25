import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../routes'
import { fakeFetch } from '../test/fakes'
import type { FacilityInfo, InboundPatient } from '../api/types'

const HOSPITAL: FacilityInfo = {
  id: 'blr-h-jayanagar', name: 'Jayanagar Heart & Stroke Centre', kind: 'HOSPITAL', latitude: 12.925,
  longitude: 77.5938, capabilities: ['STROKE'], accepting: true, phone: '+91 80 4100 1002',
}
const VINAY: InboundPatient = {
  tripId: 't-1', caseId: 'c-1', patientId: 'p001', patientName: 'Vinay Patil', age: 59, sex: 'MALE',
  band: 'CRITICAL', needs: ['STROKE'], unitId: 'als-11', unitType: 'AMBULANCE_ALS', latitude: 12.93,
  longitude: 77.6, distanceKm: 1.1, etaMinutes: 3,
  latestVitals: { patientId: 'p001', timeStamp: new Date(Date.now() - 7 * 60_000).toISOString(), heartRate: 135,
    spo2: 84, systolicBp: 82, diastolicBp: 50, respRate: 30, temperature: 39.2, consciousness: 'CONFUSED' },
}
const BALA: InboundPatient = { ...VINAY, tripId: 't-2', patientId: 'p002', patientName: 'Bala K', band: 'HIGH', etaMinutes: 12 }

const open = (inbound: InboundPatient[]) => {
  vi.stubGlobal('fetch', fakeFetch({
    '/api/facilities/blr-h-jayanagar': [200, HOSPITAL],
    '/api/facilities/blr-h-jayanagar/inbound': [200, inbound],
  }))
  return render(<MemoryRouter initialEntries={['/hospital/blr-h-jayanagar']}><AppRoutes /></MemoryRouter>)
}

describe('the hospital board (makeover 2)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows a lone patient once: no list card, arrival time with its clock, vitals with their age', async () => {
    open([VINAY])
    expect(await screen.findByRole('article', { name: 'Vinay Patil, arriving in 3 minutes' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'On the way to you' })).toBeNull()
    expect(screen.getByText('Arrives in')).toBeInTheDocument()
    expect(screen.getByText(/^\(\d\d:\d\d\)$/)).toBeInTheDocument()
    expect(screen.getByText(/^\d\d:\d\d, 7 min ago$/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Unit ALS-11' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm patient received' })).toBeInTheDocument()
  })

  it('keeps the list when two are on the way', async () => {
    open([VINAY, BALA])
    expect(await screen.findByRole('heading', { name: 'On the way to you' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Bala K/ }))
    expect(screen.getByRole('article', { name: 'Bala K, arriving in 12 minutes' })).toBeInTheDocument()
  })

  it('says the inbound list in a polite live region', async () => {
    const { container } = open([VINAY])
    await screen.findByRole('article', { name: /Vinay Patil/ })
    const polite = container.querySelector('[aria-live="polite"]')
    expect(polite).toHaveTextContent('1 inbound, Vinay Patil, critical, in 3 minutes')
  })

  it('the empty board has no Confirm button', async () => {
    open([])
    expect(await screen.findByText('No patients on the way')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Confirm patient received/ })).toBeNull()
  })
})

describe('the hospital board has one speaker', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('a tap on Bindu shows no second caption beside her own bubble', async () => {
    const { container } = open([])
    await screen.findByText('No patients on the way')
    for (const b of container.querySelectorAll('.bindu')) fireEvent.click(b)
    expect(screen.queryByText(/Tap Bindu|She checks the chart|stethoscope|glass of water|Very good at waving/)).toBeNull()
  })
})
