import { useState } from 'react'
import { applyAppearance, savedAppearance, type Appearance } from './appearance'
import css from './appearance.module.css'

const CHOICES: [Appearance, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as phone']]

/** Light, Dark or Same as phone, for the patient side. Real radio buttons, so arrow keys work. */
export function AppearancePicker({ name = 'appearance' }: { name?: string }) {
  const [choice, setChoice] = useState<Appearance>(savedAppearance)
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
