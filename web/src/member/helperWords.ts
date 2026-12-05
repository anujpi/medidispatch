import type { ResourceType } from '../api/types'

/**
 * The patient's words for who is coming: "A nurse is coming to you", "The nurse is with you". An ambulance is "the
 * crew" once it is there. Before a unit is sent, just "help".
 */
export function helperWords(type: ResourceType | undefined): { coming: string; here: string } {
  if (type === 'AMBULANCE_ALS' || type === 'AMBULANCE_BLS') {
    return { coming: 'An ambulance is coming to you', here: 'The crew is with you' }
  }
  if (type === 'NURSE') return { coming: 'A nurse is coming to you', here: 'The nurse is with you' }
  if (type === 'DOCTOR') return { coming: 'A doctor is coming to you', here: 'The doctor is with you' }
  return { coming: 'Help is coming to you', here: 'Help is with you' }
}
