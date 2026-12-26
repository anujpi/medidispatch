import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveSnapshot } from '../api/types'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'
import { contactProblem } from './contact'

// the sample trip (ALS-1 to Asha Rao, sent 12:56, picture at 13:00) marked, the crew last heard at `seen`
function marked(seen: string | null = '2026-11-24T12:57:00Z'): LiveSnapshot {
  const s = sampleSnapshot()
  s.units[0].lastSeenAt = seen
  s.activeTrips[0].contactLostAt = '2026-11-24T12:57:30Z'
  return s
}

const words = (s: LiveSnapshot) => contactProblem(s, s.activeTrips[0])

describe('what is wrong with a marked trip', () => {
  it('nothing when the trip is not marked, or the field is missing', () => {
    expect(words(sampleSnapshot())).toBeNull()
    const s = sampleSnapshot()
    delete (s.activeTrips[0] as Partial<LiveSnapshot['activeTrips'][0]>).contactLostAt
    expect(words(s)).toBeNull()
  })

  it('a silent crew: when it was last heard and what happens next', () => {
    expect(words(marked())).toEqual({
      kind: 'silent', title: 'No contact with ALS-1', short: 'no contact',
      lines: ['Last heard 18:27, 3 min ago.', 'It was on its way and may still arrive.',
        'If it stays silent for 2 min, its trip ends and another unit is sent.'],
    })
    expect(words(marked('2026-11-24T12:59:30Z'))?.lines[0]).toBe('Last heard 18:29, under 1 min ago.')
  })

  it('a crew heard under 30 s ago has stopped moving, not gone silent', () => {
    expect(words(marked('2026-11-24T12:59:31Z'))).toMatchObject({
      kind: 'still', title: 'ALS-1 has stopped moving', short: 'not moving',
      lines: ['It still sends its position.', 'It was on its way and may still arrive.',
        'If it does not move for 3 min 30 s, its trip ends and another unit is sent.'],
    })
  })

  it('a crew not heard since it was sent never sent a position on this trip', () => {
    for (const seen of [null, '2026-11-24T12:56:00Z', '2026-11-24T12:40:00Z']) {
      expect(words(marked(seen))).toEqual({
        kind: 'never', title: 'No position from ALS-1', short: 'no position',
        lines: ['Its phone has not sent a position on this trip. Location may be turned off.',
          'This trip never ends by itself. Message the crew in the case chat, or send a different unit.'],
      })
    }
  })

  it('does not promise another unit for a supporting one', () => {
    const silent = marked()
    silent.activeTrips[0].role = 'SUPPORT'
    expect(words(silent)?.lines[2]).toBe('If it stays silent for 2 min, its trip ends.')
    const never = marked(null)
    never.activeTrips[0].role = 'SUPPORT'
    expect(words(never)?.lines[1]).toBe('This trip never ends by itself. Message the crew in the case chat.')
  })
})

const emit = (s: LiveSnapshot) => act(() => FakeEventSource.latest().emit('snapshot', JSON.stringify(s)))

function open(s: LiveSnapshot, at = '/control') {
  vi.stubGlobal('fetch', fakeFetch({}))
  render(
    <MemoryRouter initialEntries={[at]}>
      <AppRoutes />
    </MemoryRouter>,
  )
  emit(s)
}

const pane = (name: string) => within(screen.getByRole('complementary', { name }))

describe('the control room shows a crew out of contact', () => {
  beforeEach(() => FakeEventSource.install())

  it('lists it under Needs you now, counts it and opens the case', () => {
    open(marked())

    const needs = pane('Needs you now')
    expect(needs.getByText('1 thing')).toBeInTheDocument()
    expect(needs.getByText('No contact with ALS-1')).toBeInTheDocument()
    expect(needs.getByText('Last heard 18:27, 3 min ago. On its way to Asha Rao.')).toBeInTheDocument()
    expect(needs.queryByText('Nothing needs you')).not.toBeInTheDocument()

    fireEvent.click(needs.getByRole('button', { name: 'Open case' }))
    expect(screen.getByRole('complementary', { name: 'Asha Rao' })).toBeInTheDocument()
  })

  it('boxes it on the case, with no made-up ETA, until the mark goes', () => {
    open(marked())
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))
    const card = pane('Asha Rao')
    expect(card.getByRole('heading', { name: 'No contact with ALS-1' })).toBeInTheDocument()
    expect(card.getByRole('img', { name: 'No live position' })).toHaveTextContent('?')
    expect(card.queryByText(/You are alerted if/)).not.toBeInTheDocument()

    emit(sampleSnapshot())

    expect(card.queryByRole('heading', { name: 'No contact with ALS-1' })).not.toBeInTheDocument()
    expect(card.queryByRole('img', { name: 'No live position' })).not.toBeInTheDocument()
    expect(card.getByText(/You are alerted if/)).toBeInTheDocument()
  })

  it('says it in the queue row and on the map, and takes it back', () => {
    open(marked())
    const queue = within(screen.getByRole('region', { name: 'Open cases' }))
    const map = within(screen.getByRole('region', { name: 'City map' }))
    expect(queue.getByText('no contact')).toBeInTheDocument()
    expect(map.getByText('ALS-1 last heard here, 18:27')).toBeInTheDocument()

    emit(sampleSnapshot())

    expect(queue.queryByText('no contact')).not.toBeInTheDocument()
    expect(map.queryByText('ALS-1 last heard here, 18:27')).not.toBeInTheDocument()
  })

  it('says it in the fleet list and on the unit', () => {
    open(marked(null), '/control/fleet?unit=als-1')

    expect(screen.getByRole('row', { name: /ALS-1/ })).toHaveTextContent('no position')
    expect(pane('ALS-1').getByRole('heading', { name: 'No position from ALS-1' })).toBeInTheDocument()
  })
})
