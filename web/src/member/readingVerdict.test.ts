import { describe, expect, it } from 'vitest'
import { verdict } from './readingVerdict'

describe('verdict', () => {
  it('reads blood sugar against its timing', () => {
    expect(verdict('BLOOD_SUGAR', 118, undefined, 'FASTING').level).toBe('watch')
    expect(verdict('BLOOD_SUGAR', 118, undefined, 'AFTER_MEAL').level).toBe('normal')
    expect(verdict('BLOOD_SUGAR', 126, undefined, 'BEFORE_MEAL').level).toBe('high')
    expect(verdict('BLOOD_SUGAR', 199, undefined, 'ANY_TIME').level).toBe('watch')
    expect(verdict('BLOOD_SUGAR', 60, undefined, 'ANY_TIME').level).toBe('low')
    expect(verdict('BLOOD_SUGAR', 50, undefined, 'ANY_TIME').actNow).toBe(true)
    expect(verdict('BLOOD_SUGAR', 320, undefined, 'AFTER_MEAL').actNow).toBe(true)
  })

  it('reads blood pressure by whichever number is worse', () => {
    expect(verdict('BLOOD_PRESSURE', 118, 76).level).toBe('normal')
    expect(verdict('BLOOD_PRESSURE', 122, 84).level).toBe('watch')
    expect(verdict('BLOOD_PRESSURE', 150, 85).level).toBe('high')
    expect(verdict('BLOOD_PRESSURE', 140, 125).actNow).toBe(true)
    expect(verdict('BLOOD_PRESSURE', 85, 55).level).toBe('low')
  })

  it('marks only dangerous pulse, oxygen and temperature as act now', () => {
    expect(verdict('PULSE', 72).actNow).toBe(false)
    expect(verdict('PULSE', 140).actNow).toBe(true)
    expect(verdict('OXYGEN', 94).level).toBe('watch')
    expect(verdict('OXYGEN', 90).actNow).toBe(true)
    expect(verdict('TEMPERATURE', 38.4).level).toBe('high')
    expect(verdict('TEMPERATURE', 40.1).actNow).toBe(true)
  })
})
