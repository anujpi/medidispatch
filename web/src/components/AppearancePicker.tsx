import { useState } from 'react'
import { applyAppearance, savedAppearance, type Appearance } from './appearance'
import css from './appearance.module.css'

const CHOICES: [Appearance, string][] = [['dark', 'Dark'], ['light', 'Day']]

/** Dark or Day. Real radio buttons, so arrow keys work. A saved "same as phone" shows as whatever it resolves to. */
export function AppearancePicker({ name = 'appearance' }: { name?: string }) {
  const [choice, setChoice] = useState<Appearance>(() => (resolvedIsDay() ? 'light' : 'dark'))
  return (
    <div className={css.picker} role="radiogroup" aria-label="Appearance">
      {CHOICES.map(([value, label]) => (
        <label key={value}>
          <input type="radio" name={name} checked={choice === value}
                 onChange={() => {
                   applyAppearance(value)
                   setChoice(value)
                 }} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  )
}

function resolvedIsDay(): boolean {
  return document.documentElement.dataset.theme === 'day' || savedAppearance() === 'light'
}
