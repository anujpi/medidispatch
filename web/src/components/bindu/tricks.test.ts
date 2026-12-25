import { describe, expect, it } from 'vitest'
import { calmSize, clampShift, idleDelay, pickTrick, TRICKS } from './tricks'

describe('pickTrick', () => {
  it('gives nothing on an urgent screen, whatever the dice say', () => {
    for (const r of [0, 0.5, 0.99]) expect(pickTrick('home', true, undefined, () => r)).toBeNull()
  })

  it('offers only any-place tricks when she has no place, and place tricks only in their place', () => {
    const seen = (place: Parameters<typeof pickTrick>[0]) => {
      const ids = new Set<string>()
      for (let i = 0; i < 100; i++) ids.add(pickTrick(place, false, undefined, () => i / 100)!.id)
      return ids
    }
    expect(seen(undefined).has('snore')).toBe(false)
    expect(seen('home').has('snore')).toBe(true)
    expect(seen('hospital').has('hide')).toBe(true)
    expect(seen('settings').has('hide')).toBe(false)
  })

  it('never repeats the one just played, and the first dice 0 is the wave hello', () => {
    expect(pickTrick('home', false, undefined, () => 0)!.id).toBe('wave')
    for (let i = 0; i < 50; i++) expect(pickTrick('home', false, 'wave', () => i / 50)!.id).not.toBe('wave')
  })

  it('has 10 new tricks with a short plain bubble each', () => {
    const fresh = TRICKS.slice(4)
    expect(fresh).toHaveLength(10)
    for (const t of fresh) expect(t.say!.length).toBeLessThan(45)
  })
})

describe('idle and calm', () => {
  it('waits 20 to 40 seconds', () => {
    expect(idleDelay(() => 0)).toBe(20_000)
    expect(idleDelay(() => 0.999999)).toBeLessThan(40_000)
  })
  it('shrinks to 40 px on an urgent screen but leaves a small one alone', () => {
    expect(calmSize(144)).toBe(40)
    expect(calmSize(48)).toBe(48)
  })
})

describe('clampShift', () => {
  it('leaves a bubble that fits alone and slides one that clips, at either edge', () => {
    expect(clampShift(20, 200, 375)).toBe(0)
    expect(clampShift(-30, 100, 375)).toBe(38)
    expect(clampShift(200, 390, 375)).toBe(-23)
  })
})
