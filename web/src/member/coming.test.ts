import { describe, expect, it } from 'vitest'
import type { BackupUnit, HelpInfo } from '../api/types'
import { alsoComing, caseWords, changedWords, crewLastSeen, ownWords, whoIsComing } from './coming'

const HELP: HelpInfo = { caseId: 'c-1', status: 'RESPONDING', band: 'HIGH', askedForHelp: true, unitType: 'AMBULANCE_ALS',
  unitId: 'als-3', tripStatus: 'EN_ROUTE', etaMinutes: null, hospitalName: null, hospitalPhone: null,
  hospitalLatitude: null, hospitalLongitude: null, patientLatitude: 12.93, patientLongitude: 77.62, unitLatitude: 12.95,
  unitLongitude: 77.6, driverName: 'Ravi', connectLine: '+91 80 1', contactLost: null, backup: null,
  at: '2026-12-05T07:53:00Z' }
const BACKUP: BackupUnit = { unitId: 'als-7', unitType: 'AMBULANCE_ALS', tripStatus: 'EN_ROUTE', etaMinutes: 7,
  unitLatitude: 12.91, unitLongitude: 77.63, driverName: 'Suresh', connectLine: '+91 80 7', contactLost: false }
const LOST = { kind: 'SILENT', since: '2026-12-05T07:51:00Z', noneFree: false } as const

describe('who is coming', () => {
  it('is the main unit in contact, with the usual words', () => {
    const help = { ...HELP, etaMinutes: 6 }
    expect(whoIsComing(help)).toMatchObject({ state: 'usual', unitId: 'als-3', etaMinutes: 6, driverName: 'Ravi' })
    expect([caseWords(help), changedWords(help), ownWords(help), alsoComing(help), crewLastSeen(help)])
      .toEqual([null, null, null, null, null])
  })

  it('is the second unit once contact is lost, everywhere', () => {
    const help = { ...HELP, contactLost: LOST, backup: BACKUP }
    expect(whoIsComing(help)).toMatchObject({ state: 'second', unitId: 'als-7', etaMinutes: 7, driverName: 'Suresh' })
    expect(changedWords(help)).toBe('Second ambulance 7 min away')
    expect(ownWords(help)).toBe('Second ambulance in 7 min')
    expect(changedWords({ ...help, backup: { ...BACKUP, etaMinutes: null } })).toBe('Second ambulance on the way')
    expect(changedWords({ ...help, backup: { ...BACKUP, etaMinutes: 0 } })).toBe('Second ambulance arriving now')
  })

  it('shows no minutes or place for a crew out of contact, and no driver when 108 is the advice', () => {
    expect(whoIsComing({ ...HELP, contactLost: LOST }))
      .toMatchObject({ state: 'quiet', etaMinutes: null, unitLatitude: null, driverName: 'Ravi' })
    expect(whoIsComing({ ...HELP, contactLost: { ...LOST, noneFree: true } }))
      .toMatchObject({ state: 'noneFree', driverName: null, connectLine: null })
    expect(whoIsComing({ ...HELP, contactLost: LOST, backup: { ...BACKUP, contactLost: true } }).state).toBe('bothLost')
    expect(changedWords({ ...HELP, contactLost: LOST })).toBe('No contact with the ambulance')
    expect(changedWords({ ...HELP, contactLost: LOST, backup: { ...BACKUP, contactLost: true } }))
      .toBe('No contact with either ambulance')
    expect(changedWords({ ...HELP, contactLost: { ...LOST, kind: 'STILL' } })).toBe('The ambulance has stopped on the way')
  })

  it('marks where the crew was last heard from, unless it never was', () => {
    expect(crewLastSeen({ ...HELP, contactLost: LOST })).toEqual({ at: [12.95, 77.6], label: 'Crew, last seen' })
    expect(crewLastSeen({ ...HELP, contactLost: LOST, backup: BACKUP })?.label).toBe('First crew, last seen')
    expect(crewLastSeen({ ...HELP, contactLost: { ...LOST, kind: 'NEVER' } })).toBeNull()
  })

  it('says a second unit is also coming when the first is back', () => {
    expect(alsoComing({ ...HELP, backup: BACKUP })?.row).toBe('A second ambulance, ALS-7, is also on its way, 7 min')
    expect(alsoComing({ ...HELP, backup: { ...BACKUP, etaMinutes: null } })?.row)
      .toBe('A second ambulance, ALS-7, is also on its way')
  })
})
