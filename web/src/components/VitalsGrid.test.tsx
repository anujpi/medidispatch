import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeFetch } from '../test/fakes'
import { VitalsGrid } from './VitalsGrid'

const READING = { patientId: 'p1', timeStamp: '2026-12-17T10:00:00Z', heartRate: 80, respRate: 16, spo2: 90,
  systolicBp: 120, diastolicBp: 80, temperature: 36.8, consciousness: 'ALERT' } as never

describe('the compact vitals', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says the lowered oxygen target next to the verdict when scale 2 is in use', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/p1/news2': [200, { score: 0, band: 'LOW', factors: [], spo2Scale: 2, readingAt: null }] }))
    render(<VitalsGrid latest={READING} size="small" flags patientId="p1" />)
    expect(await screen.findByText(/target 88–92/)).toBeInTheDocument()
  })

  it('names an abnormal alertness "New confusion" and says it is not fully alert', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/patients/p1/news2': [200, { score: 3, band: 'MEDIUM', factors: [], spo2Scale: 1, readingAt: null }] }))
    render(<VitalsGrid latest={{ ...(READING as object), consciousness: 'CONFUSED' } as never} size="small" flags patientId="p1" />)
    expect(await screen.findByText('New confusion')).toBeInTheDocument()
    expect(screen.getByText('Not fully alert')).toBeInTheDocument()
  })
})
