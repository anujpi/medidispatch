import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveSnapshot } from '../api/types'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch, sampleSnapshot } from '../test/fakes'
import mapCss from '../map/map.module.css'
import { contactProblem } from './contact'

// the sample trip (ALS-1 to Asha Rao, sent 12:56, picture at 13:00) marked, the crew last heard at `seen`
function marked(seen: string | null = '2026-11-24T12:57:00Z'): LiveSnapshot {
  const s = sampleSnapshot()
  s.units[0].lastSeenAt = seen
  s.activeTrips[0].contactLostAt = '2026-11-24T12:57:30Z'
  return s
}

const words = (s: LiveSnapshot) => contactProblem(s, s.activeTrips[0])

// the same, with BLS-1 sent beside the crew at 12:58:30
function backed(s = marked()): LiveSnapshot {
  s.units[1].status = 'ASSIGNED'
  s.activeTrips.push({ ...s.activeTrips[0], id: 't-2', unitId: 'bls-1', role: 'BACKUP', status: 'ASSIGNED',
    assignedAt: '2026-11-24T12:58:30Z', contactLostAt: null })
  return s
}

const KEPT = 'The trip is kept. It ends by itself only after 10 min of no contact, and only when a backup in contact is on its way.'
const NONE_FREE = ['No backup is free yet. We keep looking.', 'You can send a different unit or call the patient.']

describe('what is wrong with a marked trip', () => {
  it('nothing when the trip is not marked, or the field is missing', () => {
    expect(words(sampleSnapshot())).toBeNull()
    const s = sampleSnapshot()
    delete (s.activeTrips[0] as Partial<LiveSnapshot['activeTrips'][0]>).contactLostAt
    expect(words(s)).toBeNull()
  })

  it('a silent crew with no backup after 1 min: we keep looking', () => {
    expect(words(marked())).toEqual({
      kind: 'silent', title: 'No contact with ALS-1', short: 'no contact',
      lines: ['Last heard 18:27, 3 min ago.', 'It was on its way and may still arrive.', ...NONE_FREE, KEPT],
    })
    expect(words(marked('2026-11-24T12:59:30Z'))?.lines[0]).toBe('Last heard 18:29, under 1 min ago.')
  })

  it('before 1 min: says when a backup is sent by itself', () => {
    const s = marked()
    s.at = '2026-11-24T12:58:29Z'
    expect(words(s)?.lines.slice(2)).toEqual(
      ['If it is still out of contact at 18:28, a backup is sent by itself.', KEPT])
    s.at = '2026-11-24T12:58:40Z'
    expect(words(s)?.lines.slice(2)).toEqual([...NONE_FREE, KEPT])
  })

  it('a silent crew with a backup: who is coming and who takes the case', () => {
    expect(words(backed())).toEqual({
      kind: 'silent', title: 'No contact with ALS-1', short: 'no contact', backup: 'BLS-1',
      lines: ['Last heard 18:27, 3 min ago.', 'It was on its way and may still arrive.',
        'Backup BLS-1 is on its way. Sent 18:28 by itself.',
        'Whichever arrives first takes the case. The other is stood down.'],
    })
  })

  it('a backup on another case is not this one\'s', () => {
    const s = backed()
    s.activeTrips[1].caseId = 'c-medium'
    expect(words(s)?.backup).toBeUndefined()
  })

  it('a crew heard under 30 s ago has stopped moving, not gone silent', () => {
    expect(words(marked('2026-11-24T12:59:31Z'))).toMatchObject({
      kind: 'still', title: 'ALS-1 has stopped moving', short: 'not moving',
      lines: ['It still sends its position.', 'It was on its way and may still arrive.', ...NONE_FREE, KEPT],
    })
  })

  it('a crew not heard since it was sent never sent a position on this trip', () => {
    for (const seen of [null, '2026-11-24T12:56:00Z', '2026-11-24T12:40:00Z']) {
      expect(words(marked(seen))).toEqual({
        kind: 'never', title: 'No position from ALS-1', short: 'no position',
        lines: ['Its phone has not sent a position on this trip. Location may be turned off.', ...NONE_FREE,
          'This trip never ends by itself. Message the crew in the case chat.'],
      })
    }
    const early = marked(null)
    early.at = '2026-11-24T12:58:00Z'
    expect(words(early)?.lines.slice(1)).toEqual(['If it is still out of contact at 18:28, a backup is sent by itself.',
      'This trip never ends by itself. Message the crew in the case chat, or send a different unit.'])
  })

  it('does not promise a backup for a supporting or backup unit', () => {
    for (const role of ['SUPPORT', 'BACKUP'] as const) {
      const silent = marked()
      silent.activeTrips[0].role = role
      expect(words(silent)?.lines.slice(2)).toEqual(['If it stays silent for 10 min, its trip ends.'])
      const still = marked('2026-11-24T12:59:31Z')
      still.activeTrips[0].role = role
      expect(words(still)?.lines.slice(2)).toEqual(['If it does not move for 10 min more, its trip ends.'])
      const never = marked(null)
      never.activeTrips[0].role = role
      expect(words(never)?.lines.slice(1)).toEqual(['This trip never ends by itself. Message the crew in the case chat.'])
    }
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

  it('with a backup: says so under Needs you now, in the box, the chip, the queue and on the map', () => {
    open(backed())

    const needs = pane('Needs you now')
    expect(needs.getByText('On its way to Asha Rao, 68. BLS-1 sent as backup.')).toBeInTheDocument()
    const queue = within(screen.getByRole('region', { name: 'Open cases' }))
    expect(queue.getByLabelText('and BLS-1 as backup')).toHaveAttribute('title', 'Backup BLS-1')
    expect(document.querySelectorAll(`path.${mapCss.backup}`)).toHaveLength(1)
    expect(document.querySelectorAll(`path.${mapCss.support}`)).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))
    const card = pane('Asha Rao')
    expect(card.getByText('Backup')).toBeInTheDocument()
    expect(card.queryByText('Support')).not.toBeInTheDocument()
    expect(card.getByText('Backup BLS-1 is on its way. Sent 18:28 by itself.')).toBeInTheDocument()

    fireEvent.click(card.getByRole('button', { name: 'Take ALS-1 out of service' }))
    const step = pane('Take ALS-1 out of service?')
    expect(step.getByText('BLS-1, the backup, takes over the case.')).toBeInTheDocument()
    expect(step.queryByText('Their case goes back to Needs a unit.')).not.toBeInTheDocument()
  })

  it('with no backup, taking the main unit out of service puts the case back', () => {
    open(marked())
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))
    fireEvent.click(pane('Asha Rao').getByRole('button', { name: 'Take ALS-1 out of service' }))
    expect(pane('Take ALS-1 out of service?').getByText('Their case goes back to Needs a unit.')).toBeInTheDocument()
  })

  it('replacing or cancelling a marked trip says its unit goes off duty', () => {
    const s = marked()
    s.units.push({ ...s.units[1], id: 'als-2', type: 'AMBULANCE_ALS' })
    open(s)
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }))
    const off = 'It is out of contact, so it goes off duty until someone presses back in service.'

    fireEvent.click(pane('Asha Rao').getByRole('button', { name: /Send a different unit/ }))
    expect(pane('Send a unit').getByText(`ALS-1 is taken off this case. ${off}`)).toBeInTheDocument()

    fireEvent.click(pane('Send a unit').getByRole('button', { name: 'Go back' }))
    fireEvent.click(pane('Asha Rao').getByRole('button', { name: /Cancel case/ }))
    expect(pane('Cancel this case?').getByText(off)).toBeInTheDocument()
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
