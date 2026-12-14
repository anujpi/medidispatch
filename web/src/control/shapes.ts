import type { RiskBand } from '../api/types'

/** Each urgency's own shape (diamond, triangle, circle), so it reads without colour; the same on the map and in lists. */
export const SHAPE: Record<RiskBand, string> = {
  CRITICAL: 'M0 -11L11 0L0 11L-11 0z',
  HIGH: 'M0 -10L10 8H-10z',
  MEDIUM: 'M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0z',
  LOW: 'M-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0z',
}
