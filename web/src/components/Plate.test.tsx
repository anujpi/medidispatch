import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Plate } from './Plate'

describe('Plate', () => {
  it('shows the unit id in capitals', () => {
    render(<Plate id="als-3" label="Unit ALS-3" />)
    expect(screen.getByRole('img', { name: 'Unit ALS-3' })).toHaveTextContent('ALS-3')
  })
})
