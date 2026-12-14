import { describe, expect, it } from 'vitest'
import { minutesLeft } from '../map/routes'
import { goesThrough } from './eta'

describe('the road ahead', () => {
  it('goes through a circle its stretch crosses, even with both ends outside', () => {
    expect(goesThrough([[12.9, 77.59], [12.9, 77.61]], [12.9005, 77.6], 300)).toBe(true)
    expect(goesThrough([[12.9, 77.59], [12.9, 77.61]], [12.91, 77.6], 300)).toBe(false)
  })

  it('counts down as the unit gets along its route', () => {
    const leg = { points: [[12.9, 77.6], [12.91, 77.6], [12.92, 77.6]] as [number, number][], next: 0, seconds: 600 }
    expect(minutesLeft(leg, [12.9, 77.6], [12.92, 77.6])).toBe(10)
    expect(minutesLeft(leg, [12.91, 77.6], [12.92, 77.6])).toBe(5)
  })
})
