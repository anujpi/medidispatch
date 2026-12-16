// Draws the app icons from Bindu's idle pixel art: `node scripts/make-icons.mjs` (from web/). The PNGs are committed.
import { readFileSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const svg = readFileSync(new URL('../src/components/bindu/bindu-idle.svg', import.meta.url), 'utf8')
const frame = svg.split('<g class="fr f')[1] // her first frame
const cells = []
for (const [, colour, d] of frame.matchAll(/fill="#([0-9A-F]{6})" d="([^"]+)"/gi)) {
  for (const [, x, y, w, h] of d.matchAll(/M(-?\d+) (-?\d+)h(\d+)v(\d+)/g)) {
    cells.push({ x: +x, y: +y, w: +w, h: +h, rgb: Buffer.from(colour, 'hex') })
  }
}
const left = Math.min(...cells.map((c) => c.x)), right = Math.max(...cells.map((c) => c.x + c.w))
const top = Math.min(...cells.map((c) => c.y)), bottom = Math.max(...cells.map((c) => c.y + c.h))
const BACKGROUND = Buffer.from('1a1411', 'hex') // --ground, dusk (styles/patient.css)

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

// `fill` is how much of the side her height takes; whole pixels per cell keep the edges sharp
function png(name, size, fill) {
  const cell = Math.floor((size * fill) / (bottom - top))
  const x0 = Math.round((size - (right - left) * cell) / 2), y0 = Math.round((size - (bottom - top) * cell) / 2)
  const rows = Buffer.alloc(size * (size * 3 + 1)) // each row starts with filter byte 0
  const put = (x, y, rgb) => rgb.copy(rows, y * (size * 3 + 1) + 1 + x * 3)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) put(x, y, BACKGROUND)
  for (const c of cells) {
    for (let y = y0 + (c.y - top) * cell; y < y0 + (c.y - top + c.h) * cell; y++) {
      for (let x = x0 + (c.x - left) * cell; x < x0 + (c.x - left + c.w) * cell; x++) put(x, y, c.rgb)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bits per channel
  header[9] = 2 // RGB, no transparency (iOS paints transparency black)
  writeFileSync(new URL(`../public/${name}`, import.meta.url), Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
  ]))
}

png('icon-192.png', 192, 0.75)
png('icon-512.png', 512, 0.75)
png('icon-maskable-512.png', 512, 0.6) // inside the safe circle (80% of the side) a launcher may cut to
png('apple-touch-icon.png', 180, 0.72)
