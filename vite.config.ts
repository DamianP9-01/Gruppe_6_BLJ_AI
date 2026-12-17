import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Keep local development and preview on the same policy as Caddy.
const caddy = readFileSync(new URL('./Caddyfile', import.meta.url), 'utf8')
const policy = caddy.match(/^\s*Content-Security-Policy "([^"]+)"/m)?.[1]
if (!policy) throw new Error('Content-Security-Policy fehlt im Caddyfile')
const headers = { 'Content-Security-Policy': policy, 'X-Frame-Options': 'DENY' }

export default defineConfig({
  plugins: [tailwindcss()],
  server: { headers },
  preview: { headers }
})
