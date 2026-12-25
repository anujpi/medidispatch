import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { InstallRow } from './InstallRow'
import { OfflineBar } from './OfflineBar'
import worker from './sw.js?raw'

test('offline says who to ring, and goes when the network is back', () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  render(<OfflineBar />)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  online.mockReturnValue(false)
  act(() => void window.dispatchEvent(new Event('offline')))
  expect(screen.getByRole('link', { name: 'call 108' })).toHaveAttribute('href', 'tel:108')
  online.mockReturnValue(true)
  act(() => void window.dispatchEvent(new Event('online')))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test("Install app uses the browser's offer, and explains itself without one", () => {
  render(<InstallRow />)
  fireEvent.click(screen.getByRole('button', { name: /Install app/ }))
  expect(screen.getByText(/browser's menu/)).toBeInTheDocument()
  const prompt = vi.fn(async () => {})
  act(() => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt })))
  fireEvent.click(screen.getByRole('button', { name: /Install app/ }))
  expect(prompt).toHaveBeenCalled()
})

test('the service worker never touches /api or anything but GET', () => {
  const handlers: Record<string, (event: unknown) => void> = {}
  const self = { location: { origin: 'https://app.test' }, addEventListener: (n: string, h: (e: unknown) => void) => { handlers[n] = h } }
  const caches = { open: async () => ({ match: async () => 'cached' }) }
  new Function('self', 'caches', 'fetch', worker.replace('__FILES__', '["/", "/assets/a.js"]'))(self, caches, async () => 'net')
  const answered = (path: string, method = 'GET', mode = 'cors') => {
    const respondWith = vi.fn()
    handlers.fetch({ request: { url: `https://app.test${path}`, method, mode }, respondWith })
    return respondWith.mock.calls.length > 0
  }
  expect(answered('/api/me/help', 'POST')).toBe(false)
  expect(answered('/api/patients/p1')).toBe(false)
  expect(answered('/api/live', 'GET', 'navigate')).toBe(false)
  expect(answered('/assets/other.js')).toBe(false)
  expect(answered('/assets/a.js')).toBe(true)
  expect(answered('/patient/p1', 'GET', 'navigate')).toBe(true)
})

test('the offline bar puts Bindu where her bubble drops below the bar, not above it off screen', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const { container } = render(<OfflineBar />)
  act(() => void window.dispatchEvent(new Event('offline')))
  expect(container.querySelector('.bindu')).toHaveClass('bindu-below')
  expect((container.querySelector('.bindu') as HTMLElement).style.width).toBe('40px')
})
