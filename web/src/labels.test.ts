import { describe, expect, it } from 'vitest'
import { crewQuick } from './api/chat'
import type { FacilityInfo } from './api/types'
import { ageSex, caseStatus, directions, personLine, plate, whyHospital } from './labels'

describe('labels', () => {
  it('writes a unit as its plate reads', () => {
    expect(plate('als-3')).toBe('ALS-3')
  })

  it('never shows a baby as 0 years old', () => {
    expect(ageSex(0, 'FEMALE')).toBe('<1 F')
    expect(ageSex(48, 'MALE')).toBe('48 M')
    expect(ageSex(36, 'OTHER')).toBe('36')
    expect(personLine('Divya Gowda', 'p9', 0, 'FEMALE')).toBe('Divya Gowda, <1 F')
    expect(personLine(null, 'p9', null, null)).toBe('p9')
  })

  it("gives the crew replies for where the trip is, not '2 min away' at the door", () => {
    expect(crewQuick('EN_ROUTE')).toContain('2 min away')
    expect(crewQuick('ARRIVED')).not.toContain('2 min away')
    expect(crewQuick('TRANSPORTING')).toContain('On our way to hospital')
  })

  it('says why the crew is going to this hospital, the way the service chose it', () => {
    const h: FacilityInfo = { id: 'h1', name: 'City General', kind: 'HOSPITAL', latitude: 0, longitude: 0,
      capabilities: ['STROKE'], accepting: true, phone: null }
    expect(whyHospital([], h)).toBe('Nearest hospital taking patients')
    expect(whyHospital(['STROKE'], h)).toBe('Nearest with stroke care, taking patients')
    expect(whyHospital(['STROKE'], { ...h, accepting: false })).toBe('Nearest with stroke care. On diversion, but has what they need')
    expect(whyHospital(['CARDIAC'], h)).toBe('No hospital near has cardiac care. Nearest emergency department')
  })

  it("opens the road in the phone's maps app", () => {
    expect(directions(12.9, 77.6)).toBe('https://www.google.com/maps/dir/?api=1&destination=12.9,77.6&travelmode=driving')
  })
})

describe('caseStatus', () => {
  const trip = (role: 'PRIMARY' | 'SUPPORT', status: 'EN_ROUTE' | 'ARRIVED') => ({ caseId: 'c-1', role, status })

  it('says where the case\'s own unit is while it responds, so it never contradicts the unit line', () => {
    const c = { id: 'c-1', status: 'RESPONDING' as const }
    expect(caseStatus(c, [trip('SUPPORT', 'ARRIVED'), trip('PRIMARY', 'EN_ROUTE')])).toBe('Unit on the way')
    expect(caseStatus(c, [trip('PRIMARY', 'ARRIVED')])).toBe('Unit on scene')
    expect(caseStatus(c, [])).toBe('Unit on the way')
    expect(caseStatus({ id: 'c-1', status: 'ALERTED' }, [])).toBe('Awaiting a unit')
  })
})
