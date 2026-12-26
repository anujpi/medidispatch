import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FacilityInfo, LiveSnapshot, UnitCard } from '../api/types'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'
import { HoverCard } from './HoverCard'

const ANCHOR = { x: 400, top: 500, bottom: 510 }

const ALS1: UnitCard = {
  id: 'als-1', type: 'AMBULANCE_ALS', status: 'ASSIGNED', latitude: 12.93, longitude: 77.62, lastSeenAt: null,
  baseId: 'blr-h-koramangala', baseName: 'Koramangala Hospital', vehicleNumber: 'KA 01 AB 1234',
  connectLine: '+91 80 4700 2001',
  staff: [{ name: 'Ravi Kumar', role: 'DRIVER', qualification: null },
    { name: 'Meena S', role: 'PARAMEDIC', qualification: 'Diploma in Paramedicine' }],
  equipment: ['Defibrillator'],
  trip: { tripId: 't-1', role: 'PRIMARY', status: 'EN_ROUTE', caseId: 'c-critical', patientName: 'Asha Rao',
    band: 'CRITICAL', hospitalName: null },
  tripsToday: 4, lastProblem: null,
}

const NURSE: UnitCard = {
  ...ALS1, id: 'nurse-2', type: 'NURSE', status: 'AVAILABLE', vehicleNumber: null, connectLine: '+91 80 4700 3012',
  baseId: 'blr-c-indiranagar', baseName: 'Indiranagar Clinic', trip: null, tripsToday: 2,
  staff: [{ name: 'Priya Nair', role: 'NURSE', qualification: 'B.Sc Nursing' }],
}

const KORAMANGALA: FacilityInfo = {
  id: 'blr-h-koramangala', name: 'Koramangala Hospital', kind: 'HOSPITAL', latitude: 12.93, longitude: 77.62,
  capabilities: ['TRAUMA', 'CARDIAC'], accepting: true, phone: '+91 80 4100 1001',
}

function city(): LiveSnapshot {
  return { ...sampleSnapshot(), facilities: [KORAMANGALA] }
}

function show(kind: 'unit' | 'facility' | 'case', id: string, answers: Record<string, [number, unknown]> = {}) {
  vi.stubGlobal('fetch', fakeFetch(answers))
  render(<HoverCard target={{ kind, id, anchor: ANCHOR }} snapshot={city()} onEnter={() => {}} onLeave={() => {}} />)
}

