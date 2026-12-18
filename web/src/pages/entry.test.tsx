import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

function openAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

describe('the front door (Makeover 2)', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
  })

  it('the landing plate honks when tapped, and the promise is the honest one', () => {
    openAt('/')

    expect(screen.getByText('If your readings turn dangerous, we send an ambulance and tell you first.')).toBeInTheDocument()
    expect(screen.queryByText('Honk!')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Honk the horn of ALS 3' }))
    expect(screen.getByRole('status')).toHaveTextContent('Honk!')
  })

  it('a wrong password is amber, says what to do, and the code is a link under the field', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/auth/password': [401, { status: 401, detail: 'Wrong sign-in details' }] }))
    openAt('/login')
    expect(screen.getByRole('button', { name: 'Get a sign-in code' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Phone number or username'), { target: { value: 'asha' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope nope' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("That number and password don't match. Try again, or get a sign-in code.")
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  })
})
