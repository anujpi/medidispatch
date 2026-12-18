import type { CaseInfo, RiskBand } from '../api/types'

export const URGENCY: Record<RiskBand, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }

/** The cases only being watched, longest open first: the order "cancel and show the next" walks. */
export function watchingOrder(cases: CaseInfo[]): CaseInfo[] {
  return cases.filter((c) => c.status === 'MONITORING').sort((a, b) => a.openedAt.localeCompare(b.openedAt))
}

/** How long a case has been open, for ones that can be days old: "55 min", "19 h", "1 d 11 h". */
export function openFor(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d ${hours % 24} h`
}

/** Every case still waiting for a unit first, since those are the dispatcher's to act on; then most urgent; then longest open. */
export function inQueueOrder(cases: CaseInfo[]): CaseInfo[] {
  const waiting = (c: CaseInfo) => (c.status === 'ALERTED' ? 0 : 1)
  return [...cases].sort((a, b) => waiting(a) - waiting(b) || URGENCY[a.band] - URGENCY[b.band]
    || a.openedAt.localeCompare(b.openedAt))
}

/** The first Critical case, else the one that has waited longest for a unit; nothing when no case needs care. */
export function worstCase(cases: CaseInfo[]): CaseInfo | undefined {
  const needing = inQueueOrder(cases.filter((c) => c.status !== 'MONITORING'))
  return needing.find((c) => c.band === 'CRITICAL') ?? needing.find((c) => c.status === 'ALERTED') ?? needing[0]
}
