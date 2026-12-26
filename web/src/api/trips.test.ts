import { describe, expect, it } from 'vitest'
import { sampleSnapshot } from '../test/fakes'
import { tripsOf } from './trips'
import type { TripInfo } from './types'

function trip(id: string, role: TripInfo['role'], assignedAt: string, caseId = 'c-x'): TripInfo {
  return { id, caseId, unitId: id, role, status: 'EN_ROUTE', assignedAt, hospitalId: null, needs: [],
    statusSince: assignedAt, contactLostAt: null }
}

describe('tripsOf', () => {
  it('puts the main unit first even when a demoted nurse was sent before it', () => {
    const snapshot = {
      ...sampleSnapshot(),
      activeTrips: [
        trip('nurse-5', 'SUPPORT', '2026-12-06T16:36:21Z'),
        trip('doctor-1', 'SUPPORT', '2026-12-06T16:36:50Z'),
        trip('als-2', 'PRIMARY', '2026-12-06T16:36:39Z'),
        trip('bls-9', 'PRIMARY', '2026-12-06T16:30:00Z', 'c-other'),
      ],
    }

    const ids = tripsOf(snapshot, 'c-x').map((t) => t.unitId)

    expect(ids).toEqual(['als-2', 'nurse-5', 'doctor-1'])
    expect(snapshot.activeTrips[0].unitId).toBe('nurse-5')          // the snapshot itself is left alone
  })

  it('orders main, backup, then support, whenever they were sent', () => {
    const snapshot = {
      ...sampleSnapshot(),
      activeTrips: [
        trip('nurse-5', 'SUPPORT', '2026-12-06T16:00:00Z'),
        trip('als-7', 'BACKUP', '2026-12-06T16:40:00Z'),
        trip('als-3', 'PRIMARY', '2026-12-06T16:30:00Z'),
      ],
    }

    expect(tripsOf(snapshot, 'c-x').map((t) => t.unitId)).toEqual(['als-3', 'als-7', 'nurse-5'])
  })

  it('gives an empty list for a case with no unit', () => {
    expect(tripsOf(sampleSnapshot(), 'c-none')).toEqual([])
  })
})
