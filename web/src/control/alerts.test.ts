import { describe, expect, it } from 'vitest'
import type { LiveSnapshot } from '../api/types'
import { sampleSnapshot } from '../test/fakes'
import { conditions, freshAlerts } from './alerts'

// the sample city a while later, changed by `change`
function later(change: (s: LiveSnapshot) => void, at = '2026-11-24T13:01:00Z'): LiveSnapshot {
  const s = sampleSnapshot()
  s.at = at
  change(s)
  return s
}

function keys(s: LiveSnapshot) {
  return new Set(conditions(s).keys())
}

describe('alerts', () => {
  it('the first picture raises nothing that the lists already show', () => {
    const s = sampleSnapshot()                  // a critical case with a unit on the way
    expect(freshAlerts(null, conditions(s), s.at)).toEqual([])
  })

  it('a case turning critical is raised once, not again on every picture', () => {
    const before = sampleSnapshot()
    const after = later((s) => { s.openCases[0].band = 'CRITICAL' })     // Meena Iyer was medium

    // she has also waited 11 min with no unit, so that is raised too
    const fresh = freshAlerts(keys(before), conditions(after), after.at)
    expect(fresh.map((a) => a.text)).toEqual(['Meena Iyer is critical', 'Meena Iyer has waited 11 min for a unit'])
    expect(fresh[0]).toMatchObject({ level: 'critical', caseId: 'c-medium' })

    expect(freshAlerts(keys(after), conditions(after), after.at)).toEqual([])
  })

  it('a critical patient waiting too long for a unit is raised, even on the first picture', () => {
    // Asha Rao, critical, opened 12:55, no unit yet; the picture is from 13:00
    const s = later((one) => { one.openCases[1].status = 'ALERTED' }, '2026-11-24T13:00:00Z')

    const fresh = freshAlerts(null, conditions(s), s.at)
    expect(fresh.map((a) => a.text)).toEqual(['Asha Rao has waited 5 min for a unit'])
  })

  it('a unit going offline and a hospital going on diversion are warnings', () => {
    const before = later((s) => {
      s.facilities = [{ id: 'h-1', name: 'Jayanagar General', kind: 'HOSPITAL', latitude: 12.9, longitude: 77.6,
        capabilities: [], accepting: true, phone: null }]
    })
    const after = later((s) => {
      s.units[1].status = 'OFFLINE'
      s.facilities = [{ ...before.facilities[0], accepting: false }]
    })

    const fresh = freshAlerts(keys(before), conditions(after), after.at)
    expect(fresh.map((a) => [a.level, a.text])).toEqual([
      ['warning', 'BLS-1 went offline'],
      ['warning', 'Jayanagar General went on diversion'],
    ])
    expect(fresh[0].caseId).toBeNull()
  })

  it('the same cause coming back later is a new alert', () => {
    const offline = later((s) => { s.units[1].status = 'OFFLINE' })
    const back = sampleSnapshot()

    const again = freshAlerts(keys(back), conditions(offline), '2026-11-24T13:05:00Z')
    expect(again).toHaveLength(1)
    expect(again[0].id).toBe('offline:bls-1@2026-11-24T13:05:00Z')
  })

  it('a crew out of contact is raised once, even on the first picture, and again after it is lost again', () => {
    const lost = later((s) => {
      s.units[0].lastSeenAt = '2026-11-24T12:59:00Z'
      s.activeTrips[0].contactLostAt = '2026-11-24T13:00:00Z'
    })

    const fresh = freshAlerts(null, conditions(lost), lost.at)
    expect(fresh).toEqual([{ id: 'lost:t-1@' + lost.at, at: lost.at, level: 'critical', caseId: 'c-critical',
      text: 'No contact with ALS-1, on its way to Asha Rao' }])
    expect(freshAlerts(keys(lost), conditions(lost), lost.at)).toEqual([])
    expect(freshAlerts(keys(sampleSnapshot()), conditions(lost), lost.at)).toHaveLength(1)
  })

  it('a backup sent for a silent crew is news, in its own words', () => {
    const lost = later((one) => {
      one.units[0].lastSeenAt = '2026-11-24T12:59:00Z'
      one.activeTrips[0].contactLostAt = '2026-11-24T13:00:00Z'
    })
    const backed = later((one) => {
      Object.assign(one, structuredClone(lost))
      one.activeTrips.push({ ...one.activeTrips[0], id: 't-2', unitId: 'bls-1', role: 'BACKUP', contactLostAt: null })
    })
    const fresh = freshAlerts(keys(lost), conditions(backed), backed.at)
    expect(fresh.map((a) => a.text)).toEqual(['No contact with ALS-1, on its way to Asha Rao, 68. BLS-1 sent as backup.'])
    expect(fresh[0].level).toBe('critical')
    expect(freshAlerts(null, conditions(backed), backed.at).map((a) => a.text)).toContain(fresh[0].text)
  })

  it('a crew out of contact is only a warning when it never sent a position, supports, or the case is not critical', () => {
    const level = (change: (s: LiveSnapshot) => void) => {
      const s = later((one) => {
        one.units[0].lastSeenAt = '2026-11-24T12:59:00Z'
        one.activeTrips[0].contactLostAt = '2026-11-24T13:00:00Z'
        change(one)
      })
      return conditions(s).get('lost:t-1')?.level
    }
    expect(level(() => {})).toBe('critical')
    expect(level((s) => { s.units[0].lastSeenAt = null })).toBe('warning')
    expect(level((s) => { s.activeTrips[0].role = 'SUPPORT' })).toBe('warning')
    expect(level((s) => { s.activeTrips[0].role = 'BACKUP' })).toBe('warning')
    expect(level((s) => { s.openCases[1].band = 'HIGH' })).toBe('warning')
  })
})
