import { getJson, postJson, putJson } from './client'
import type { Session } from './auth'

/** Signing in (POST /api/auth/...) and the signed-in person's own username, email and password. */

/** What the sign-in page needs to know: the Google client id, or null when Google sign-in is off. */
export const authConfig = () => getJson<{ googleClientId: string | null }>('/api/auth/config')

export const passwordSignIn = (identifier: string, password: string, remember: boolean) =>
  postJson<Session>('/api/auth/password', { identifier, password, remember })

/** `google` is a Google ID token to link to this phone, once the code proves the phone. */
export const codeSignIn = (phone: string, code: string, remember: boolean, google: string | null) =>
  postJson<Session>('/api/auth/token', { phone, code, remember, google })

/** 409 when the Google account is not linked to a phone yet. */
export const googleSignIn = (credential: string, remember: boolean) =>
  postJson<Session>('/api/auth/google', { credential, remember })

export interface SignInDetails {
  phone: string
  username: string | null
  email: string | null
  hasPassword: boolean
  googleLinked: boolean
  needsCurrentPassword: boolean
}

export const signInDetails = () => getJson<SignInDetails>('/api/me/sign-in')

/** A field left out stays as it is; an empty username or email is removed. */
export const saveSignIn = (change: { username?: string; email?: string; password?: string; currentPassword?: string }) =>
  putJson<SignInDetails>('/api/me/sign-in', change)
