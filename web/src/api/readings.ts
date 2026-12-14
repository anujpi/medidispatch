import { postJson, putBlob, putJson } from './client'

/** Readings the member takes with a meter at home, and how they slept (step 3). They never start a dispatch. */

export type ReadingKind = 'BLOOD_SUGAR' | 'BLOOD_PRESSURE' | 'PULSE' | 'OXYGEN' | 'TEMPERATURE'
export type MealTiming = 'FASTING' | 'BEFORE_MEAL' | 'AFTER_MEAL' | 'ANY_TIME'

/** A saved reading, as GET /api/patients/{id}/readings lists them. */
export interface ReadingInfo {
  id: string
  kind: ReadingKind
  value: number
  second: number | null
  timing: MealTiming | null
  takenAt: string
  hasPhoto: boolean
}

/** One night's check-in, as GET /api/patients/{id}/sleep lists them: quality 1 (badly) to 5 (great). */
export interface SleepInfo { day: string; quality: number; hours: number }

export const addReading = (r: { kind: ReadingKind; value: number; second?: number; timing?: MealTiming; takenAt?: string }) =>
  postJson<ReadingInfo>('/api/me/readings', r)

export const attachPhoto = (readingId: string, jpeg: Blob) =>
  putBlob(`/api/me/readings/${encodeURIComponent(readingId)}/photo`, jpeg)

/** Today's sleep, in the phone's own date (en-CA writes it as YYYY-MM-DD). */
export const checkInSleep = (quality: number, hours: number) =>
  putJson('/api/me/sleep', { day: new Date().toLocaleDateString('en-CA'), quality, hours })

/**
 * A phone photo is several MB; the service takes 2 MB. Redrawn at most 1024 px on its long side as a JPEG, it is
 * about 100 KB and the meter's number still reads clearly.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 1024 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((resolve, reject) => canvas.toBlob(
    (b) => (b ? resolve(b) : reject(new Error('The photo could not be read'))), 'image/jpeg', 0.7))
}