describe('the hover card', () => {
  it("shows an ambulance's crew, trip and connecting line, never a personal phone", async () => {
    show('unit', 'als-1', { '/api/units/als-1/card': [200, ALS1] })

    const card = within(await screen.findByRole('region', { name: 'Unit als-1' }))
    expect(await card.findByText('ALS-1')).toBeInTheDocument()
    expect(card.getByText('ALS ambulance, KA 01 AB 1234')).toBeInTheDocument()
    expect(card.getByText('On a trip')).toBeInTheDocument()
    expect(card.getByText(/Going to/)).toHaveTextContent('Going to Asha Rao, critical. En route.')
    expect(card.getByText('Meena S')).toBeInTheDocument()
    const call = card.getByRole('link', { name: /\+91 80 4700 2001/ })
    expect(call).toHaveAttribute('href', 'tel:+918047002001')
    expect(call).toHaveTextContent('Connects to whoever is on board')
    expect(card.getByText(/4 trips today/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\+91 9/)               // no made-up mobile anywhere
  })

  it('calls a backup unit a backup', async () => {
    show('unit', 'als-1', { '/api/units/als-1/card': [200, { ...ALS1, trip: { ...ALS1.trip!, role: 'BACKUP' } }] })

    const card = within(await screen.findByRole('region', { name: 'Unit als-1' }))
    expect(await card.findByText('Backup')).toBeInTheDocument()
    expect(card.getByText(/Backup, going to/)).toHaveTextContent('Backup, going to Asha Rao, critical. En route.')
    expect(card.queryByText(/First on the scene/)).not.toBeInTheDocument()
  })

  it('shows a nurse as herself, with her own connecting line', async () => {
    show('unit', 'nurse-2', { '/api/units/nurse-2/card': [200, NURSE] })

    const card = within(await screen.findByRole('region', { name: 'Unit nurse-2' }))
    expect(await card.findByText('Priya Nair')).toBeInTheDocument()
    expect(card.getByText('NURSE-2, B.Sc Nursing')).toBeInTheDocument()
    expect(card.getByText('Free')).toBeInTheDocument()
    expect(card.getByText(/Waiting at/)).toHaveTextContent('Waiting at Indiranagar Clinic.')
    expect(card.getByRole('link', { name: /Connects to Priya/ })).toHaveAttribute('href', 'tel:+918047003012')
  })

  it('shows a hospital from the live picture: accepting, patients coming, its free units and its desk', () => {
    show('facility', 'blr-h-koramangala')

    const card = within(screen.getByRole('region', { name: 'Koramangala Hospital' }))
    expect(card.getByText('Hospital: Trauma, Cardiac')).toBeInTheDocument()
    expect(card.getByText('Accepting')).toBeInTheDocument()
    expect(card.getByText(/coming in/)).toHaveTextContent('0 patients coming in. 0 of its 1 unit free.')
    expect(card.getByRole('link', { name: /Emergency desk/ })).toHaveAttribute('href', 'tel:+918041001001')
  })

  it("shows a case with the patient's NEWS2 score, who is coming, and allergies in red words", async () => {
    show('case', 'c-critical', {
      '/api/patients/p001/record': [200, { bloodGroup: 'B+', allergies: [{ substance: 'Penicillin', reaction: 'Rash' }] }],
      '/api/patients/p001/news2': [200, { score: 13, band: 'CRITICAL', factors: [], spo2Scale: 1, readingAt: '2026-11-24T12:59:00Z' }],
    })

    const card = within(screen.getByRole('region', { name: 'Asha Rao' }))
    expect(card.getByText('Asha Rao, 68 F')).toBeInTheDocument()
    expect(await card.findByText('Allergic to Penicillin')).toBeInTheDocument()
    expect(await card.findByText('13')).toBeInTheDocument()
    expect(card.getByText(/open \d+ min/)).toHaveTextContent('ALS-1 en route')   // a unit is coming: not "waiting"
  })

  it("is not drawn for a hospital or case that has left the live picture", () => {
    show('case', 'c-gone')

    expect(screen.queryByRole('region')).toBeNull()
  })
})

// the marker of the unit that is out on a trip, found by its label
const unitMarker = (container: HTMLElement) =>
  [...container.querySelectorAll('.leaflet-marker-icon')].find((m) => m.textContent === 'ALS-1')!

describe('the control room', () => {
  beforeEach(() => FakeEventSource.install())

  it("shows a unit's card when the mouse is over its marker, and hides it after", async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/units/als-1/card': [200, ALS1] }))
    const { container } = render(
      <MemoryRouter initialEntries={['/control']}>
        <AppRoutes />
      </MemoryRouter>,
    )
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(city())))
    const row = unitMarker(container)

    fireEvent.mouseOver(row)
    const card = await screen.findByRole('region', { name: 'Unit als-1' })
    expect(await within(card).findByText('Meena S')).toBeInTheDocument()

    vi.useFakeTimers()
    fireEvent.mouseOut(row)
    act(() => vi.advanceTimersByTime(300))
    vi.useRealTimers()
    expect(screen.queryByRole('region', { name: 'Unit als-1' })).toBeNull()
  })

  it('closes the card when the page scrolls (it would point at nothing)', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/units/als-1/card': [200, ALS1] }))
    const { container } = render(
      <MemoryRouter initialEntries={['/control']}>
        <AppRoutes />
      </MemoryRouter>,
    )
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(city())))
    const row = unitMarker(container)

    fireEvent.mouseOver(row)
    expect(await screen.findByRole('region', { name: 'Unit als-1' })).toBeInTheDocument()

    fireEvent.scroll(window)
    expect(screen.queryByRole('region', { name: 'Unit als-1' })).toBeNull()
  })
})
