import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'
import type { FacilityInfo, HelpInfo, InboundPatient, PatientInfo, VitalsReading } from '../api/types'
import { routeQuery } from '../map/routes'
import { UNDO_MS } from './CrewPage'
import { savedTheme } from '../components/theme'

// renders the whole app at one address, the way the browser would open it
function openAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}

// the panel with this heading
function section(heading: string) {
  return within(screen.getByRole('region', { name: heading }))
}

// a pane of the control room, by its heading
function pane(heading: string) {
  return within(screen.getByRole('complementary', { name: heading }))
}

// the control room's queue rows
const queueRows = () => section('Open cases').getAllByRole('listitem')

// the fleet table's unit rows (not the header or the group lines)
const fleetRows = () => section('Units and crews').getAllByRole('row').filter((r) => within(r).queryByRole('button'))

const openAlerts = () => fireEvent.click(screen.getByRole('button', { name: /alerts?$/i }))

const JAYANAGAR: FacilityInfo = {
  id: 'blr-h-jayanagar', name: 'Jayanagar Heart & Stroke Centre', kind: 'HOSPITAL', latitude: 12.925,
  longitude: 77.5938, capabilities: ['STROKE', 'CARDIAC'], accepting: true, phone: '+91 80 4100 1002',
}

const ASHA: InboundPatient = {
  tripId: 't-1', caseId: 'c-1', patientId: 'p001', patientName: 'Asha Rao', age: 68, sex: 'FEMALE',
  band: 'CRITICAL', needs: ['STROKE'], unitId: 'als-1', unitType: 'AMBULANCE_ALS', latitude: 12.93,
  longitude: 77.6, distanceKm: 3.2, etaMinutes: 7, latestVitals: null,
}

const READING: VitalsReading = {
  patientId: 'p001', timeStamp: '2026-11-24T12:59:30Z', heartRate: 124, spo2: 92, systolicBp: 92, diastolicBp: 58,
  respRate: 26, temperature: 38.7, consciousness: 'CONFUSED',
}

const ASHA_RECORD: PatientInfo = {
  id: 'p001', latitude: 12.94, longitude: 77.61, name: 'Asha Rao', age: 68, sex: 'FEMALE',
  emergencyContact: { name: 'Rohan Rao', phone: '+91 98451 77302' },
}

describe('the start page', () => {
  it('a signed-in dispatcher goes straight to the control room', async () => {
    FakeEventSource.install()
    openAt('/')

    expect(await screen.findByText('Connecting to the live feed')).toBeInTheDocument()
  })
})

/** Asha's record: one allergy, COPD with a lowered oxygen target, one medicine, one report. */
const COPD_RECORD = { bloodGroup: 'B+', spo2TargetLowered: true,
  allergies: [{ substance: 'Penicillin', reaction: 'rash' }],
  conditions: [{ name: 'COPD', sinceYear: 2016 }],
  medicines: [{ name: 'Tiotropium', dose: '18 mcg', howOften: 'once a day' }],
  reports: [{ title: 'Spirometry', date: '2025-03-02', finding: 'FEV1 48%' }] }
const NO_RECORD = { bloodGroup: null, spo2TargetLowered: false, allergies: [], conditions: [], medicines: [], reports: [] }

