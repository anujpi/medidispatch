import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, currentSession, saveSession, signedOut } from '../api/auth'
import { AppRoutes } from '../routes'
import { FakeEventSource, fakeFetch } from '../test/fakes'

function openAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

const OPERATOR = { token: 'fresh', role: 'OPERATOR', facilityId: null, unitId: null,
  expiresAt: '2999-01-01T00:00:00Z' }

const chooseCode = () => fireEvent.click(screen.getByRole('button', { name: 'Get a sign-in code' }))
const sentTo = (fetch: ReturnType<typeof fakeFetch>, path: string) =>
  JSON.parse(String((fetch.mock.calls.find((c) => String(c[0]) === path)![1] as RequestInit).body))

async function enterPhone() {
  chooseCode()
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98450 12345' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))
  await screen.findByRole('heading', { name: 'Enter the code' })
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

  it('signs in with a password, and keeps a member signed in only when asked', async () => {
    const member = { token: 'm', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1', remember: true,
      expiresAt: '2999-01-01T00:00:00Z' }
    const fetch = fakeFetch({ '/api/auth/password': [200, member] })
    vi.stubGlobal('fetch', fetch)
    openAt('/login')
    const box = screen.getByRole('checkbox', { name: /Keep me signed in/ })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    fireEvent.change(screen.getByLabelText('Phone number or username'), { target: { value: 'asha' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct horse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(localStorage.getItem('medidispatch.session')).not.toBeNull())
    expect(sessionStorage.getItem('medidispatch.session')).toBeNull()
    expect(sentTo(fetch, '/api/auth/password'))
      .toEqual({ identifier: 'asha', password: 'correct horse', remember: true })
    clearSession()
    expect(localStorage.getItem('medidispatch.session')).toBeNull()
  })

  it('says the same thing for any wrong password sign-in', async () => {
    vi.stubGlobal('fetch', fakeFetch({ '/api/auth/password': [401, { status: 401, detail: 'Wrong sign-in details' }] }))
    openAt('/login')
    fireEvent.change(screen.getByLabelText('Phone number or username'), { target: { value: 'asha' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope nope' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("That number and password don't match.")
  })

  it('asks for all ten digits', () => {
    openAt('/login')
    chooseCode()
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98450' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send me a code' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Enter your 10-digit mobile number.')
  })

  it('texts a code, sends it by itself at the sixth digit, and lands on the page they were going to', async () => {
    const fetch = fakeFetch({ '/api/auth/code': [202, undefined], '/api/auth/token': [200, OPERATOR] })
    vi.stubGlobal('fetch', fetch)
    openAt('/control')
    await enterPhone()

    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: '246810' } })

    await waitFor(() => expect(currentSession()?.token).toBe('fresh'))
    expect(sentTo(fetch, '/api/auth/token'))
      .toEqual({ phone: '+91 9845012345', code: '246810', remember: false, google: null })
    // behind the round button on the rail; jsdom cannot open a popover, so it is reached as hidden
    expect(await screen.findByRole('button', { name: 'Sign out', hidden: true })).toBeInTheDocument()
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

    expect(await screen.findByRole('alert')).toHaveTextContent('That code is wrong or has expired.')
    expect(currentSession()).toBeNull()
  })
})

describe('signing out', () => {
  beforeEach(() => FakeEventSource.install())

  it('the Sign out button goes back to the sign-in page', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/control')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out', hidden: true }))
    expect(currentSession()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tap again to sign out', hidden: true }))

    expect(screen.getByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
    expect(currentSession()).toBeNull()
  })

  it('a member whose sign-in ran out is told, with 108, before the form', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    saveSession({ token: 'p', role: 'PATIENT', facilityId: null, unitId: null, patientId: 'm-1',
      expiresAt: '2999-01-01T00:00:00Z' })
    signedOut()
    openAt('/login')

    expect(screen.getByRole('link', { name: 'Call 108' })).toHaveAttribute('href', 'tel:108')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to ask for help here' }))
    expect(screen.getByLabelText('Phone number or username')).toBeInTheDocument()
  })

  it('a refused token on a screen goes back to the sign-in page', () => {
    vi.stubGlobal('fetch', fakeFetch({}))
    openAt('/control')

    act(() => signedOut())

    expect(screen.getByRole('heading', { name: /^Help that comes/ })).toBeInTheDocument()
  })
})
