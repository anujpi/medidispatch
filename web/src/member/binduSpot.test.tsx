import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fakeFetch } from '../test/fakes'
import { Bindu } from '../components/bindu/Bindu'
import { AliveBindu } from './AliveBindu'
import { SettingsPage } from './SettingsPage'

describe('Bindu on Settings', () => {
  it('sits there when all is calm, and keeps away while your help case is open', async () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    const calm = render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await vi.waitFor(() => expect(calm.container.querySelector('.mascot--wrench, .mascot--bp-wrench')).not.toBeNull())
    calm.unmount()

    const asked = fakeFetch({ '/api/patients//help': [200, { caseId: 'c1', status: 'ALERTED' }] })
    vi.stubGlobal('fetch', asked)
    const { container } = render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await vi.waitFor(() => expect(asked).toHaveBeenCalled())
    await new Promise((done) => setTimeout(done, 20))
    expect(container.querySelector('.mascot--bp-wrench')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('cries on Sign out without getting in its way, and shows hearts if you stay', () => {
    const { container } = render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    const signOut = screen.getByRole('button', { name: 'Sign out' })
    fireEvent.focus(signOut)
    expect(screen.getByText('Nooo!').closest('[aria-hidden="true"]')).not.toBeNull()
    fireEvent.click(signOut)
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }))
    expect(screen.queryByText('Nooo!')).toBeNull()
    expect(container.querySelector('.mascot--bp-love')).not.toBeNull()
  })
})

describe('Bindu anywhere', () => {
  it('answers a tap where she is only decoration, and the link around her still gets it', () => {
    const clicked = vi.fn()
    const { container } = render(<a href="#x" onClick={clicked}><Bindu pose="sleep" /></a>)
    fireEvent.click(container.querySelector('.bindu')!)
    expect(container.querySelector('.mascot--bp-yawn')).not.toBeNull()
    expect(clicked).toHaveBeenCalled()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('Bindu alive', () => {
  const play = () => screen.getByRole('button', { name: 'Play with Bindu' })

  it('gets dizzy after four quick taps', () => {
    render(<AliveBindu label="Play with Bindu" />)
    for (let i = 0; i < 4; i++) fireEvent.click(play())
    expect(screen.getByRole('status')).toHaveTextContent('Whoa')
  })

  it('only changes pose, with nothing starting by itself, for someone who asked for less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const timers = vi.spyOn(window, 'setInterval')
    render(<AliveBindu label="Play with Bindu" />)
    fireEvent.click(play())
    expect(play().querySelector('.mascot--wave')).not.toBeNull()
    expect(timers).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
    timers.mockRestore()
  })
})
