import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../api/auth'
import { fakeFetch } from '../test/fakes'
import { ProfileMenu } from './ProfileMenu'
import { AppRoutes } from '../routes'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('the profile menu', () => {
  it('lowers and raises, sets the appearance, and asks before signing out', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    render(<MemoryRouter><ProfileMenu patientId="m-1" name="Meera Hegde" /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Your profile menu' }))
    const menu = screen.getByRole('dialog', { name: 'Your profile menu' })

    fireEvent.click(within(menu).getByRole('button', { name: 'Lower the menu' }))
    expect(within(menu).getByRole('button', { name: 'Raise the menu' })).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(within(menu).getByRole('button', { name: 'Raise the menu' }))

    fireEvent.click(within(menu).getByRole('radio', { name: 'Light' }))
    expect(document.documentElement.dataset.theme).toBe('day')
    expect(localStorage.getItem('medidispatch.appearance')).toBe('light')

    fireEvent.click(within(menu).getByRole('button', { name: 'Sign out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }))
    expect(screen.getByRole('dialog', { name: 'Your profile menu' })).toBeInTheDocument()
  })

  it('only the patient side wears the patient colours', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    clearSession()
    const patient = render(<MemoryRouter initialEntries={['/login']}><AppRoutes /></MemoryRouter>)
    expect(document.documentElement.dataset.side).toBe('patient')
    patient.unmount()
    saveSession({ token: 't', role: 'OPERATOR', facilityId: null, unitId: null, expiresAt: '2999-01-01T00:00:00Z' })

    render(<MemoryRouter initialEntries={['/nowhere']}><AppRoutes /></MemoryRouter>)
    expect(document.documentElement.dataset.side).toBeUndefined()
    expect(document.documentElement.dataset.theme).toBe('sunrise')
  })
})
