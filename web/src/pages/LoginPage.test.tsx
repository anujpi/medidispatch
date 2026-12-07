import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, currentSession, signedOut } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

function openAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

const OPERATOR = { token: 'fresh', role: 'OPERATOR', facilityId: null, unitId: null,
  expiresAt: '2999-01-01T00:00:00Z' }

async function enterPhone() {
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98450 12345' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }))
  await screen.findByRole('heading', { name: 'Check your phone' })
}

describe('signing in', () => {
  beforeEach(() => {
    clearSession()
    FakeEventSource.install()
  })

  it('sends someone not signed in to the sign-in page', () => {
    openAt('/control')

    expect(screen.getByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })

  it('offers the emergency number to anyone, signed in or not', () => {
    openAt('/login')
    expect(screen.getByRole('link', { name: /Emergency\? Call 108/ })).toHaveAttribute('href', 'tel:108')
  })

  it('asks for all ten digits', () => {
    openAt('/login')
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98450' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Enter your 10-digit mobile number.')
  })

  it('texts a code, takes it, and lands on the page they were going to', async () => {
    const fetch = fakeFetch({ '/api/auth/code': [202, undefined], '/api/auth/token': [200, OPERATOR] })
    vi.stubGlobal('fetch', fetch)
    openAt('/control')
    await enterPhone()

    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '246810' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(currentSession()?.token).toBe('fresh'))
    expect(JSON.parse(String((fetch.mock.calls[1][1] as RequestInit).body)))
      .toEqual({ phone: '+91 9845012345', code: '246810' })
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(FakeEventSource.latest().url).toBe('/api/live')
  })

  it('says so when the code is wrong', async () => {
    vi.stubGlobal('fetch', fakeFetch({
      '/api/auth/code': [202, undefined],
      '/api/auth/token': [401, { status: 401, detail: 'Wrong or expired code' }],
    }))
    openAt('/login')
    await enterPhone()

    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '111111' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That code is wrong or has expired.')
    expect(currentSession()).toBeNull()
  })
})

describe('signing out', () => {
  beforeEach(() => FakeEventSource.install())

  it('the Sign out button goes back to the sign-in page', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/control')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(currentSession()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tap again to sign out' }))

    expect(screen.getByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
    expect(currentSession()).toBeNull()
  })

  it('a refused token on a screen goes back to the sign-in page', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/control')

    act(() => signedOut())

    expect(screen.getByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })
})
