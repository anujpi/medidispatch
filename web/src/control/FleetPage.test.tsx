import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'

describe('the Fleet page', () => {
  beforeEach(() => FakeEventSource.install())

  it("shows the picked unit's crew sign-in number", async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/units/als-1/card': [200, {
        id: 'als-1', type: 'AMBULANCE_ALS', status: 'ASSIGNED', latitude: 12.93, longitude: 77.62, lastSeenAt: null,
        baseId: null, baseName: null, vehicleNumber: null, connectLine: null, driverPhone: '+91 71000 00001',
        staff: [], equipment: [], trip: null, tripsToday: 0, lastProblem: null,
      }],
    }))
    render(<MemoryRouter initialEntries={['/control/fleet?unit=als-1']}><AppRoutes /></MemoryRouter>)
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))
    const pane = await screen.findByRole('complementary', { name: /als-1/i })
    expect(await within(pane).findByText('+91 71000 00001')).toBeInTheDocument()
  })
})
