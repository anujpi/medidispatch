import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Bindu } from './Bindu'

describe('Bindu urgent', () => {
  it('is small, silent and stays put when tapped or held', () => {
    const { container } = render(<Bindu pose="idle" size={144} place="home" urgent />)
    const b = container.querySelector('.bindu') as HTMLElement
    expect(b.style.width).toBe('40px')
    for (let i = 0; i < 5; i++) fireEvent.click(b)
    fireEvent.pointerDown(b)
    expect(container.querySelector('.bindu-say')).toBeNull()
    expect(container.querySelector('.mascot--idle')).not.toBeNull()
  })

  it('is a named button she can be reached by, and a tap gives her first hello', () => {
    render(<Bindu pose="idle" place="home" label="Play with Bindu" />)
    fireEvent.click(screen.getByRole('button', { name: 'Play with Bindu' }))
    expect(document.querySelector('.mascot--wave')).not.toBeNull()
  })

  it('is decoration with no button when she has no label', () => {
    render(<Bindu pose="idle" place="home" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('Bindu bubble on screen', () => {
  it('is slid back inside a 375 px screen when it would clip on the left', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: -30, right: 100, width: 130, top: 0, bottom: 20, height: 20, x: -30, y: 0, toJSON: () => ({}) })
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    render(<Bindu pose="idle" place="home" label="Play with Bindu" />)
    const b = screen.getByRole('button', { name: 'Play with Bindu' })
    fireEvent.click(b)
    fireEvent.click(b)
    const say = document.querySelector('.bindu-say') as HTMLElement
    expect(say).not.toBeNull()
    expect(say.style.getPropertyValue('--say-dx')).toBe('38px')
    rect.mockRestore()
    vi.restoreAllMocks()
  })
})
