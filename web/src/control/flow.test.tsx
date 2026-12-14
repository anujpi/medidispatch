import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveSnapshot } from '../api/types'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'

const emit = (s: LiveSnapshot) => act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))

function open(s: LiveSnapshot, answers: Record<string, [number, unknown]> = {}) {
  const fetchMock = fakeFetch(answers)
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/control']}>
      <AppRoutes />
    </MemoryRouter>,
  )
  emit(s)
  return fetchMock
}

// the sample city with a critical case waiting for a unit
function waitingCritical() {
  const s = sampleSnapshot()
  s.openCases[0] = { ...s.openCases[0], band: 'CRITICAL' }
  return s
}

const card = (name: string) => screen.queryByRole('complementary', { name })
const posted = (fetchMock: ReturnType<typeof fakeFetch>) =>
  (fetchMock.mock.calls as unknown as [string, RequestInit | undefined][])
    .filter(([, init]) => init?.method === 'POST').map(([path, init]) => [path, JSON.parse(String(init!.body))])

describe('the control room follows a case', () => {
  beforeEach(() => FakeEventSource.install())

  it('a waiting critical case opens itself, focusing and sending nothing', () => {
    const fetchMock = open(waitingCritical())

    expect(card('Meena Iyer')).toBeInTheDocument()
    expect(document.activeElement).toBe(document.body)
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(posted(fetchMock)).toEqual([])

    fireEvent.keyDown(window, { key: 'Escape' })
    emit(waitingCritical())
    expect(card('Meena Iyer')).not.toBeInTheDocument()          // closed once, it stays closed
  })

  it('does not take the place of the case being read', () => {
    open(sampleSnapshot())
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))

    emit(waitingCritical())

    expect(card('Asha Rao')).toBeInTheDocument()
    expect(card('Meena Iyer')).not.toBeInTheDocument()
  })

  it('on the way to hospital, "Patient received" closes it, and the screen says so', () => {
    const s = sampleSnapshot()
    s.activeTrips[0] = { ...s.activeTrips[0], status: 'TRANSPORTING' }
    const fetchMock = open(s, { '/api/trips/t-1/received': [200, {}] })
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))

    fireEvent.click(screen.getByRole('button', { name: 'Patient received' }))
    expect(posted(fetchMock)).toEqual([['/api/trips/t-1/received', {}]])

    emit({ ...s, openCases: [s.openCases[0]], activeTrips: [], units: s.units.map((u) => ({ ...u, status: 'AVAILABLE' })) })
    expect(screen.getByText(/Asha Rao's case is closed. ALS-1 is free./)).toBeInTheDocument()
  })

  it('cancels a watched case with the button\'s words and shows the next', async () => {
    const s = sampleSnapshot()
    s.openCases = s.openCases.map((c) => ({ ...c, status: 'MONITORING', band: 'LOW' }))
    s.activeTrips = []
    const fetchMock = open(s, { '/api/cases/c-medium/cancel': [200, {}] })
    fireEvent.click(screen.getByRole('button', { name: /Watching, no unit needed: 2/ }))
    fireEvent.click(within(screen.getByRole('region', { name: 'Watching' })).getByRole('button', { name: 'Meena Iyer' }))

    fireEvent.click(screen.getByRole('button', { name: 'Cancel: spoke to the family' }))

    expect(await screen.findByRole('complementary', { name: 'Asha Rao' })).toBeInTheDocument()
    expect(posted(fetchMock)).toEqual([['/api/cases/c-medium/cancel', { reason: 'Spoke to the family' }]])
  })
})
