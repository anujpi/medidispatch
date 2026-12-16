import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Writes dist/sw.js: src/pwa/sw.js with this build's own files listed in it. The version is a hash of the result and
// of the page, so a new build is a new worker, which drops the old cache.
const serviceWorker: Plugin = {
  name: 'service-worker',
  apply: 'build',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const assets = Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `/${f}`)
    const files = JSON.stringify(['/', '/manifest.webmanifest', '/icon-192.png', ...assets])
    const source = readFileSync(new URL('./src/pwa/sw.js', import.meta.url), 'utf8').replace('__FILES__', files)
    const page = bundle['index.html']
    const version = createHash('sha256').update(source).update(page?.type === 'asset' ? page.source : '')
      .digest('hex').slice(0, 12)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__VERSION__', version) })
  },
}

// https://vite.dev/config/
// `npm run dev:phone` (mode "phone") serves HTTPS on the local network, so a phone on the same Wi-Fi can open it and
// the browser lets the page use the location (phones only allow that on https or localhost). The certificate is
// self-signed: the phone warns once. Plain `npm run dev` stays http://localhost.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'phone' ? [react(), serviceWorker, basicSsl()] : [react(), serviceWorker],
  server: {
    // The app always calls relative paths (/api/...). In development the browser only ever talks to this dev server
    // (port 5173), which forwards /api to the Spring Boot service, server to server. To the browser everything is one
    // origin, so no CORS is needed. In production the service (or one reverse proxy) serves both: also one origin.
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
  test: {
    environment: 'jsdom',             // a fake browser (document, window) for components and hooks
    setupFiles: ['./src/test/setup.ts'],
  },
}))
