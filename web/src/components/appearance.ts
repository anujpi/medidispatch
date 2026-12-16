import { useEffect, useLayoutEffect } from 'react'
import { useLocation } from 'react-router'
import { currentSession } from '../api/auth'
import { savedTheme } from './theme'

/**
 * Light or dark for the patient side (styles/patient.css): Light, Dark, or the same as the phone (the default),
 * remembered in this browser. Staff screens have their own themes (theme.ts) and are not touched.
 */
export type Appearance = 'light' | 'dark' | 'system'

const KEY = 'medidispatch.appearance'
const DARK = '(prefers-color-scheme: dark)'

/** @returns the remembered choice, or 'system' (storage can be blocked, so it is guarded) */
export function savedAppearance(): Appearance {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

function paint() {
  const choice = savedAppearance()
  const dark = choice === 'dark' || (choice === 'system' && (window.matchMedia?.(DARK).matches ?? true))
  document.documentElement.dataset.side = 'patient'
  document.documentElement.dataset.theme = dark ? 'dusk' : 'day'
}

/** Shows the choice (call only on a patient page) and remembers it. */
export function applyAppearance(choice: Appearance) {
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    // not remembered, that is all
  }
  paint()
}

/**
 * The screens that wear the dusk and day looks: the landing page, the sign-in, sign-up, the member's pages, the
 * control room, the hospital and the crew phone. Everything else keeps the staff themes.
 */
export function isPatientSide(path: string, signedIn: boolean): boolean {
  return /^\/(patient|welcome|login|control|hospital|crew)(\/|$)/.test(path) || (path === '/' && !signedIn)
}

/** Dresses the page for whoever it is for, before the first paint. Used once, by the routes. */
export function useSideTheme() {
  const { pathname } = useLocation()
  const patient = isPatientSide(pathname, currentSession() !== null)

  useLayoutEffect(() => {
    if (patient) {
      paint()
    } else {
      delete document.documentElement.dataset.side
      document.documentElement.dataset.theme = savedTheme()
    }
  }, [patient])

  // "Same as phone" follows the phone while the page is open
  useEffect(() => {
    if (!patient) return
    const phone = window.matchMedia?.(DARK)
    phone?.addEventListener('change', paint)
    return () => phone?.removeEventListener('change', paint)
  }, [patient])
}
