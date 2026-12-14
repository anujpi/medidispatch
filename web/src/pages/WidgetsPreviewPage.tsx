import { GlowWidgets } from '../components/glow/GlowWidgets'
import { VitalsWidget } from '../components/glow/VitalsWidget'

/**
 * Development only (/dev/widgets, not in a production build): the two 21st.dev widgets as they came, so they can be
 * looked at in the app's own fonts before the patient-app makeover gives them real readings.
 */
export function WidgetsPreviewPage() {
  return (
    <main style={{ display: 'grid', gap: 48, padding: '48px 16px', maxWidth: 640, margin: '0 auto' }}>
      <VitalsWidget />
      <GlowWidgets />
    </main>
  )
}
