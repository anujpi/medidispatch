import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePolling } from './usePolling'

describe('usePolling', () => {
  afterEach(() => vi.useRealTimers())

  it('never has two requests in flight: the next ask waits for the answer', async () => {
    vi.useFakeTimers()
    let release: (n: number) => void = () => {}
    const load = vi.fn(() => new Promise<number>((resolve) => { release = resolve }))
    const { result } = renderHook(() => usePolling('k', load, 1000))
    await act(async () => { vi.advanceTimersByTime(5000) })
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => { release(1) })
    expect(result.current.data).toBe(1)
    await act(async () => { vi.advanceTimersByTime(1000) })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('ignores an answer that arrives after the key changed', async () => {
    const late: Array<(n: number) => void> = []
    const load = () => new Promise<number>((resolve) => { late.push(resolve) })
    const { result, rerender } = renderHook(({ k }) => usePolling(k, load, 1000), { initialProps: { k: 'a' } })
    rerender({ k: 'b' })
    await act(async () => { late[0](1) })
    expect(result.current.data).toBeNull()
    await act(async () => { late[1](2) })
    expect(result.current.data).toBe(2)
  })
})
