/**
 * The app's one map look: Esri's grey canvas tiles, with no colour, so the markers carry the meaning (ISA-101: a
 * neutral base). Light for the sunrise, mint and lilac themes, dark for navy, charcoal and the patient's dusk. They stop at zoom 16; closer in, their tiles
 * are enlarged. The control room uses the base alone; the patient's map adds the street names on top, because the
 * person reading it is finding their way.
 */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/'

export const TILE_CREDIT = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
export const TILE_MAX_NATIVE_ZOOM = 16

function dark(): boolean {
  const theme = document.documentElement.dataset.theme
  return theme === 'navy' || theme === 'charcoal' || theme === 'dusk'
}

/** the grey base, in the current theme */
export function tileUrl(): string {
  return ESRI + (dark() ? 'World_Dark_Gray_Base' : 'World_Light_Gray_Base') + '/MapServer/tile/{z}/{y}/{x}'
}

/** street and place names, drawn over the base */
export function labelsUrl(): string {
  return ESRI + (dark() ? 'World_Dark_Gray_Reference' : 'World_Light_Gray_Reference') + '/MapServer/tile/{z}/{y}/{x}'
}
