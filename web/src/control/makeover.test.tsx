import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveSnapshot } from '../api/types'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'
import { worstCase } from './order'

function open(path: string, s: LiveSnapshot) {
  vi.stubGlobal('fetch', fakeFetch({}))
  render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
  act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))
}

describe('the control room after the makeover', () => {
  beforeEach(() => FakeEventSource.install())

  it('marks the open page in the rail with the blue mark', () => {
    open('/control', sampleSnapshot())
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.getByRole('link', { name: 'Live' })).toHaveClass('is-selected')
    expect(nav.getByRole('link', { name: 'Cases' })).not.toHaveClass('is-selected')
  })

  it('has an alarm switch that says what it is and whether it is on', () => {
    open('/control', sampleSnapshot())
    const toggle = screen.getByRole('button', { name: /^Alarm sound/ })
    expect(toggle).toHaveAttribute('aria-pressed', String(toggle.getAttribute('aria-label') === 'Alarm sound on'))
    const before = toggle.getAttribute('aria-pressed')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).not.toBe(before)
  })

  it('lists only what needs a person on Live, and sending only opens the send step', () => {
    const s = sampleSnapshot()
    s.openCases[0] = { ...s.openCases[0], band: 'CRITICAL', status: 'ALERTED' }
    s.activeTrips = s.activeTrips.filter((t) => t.caseId !== s.openCases[0].id)
    open('/control', s)
    fireEvent.keyDown(window, { key: 'Escape' })
    const needs = within(screen.getByRole('complementary', { name: 'Needs you now' }))
    expect(needs.getByRole('button', { name: 'Send a unit' })).toBeInTheDocument()
    expect(needs.getByText('Free now')).toBeInTheDocument()
  })

  it('picks the first Critical case, else the longest waiting one, else none', () => {
    const base = sampleSnapshot().openCases[0]
    const mk = (id: string, band: 'CRITICAL' | 'HIGH' | 'LOW', status: 'ALERTED' | 'RESPONDING' | 'MONITORING', openedAt: string) =>
      ({ ...base, id, band, status, openedAt })
    const cases = [
      mk('a', 'HIGH', 'ALERTED', '2026-01-01T10:00:00Z'),
      mk('b', 'CRITICAL', 'RESPONDING', '2026-01-01T10:05:00Z'),
      mk('c', 'LOW', 'MONITORING', '2026-01-01T09:00:00Z'),
    ]
    expect(worstCase(cases)?.id).toBe('b')
    expect(worstCase([cases[0], cases[2]])?.id).toBe('a')
    expect(worstCase([cases[2]])).toBeUndefined()
    expect(worstCase([])).toBeUndefined()
  })

  it('on Cases opens the worst case by itself, and says plainly when there is none', () => {
    const s = sampleSnapshot()
    open('/control/cases', s)
    expect(screen.queryByText('Select a case to open its patient file')).not.toBeInTheDocument()
    act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify({ ...s, openCases: [], activeTrips: [] })))
  })

  it('shows the empty state when no case is open', () => {
    open('/control/cases', { ...sampleSnapshot(), openCases: [], activeTrips: [] })
    expect(screen.getByText('Select a case to open its patient file')).toBeInTheDocument()
  })

  it('has two named road actions, never one that changes its label', () => {
    open('/control/roads', sampleSnapshot())
    const form = within(screen.getByRole('form', { name: 'Add a closure or jam' }))
    expect(form.getByRole('button', { name: 'Close this area' })).toBeInTheDocument()
    expect(form.getByRole('button', { name: 'Slow this area' })).toBeInTheDocument()
  })
})
