import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'

// the control room with the sample city, one patient's case open; `answers` are what the service replies
function openCard(name: string, answers: Record<string, [number, unknown]> = {}, s = sampleSnapshot()) {
  const fetchMock = fakeFetch(answers)
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/control']}>
      <AppRoutes />
    </MemoryRouter>,
  )
  act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))
  fireEvent.click(screen.getByRole('button', { name }))
  return { card: within(screen.getByRole('complementary', { name })), fetchMock }
}

const panel = (name: string) => within(screen.getByRole('complementary', { name }))

// two free ambulances, so there is a recommended one and another
function twoFree() {
  const s = sampleSnapshot()
  s.units.push({ ...s.units[1], id: 'als-2', type: 'AMBULANCE_ALS' })
  return s
}

// the POSTs the page made: [path, parsed body]
function posts(fetchMock: ReturnType<typeof fakeFetch>) {
  const sent: [string, unknown][] = []
  // fetch is called with (path, options); the fake only declares the path, so the options are read through unknown
  for (const [input, init] of fetchMock.mock.calls as unknown as [RequestInfo | URL, RequestInit | undefined][]) {
    if (init?.method === 'POST') {
      sent.push([String(input), JSON.parse(String(init.body))])
    }
  }
  return sent
}

describe("the dispatcher's overrides", () => {
  beforeEach(() => FakeEventSource.install())

  it('sends the recommended unit in one click, with a factual reason', async () => {
    const { card, fetchMock } = openCard('Meena Iyer', { '/api/cases/c-medium/send': [200, {}] })

    fireEvent.click(card.getByRole('button', { name: /^Send BLS-1/ }))

    expect(posts(fetchMock)).toEqual([['/api/cases/c-medium/send', { unitId: 'bls-1', reason: 'Nearest free BLS, no nurse free' }]])
  })

  it('S only opens the send step; nothing is sent until the button is pressed', () => {
    const { fetchMock } = openCard('Asha Rao')

    fireEvent.keyDown(window, { key: 's' })
    fireEvent.keyDown(window, { key: 's' })

    expect(panel('Send a unit').getByRole('button', { name: 'Send BLS-1' })).not.toHaveFocus()   // Enter does nothing
    expect(panel('Send a unit').getByText('ALS-1 is taken off this case and freed.')).toBeInTheDocument()
    expect(posts(fetchMock)).toEqual([])
  })

  it('asks why before sending another unit than the recommended one', async () => {
    const { fetchMock } = openCard('Asha Rao', { '/api/cases/c-critical/send': [200, {}] }, twoFree())
    fireEvent.keyDown(window, { key: 's' })
    const step = panel('Send a unit')

    fireEvent.keyDown(window, { key: '2' })
    expect(step.getByRole('button', { name: 'Send BLS-1' })).toBeDisabled()
    fireEvent.change(step.getByRole('textbox', { name: 'Reason' }), { target: { value: 'closer by road' } })
    fireEvent.click(step.getByRole('button', { name: 'Send BLS-1' }))

    expect(posts(fetchMock)).toEqual([['/api/cases/c-critical/send', { unitId: 'bls-1', reason: 'closer by road' }]])
  })

  it("shows the service's reason when it refuses, and keeps the step open", async () => {
    const { card } = openCard('Asha Rao', {
      '/api/cases/c-critical/cancel': [409, { status: 409, detail: 'Case c-critical is TRANSPORTING and cannot be cancelled' }],
    })
    fireEvent.click(card.getByRole('button', { name: 'Cancel case' }))
    const step = panel('Cancel this case?')

    fireEvent.change(step.getByRole('textbox', { name: 'Reason' }), { target: { value: 'false alarm' } })
    fireEvent.click(step.getByRole('button', { name: 'Cancel case and free 1 unit' }))

    expect(await step.findByRole('alert')).toHaveTextContent('Case c-critical is TRANSPORTING and cannot be cancelled')
    expect(step.getByRole('textbox', { name: 'Reason' })).toHaveValue('false alarm')
  })

  it('takes a unit on the case out of service', async () => {
    const { card, fetchMock } = openCard('Asha Rao', { '/api/units/als-1/out-of-service': [200, {}] })
    fireEvent.click(card.getByRole('button', { name: 'Take ALS-1 out of service' }))
    const step = panel('Take ALS-1 out of service?')

    fireEvent.click(step.getByRole('button', { name: 'Flat tyre' }))
    fireEvent.click(step.getByRole('button', { name: 'Take ALS-1 out of service' }))

    expect(posts(fetchMock)).toEqual([['/api/units/als-1/out-of-service', { reason: 'Flat tyre' }]])
  })

  it('a reason is required, and none is chosen beforehand', () => {
    const { card, fetchMock } = openCard('Asha Rao')

    fireEvent.click(card.getByRole('button', { name: 'Cancel case' }))
    const go = panel('Cancel this case?').getByRole('button', { name: 'Cancel case and free 1 unit' })
    expect(go).toBeDisabled()
    fireEvent.click(go)

    expect(posts(fetchMock)).toEqual([])
  })

  it('a road closure is added by clicking the map, removed, and put back', async () => {
    const closed = { id: 'Hosur Road', centre: { latitude: 12.9, longitude: 77.6 }, radiusMetres: 300, speedFactor: 0 }
    const fetchMock = fakeFetch({ '/api/incidents': [200, [closed]], '/api/incidents/Hosur%20Road': [204, undefined] })
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(
      <MemoryRouter initialEntries={['/control/roads']}>
        <AppRoutes />
      </MemoryRouter>,
    )
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(sampleSnapshot())))

    const form = within(screen.getByRole('form', { name: 'Add a closure or jam' }))
    fireEvent.change(form.getByRole('textbox', { name: 'Road or junction' }), { target: { value: 'Silk Board' } })
    fireEvent.click(form.getByRole('radio', { name: 'Closed' }))
    expect(form.getByRole('button', { name: 'Close this area' })).toBeDisabled()       // no centre yet
    fireEvent.click(container.querySelector('.leaflet-container')!, { clientX: 5, clientY: 5 })
    expect(form.getByRole('button', { name: 'Close this area' })).toBeEnabled()

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Hosur Road' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(posts(fetchMock)).toEqual([['/api/incidents',
      { id: 'Hosur Road', position: closed.centre, radiusMetres: 300, speedFactor: 0 }]])
  })
})
