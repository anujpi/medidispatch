import { useEffect, useLayoutEffect } from 'react'
import { useLocation } from 'react-router'
import { currentSession } from '../api/auth'

/**
 * Dark or Day for the whole app (tokens.css), remembered in this browser under "medidispatch.appearance" as 'dark' or
 * 'light'; 'system' (nothing saved) follows the phone. data-theme on <html> is 'dark' or 'day'.
 * Old saved values are migrated: dusk/navy/charcoal become dark, day/sunrise/cream/mint/lilac become light, anything
 * else follows the phone. The old key "medidispatch.theme" is read the same way when there is no appearance yet.
 */
export type Appearance = 'light' | 'dark' | 'system'

const KEY = 'medidispatch.appearance'
const DARK = '(prefers-color-scheme: dark)'

const DARK_NAMES = ['dark', 'dusk', 'navy', 'charcoal']
const LIGHT_NAMES = ['light', 'day', 'sunrise', 'cream', 'mint', 'lilac']

/** @returns the remembered choice, or 'system' (storage can be blocked, so it is guarded) */
export function savedAppearance(): Appearance {
  try {
    for (const key of [KEY, 'medidispatch.theme']) {
      const value = localStorage.getItem(key)
      if (value && DARK_NAMES.includes(value)) return 'dark'
      if (value && LIGHT_NAMES.includes(value)) return 'light'
    }
  } catch {
    // blocked storage: follow the phone
  }
  return 'system'
}

/** @returns 'dark' or 'day': the remembered choice, else the phone's, else dark */
export function resolvedTheme(): 'dark' | 'day' {
  const choice = savedAppearance()
  if (choice === 'light') return 'day'
  if (choice === 'dark') return 'dark'
  return window.matchMedia?.(DARK).matches === false ? 'day' : 'dark'
}

function paint() {
  document.documentElement.dataset.side = 'patient'
  document.documentElement.dataset.theme = resolvedTheme()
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
 * The screens that wear the patient-side look (data-side="patient"): the landing page, the sign-in, sign-up, the member's pages, the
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
      document.documentElement.dataset.theme = resolvedTheme()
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