describe('the hospital page', () => {
  it('shows the hospital and each arrival with its countdown, needs and vitals', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/facilities/blr-h-jayanagar/inbound': [200, [{ ...ASHA, latestVitals: READING }]],
      '/api/patients/p001/record': [200, COPD_RECORD],
      '/api/patients/p001/news2': [200, { score: 9, band: 'HIGH', factors: [], spo2Scale: 2, readingAt: READING.timeStamp }],
    }))

    openAt('/hospital/blr-h-jayanagar')

    expect(await screen.findByRole('heading', { name: 'Jayanagar Heart & Stroke Centre' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Accepting new patients' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Live')
    expect(screen.getByText(/Updated \d\d:\d\d/)).toBeInTheDocument()
    const card = within(screen.getByRole('article', { name: 'Asha Rao, arriving in 7 minutes' }))
    expect(card.getByText('68 F')).toBeInTheDocument()
    expect(card.getByText('Critical')).toBeInTheDocument()
    expect(card.getByText('Needs stroke care')).toBeInTheDocument()
    expect(card.getByRole('img', { name: 'Unit ALS-1' })).toBeInTheDocument()
    expect(card.getByText('ALS ambulance, 3.2 km away')).toBeInTheDocument()
    expect(card.getByText('124')).toBeInTheDocument()
    expect(await card.findByText('Penicillin')).toBeInTheDocument()
    expect(card.getByText('Keep SpO2 at 88 to 92%')).toBeInTheDocument()
    expect(card.queryByText('Spirometry')).not.toBeInTheDocument()            // reports stay in the patient file
    expect(await card.findByText('NEWS2')).toBeInTheDocument()
  })

  it("shows the crew's handover and marks the patient received after asking", async () => {
    const fetchMock = fakeFetch({
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/facilities/blr-h-jayanagar/inbound': [200, [ASHA]],
      '/api/trips/t-1/handover': [200, { tripId: 't-1', situation: '68 F, possible sepsis', background: 'COPD',
        assessment: '', recommendation: 'Sepsis bundle', treatments: 'Oxygen 2 L', writtenAt: '2026-11-24T13:02:00Z' }],
      '/api/trips/t-1/received': [200, { ...ASHA, status: 'DONE' }],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/hospital/blr-h-jayanagar')

    const handover = within(await screen.findByRole('region', { name: 'Handover from the crew' }))
    expect(handover.getByText('68 F, possible sepsis')).toBeInTheDocument()
    expect(handover.getByText('Oxygen 2 L')).toBeInTheDocument()
    expect(handover.queryByText('Assessment')).not.toBeInTheDocument()     // empty parts are left out

    fireEvent.click(screen.getByRole('button', { name: 'Confirm patient received' }))
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][]).some((c) => c[1]?.method === 'POST')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, received' }))

    expect(await screen.findByText('Received. The crew is free for the next call.')).toBeInTheDocument()
    const posts = (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter((c) => c[1]?.method === 'POST')
    expect(posts.map((c) => c[0])).toEqual(['/api/trips/t-1/received'])
  })

  it('shows the soonest large until another is picked, and counts the free units', async () => {
    const BALA = { ...ASHA, tripId: 't-2', patientId: 'p002', patientName: 'Bala K', etaMinutes: 12 }
    vi.stubGlobal('fetch', fakeFetch({
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/facilities/blr-h-jayanagar/inbound': [200, [ASHA, BALA]],
      '/api/facilities/blr-h-jayanagar/units': [200, [
        { id: 'als-1', type: 'AMBULANCE_ALS', status: 'ASSIGNED' }, { id: 'bls-2', type: 'AMBULANCE_BLS', status: 'AVAILABLE' }]],
    }))
    openAt('/hospital/blr-h-jayanagar')

    expect(await screen.findByRole('article', { name: 'Asha Rao, arriving in 7 minutes' })).toBeInTheDocument()
    expect(await screen.findByText('1 of 2 free')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Bala K/ }))

    expect(screen.getByRole('article', { name: 'Bala K, arriving in 12 minutes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open patient file' })).toHaveAttribute('href', '/hospital/blr-h-jayanagar/patients/p002')
  })

  it('asks before going on diversion; Cancel changes nothing', async () => {
    const fetchMock = fakeFetch({
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/facilities/blr-h-jayanagar/inbound': [200, []],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/hospital/blr-h-jayanagar')
    expect(await screen.findByText('No patients on the way')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: 'Accepting new patients' }))
    expect(screen.getByRole('alertdialog', { name: 'Go on diversion?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][]).some((c) => c[1]?.method === 'PUT')).toBe(false)
  })

  it('puts the hospital on diversion with the switch', async () => {
    const fetchMock = fakeFetch({
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/facilities/blr-h-jayanagar/inbound': [200, []],
      '/api/facilities/blr-h-jayanagar/accepting': [200, { ...JAYANAGAR, accepting: false }],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/hospital/blr-h-jayanagar')
    expect(await screen.findByText('No patients on the way')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: 'Accepting new patients' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, go on diversion' }))   // it asks first

    expect(await screen.findByText('On diversion')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Accepting new patients' })).toHaveAttribute('aria-checked', 'false')
    const put = (fetchMock.mock.calls as unknown as [string, RequestInit][]).find((c) => c[1]?.method === 'PUT')
    expect(put?.[0]).toBe('/api/facilities/blr-h-jayanagar/accepting')
    expect(JSON.parse(String(put?.[1].body))).toEqual({ accepting: false })
  })

  it('says so for a hospital that does not exist', async () => {
    vi.stubGlobal('fetch', fakeFetch({}))

    openAt('/hospital/nowhere')

    expect(await screen.findByRole('alert')).toHaveTextContent('No hospital with the id "nowhere"')
  })

  it('says the service is unreachable when it is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

    openAt('/hospital/blr-h-jayanagar')

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach MediDispatch")
  })
})

describe('the control room', () => {
  beforeEach(() => FakeEventSource.install())

  it('lists cases needing a unit first, then the most urgent, with how long each waited and its unit', () => {
    openAt('/control')
    expect(screen.getByText('Connecting to the live feed')).toBeInTheDocument()

    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    expect(screen.getByRole('status')).toHaveTextContent('Live')
    const rows = queueRows()
    expect(rows[0]).toHaveTextContent('Meena Iyer')          // Medium, but no unit yet: the dispatcher's to act on
    expect(rows[0]).toHaveTextContent('Needs a unit')
    expect(rows[1]).toHaveTextContent('Asha Rao')            // Critical, already served
    expect(rows[1]).toHaveTextContent('ALS-1')
    expect(rows[1]).toHaveTextContent('open 5 min')          // opened 12:55, picture taken 13:00
  })

  it('within a band puts a case awaiting a unit first, and leads with the case\'s own unit', () => {
    const s = sampleSnapshot()
    s.openCases[0] = { ...s.openCases[0], band: 'CRITICAL', openedAt: '2026-11-24T12:58:00Z' }   // newer, but waiting
    s.activeTrips.unshift({ ...s.activeTrips[0], id: 't-0', unitId: 'bls-1', role: 'SUPPORT' })
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))

    const rows = queueRows()
    expect(rows[0]).toHaveTextContent('Meena Iyer')
    expect(rows[1]).toHaveTextContent(/ALS-1.*\+1/)
    expect(within(rows[1]).getByLabelText('and BLS-1 supporting')).toBeInTheDocument()
  })

  it('sums up the city, and the fleet page lists units grouped by kind', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    const summary = screen.getByLabelText('City summary')
    expect(summary).toHaveTextContent('2 need care, 1 of 2 ambulances free (0 ALS)')
    expect(screen.getByRole('button', { name: '1 awaiting a unit' })).toBeInTheDocument()

    // a free nurse is not a free ambulance
    const nurse = { ...sampleSnapshot().units[1], id: 'nurse-1', type: 'NURSE' as const }
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify({ ...sampleSnapshot(), units: [...sampleSnapshot().units, nurse] })))
    expect(summary).toHaveTextContent('1 of 2 ambulances free (0 ALS), 1 of 1 nurses and doctors free')

    fireEvent.click(screen.getByRole('link', { name: 'Fleet' }))
    const fleet = fleetRows()
    expect(fleet[0]).toHaveTextContent('ALS-1')
    expect(fleet[0]).toHaveTextContent('On a trip')
    expect(fleet[0]).toHaveTextContent('Asha Rao')
    expect(fleet[1]).toHaveTextContent('Free')
    expect(screen.getByText('BLS ambulances: 1, 1 free, 0 on a trip')).toBeInTheDocument()
  })

  it('keeps the rows still under the pointer; a new case waits behind a line', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    fireEvent.pointerEnter(queueRows()[0].closest('ul')!.parentElement!)

    const s = sampleSnapshot()
    s.openCases.push({ ...s.openCases[0], id: 'c-new', patientId: 'p009', patientName: 'Ravi Kumar', band: 'CRITICAL' })
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))
    expect(queueRows().some((r) => r.textContent?.includes('Ravi Kumar'))).toBe(false)
    expect(queueRows()[0]).toHaveTextContent('Meena Iyer')
    fireEvent.click(screen.getByRole('button', { name: '1 new case, show it' }))
    expect(queueRows()[0]).toHaveTextContent('Ravi Kumar')      // waiting and critical: first
  })

  it('shows no NEWS2 number for a child', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/p001/news2': [200, { score: 0, band: 'LOW',
      factors: ['NEWS2 is not used under 16'], spo2Scale: 1, readingAt: '2026-11-24T12:59:30Z', scored: false }] }))
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    expect(await screen.findByText('No NEWS2')).toHaveAttribute('title', 'NEWS2 is not used under 16: it is an adult score.')
  })

  it('marks only a case the system is sending to as needing a unit, not one it is watching', () => {
    const s = sampleSnapshot()
    s.openCases[0] = { ...s.openCases[0], status: 'MONITORING' }
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))
    expect(screen.queryByText('Needs a unit')).toBeNull()
    expect(queueRows()).toHaveLength(1)                                  // folded away into one line
    expect(screen.getByRole('button', { name: /Watching, no unit needed: 1/ })).toBeInTheDocument()
  })

  it('steps through the cases with j and k, filters by urgency, and / goes to the search', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    fireEvent.keyDown(window, { key: 'j' })
    expect(screen.getByRole('complementary', { name: 'Meena Iyer' })).toBeInTheDocument()       // needs a unit, first
    fireEvent.keyDown(window, { key: 'j' })
    expect(screen.getByRole('complementary', { name: 'Asha Rao' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'k' })
    expect(screen.getByRole('complementary', { name: 'Meena Iyer' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Medium 1' }))
    expect(queueRows()).toHaveLength(1)
    fireEvent.keyDown(window, { key: '/' })
    expect(screen.getByRole('searchbox', { name: 'Search open cases' })).toHaveFocus()
  })

  it('shows the city on a map: a dot per case, a square per unit, a cross per hospital', () => {
    const { container } = openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    const snapshot = sampleSnapshot()
    expect(screen.getByRole('region', { name: 'City map' })).toBeInTheDocument()
    expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(
      snapshot.openCases.length + snapshot.units.length + snapshot.facilities.length)
  })

  it('picks a case from the list', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    const asha = screen.getByRole('button', { name: 'Asha Rao' })
    expect(asha).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(asha)

    expect(asha).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Meena Iyer' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('a picked case opens as a card: the patient, the unit, its drive time and its driver', async () => {
    const eta = '/api/route?' + routeQuery([12.93, 77.62], [12.94, 77.61])     // als-1 to Asha Rao
    vi.stubGlobal('fetch', fakeFetch({ [eta]: [200, { seconds: 400, metres: 3000, points: [] }] }))
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))

    const card = within(screen.getByRole('complementary', { name: 'Asha Rao' }))
    expect(card.getByText('68, female')).toBeInTheDocument()
    expect(card.getByText('Unit on the way')).toBeInTheDocument()
    expect(card.getByText('ALS-1')).toBeInTheDocument()
    expect(card.getByText('En route')).toBeInTheDocument()
    expect(card.getByText('Ravi Kumar')).toBeInTheDocument()
    expect(card.queryByRole('link', { name: /Ravi Kumar/ })).toBeNull()                 // no personal phone to dial
    expect(await card.findByTitle('Estimated drive time')).toHaveTextContent('7min')     // 400 s, rounded up

    fireEvent.click(card.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('complementary', { name: 'Asha Rao' })).not.toBeInTheDocument()
  })

  it('raises an alert when a unit goes offline, until it is acknowledged', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    openAlerts()
    expect(pane('Alerts').getByText('No alerts. New ones appear here.')).toBeInTheDocument()

    const offline = sampleSnapshot()
    offline.at = '2026-11-24T13:00:01Z'
    offline.units[1].status = 'OFFLINE'
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(offline)))

    expect(pane('Alerts').getByText('BLS-1 went offline')).toBeInTheDocument()
    fireEvent.click(pane('Alerts').getByRole('button', { name: 'Acknowledge: BLS-1 went offline' }))
    expect(pane('Alerts').getByText('No alerts. New ones appear here.')).toBeInTheDocument()
  })

  it('an alert about a case opens that case; a critical one is never wiped with the warnings', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    const worse = sampleSnapshot()
    worse.at = '2026-11-24T13:00:01Z'
    worse.openCases[0].band = 'CRITICAL'
    worse.units[1].status = 'OFFLINE'
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(worse)))

    openAlerts()
    fireEvent.click(pane('Alerts').getByRole('button', { name: 'Acknowledge warnings' }))
    expect(pane('Alerts').queryByText('BLS-1 went offline')).not.toBeInTheDocument()
    fireEvent.click(pane('Alerts').getAllByRole('button', { name: 'Open the case' })[0])

    expect(screen.getByRole('complementary', { name: 'Meena Iyer' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('has waited')       // the longest wait leads the strip
    fireEvent.keyDown(window, { key: 'a' })
    expect(screen.getByRole('alert')).toHaveTextContent('Meena Iyer is critical')
    fireEvent.keyDown(window, { key: 'a' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('stops every change when the picture goes stale, and says so', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))

    act(() => FakeEventSource.latest().fail())

    expect(screen.getByRole('alert')).toHaveTextContent('No live data since')
    expect(pane('Asha Rao').getByRole('button', { name: 'Cancel case' })).toBeDisabled()
    fireEvent.keyDown(window, { key: 'c' })
    expect(screen.queryByRole('complementary', { name: 'Cancel this case?' })).not.toBeInTheDocument()
  })

  it('Esc closes the picked case', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))
    expect(screen.getByRole('complementary', { name: 'Asha Rao' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('complementary', { name: 'Asha Rao' })).not.toBeInTheDocument()
  })

  it('searches the queue by patient or unit, and the fleet by unit or driver', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search open cases' }), { target: { value: 'als-1' } })
    expect(queueRows()).toHaveLength(1)
    expect(queueRows()[0]).toHaveTextContent('Asha Rao')

    fireEvent.click(screen.getByRole('link', { name: 'Fleet' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the fleet' }), { target: { value: 'ravi' } })
    expect(fleetRows()).toHaveLength(1)
    expect(fleetRows()[0]).toHaveTextContent('ALS-1')
  })
})

describe('the crew page', () => {
  const snapshot = sampleSnapshot()
  const callFor = (trip: unknown) => fakeFetch({
    '/api/units/als-1': [200, snapshot.units[0]],
    '/api/units/als-1/trip': trip === undefined ? [204, undefined] : [200, trip],
    '/api/cases/c-critical': [200, snapshot.openCases[1]],
    '/api/patients/p001/vitals?hours=1': [200, [READING]],
    '/api/patients/p001/record': [200, COPD_RECORD],
    '/api/trips/t-1/complete': [200, {}],
    '/api/cases/c-critical/chat': [201, {}],
  })

  const posts = (mock: unknown) =>
    (mock as { mock: { calls: [string, RequestInit][] } }).mock.calls.filter((c) => c[1]?.method === 'POST')

  it('shows where to go, then the patient and their record, and sends arrival only on a slide', async () => {
    const fetchMock = callFor(snapshot.activeTrips[0])               // EN_ROUTE to Asha Rao
    vi.stubGlobal('fetch', fetchMock)

    openAt('/crew/als-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Asha Rao, 68 F' })).toBeInTheDocument()
    expect(await screen.findByText('Allergy: Penicillin')).toBeInTheDocument()   // the strip on the main screen
    fireEvent.click(screen.getByRole('button', { name: 'Patient' }))
    expect(screen.getByText('124')).toBeInTheDocument()
    const known = within(await screen.findByLabelText('Medical record'))
    expect(known.getAllByRole('term').map((t) => t.textContent)).toEqual(['Oxygen', 'Conditions', 'Medicines', 'Blood group'])
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    const arrived = screen.getByRole('button', { name: 'Arrived at the patient' })
    fireEvent.click(arrived, { detail: 1 })                                   // a tap is not enough: it is a slide
    expect(posts(fetchMock)).toHaveLength(0)
    fireEvent.click(arrived)                                                  // a keyboard or screen-reader activation (detail 0)

    await waitFor(() => expect(posts(fetchMock).map((c) => c[0])).toEqual(['/api/trips/t-1/arrive']))
  })

  it('shows the address and the numbers to ring, when the service gives them', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/units/als-1': [200, snapshot.units[0]],
      '/api/units/als-1/trip': [200, snapshot.activeTrips[0]],
      '/api/cases/c-critical': [200, { ...snapshot.openCases[1], address: '12 Test Road', phone: '+917000000001' }],
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
      '/api/patients/p001': [200, ASHA_RECORD],
    }))
    openAt('/crew/als-1')

    expect(await screen.findByText('12 Test Road')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call Asha' })).toHaveAttribute('href', 'tel:+917000000001')
    expect(await screen.findByRole('link', { name: 'Call Rohan' })).toHaveAttribute('href', 'tel:+919845177302')
  })

  it('offers "Ready again" when the unit is off duty', async () => {
    const fetchMock = fakeFetch({
      '/api/units/als-1': [200, { ...snapshot.units[0], status: 'OFFLINE' }],
      '/api/units/als-1/trip': [204, undefined],
      '/api/units/als-1/back-in-service': [200, snapshot.units[0]],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')

    fireEvent.click(await screen.findByRole('button', { name: 'Ready again' }))
    await waitFor(() => expect(posts(fetchMock).map((c) => c[0])).toEqual(['/api/units/als-1/back-in-service']))
  })

  it('a nurse on scene is never offered the hospital', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/units/als-1': [200, { ...snapshot.units[0], type: 'NURSE' }],
      '/api/units/als-1/trip': [200, { ...snapshot.activeTrips[0], status: 'ARRIVED', role: 'SUPPORT' }],
      '/api/cases/c-critical': [200, snapshot.openCases[1]],
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
    }))
    openAt('/crew/als-1')

    expect(await screen.findByText('Stay with them until the ambulance comes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take to hospital' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /handover/i })).not.toBeInTheDocument()
  })

  it('tells a backup crew who else is coming, on the new call and on the drive', async () => {
    for (const status of ['ASSIGNED', 'EN_ROUTE']) {
      vi.stubGlobal('fetch', fakeFetch({
        '/api/units/als-1': [200, snapshot.units[0]],
        '/api/units/als-1/trip': [200, { ...snapshot.activeTrips[0], status, role: 'BACKUP' }],
        '/api/cases/c-critical': [200, snapshot.openCases[1]],
        '/api/patients/p001/vitals?hours=1': [200, [READING]],
      }))
      const view = openAt('/crew/als-1')

      expect(await screen.findByText('You are the backup. Contact with the first crew was lost, but they may '
        + 'still arrive. Whoever reaches the patient first takes the case.')).toBeInTheDocument()
      expect(screen.queryByText(/first responder/)).not.toBeInTheDocument()
      view.unmount()
    }
  })

  it('keeps the handover closed when the saved one cannot be read, so it is never overwritten', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/units/als-1': [200, snapshot.units[0]],
      '/api/units/als-1/trip': [200, { ...snapshot.activeTrips[0], status: 'ARRIVED' }],
      '/api/cases/c-critical': [200, snapshot.openCases[1]],
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
      '/api/trips/t-1/handover': [500, { detail: 'boom' }],
    }))
    openAt('/crew/als-1')

    fireEvent.click(await screen.findByRole('button', { name: 'Write handover note' }))
    expect(await screen.findByText("Can't load the handover yet. Trying again.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save handover' })).not.toBeInTheDocument()
  })

  it('writes the handover for the hospital on the way in', async () => {
    const trip = { ...snapshot.activeTrips[0], status: 'TRANSPORTING', hospitalId: 'blr-h-jayanagar' }
    const fetchMock = fakeFetch({
      '/api/units/als-1': [200, snapshot.units[0]],
      '/api/units/als-1/trip': [200, trip],
      '/api/cases/c-critical': [200, snapshot.openCases[1]],
      '/api/facilities/blr-h-jayanagar': [200, JAYANAGAR],
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
      '/api/patients/p001/record': [200, COPD_RECORD],
      '/api/trips/t-1/handover': [200, { tripId: 't-1', situation: 'Possible sepsis', background: '', assessment: '',
        recommendation: '', treatments: '', writtenAt: '2026-11-24T13:02:00Z' }],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')

    fireEvent.click(await screen.findByRole('button', { name: 'Handover' }))
    const form = within(await screen.findByRole('form', { name: 'Handover' }))
    fireEvent.change(form.getByRole('textbox', { name: /Given in the ambulance/ }), { target: { value: 'Oxygen 2 L' } })
    expect(form.getByText('Not saved yet')).toBeInTheDocument()
    fireEvent.click(form.getByRole("button", { name: "Save handover" }))

    await waitFor(() => {
      const put = (fetchMock.mock.calls as unknown as [string, RequestInit][]).find((c) => c[1]?.method === 'PUT')
      expect(put?.[0]).toBe('/api/trips/t-1/handover')
      expect(JSON.parse(String(put?.[1].body))).toMatchObject({ situation: 'Possible sepsis', treatments: 'Oxygen 2 L' })
    })
  })

  it('asks what the patient needs before taking them to hospital', async () => {
    const fetchMock = callFor({ ...snapshot.activeTrips[0], status: 'ARRIVED' })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')

    expect(await screen.findByText('Check them, then choose')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Take to hospital' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Stroke' }))
    fireEvent.click(screen.getByRole('button', { name: 'Find the hospital' }))

    await waitFor(() => {
      const post = (fetchMock.mock.calls as unknown as [string, RequestInit][]).find((c) => c[1]?.method === 'POST')
      expect(post?.[0]).toBe('/api/trips/t-1/transport')
      expect(JSON.parse(String(post?.[1].body))).toEqual({ needs: ['STROKE'] })
    })
  })

  it('ticks Paediatric already for a child', async () => {
    const fetchMock = fakeFetch({
      '/api/units/als-1': [200, snapshot.units[0]],
      '/api/units/als-1/trip': [200, { ...snapshot.activeTrips[0], status: 'ARRIVED' }],
      '/api/cases/c-critical': [200, { ...snapshot.openCases[1], age: 6 }],
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
      '/api/patients/p001/record': [200, COPD_RECORD],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')

    fireEvent.click(await screen.findByRole('button', { name: 'Take to hospital' }))
    expect(screen.getByRole('checkbox', { name: 'Paediatric' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Stroke' })).not.toBeChecked()
  })

  it('hands the road to the maps app and shows it on a small map', async () => {
    const fetchMock = callFor(snapshot.activeTrips[0])               // EN_ROUTE to Asha Rao (12.94, 77.61)
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')

    expect(await screen.findByRole('link', { name: 'Open in Maps' }))
      .toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=12.94,77.61&travelmode=driving')
    expect(screen.getByRole('img', { name: 'Map: the road to the patient' })).toBeInTheDocument()
  })

  it('a nurse finishes with a slide or Enter; a tap does not', async () => {
    const nurse = { ...snapshot.units[0], id: 'nurse-1', type: 'NURSE' }
    const fetchMock = fakeFetch({
      '/api/units/nurse-1': [200, nurse],
      '/api/units/nurse-1/trip': [200, { ...snapshot.activeTrips[0], unitId: 'nurse-1', status: 'ARRIVED' }],
      '/api/cases/c-critical': [200, snapshot.openCases[1]],
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
      '/api/patients/p001/record': [200, COPD_RECORD],
      '/api/trips/t-1/complete': [200, {}],
    })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/nurse-1')

    const finish = await screen.findByRole('button', { name: 'Finish the call' })
    fireEvent.click(finish, { detail: 1 })
    expect(posts(fetchMock)).toHaveLength(0)
    fireEvent.click(finish)
    await waitFor(() => expect(posts(fetchMock).map((c) => c[0])).toEqual(['/api/trips/t-1/complete']))
    expect(await screen.findByRole('heading', { name: 'Call finished' })).toBeInTheDocument()
  })

  it('treating a Critical patient here needs a reason, kept in the case chat', async () => {
    const fetchMock = callFor({ ...snapshot.activeTrips[0], status: 'ARRIVED' })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')

    expect(await screen.findByRole('button', { name: 'Take to hospital' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finish the call, treated here' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'No hospital needed? Treat here' }))
    const go = screen.getByRole('button', { name: 'Finish the call, treated here' })
    expect(go).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: /Why is no hospital needed/ }), { target: { value: 'Patient refused transport' } })
    fireEvent.click(go)
    await waitFor(() => expect(posts(fetchMock).map((c) => c[0]))
      .toEqual(['/api/cases/c-critical/chat', '/api/trips/t-1/complete']))
  })

  it('accepts a new call after a short wait that Undo takes back', async () => {
    const fetchMock = callFor({ ...snapshot.activeTrips[0], status: 'ASSIGNED' })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')
    const posts = () => (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter((c) => c[1]?.method === 'POST')

    fireEvent.click(await screen.findByRole('button', { name: 'Accept the call' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await new Promise((r) => setTimeout(r, UNDO_MS + 100))
    expect(posts()).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Accept the call' }))
    expect(screen.getByText('Accepting the call')).toBeInTheDocument()
    await waitFor(() => expect(posts().map((c) => c[0])).toEqual(['/api/trips/t-1/accept']), { timeout: UNDO_MS + 1000 })
  }, 10_000)

  it('says when there is no call', async () => {
    vi.stubGlobal('fetch', callFor(undefined))

    openAt('/crew/als-1')

    expect(await screen.findByText('No call right now')).toBeInTheDocument()
    // colours and Sign out sit behind one Menu button on the crew phone, not in its top corner
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('popovertarget', 'shell-menu')
    expect(screen.queryByRole('button', { name: 'Colours' })).toBeNull()
    expect(document.getElementById('shell-menu')).toContainElement(screen.getByRole('button', { name: 'Sign out', hidden: true }))   // closed menu
  })

  it('says when there is no such unit', async () => {
    vi.stubGlobal('fetch', fakeFetch({}))

    openAt('/crew/als-99')

    expect(await screen.findByRole('alert')).toHaveTextContent('No unit with the id "als-99"')
  })
})

describe('the patient page', () => {
  const HELP: HelpInfo = { caseId: 'c-critical', status: 'RESPONDING', band: 'CRITICAL', askedForHelp: false,
    unitType: 'AMBULANCE_ALS', unitId: 'als-1', tripStatus: 'EN_ROUTE', etaMinutes: 6, hospitalName: null, hospitalPhone: null, hospitalLatitude: null, hospitalLongitude: null,
    patientLatitude: 12.93, patientLongitude: 77.62, unitLatitude: 12.95, unitLongitude: 77.6, driverName: 'Suresh',
    connectLine: '+91 80 4700 2031', contactLost: null, backup: null, at: '2026-12-04T10:00:00Z' }

  function answering(help: HelpInfo | null) {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      ...(help ? { '/api/patients/p001/help': [200, help] as [number, unknown] } : {}),
      '/api/patients/p001/vitals?hours=1': [200, [{ ...READING, timeStamp: new Date().toISOString() }]],   // fresh: an old one is "band quiet"
    }))
    openAt('/patient/p001')
  }

  it('a patient without an open case is fine, not an error', async () => {
    answering(null)

    expect(await screen.findByRole('heading', { name: 'Some readings are off' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Good (morning|afternoon|evening), Asha$/ })).toBeInTheDocument()
    expect(screen.getAllByText(/^(Low|High)$/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('Home says the second ambulance is coming when contact with the first is lost', async () => {
    answering({ ...HELP, etaMinutes: null, contactLost: { kind: 'SILENT', since: '2026-12-04T09:58:00Z', noneFree: false },
      backup: { unitId: 'als-7', unitType: 'AMBULANCE_ALS', tripStatus: 'EN_ROUTE', etaMinutes: 7, unitLatitude: 12.91,
        unitLongitude: 77.63, driverName: 'Ravi', connectLine: '+91 7', contactLost: false } })

    expect(await screen.findByRole('heading', { name: 'Second ambulance in 7 min' })).toBeInTheDocument()
    expect(screen.getByText(/Ravi is driving/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Unit ALS-7' })).toBeInTheDocument()
  })

  it('names the signs that are off, breathing too, and marks the oxygen tile low', async () => {
    answering(null)

    expect(await screen.findByText(/^Your heart rate, breathing, oxygen, blood pressure and temperature are outside normal\./))
      .toBeInTheDocument()
    expect(document.querySelector('[data-vital="spo2"]')).toHaveTextContent('Low')
  })

  it('still offers help and 108 when the patient cannot be loaded', async () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/patient/p001')

    expect((await screen.findAllByRole('button', { name: 'Hold for help' })).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
  })

  it('has the bottom bar and the hold-for-help button; an open case links to who is coming', async () => {
    answering(null)

    await screen.findByRole('heading', { level: 1, name: /Asha/ })
    expect(screen.getAllByRole('button', { name: 'Hold for help' }).length).toBeGreaterThan(0)
    const bar = screen.getByRole('navigation', { name: 'Main' })
    expect(bar).toHaveTextContent('Home')
    expect(bar).toHaveTextContent('Settings')
  })

  it('sliding a finger across the bottom bar opens the tab it is let go on', async () => {
    answering(null)

    const bar = await screen.findByRole('navigation', { name: 'Main' })
    within(bar).getAllByRole('link').forEach((a, i) => {
      a.getBoundingClientRect = () => ({ left: i * 80, right: i * 80 + 80, top: 0, bottom: 56, width: 80, height: 56 }) as DOMRect
    })
    bar.getBoundingClientRect = () => ({ left: 0, right: 320, top: 0, bottom: 56, width: 320, height: 56 }) as DOMRect
    bar.setPointerCapture = () => {}

    fireEvent.pointerDown(bar, { pointerType: 'touch', pointerId: 1, clientX: 40 })
    fireEvent.pointerMove(bar, { pointerType: 'touch', pointerId: 1, clientX: 150 })
    expect(within(bar).getByRole('link', { name: 'Vitals' }).className).toMatch(/tabOn/)
    expect(within(bar).getByRole('link', { name: 'Home' }).className).not.toMatch(/tabOn/)
    fireEvent.pointerMove(bar, { pointerType: 'touch', pointerId: 1, clientX: 290 })
    fireEvent.pointerUp(bar, { pointerType: 'touch', pointerId: 1, clientX: 290 })

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
  })

  it('names a rough patch that is over, instead of "all normal"', async () => {
    const well = { ...READING, timeStamp: new Date().toISOString(), heartRate: 72, spo2: 98, systolicBp: 120, diastolicBp: 80, respRate: 14, temperature: 36.8,
      consciousness: 'ALERT' as const }
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      '/api/patients/p001/vitals?hours=1': [200, [well]],
      '/api/patients/p001/vitals?hours=6': [200, [{ ...well, timeStamp: '2026-11-24T08:40:00Z', spo2: 84 },
        { ...well, timeStamp: '2026-11-24T09:00:00Z', spo2: 93 }, well]],
    }))
    openAt('/patient/p001')

    const how = await screen.findByRole('region', { name: "You're doing well" })
    expect(await within(how).findByText(/your oxygen was 84 %. It's back to normal now./)).toBeInTheDocument()
    expect(within(how).getByRole('link', { name: 'See your readings' })).toHaveAttribute('href', '/patient/p001/vitals')
    expect(how).toHaveAttribute('data-state', 'off')                   // a calm amber, not the all-clear green
  })

  it('keeps the hold-for-help button while a case is only watched', async () => {
    answering({ caseId: 'c-1', status: 'MONITORING', band: 'LOW', askedForHelp: false, unitType: null, unitId: null,
      tripStatus: null, etaMinutes: null, hospitalName: null, hospitalPhone: null, hospitalLatitude: null,
      hospitalLongitude: null, patientLatitude: 12.94, patientLongitude: 77.61, unitLatitude: null, unitLongitude: null,
      driverName: null, connectLine: null } as HelpInfo)
    const main = await screen.findByRole('main')
    expect(await within(main).findByRole('button', { name: 'Hold for help' })).toBeInTheDocument()
  })

  it('invites a first reading, or a sleep check-in, when there is no reading at all', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      '/api/patients/p001/vitals?hours=1': [200, []],
    }))
    openAt('/patient/p001')

    expect(await screen.findByRole('heading', { name: 'Get set up' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Pair a band/ })).toHaveAttribute('href', '/welcome/band')
    expect(screen.getByRole('link', { name: /Invite your family/ })).toHaveAttribute('href', '/patient/p001/people/add')
    expect(screen.getByRole('link', { name: 'How did you sleep?' })).toHaveAttribute('href', '/patient/p001/vitals/add?k=sleep')
    expect(screen.getByRole('link', { name: /Type your first reading/ })).toBeInTheDocument()
  })

  it('on a laptop also shows who we call, what the crew sees and today', async () => {
    const now = new Date()
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      '/api/patients/p001/vitals?hours=1': [200, []],
      '/api/patients/p001/readings?days=7': [200, [{ id: 'r1', kind: 'BLOOD_SUGAR', value: 108, second: null,
        timing: 'FASTING', takenAt: now.toISOString(), hasPhoto: false }]],
      '/api/patients/p001/sleep?days=7': [200, [{ day: now.toLocaleDateString('en-CA'), quality: 4, hours: 7 }]],
      '/api/patients/p001/record': [200, { bloodGroup: 'B+', allergies: [{ substance: 'Penicillin', reaction: 'rash' }],
        conditions: [], medicines: [], reports: [] }],
    }))
    openAt('/patient/p001')

    const crew = await screen.findByRole('region', { name: 'What the crew will see' })
    expect(crew).toHaveTextContent('B+')
    expect(crew).toHaveTextContent('Penicillin, rash')
    expect(screen.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+919845177302')
    const today = screen.getByRole('region', { name: 'Today' })
    expect(today).toHaveTextContent('You typed blood sugar 108')
    expect(today).toHaveTextContent('Sleep check-in: 7 h, felt well.')
  })

  it('settings show the emergency contact and sign out', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/p001': [200, ASHA_RECORD] }))
    openAt('/patient/p001/settings')

    expect(await screen.findByRole('link', { name: /Emergency contact/ })).toHaveTextContent(
      ASHA_RECORD.emergencyContact?.name ?? 'Add one')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    // asked first, since signing out takes the help button away
    expect(screen.getByRole('dialog', { name: 'Sign out?' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })

  it('tells the patient an ambulance is coming, and in how many minutes', async () => {
    answering(HELP)

    expect(await screen.findByRole('heading', { name: 'Ambulance in 6 min' })).toBeInTheDocument()
    expect(screen.getByText(/^Suresh is driving,$/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Unit ALS-1' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
  })

  it('says a nurse is coming when the unit is a nurse, not an ambulance', async () => {
    answering({ ...HELP, unitType: 'NURSE' })

    expect(await screen.findByRole('heading', { name: /A nurse is on the way, 6 min$/ })).toBeInTheDocument()
    expect(screen.queryByText(/ambulance/i)).not.toBeInTheDocument()
  })

  it('names the hospital once they are on the way there', async () => {
    answering({ ...HELP, tripStatus: 'TRANSPORTING', hospitalName: 'Jayanagar Heart & Stroke Centre', etaMinutes: 9 })

    expect(await screen.findByRole('heading', { name: '9 min to hospital' })).toBeInTheDocument()
    expect(screen.getByText(/^Jayanagar Heart & Stroke Centre, with$/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Unit ALS-1' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the ride' })).toBeInTheDocument()
  })

  it('promises nobody when the case is low and no unit will be sent', async () => {
    answering({ ...HELP, status: 'MONITORING', band: 'LOW', unitType: null, tripStatus: null, etaMinutes: null })

    expect(await screen.findByRole('heading', { name: 'We are keeping a close eye on you' })).toBeInTheDocument()
    expect(screen.queryByText(/finding/i)).not.toBeInTheDocument()
  })

  it('says the patient has been seen once the crew has finished, not that help is being found', async () => {
    answering({ ...HELP, status: 'STABILISED', unitType: null, tripStatus: null, etaMinutes: null })

    expect(await screen.findByRole('heading', { name: 'You have been seen' })).toBeInTheDocument()
  })

  it('says help is being found for an alerted case without a unit yet', async () => {
    answering({ ...HELP, status: 'ALERTED', unitType: null, tripStatus: null, etaMinutes: null })

    expect(await screen.findByRole('heading', { name: 'We are finding help for you' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 108' })).toBeInTheDocument()
  })
})

describe('the patient file', () => {
  beforeEach(() => FakeEventSource.install())

  it("shows who the patient is, the open case, the vitals with what is outside normal, and the case's events", async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      '/api/patients/p001/vitals?hours=6': [200, [{ ...READING, heartRate: 90 }, READING]],
      '/api/patients/p001/record': [200, COPD_RECORD],
    }))

    openAt('/control/patients/p001')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    expect(await screen.findByRole('heading', { level: 1, name: 'Asha Rao' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Live' })).toHaveAttribute('href', '/control')           // the way back, on the rail
    expect(await screen.findByRole('link', { name: 'Call Rohan' })).toHaveAttribute('href', 'tel:+919845177302')
    expect(screen.getByRole('region', { name: 'Open case' })).toHaveTextContent('Open since')
    expect(screen.getByRole('region', { name: 'Open case' })).toHaveTextContent('ALS-1 coming.')
    const vitals = section('Vitals, last 6 hours')
    expect(await vitals.findByText('124')).toHaveClass(/warn/)   // 124 bpm scores 2 NEWS2 points: amber
    expect(vitals.getAllByText('High').length).toBeGreaterThan(0)
    expect(section('What happened, and the chat').getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
    expect(await screen.findByText(/Spirometry/)).toHaveTextContent('Spirometry, 2 Mar 2025: FEV1 48%')
    expect(screen.getByText('Allergic to Penicillin')).toBeInTheDocument()
  })

  it('says when nothing is on record, and to ask about allergies', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/p001': [200, ASHA_RECORD], '/api/patients/p001/record': [200, NO_RECORD] }))
    openAt('/control/patients/p001')
    expect(await screen.findByText('Nothing on record. Ask about allergies.')).toBeInTheDocument()
  })

  it('says the record is not available when it cannot be read', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/p001': [200, ASHA_RECORD] }))   // the record answers 404
    openAt('/control/patients/p001')
    expect(await screen.findByText('Record not available. Ask about allergies.')).toBeInTheDocument()
  })
})

describe('addresses', () => {
  it('an unknown address shows "page not found"', () => {
    openAt('/nowhere/at/all')

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('the landing page', () => {
  it('is what someone not signed in sees at /, and both ways in lead to the sign-in', async () => {
    clearSession()
    openAt('/')

    expect(screen.getByRole('heading', { name: 'Help that comes before you call.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: "I'm a hospital or crew" })).toHaveAttribute('href', '/login?as=staff')
    fireEvent.click(screen.getAllByRole('link', { name: /Get started/ })[0])
    expect(await screen.findByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })

  it('tells what happens in a call, and that 108 still works', () => {
    clearSession()
    openAt('/')

    const story = within(screen.getByRole('figure', { name: 'How a call unfolds' }))
    expect(story.getAllByRole('listitem')).toHaveLength(5)
    expect(story.getByText('Help is on its way to Asha.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
  })

  it('the sign-in logo leads back to the landing page', async () => {
    clearSession()
    openAt('/login')

    fireEvent.click(screen.getByRole('link', { name: 'MediDispatch home' }))
    expect(await screen.findByRole('heading', { name: 'Help that comes before you call.' })).toBeInTheDocument()
  })

  it('anywhere else, someone not signed in still goes straight to the sign-in', async () => {
    clearSession()
    openAt('/control')

    expect(await screen.findByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })
})

describe('the colour theme', () => {
  it('switches between dark and day, and is remembered', () => {
    openAt('/nowhere')

    expect(screen.getByRole('button', { name: 'Change colours' })).toHaveAttribute('popovertarget', 'theme-menu')
    // jsdom cannot open a popover, so the choices are reached as hidden; the browser opens them from Colours
    fireEvent.click(screen.getByRole('radio', { name: 'Day', hidden: true }))

    expect(document.documentElement.dataset.theme).toBe('day')
    expect(localStorage.getItem('medidispatch.appearance')).toBe('light')
    expect(screen.getByRole('radio', { name: 'Day', hidden: true })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Dark', hidden: true })).not.toBeChecked()
  })

  it('old saved themes fall back to dark or day', () => {
    localStorage.clear()
    localStorage.setItem('medidispatch.theme', 'mint')
    expect(savedTheme()).toBe('day')
    localStorage.setItem('medidispatch.theme', 'navy')
    expect(savedTheme()).toBe('dark')
    localStorage.setItem('medidispatch.appearance', 'dusk')
    localStorage.setItem('medidispatch.theme', 'mint')
    expect(savedTheme()).toBe('dark')
    localStorage.setItem('medidispatch.appearance', 'nonsense')
    localStorage.removeItem('medidispatch.theme')
    expect(savedTheme()).toBe('dark')
  })
})
