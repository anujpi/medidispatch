import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'
import type { FacilityInfo, HelpInfo, InboundPatient, PatientInfo, VitalsReading } from '../api/types'
import { routeQuery } from '../map/routes'
import { STORY_STEP_MS } from './LandingPage'
import { UNDO_MS } from './CrewPage'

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

// a panel's table rows, without the header row
function bodyRows(heading: string) {
  return section(heading).getAllByRole('row').slice(1)
}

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
    expect(card.getByText('ALS-1, ALS ambulance, 3.2 km away')).toBeInTheDocument()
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

    fireEvent.click(screen.getByRole('button', { name: 'Patient received' }))
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][]).some((c) => c[1]?.method === 'POST')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, received' }))

    expect(await screen.findByText('Received. The crew is free for the next call.')).toBeInTheDocument()
    const posts = (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter((c) => c[1]?.method === 'POST')
    expect(posts.map((c) => c[0])).toEqual(['/api/trips/t-1/received'])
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
    const rows = bodyRows('Open cases')
    expect(rows[0]).toHaveTextContent('Meena Iyer')          // Medium, but no unit yet: the dispatcher's to act on
    expect(rows[0]).toHaveTextContent('Needs a unit')
    expect(rows[1]).toHaveTextContent('Asha Rao')            // Critical, already served
    expect(rows[1]).toHaveTextContent('ALS-1')
    expect(rows[1]).toHaveTextContent('5min')                // opened 12:55, picture taken 13:00
  })

  it('within a band puts a case awaiting a unit first, and leads with the case\'s own unit', () => {
    const s = sampleSnapshot()
    s.openCases[0] = { ...s.openCases[0], band: 'CRITICAL', openedAt: '2026-11-24T12:58:00Z' }   // newer, but waiting
    s.activeTrips.unshift({ ...s.activeTrips[0], id: 't-0', unitId: 'bls-1', role: 'SUPPORT' })
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))

    const rows = bodyRows('Open cases')
    expect(rows[0]).toHaveTextContent('Meena Iyer')
    expect(rows[1]).toHaveTextContent(/ALS-1\s*\+1/)
    expect(within(rows[1]).getByLabelText('and BLS-1 supporting')).toBeInTheDocument()
  })

  it('sums up the city and lists the fleet, busy units first', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    const summary = screen.getByLabelText('City summary')
    expect(summary).toHaveTextContent('1 critical, 1 awaiting a unit, 2 open cases, 1 of 2 ambulances free, 0 to hospital.')
    const fleet = bodyRows('Fleet')
    expect(fleet[0]).toHaveTextContent('ALS-1')
    expect(fleet[0]).toHaveTextContent('On a trip')
    expect(fleet[1]).toHaveTextContent('Free')
    expect(screen.getByText('1 on a trip, 1 free (1 ambulance), 0 offline')).toBeInTheDocument()

    // a free nurse is not a free ambulance
    const nurse = { ...sampleSnapshot().units[1], id: 'nurse-1', type: 'NURSE' as const }
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify({ ...sampleSnapshot(), units: [...sampleSnapshot().units, nurse] })))
    expect(summary).toHaveTextContent('1 of 2 ambulances free, 1 of 1 nurses and doctors free,')
    expect(screen.getByText('1 on a trip, 2 free (1 ambulance), 0 offline')).toBeInTheDocument()
  })

  it('keeps the rows still under the pointer; a new case waits behind a line', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    const table = section('Open cases').getByRole('table')
    fireEvent.pointerEnter(table.parentElement!)

    const s = sampleSnapshot()
    s.openCases.push({ ...s.openCases[0], id: 'c-new', patientId: 'p009', patientName: 'Ravi Kumar', band: 'CRITICAL' })
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))
    expect(bodyRows('Open cases').some((r) => r.textContent?.includes('Ravi Kumar'))).toBe(false)
    expect(bodyRows('Open cases')[0]).toHaveTextContent('Meena Iyer')
    fireEvent.click(screen.getByRole('button', { name: '1 new case, show it' }))
    expect(bodyRows('Open cases')[0]).toHaveTextContent('Ravi Kumar')      // waiting and critical: first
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
    expect(within(bodyRows('Open cases')[1]).getAllByText('Monitoring').length).toBeGreaterThan(0)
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
    expect(bodyRows('Open cases')).toHaveLength(1)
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
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('raises an alert when a unit goes offline, until it is acknowledged', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    expect(section('Alerts').getByText('No alerts. New ones appear here.')).toBeInTheDocument()

    const offline = sampleSnapshot()
    offline.at = '2026-11-24T13:00:01Z'
    offline.units[1].status = 'OFFLINE'
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(offline)))

    expect(section('Alerts').getByText('BLS-1 went offline')).toBeInTheDocument()
    fireEvent.click(section('Alerts').getByRole('button', { name: 'Acknowledge: BLS-1 went offline' }))
    expect(section('Alerts').getByText('No alerts. New ones appear here.')).toBeInTheDocument()
  })

  it('an alert about a case opens that case', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    const worse = sampleSnapshot()
    worse.at = '2026-11-24T13:00:01Z'
    worse.openCases[0].band = 'CRITICAL'
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(worse)))

    fireEvent.click(section('Alerts').getByRole('button', { name: 'Meena Iyer is critical' }))

    expect(screen.getByRole('complementary', { name: 'Meena Iyer' })).toBeInTheDocument()
  })

  it('Esc closes the picked case', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))
    expect(screen.getByRole('complementary', { name: 'Asha Rao' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('searches the queue by patient or unit, and the fleet by unit or driver', () => {
    openAt('/control')
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search open cases' }), { target: { value: 'als-1' } })
    expect(bodyRows('Open cases')).toHaveLength(1)
    expect(bodyRows('Open cases')[0]).toHaveTextContent('Asha Rao')

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the fleet' }), { target: { value: 'ravi' } })
    expect(bodyRows('Fleet')).toHaveLength(1)
    expect(bodyRows('Fleet')[0]).toHaveTextContent('ALS-1')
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
  })

  it('shows where to go, the patient and their vitals, and sends the next step', async () => {
    const fetchMock = callFor(snapshot.activeTrips[0])               // EN_ROUTE to Asha Rao
    vi.stubGlobal('fetch', fetchMock)

    openAt('/crew/als-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Asha Rao' })).toBeInTheDocument()
    expect(screen.getByText('Go to')).toBeInTheDocument()
    expect(screen.getByText('124')).toBeInTheDocument()
    const known = within(await screen.findByLabelText('Medical record'))
    expect(known.getByText('Penicillin')).toBeInTheDocument()                 // allergies first, before anything else
    expect(known.getAllByRole('term').map((t) => t.textContent)).toEqual(['Allergies', 'Oxygen', 'Conditions', 'Medicines', 'Blood group'])
    expect(known.getByText('Tiotropium, 18 mcg, once a day')).toBeInTheDocument()
    const arrived = screen.getByRole('button', { name: 'Arrived at the patient' })
    fireEvent.click(arrived)                                                  // a tap is not enough: it is a slide
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][]).some((c) => c[1]?.method === 'POST')).toBe(false)
    fireEvent.keyDown(arrived, { key: 'Enter' })

    await waitFor(() => {
      const posts = (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter((c) => c[1]?.method === 'POST')
      expect(posts.map((c) => c[0])).toEqual(['/api/trips/t-1/arrive'])
    })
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

    const form = within(await screen.findByRole('form', { name: 'Handover for the hospital' }))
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

    expect(await screen.findByRole('heading', { level: 1, name: 'Check them, then choose what they need' })).toBeInTheDocument()
    expect(screen.getAllByText('Asha Rao')).toHaveLength(1)                 // named once, on the patient card
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Stroke' }))
    fireEvent.click(screen.getByRole('button', { name: 'Take to hospital' }))

    await waitFor(() => {
      const post = (fetchMock.mock.calls as unknown as [string, RequestInit][]).find((c) => c[1]?.method === 'POST')
      expect(post?.[0]).toBe('/api/trips/t-1/transport')
      expect(JSON.parse(String(post?.[1].body))).toEqual({ needs: ['STROKE'] })
    })
    expect(screen.getByRole('button', { name: 'Treated here, finish the call' })).toBeInTheDocument()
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

    expect(await screen.findByRole('checkbox', { name: 'Paediatric' })).toBeChecked()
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

  it('a slide or Enter finishes the call; a tap does not', async () => {
    const fetchMock = callFor({ ...snapshot.activeTrips[0], status: 'ARRIVED' })
    vi.stubGlobal('fetch', fetchMock)
    openAt('/crew/als-1')
    const posts = () => (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter((c) => c[1]?.method === 'POST')

    const finish = await screen.findByRole('button', { name: 'Treated here, finish the call' })
    fireEvent.click(finish)
    expect(posts()).toHaveLength(0)
    fireEvent.keyDown(finish, { key: 'Enter' })
    await waitFor(() => expect(posts().map((c) => c[0])).toEqual(['/api/trips/t-1/complete']))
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

    expect(await screen.findByText('No call')).toBeInTheDocument()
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
    connectLine: '+91 80 4700 2031', at: '2026-12-04T10:00:00Z' }

  function answering(help: HelpInfo | null) {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      ...(help ? { '/api/patients/p001/help': [200, help] as [number, unknown] } : {}),
      '/api/patients/p001/vitals?hours=1': [200, [READING]],
    }))
    openAt('/patient/p001')
  }

  it('a patient without an open case is fine, not an error', async () => {
    answering(null)

    expect(await screen.findByRole('heading', { name: 'Some readings are off' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Good (morning|afternoon|evening), Asha$/ })).toBeInTheDocument()
    expect(screen.getAllByText('Outside normal').length).toBeGreaterThan(0)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('names the signs that are off, breathing too, and draws oxygen from 80 to 100', async () => {
    answering(null)

    expect(await screen.findByText(/^Your heart rate, breathing, oxygen, blood pressure and temperature are outside normal\./))
      .toBeInTheDocument()
    const bar = document.querySelector('[data-vital="spo2"] dd[aria-hidden] span') as HTMLElement
    expect(bar.style.width).toBe('60%')                                    // 92%: three fifths of the way from 80
  })

  it('has the bottom bar and the hold-for-help button; an open case links to who is coming', async () => {
    answering(null)

    expect(await screen.findByRole('button', { name: 'Hold for help' })).toBeInTheDocument()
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
    const well = { ...READING, heartRate: 72, spo2: 98, systolicBp: 120, diastolicBp: 80, respRate: 14, temperature: 36.8,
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

  it('asks how they slept when there is no band reading', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/patients/p001': [200, ASHA_RECORD],
      '/api/patients/p001/vitals?hours=1': [200, []],
    }))
    openAt('/patient/p001')

    expect(await screen.findByRole('heading', { name: 'Welcome to MediDispatch' })).toBeInTheDocument()
    expect(screen.getByText('How did you sleep?')).toBeInTheDocument()
    expect(screen.getByText('Type a reading')).toBeInTheDocument()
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
    expect(screen.getByRole('link', { name: /Call/ })).toHaveAttribute('href', 'tel:+919845177302')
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
    expect(await screen.findByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })

  it('tells the patient an ambulance is coming, and in how many minutes', async () => {
    answering(HELP)

    expect(await screen.findByRole('heading', { name: 'An ambulance is coming to you' })).toBeInTheDocument()
    expect(screen.getByLabelText('6 min')).toBeInTheDocument()
    expect(screen.getByText('While you wait')).toBeInTheDocument()
  })

  it('says a nurse is coming when the unit is a nurse, not an ambulance', async () => {
    answering({ ...HELP, unitType: 'NURSE' })

    expect(await screen.findByRole('heading', { name: 'A nurse is coming to you' })).toBeInTheDocument()
    expect(screen.queryByText(/ambulance/i)).not.toBeInTheDocument()
  })

  it('names the hospital once they are on the way there', async () => {
    answering({ ...HELP, tripStatus: 'TRANSPORTING', hospitalName: 'Jayanagar Heart & Stroke Centre', etaMinutes: 9 })

    expect(await screen.findByRole('heading', { name: 'On the way to Jayanagar Heart & Stroke Centre' }))
      .toBeInTheDocument()
    expect(screen.getByLabelText('9 min')).toBeInTheDocument()
    expect(screen.queryByText('While you wait')).not.toBeInTheDocument()
  })

  it('promises nobody when the case is low and no unit will be sent', async () => {
    answering({ ...HELP, status: 'MONITORING', band: 'LOW', unitType: null, tripStatus: null, etaMinutes: null })

    expect(await screen.findByRole('heading', { name: 'We are keeping a close eye on you' })).toBeInTheDocument()
    expect(screen.queryByText(/finding/i)).not.toBeInTheDocument()
    expect(screen.queryByText('While you wait')).not.toBeInTheDocument()
  })

  it('says the patient has been seen once the crew has finished, not that help is being found', async () => {
    answering({ ...HELP, status: 'STABILISED', unitType: null, tripStatus: null, etaMinutes: null })

    expect(await screen.findByRole('heading', { name: 'You have been seen' })).toBeInTheDocument()
    expect(screen.queryByText('While you wait')).not.toBeInTheDocument()
  })

  it('says help is being found for an alerted case without a unit yet', async () => {
    answering({ ...HELP, status: 'ALERTED', unitType: null, tripStatus: null, etaMinutes: null })

    expect(await screen.findByRole('heading', { name: 'We are finding help for you' })).toBeInTheDocument()
    expect(screen.getByText('While you wait')).toBeInTheDocument()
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
    expect(screen.getByRole('link', { name: 'Control room' })).toHaveAttribute('href', '/control')   // the way back, up top
    expect(screen.getByRole('link', { name: /Rohan Rao, \+91 98451 77302/ })).toHaveAttribute('href', 'tel:+919845177302')
    expect(screen.getByRole('region', { name: 'Open case' })).toHaveTextContent('Open since')
    const vitals = section('Vitals now')
    expect(vitals.getByText('124')).toHaveClass(/p2/)   // 124 bpm scores 2 NEWS2 points: orange
    expect(vitals.getByText('NEWS2 2. Normal 51–90.')).toBeInTheDocument()
    expect(section('What has happened in this case').getByText('ALS-1 sent')).toBeInTheDocument()
    expect(await section('Medical record').findByText(/Spirometry/)).toHaveTextContent('Spirometry, 2 Mar 2025: FEV1 48%')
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

    expect(screen.getByRole('heading', { name: 'Help, one press away.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: "I'm a hospital or crew" })).toHaveAttribute('href', '/login?as=staff')
    fireEvent.click(screen.getAllByRole('link', { name: /Get started/ })[0])
    expect(await screen.findByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })

  it('plays the story of a call, and says who sees what and that 108 still works', () => {
    clearSession()
    vi.useFakeTimers()
    try {
      openAt('/')
      const story = within(screen.getByRole('figure', { name: 'How a call unfolds' }))
      expect(story.getByText('Help is on its way to Asha.')).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(STORY_STEP_MS))
      expect(story.getByText('The crew is with Asha now.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: '108 still works' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('the sign-in logo leads back to the landing page', async () => {
    clearSession()
    openAt('/login')

    fireEvent.click(screen.getByRole('link', { name: 'MediDispatch home' }))
    expect(await screen.findByRole('heading', { name: 'Help, one press away.' })).toBeInTheDocument()
  })

  it('anywhere else, someone not signed in still goes straight to the sign-in', async () => {
    clearSession()
    openAt('/control')

    expect(await screen.findByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })
})

describe('the colour theme', () => {
  it('switches when a swatch is clicked, and is remembered', () => {
    openAt('/nowhere')

    expect(screen.getByRole('button', { name: 'Colours' })).toHaveAttribute('popovertarget', 'theme-menu')
    // jsdom cannot open a popover, so the swatches are reached as hidden; the browser opens them from Colours
    fireEvent.click(screen.getByRole('button', { name: 'Navy, white and hot pink', hidden: true }))

    expect(document.documentElement.dataset.theme).toBe('navy')
    expect(localStorage.getItem('medidispatch.theme')).toBe('navy')
    expect(screen.getByRole('button', { name: 'Navy, white and hot pink', hidden: true })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sunrise: warm white, tangerine and pink', hidden: true })).toHaveAttribute('aria-pressed', 'false')
  })
})
