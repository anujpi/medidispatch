import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { ErrorPanel } from './ErrorPanel'

describe('the error panel', () => {
  it("never shows the service's bare Access Denied; its own reason, when it gives one, stays", () => {
    const { unmount } = render(<ErrorPanel error={new ApiError(403, 'Access Denied')} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Your sign-in can't open this page.")
    unmount()

    render(<ErrorPanel error={new ApiError(403, "This patient isn't coming to Jayanagar.")} />)
    expect(screen.getByRole('alert')).toHaveTextContent("This patient isn't coming to Jayanagar.")
  })

  it('on a member screen a 404 is in plain words with a way home, never about ids', () => {
    render(<MemoryRouter><ErrorPanel error={new ApiError(404, 'Not Found')} home="/patient/m-1" /></MemoryRouter>)
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't find this")
    expect(screen.getByRole('alert')).not.toHaveTextContent('id')
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/patient/m-1')
  })

  it('offers Try again for a failure that may pass, never for a 404', () => {
    const retry = vi.fn()
    const { unmount } = render(<ErrorPanel error={new ApiError(0, 'down')} onRetry={retry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
    unmount()
    render(<ErrorPanel error={new ApiError(404, 'Not Found')} notFound="No hospital" onRetry={retry} />)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.getByRole('alert')).not.toHaveTextContent('Check the id')
  })
})
