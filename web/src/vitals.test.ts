import { describe, expect, it } from 'vitest'
import type { VitalsReading } from './api/types'
import { CONSCIOUSNESS, VITAL_SIGNS, alertnessAbnormal, outOfRange, signPoints, trend, trendPoints } from './vitals'

const NORMAL: VitalsReading = {
  patientId: 'p1', timeStamp: '2026-11-25T12:00:00Z', heartRate: 75, spo2: 98, systolicBp: 120, diastolicBp: 80,
  respRate: 14, temperature: 36.8, consciousness: 'ALERT',
}

const sign = (key: string) => VITAL_SIGNS.find((s) => s.key === key)!

describe('vital signs', () => {
  it('a normal reading is inside every range', () => {
    for (const s of VITAL_SIGNS) {
      expect(outOfRange(s, NORMAL)).toBe(false)
    }
    expect(alertnessAbnormal(NORMAL)).toBe(false)
  })

  it('the range edges count as normal, one step past them does not', () => {
    expect(outOfRange(sign('hr'), { ...NORMAL, heartRate: 90 })).toBe(false)
    expect(outOfRange(sign('hr'), { ...NORMAL, heartRate: 91 })).toBe(true)
    expect(outOfRange(sign('hr'), { ...NORMAL, heartRate: 50 })).toBe(true)
    expect(outOfRange(sign('spo2'), { ...NORMAL, spo2: 95 })).toBe(true)
    expect(outOfRange(sign('temp'), { ...NORMAL, temperature: 38.1 })).toBe(true)
  })

  it('a value that was not measured is never flagged, and is written as a dash', () => {
    const missing = { ...NORMAL, heartRate: null, systolicBp: null }
    expect(outOfRange(sign('hr'), missing)).toBe(false)
    expect(sign('hr').text(missing)).toBe('–')
    expect(sign('bp').text(missing)).toBe('–')
    expect(sign('bp').text(NORMAL)).toBe('120/80')
    expect(sign('temp').text(NORMAL)).toBe('36.8')
  })

  it('anything but fully alert is flagged', () => {
    expect(alertnessAbnormal({ ...NORMAL, consciousness: 'CONFUSED' })).toBe(true)
  })

  it('says "New confusion", the NEWS2 word, for a confused patient', () => {
    expect(CONSCIOUSNESS.CONFUSED).toBe('New confusion')
  })
})

describe('trend lines', () => {
  it('spread the values across the width, the highest at the top', () => {
    expect(trendPoints([10, 20, 30], 104, 24)).toBe('2.0,22.0 52.0,12.0 102.0,2.0')
  })

  it('skip unmeasured values and need at least two', () => {
    expect(trendPoints([10, null, 30], 104, 24)).toBe('2.0,22.0 102.0,2.0')
    expect(trendPoints([10], 104, 24)).toBe('')
    expect(trendPoints([], 104, 24)).toBe('')
  })

  it('draw a flat series across the middle', () => {
    expect(trendPoints([5, 5], 104, 24)).toBe('2.0,12.0 102.0,12.0')
  })
})

describe('NEWS2 points per sign', () => {
  const sign = (key: string) => VITAL_SIGNS.find((s) => s.key === key)!
  it('score each band edge as NEWS2 does', () => {
    expect(signPoints(sign('spo2'), { ...NORMAL, spo2: 84 })).toBe(3)
    expect(signPoints(sign('spo2'), { ...NORMAL, spo2: 93 })).toBe(2)
    expect(signPoints(sign('temp'), { ...NORMAL, temperature: 39.2 })).toBe(2)
    expect(signPoints(sign('temp'), { ...NORMAL, temperature: 38.1 })).toBe(1)
    expect(signPoints(sign('hr'), { ...NORMAL, heartRate: 135 })).toBe(3)
    expect(signPoints(sign('bp'), { ...NORMAL, systolicBp: 220 })).toBe(3)
    expect(signPoints(sign('rr'), { ...NORMAL, respRate: 22 })).toBe(2)
    for (const s of VITAL_SIGNS) expect(signPoints(s, NORMAL)).toBe(0)
  })

  it('score SpO2 on scale 2 for a lowered target: 90 is normal, too much oxygen on oxygen is not', () => {
    expect(signPoints(sign('spo2'), { ...NORMAL, spo2: 90 }, 2)).toBe(0)
    expect(signPoints(sign('spo2'), { ...NORMAL, spo2: 84 }, 2)).toBe(2)
    expect(signPoints(sign('spo2'), { ...NORMAL, spo2: 98 }, 2)).toBe(0)
    expect(signPoints(sign('spo2'), { ...NORMAL, spo2: 98, onOxygen: true }, 2)).toBe(3)
  })

  it('shades the 0-point band, keeping its near edge in view without stretching to the far one', () => {
    expect(trend([60, 80], 104, 24, [51, 90]).band).toEqual([2, 22])          // all inside: the whole height
    const high = trend([130, 140], 104, 24, [51, 90])                         // all above: the scale reaches down to 90
    expect(high.band).toBeNull()                                              // only the band's edge is in view
    expect(high.points).toBe('2.0,6.0 102.0,2.0')
    const bp = trend([118, 124], 104, 24, [111, 219])                         // a systolic band never flattens the line
    expect(bp.points).toBe('2.0,22.0 102.0,2.0')
    expect([bp.lowest, bp.highest]).toEqual([118, 124])
  })

  it('draws the trend as a smooth curve through the readings, not a jagged line', () => {
    const t = trend([60, 60, 120, 120], 100, 20)
    expect(t.path.startsWith('M')).toBe(true)
    expect(t.path).toContain('Q')
    expect(t.path).toMatch(/^M2,18 .* L98,2$/)                               // it still starts and ends on the readings
  })
})
