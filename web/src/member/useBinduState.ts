import { helpOrNone } from '../api/me'
import { usePolling } from '../api/usePolling'

/** Whether Bindu may play on a member page: 'wait' until we know, 'off' while a case is open (or we cannot tell). */
export function useBinduState(patientId: string): 'go' | 'wait' | 'off' {
  const { data, error } = usePolling(`${patientId}:bindu`, async () => ({ help: await helpOrNone(patientId) }), 5_000)
  if (error) return 'off'
  if (!data) return 'wait'
  return data.help ? 'off' : 'go'
}
