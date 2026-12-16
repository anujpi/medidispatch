// Runs before every test file: adds DOM matchers such as toBeInTheDocument() to expect(), signs a control-room
// operator in (every screen but /login needs a session), and afterwards unmounts whatever a test rendered and forgets
// the session, so the next test starts from an empty page.
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { saveSession } from '../api/auth'
import { setLiveOpener } from '../api/liveFeed'

// jsdom measures nothing, so it has no ResizeObserver; the maps ask for one
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

beforeEach(() => {
  saveSession({ token: 'test-token', role: 'OPERATOR', facilityId: null, unitId: null,
    expiresAt: '2999-01-01T00:00:00Z' })
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
  setLiveOpener(null)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
