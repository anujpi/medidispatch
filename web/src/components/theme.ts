import { applyAppearance, resolvedTheme, type Appearance } from './appearance'

/**
 * The colour theme: one dark ("asphalt") and one day ("chalk"), the data-theme attribute on <html>. It is the same
 * choice as the patient side's appearance (appearance.ts keeps it, and turns old saved values into one of the two).
 */
export const THEMES = [
  { id: 'dark', name: 'Dark' },
  { id: 'day', name: 'Day' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

/** @returns the theme to show now: the remembered choice, or the phone's, or dark */
export function savedTheme(): ThemeId {
  return resolvedTheme()
}

/** Shows a theme and remembers it. */
export function applyTheme(id: ThemeId) {
  const choice: Appearance = id === 'day' ? 'light' : 'dark'
  applyAppearance(choice)
}
