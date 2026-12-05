import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
// `npm run dev:phone` (mode "phone") serves HTTPS on the local network, so a phone on the same Wi-Fi can open it and
// the browser lets the page use the location (phones only allow that on https or localhost). The certificate is
// self-signed: the phone warns once. Plain `npm run dev` stays http://localhost.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'phone' ? [react(), basicSsl()] : [react()],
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
