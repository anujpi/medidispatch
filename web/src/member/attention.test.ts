import { describe, expect, it } from 'vitest'
import type { Person } from '../api/people'
import type { VitalsReading } from '../api/types'
import { attention } from './attention'

const NONE = { location: false, record: false, insurance: false }
const base: Person = { patientId: 'p', name: 'Appa', phone: null, theyShare: NONE, youShare: NONE, help: null, alarm: false,
  band: null, typed: null, place: null, record: null, insurance: null }
const band: VitalsReading = { patientId: 'p', timeStamp: '2026-12-06T08:00:00Z', heartRate: 84, respRate: 16, spo2: 92, systolicBp: 138,
  diastolicBp: 88, temperature: 36.8, consciousness: 'ALERT' }

describe('attention', () => {
  it('puts a call for help first, then readings outside normal, then all well', () => {
    expect(attention(base)).toEqual({ level: 'normal', rank: 2, words: 'All well' })
    expect(attention({ ...base, band }).words).toBe('Oxygen 92%')
    expect(attention({ ...base, typed: { id: 'r', kind: 'BLOOD_SUGAR', value: 150, second: null, timing: 'FASTING',
      takenAt: '', hasPhoto: false } }).words).toBe('Blood sugar 150 mg/dL')
    expect(attention({ ...base, alarm: true, help: { askedForHelp: true, etaMinutes: 6 } } as Person))
      .toEqual({ level: 'danger', rank: 0, words: 'Asked for help, 6 min away' })
    // raised by their band, not by them; and a case that is only watched (alarm false) stays quiet
    expect(attention({ ...base, alarm: true, help: { askedForHelp: false, etaMinutes: 6 } } as Person).words)
      .toBe('Ambulance on its way, 6 min')
    expect(attention({ ...base, help: { askedForHelp: false, etaMinutes: null } } as Person).level).toBe('normal')
  })
})
